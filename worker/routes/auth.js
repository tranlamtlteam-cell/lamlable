import { HttpError, enforceRateLimit, getClientIp, json, nowIso, parseJson } from "../lib/http.js";
import {
  createSession,
  hashPassword,
  revokeSession,
  sha256Hex,
  verifyPassword,
} from "../lib/auth.js";
import { getUserPermissions, requireAuth, writeAuditLog } from "../lib/rbac.js";
import { sendTransactionalEmail } from "../services/email.js";

export async function handleAuthRoutes(request, env, url) {
  const db = env.DB;

  // POST /api/v1/auth/login
  if (url.pathname === "/api/v1/auth/login" && request.method === "POST") {
    const body = await parseJson(request);
    const identifier = String(body?.username || body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!identifier || !password) {
      throw new HttpError(400, "Vui lòng nhập tên đăng nhập/email và mật khẩu");
    }

    const user = await db
      .prepare(
        `SELECT * FROM users
         WHERE (LOWER(username) = ? OR LOWER(email) = ?) AND deleted_at IS NULL
         LIMIT 1`,
      )
      .bind(identifier, identifier)
      .first();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      throw new HttpError(401, "Tài khoản hoặc mật khẩu không chính xác");
    }

    if (!user.is_active) {
      throw new HttpError(403, "Tài khoản đã bị khóa. Vui lòng liên hệ Super Admin.");
    }

    const session = await createSession(db, user.id, {
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent"),
    });

    await db
      .prepare("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?")
      .bind(nowIso(), nowIso(), user.id)
      .run();

    const permissions = await getUserPermissions(db, user);

    await writeAuditLog(db, {
      user,
      action: "LOGIN",
      entityType: "auth",
      entityId: user.id,
      ip: getClientIp(request),
    });

    const cookie = `ll_session=${encodeURIComponent(session.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`;
    return json(
      {
        access_token: session.token,
        refresh_token: session.refreshToken,
        expires_at: session.expiresAt,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          phone: user.phone,
          full_name: user.full_name,
          is_super_admin: Boolean(user.is_super_admin),
          data_scope: user.data_scope,
          must_change_password: Boolean(user.must_change_password),
          permissions,
        },
      },
      200,
      { "set-cookie": cookie },
    );
  }

  // POST /api/v1/auth/logout
  if (url.pathname === "/api/v1/auth/logout" && request.method === "POST") {
    await revokeSession(db, request);
    return json(
      { ok: true },
      200,
      { "set-cookie": "ll_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" },
    );
  }

  // GET /api/v1/auth/session
  if (url.pathname === "/api/v1/auth/session" && request.method === "GET") {
    try {
      const { user, permissions } = await requireAuth(db, request);
      return json({
        authenticated: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          phone: user.phone,
          full_name: user.full_name,
          is_super_admin: Boolean(user.is_super_admin),
          data_scope: user.data_scope,
          must_change_password: Boolean(user.must_change_password),
          permissions,
        },
      });
    } catch {
      return json({ authenticated: false, user: null });
    }
  }

  // POST /api/v1/auth/change-password
  if (url.pathname === "/api/v1/auth/change-password" && request.method === "POST") {
    const { user } = await requireAuth(db, request);
    const body = await parseJson(request);
    const currentPassword = String(body?.current_password || "");
    const newPassword = String(body?.new_password || "");

    const row = await db.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first();
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
      throw new HttpError(400, "Mật khẩu hiện tại không đúng");
    }

    const newHash = await hashPassword(newPassword);
    await db
      .prepare("UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?")
      .bind(newHash, nowIso(), user.id)
      .run();

    await writeAuditLog(db, {
      user,
      action: "CHANGE_PASSWORD",
      entityType: "user",
      entityId: user.id,
      ip: getClientIp(request),
    });

    return json({ ok: true });
  }

  // POST /api/v1/auth/forgot-password
  if (url.pathname === "/api/v1/auth/forgot-password" && request.method === "POST") {
    enforceRateLimit(`forgot:${getClientIp(request)}`, 5, 60_000);
    const body = await parseJson(request);
    const email = String(body?.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new HttpError(400, "Vui lòng nhập địa chỉ email hợp lệ");
    }

    const user = await db
      .prepare("SELECT id, email, full_name, is_active FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1")
      .bind(email)
      .first();

    if (user && user.is_active) {
      const num = crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000;
      const code = String(num);
      const codeHash = await sha256Hex(code);
      const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();

      await db
        .prepare(
          `INSERT INTO password_reset_tokens (id, user_id, email, code_hash, expires_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), user.id, email, codeHash, expiresAt)
        .run();

      try {
        await sendTransactionalEmail(db, env, {
          to: email,
          subject: "[Lamlable] Mã xác nhận đặt lại mật khẩu",
          preview: `Mã OTP đặt lại mật khẩu cho ${email}`,
          html: `
            <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#0f2942;">
              <h2>Đặt lại mật khẩu quản trị Lamlable</h2>
              <p>Xin chào <strong>${user.full_name}</strong>,</p>
              <p>Mã xác nhận (OTP) của bạn là:</p>
              <p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#0f2942;background:#f1f5f9;padding:12px 20px;border-radius:8px;display:inline-block;">${code}</p>
              <p>Mã có hiệu lực trong <strong>15 phút</strong>. Nếu bạn không yêu cầu đổi mật khẩu, vui lòng bỏ qua email này.</p>
            </div>
          `,
        });
      } catch (err) {
        throw new HttpError(502, `Không gửi được email xác nhận: ${err?.message || "Lỗi cấu hình email"}`);
      }
    }

    return json({
      ok: true,
      message: "Nếu email tồn tại trong hệ thống, mã xác nhận 6 số đã được gửi tới hộp thư của bạn.",
    });
  }

  // POST /api/v1/auth/reset-password
  if (url.pathname === "/api/v1/auth/reset-password" && request.method === "POST") {
    enforceRateLimit(`reset:${getClientIp(request)}`, 10, 60_000);
    const body = await parseJson(request);
    const email = String(body?.email || "").trim().toLowerCase();
    const code = String(body?.code || "").trim();
    const newPassword = String(body?.new_password || "");

    if (!email || !code || !newPassword) {
      throw new HttpError(400, "Vui lòng nhập đầy đủ email, mã xác nhận và mật khẩu mới");
    }

    const codeHash = await sha256Hex(code);
    const tokenRow = await db
      .prepare(
        `SELECT * FROM password_reset_tokens
         WHERE LOWER(email) = ? AND code_hash = ? AND used_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .bind(email, codeHash, nowIso())
      .first();

    if (!tokenRow) {
      throw new HttpError(400, "Mã xác nhận không đúng hoặc đã hết hạn");
    }

    const newHash = await hashPassword(newPassword);
    await db
      .prepare("UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?")
      .bind(newHash, nowIso(), tokenRow.user_id)
      .run();

    await db
      .prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?")
      .bind(nowIso(), tokenRow.id)
      .run();

    await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(tokenRow.user_id).run();

    await writeAuditLog(db, {
      user: { id: tokenRow.user_id, full_name: email },
      action: "RESET_PASSWORD_VIA_EMAIL",
      entityType: "user",
      entityId: tokenRow.user_id,
      ip: getClientIp(request),
    });

    return json({ ok: true, message: "Đổi mật khẩu thành công. Vui lòng đăng nhập lại." });
  }

  return null;
}
