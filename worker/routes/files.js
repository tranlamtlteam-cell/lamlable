import { HttpError, enforceRateLimit, getClientIp, json, nowIso } from "../lib/http.js";
import { getSessionUser, sha256Hex } from "../lib/auth.js";
import { requirePermission, writeAuditLog } from "../lib/rbac.js";

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15MB
const R2_SAFE_LIMIT_BYTES = 9 * 1024 * 1024 * 1024; // 9 GB hard cap (1 GB buffer under 10 GB Free tier)
const R2_FREE_TIER_BYTES = 10 * 1024 * 1024 * 1024;
const D1_SAFE_LIMIT_BYTES = 320 * 1024 * 1024; // 320 MB hard cap for D1 blobs
const ALLOWED_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "pdf", "svg", "ai", "psd", "eps", "cdr", "mp4", "webm", "mov",
]);

function getExtension(filename) {
  const idx = String(filename || "").lastIndexOf(".");
  if (idx < 0) return "";
  return filename.slice(idx + 1).toLowerCase();
}

function detectMimeFromMagic(bytes, ext) {
  if (!bytes || bytes.length < 4) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  // PDF / AI (modern AI files are PDF-compatible): %PDF
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return ext === "ai" ? "application/postscript" : "application/pdf";
  }
  // PSD: 8BPS
  if (bytes[0] === 0x38 && bytes[1] === 0x42 && bytes[2] === 0x50 && bytes[3] === 0x53) {
    return "image/vnd.adobe.photoshop";
  }
  // PostScript / EPS / legacy AI: %!PS
  if (bytes[0] === 0x25 && bytes[1] === 0x21 && bytes[2] === 0x50 && bytes[3] === 0x53) {
    return "application/postscript";
  }
  // SVG text check
  if (ext === "svg") {
    const head = new TextDecoder().decode(bytes.slice(0, 256)).toLowerCase();
    if (head.includes("<svg")) return "image/svg+xml";
  }
  // CDR (RIFF/PKZIP)
  if (ext === "cdr" && ((bytes[0] === 0x52 && bytes[1] === 0x49) || (bytes[0] === 0x50 && bytes[1] === 0x4b))) {
    return "application/x-cdr";
  }
  // MP4 / MOV: ....ftyp
  if (bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return ext === "mov" ? "video/quicktime" : "video/mp4";
  }
  // WEBM: 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return "video/webm";
  }
  return null;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function storeUploadedFile(env, file, { purpose, isPublic, uploadedByUserId }) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new HttpError(400, "File tải lên không hợp lệ");
  }
  const ext = getExtension(file.name);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new HttpError(
      400,
      `Định dạng .${ext || "?"} không được hỗ trợ. Chỉ chấp nhận: JPG, JPEG, PNG, WEBP, PDF, SVG, AI, PSD, EPS, CDR.`,
    );
  }
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    throw new HttpError(400, "Dung lượng file phải lớn hơn 0 và không vượt quá 15MB");
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detectedMime = detectMimeFromMagic(bytes, ext);
  if (!detectedMime) {
    throw new HttpError(400, `Nội dung file "${file.name}" không khớp với định dạng .${ext}`);
  }

  const id = crypto.randomUUID();
  const storedKey = `${purpose}/${new Date().toISOString().slice(0, 10)}/${id}.${ext}`;
  const useR2 = Boolean(env.R2 && typeof env.R2.put === "function");
  let storageDriver = useR2 ? "r2" : "d1_blob";
  let contentBase64 = null;

  // Hard quota guard so free tier is never exceeded
  const usageRow = await env.DB.prepare(
    "SELECT COALESCE(SUM(size_bytes), 0) AS used_bytes FROM file_assets WHERE deleted_at IS NULL AND storage_driver = ?",
  )
    .bind(storageDriver)
    .first();
  const usedBytes = Number(usageRow?.used_bytes || 0);
  const limitBytes = useR2 ? R2_SAFE_LIMIT_BYTES : D1_SAFE_LIMIT_BYTES;
  if (usedBytes + file.size > limitBytes) {
    throw new HttpError(
      400,
      useR2
        ? "Kho lưu trữ R2 đã đạt giới hạn an toàn gói miễn phí (9 GB / 10 GB). Vui lòng vào Admin → Cấu hình → Lưu trữ để xóa bớt file cũ."
        : "Kho lưu trữ D1 đã đạt giới hạn an toàn (320 MB). Vui lòng xóa bớt file cũ trong Admin.",
    );
  }

  if (useR2) {
    await env.R2.put(storedKey, buffer, {
      httpMetadata: { contentType: detectedMime },
      customMetadata: { originalName: file.name },
    });
  } else {
    contentBase64 = arrayBufferToBase64(buffer);
  }

  await env.DB.prepare(
    `INSERT INTO file_assets (
      id, original_name, stored_key, mime_type, size_bytes, purpose, is_public, storage_driver, content_base64, uploaded_by_user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      file.name,
      storedKey,
      detectedMime,
      file.size,
      purpose,
      isPublic ? 1 : 0,
      storageDriver,
      contentBase64,
      uploadedByUserId || null,
    )
    .run();

  return {
    id,
    original_name: file.name,
    mime_type: detectedMime,
    size_bytes: file.size,
    purpose,
    is_public: Boolean(isPublic),
    url: `/api/v1/files/${id}`,
  };
}

export async function signFileToken(fileId, secret, ttlSeconds = 900) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = await sha256Hex(`${fileId}:${exp}:${secret || "lamlable-file-secret"}`);
  return `${exp}.${sig.slice(0, 24)}`;
}

async function verifyFileToken(fileId, token, secret) {
  if (!token || !token.includes(".")) return false;
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (!exp || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = await sha256Hex(`${fileId}:${exp}:${secret || "lamlable-file-secret"}`);
  return sig === expected.slice(0, 24);
}

export async function handleFileRoutes(request, env, url) {
  const db = env.DB;

  // POST /api/v1/public/files/upload
  if (url.pathname === "/api/v1/public/files/upload" && request.method === "POST") {
    enforceRateLimit(`upload:${getClientIp(request)}`, 20, 60_000);
    const formData = await request.formData();
    const files = formData.getAll("files");
    const single = formData.get("file");
    const list = [...files, ...(single ? [single] : [])].filter((f) => f && typeof f !== "string");

    if (list.length === 0) throw new HttpError(400, "Vui lòng chọn ít nhất 1 file");
    if (list.length > 8) throw new HttpError(400, "Tối đa 8 file mỗi lần tải lên");

    const uploaded = [];
    for (const file of list) {
      uploaded.push(
        await storeUploadedFile(env, file, {
          purpose: "order_design",
          isPublic: false,
          uploadedByUserId: null,
        }),
      );
    }
    return json({ files: uploaded }, 201);
  }

  // POST /api/v1/admin/files/upload
  if (url.pathname === "/api/v1/admin/files/upload" && request.method === "POST") {
    const { user } = await requirePermission(db, request, "products.update");
    const formData = await request.formData();
    const purpose = String(formData.get("purpose") || "product");
    const isPublic = formData.get("is_public") !== "false";
    const files = formData.getAll("files");
    const single = formData.get("file");
    const list = [...files, ...(single ? [single] : [])].filter((f) => f && typeof f !== "string");

    if (list.length === 0) throw new HttpError(400, "Vui lòng chọn file");
    const uploaded = [];
    for (const file of list) {
      uploaded.push(
        await storeUploadedFile(env, file, {
          purpose,
          isPublic,
          uploadedByUserId: user.id,
        }),
      );
    }
    return json({ files: uploaded }, 201);
  }

  // GET /api/v1/files/:id
  const fileMatch = url.pathname.match(/^\/api\/v1\/files\/([a-zA-Z0-9-]+)$/);
  if (fileMatch && request.method === "GET") {
    const fileId = fileMatch[1];
    const asset = await db
      .prepare("SELECT * FROM file_assets WHERE id = ? AND deleted_at IS NULL LIMIT 1")
      .bind(fileId)
      .first();

    if (!asset) throw new HttpError(404, "Không tìm thấy file");

    if (!asset.is_public) {
      const token = url.searchParams.get("token");
      const validSigned = await verifyFileToken(fileId, token, env.FILE_SIGNING_SECRET);
      if (!validSigned) {
        const sessionUser = await getSessionUser(db, request);
        if (!sessionUser) {
          throw new HttpError(403, "File thiết kế riêng tư. Không có quyền truy cập.");
        }
      }
    }

    let bodyBytes = null;
    if (asset.storage_driver === "r2" && env.R2) {
      const obj = await env.R2.get(asset.stored_key);
      if (!obj) throw new HttpError(404, "Không tìm thấy nội dung file trên R2");
      bodyBytes = obj.body;
    } else if (asset.content_base64) {
      bodyBytes = base64ToUint8Array(asset.content_base64);
    } else {
      throw new HttpError(404, "Nội dung file không khả dụng");
    }

    const download = url.searchParams.get("download") === "1";
    const headers = {
      "content-type": asset.mime_type,
      "cache-control": asset.is_public ? "public, max-age=86400" : "private, no-store",
      "x-content-type-options": "nosniff",
    };
    if (download) {
      headers["content-disposition"] = `attachment; filename="${encodeURIComponent(asset.original_name)}"`;
    }
    return new Response(bodyBytes, { status: 200, headers });
  }

  // GET /api/v1/admin/files
  if (url.pathname === "/api/v1/admin/files" && request.method === "GET") {
    await requirePermission(db, request, "files.view");
    const [{ results }, usageStats] = await Promise.all([
      db
        .prepare(
          `SELECT f.id, f.original_name, f.mime_type, f.size_bytes, f.purpose, f.is_public, f.storage_driver, f.created_at,
                  (SELECT COUNT(*) FROM order_files ofi JOIN orders o ON o.id = ofi.order_id
                   WHERE ofi.file_asset_id = f.id AND o.deleted_at IS NULL AND o.status NOT IN ('COMPLETED', 'CANCELLED')) AS active_order_refs
           FROM file_assets f
           WHERE f.deleted_at IS NULL
           ORDER BY f.created_at DESC
           LIMIT 300`,
        )
        .all(),
      db
        .prepare(
          `SELECT
             COUNT(*) AS file_count,
             COALESCE(SUM(CASE WHEN storage_driver = 'r2' THEN size_bytes ELSE 0 END), 0) AS r2_used_bytes,
             COALESCE(SUM(CASE WHEN storage_driver != 'r2' THEN size_bytes ELSE 0 END), 0) AS d1_used_bytes
           FROM file_assets
           WHERE deleted_at IS NULL`,
        )
        .first(),
    ]);

    return json({
      files: results || [],
      quota: {
        active_driver: Boolean(env.R2) ? "r2" : "d1_blob",
        file_count: Number(usageStats?.file_count || 0),
        r2_used_bytes: Number(usageStats?.r2_used_bytes || 0),
        r2_limit_bytes: R2_SAFE_LIMIT_BYTES,
        r2_free_tier_bytes: R2_FREE_TIER_BYTES,
        d1_used_bytes: Number(usageStats?.d1_used_bytes || 0),
        d1_limit_bytes: D1_SAFE_LIMIT_BYTES,
      },
    });
  }

  // DELETE /api/v1/admin/files/:id
  const delMatch = url.pathname.match(/^\/api\/v1\/admin\/files\/([a-zA-Z0-9-]+)$/);
  if (delMatch && request.method === "DELETE") {
    const { user } = await requirePermission(db, request, "files.delete");
    const fileId = delMatch[1];
    const asset = await db
      .prepare("SELECT id, stored_key, storage_driver FROM file_assets WHERE id = ? AND deleted_at IS NULL LIMIT 1")
      .bind(fileId)
      .first();
    if (!asset) throw new HttpError(404, "Không tìm thấy file");

    const activeRef = await db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM order_files ofi
         JOIN orders o ON o.id = ofi.order_id
         WHERE ofi.file_asset_id = ? AND o.deleted_at IS NULL AND o.status NOT IN ('COMPLETED', 'CANCELLED')`,
      )
      .bind(fileId)
      .first();

    if ((activeRef?.cnt || 0) > 0) {
      throw new HttpError(409, "Không thể xóa file đang gắn với đơn hàng đang xử lý");
    }

    if (asset.storage_driver === "r2" && asset.stored_key && env.R2 && typeof env.R2.delete === "function") {
      await env.R2.delete(asset.stored_key).catch(() => null);
    }

    await db
      .prepare("UPDATE file_assets SET deleted_at = ?, content_base64 = NULL WHERE id = ?")
      .bind(nowIso(), fileId)
      .run();

    await writeAuditLog(db, {
      user,
      action: "DELETE_FILE",
      entityType: "file_asset",
      entityId: fileId,
      ip: getClientIp(request),
    });

    return json({ ok: true });
  }

  return null;
}
