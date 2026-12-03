import { nowIso } from "../lib/http.js";

async function getNotificationConfig(db, env) {
  const { results } = await db.prepare("SELECT key, value FROM notification_settings").all();
  const map = {};
  for (const r of results || []) map[r.key] = r.value;
  return {
    enabled: map.email_enabled === "true",
    recipients: (map.notification_emails || "")
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    fromEmail: map.from_email || "Lamlable <onboarding@resend.dev>",
    resendApiKey: map.resend_api_key || env.RESEND_API_KEY || "",
    provider: map.email_provider || "resend",
  };
}

function buildOrderEmailHtml(order, items, fileCount) {
  const itemRows = (items || [])
    .map(
      (it) =>
        `<li><strong>${it.product_name_snapshot}</strong> — SL: ${it.quantity || "Chưa rõ"} | Chất liệu: ${it.material_snapshot || "-"} | Kích thước: ${it.size_snapshot || "-"}</li>`,
    )
    .join("");
  return `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f2942;">
      <h2 style="color:#0f2942;border-bottom:2px solid #c59b4f;padding-bottom:8px;">
        ${order.order_type === "consultation" ? "Yêu cầu tư vấn mới" : "Đơn đặt hàng mới"}: ${order.order_code}
      </h2>
      <p><strong>Khách hàng:</strong> ${order.customer_name}</p>
      <p><strong>Số điện thoại:</strong> ${order.customer_phone}</p>
      ${order.customer_email ? `<p><strong>Email:</strong> ${order.customer_email}</p>` : ""}
      ${order.address ? `<p><strong>Địa chỉ:</strong> ${order.address}</p>` : ""}
      ${order.requirement_note ? `<p><strong>Yêu cầu:</strong> ${order.requirement_note}</p>` : ""}
      ${itemRows ? `<p><strong>Sản phẩm:</strong></p><ul>${itemRows}</ul>` : ""}
      <p><strong>File thiết kế đính kèm:</strong> ${fileCount || 0} file</p>
      <p style="color:#64748b;font-size:12px;">Thời gian tạo: ${order.created_at}</p>
    </div>
  `;
}

async function dispatchResendEmail({ apiKey, from, to, subject, html }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Resend HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  return await res.json().catch(() => ({}));
}

export async function sendTransactionalEmail(db, env, { to, subject, html, preview = "", orderId = null }) {
  const cfg = await getNotificationConfig(db, env);
  const logId = crypto.randomUUID();
  if (!cfg.resendApiKey) {
    await db
      .prepare(
        `INSERT INTO email_logs (id, order_id, recipient, subject, body_preview, provider, status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, 'FAILED', ?)`,
      )
      .bind(logId, orderId, to, subject, preview, cfg.provider, "Chưa cấu hình Resend API Key")
      .run();
    throw new Error("Chưa cấu hình Resend API Key để gửi email");
  }
  try {
    await dispatchResendEmail({
      apiKey: cfg.resendApiKey,
      from: cfg.fromEmail,
      to,
      subject,
      html,
    });
    await db
      .prepare(
        `INSERT INTO email_logs (id, order_id, recipient, subject, body_preview, provider, status, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, 'SENT', ?)`,
      )
      .bind(logId, orderId, to, subject, preview, cfg.provider, nowIso())
      .run();
    return { status: "SENT", logId };
  } catch (err) {
    await db
      .prepare(
        `INSERT INTO email_logs (id, order_id, recipient, subject, body_preview, provider, status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, 'FAILED', ?)`,
      )
      .bind(logId, orderId, to, subject, preview, cfg.provider, err?.message || "Send failed")
      .run();
    throw err;
  }
}

export async function sendHandoffNotificationEmails(db, env, { customerName, customerPhone, reason }) {
  const cfg = await getNotificationConfig(db, env);
  if (!cfg.enabled || cfg.recipients.length === 0) {
    return { skipped: true };
  }
  const subject = `[Lamlable] Khách yêu cầu tư vấn trực tiếp - ${customerName || "Khách hàng"} (${customerPhone || "Chưa có SĐT"})`;
  const preview = `${customerName || "Khách hàng"} (${customerPhone || "-"}) - ${reason || "Yêu cầu tư vấn trực tiếp"}`.slice(0, 200);
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f2942;">
      <h2 style="color:#0f2942;border-bottom:2px solid #c59b4f;padding-bottom:8px;">
        Khách hàng yêu cầu nhân viên tư vấn trên Chatbot
      </h2>
      <p><strong>Khách hàng:</strong> ${customerName || "Khách hàng từ Chatbot"}</p>
      <p><strong>Số điện thoại:</strong> ${customerPhone || "Chưa cung cấp"}</p>
      <p><strong>Nội dung:</strong> ${reason || "Khách yêu cầu tư vấn trực tiếp"}</p>
      <p style="margin-top:16px;">
        <a href="https://lamlable.com/admin" style="background:#0f2942;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold;">
          Vào Admin tiếp nhận chat ngay
        </a>
      </p>
    </div>
  `;
  for (const recipient of cfg.recipients) {
    await sendTransactionalEmail(db, env, { to: recipient, subject, html, preview }).catch(() => null);
  }
  return { skipped: false };
}

export async function sendOrderNotificationEmails(db, env, order, items, fileCount = 0) {
  const cfg = await getNotificationConfig(db, env);
  if (!cfg.enabled || cfg.recipients.length === 0) {
    return { skipped: true, reason: "Email notification disabled or no recipients configured" };
  }

  const subject = `[Lamlable] ${order.order_type === "consultation" ? "Tư vấn mới" : "Đơn hàng mới"} ${order.order_code} - ${order.customer_name}`;
  const html = buildOrderEmailHtml(order, items, fileCount);
  const preview = `${order.customer_name} (${order.customer_phone}) - ${order.requirement_note || "Không có ghi chú"}`.slice(0, 200);

  const results = [];
  for (const recipient of cfg.recipients) {
    const logId = crypto.randomUUID();
    if (!cfg.resendApiKey) {
      await db
        .prepare(
          `INSERT INTO email_logs (id, order_id, recipient, subject, body_preview, provider, status, error_message)
           VALUES (?, ?, ?, ?, ?, ?, 'FAILED', ?)`,
        )
        .bind(logId, order.id, recipient, subject, preview, cfg.provider, "Chưa cấu hình Resend API Key")
        .run();
      results.push({ logId, recipient, status: "FAILED" });
      continue;
    }

    try {
      await dispatchResendEmail({
        apiKey: cfg.resendApiKey,
        from: cfg.fromEmail,
        to: recipient,
        subject,
        html,
      });
      await db
        .prepare(
          `INSERT INTO email_logs (id, order_id, recipient, subject, body_preview, provider, status, sent_at)
           VALUES (?, ?, ?, ?, ?, ?, 'SENT', ?)`,
        )
        .bind(logId, order.id, recipient, subject, preview, cfg.provider, nowIso())
        .run();
      results.push({ logId, recipient, status: "SENT" });
    } catch (err) {
      await db
        .prepare(
          `INSERT INTO email_logs (id, order_id, recipient, subject, body_preview, provider, status, error_message)
           VALUES (?, ?, ?, ?, ?, ?, 'FAILED', ?)`,
        )
        .bind(logId, order.id, recipient, subject, preview, cfg.provider, err?.message || "Send failed")
        .run();
      results.push({ logId, recipient, status: "FAILED", error: err?.message });
    }
  }
  return { skipped: false, results };
}

export async function retryEmailLog(db, env, logId) {
  const log = await db.prepare("SELECT * FROM email_logs WHERE id = ? LIMIT 1").bind(logId).first();
  if (!log) throw new Error("Không tìm thấy log email");

  const cfg = await getNotificationConfig(db, env);
  if (!cfg.resendApiKey) {
    await db
      .prepare("UPDATE email_logs SET retry_count = retry_count + 1, error_message = ? WHERE id = ?")
      .bind("Chưa cấu hình Resend API Key", logId)
      .run();
    return { status: "FAILED", error: "Chưa cấu hình Resend API Key" };
  }

  let html = `<p>${log.body_preview || log.subject}</p>`;
  if (log.order_id) {
    const order = await db.prepare("SELECT * FROM orders WHERE id = ? LIMIT 1").bind(log.order_id).first();
    if (order) {
      const { results: items } = await db
        .prepare("SELECT * FROM order_items WHERE order_id = ?")
        .bind(order.id)
        .all();
      const fileCountRow = await db
        .prepare("SELECT COUNT(*) AS cnt FROM order_files WHERE order_id = ?")
        .bind(order.id)
        .first();
      html = buildOrderEmailHtml(order, items || [], fileCountRow?.cnt || 0);
    }
  }

  try {
    await dispatchResendEmail({
      apiKey: cfg.resendApiKey,
      from: cfg.fromEmail,
      to: log.recipient,
      subject: log.subject,
      html,
    });
    await db
      .prepare(
        "UPDATE email_logs SET status = 'SENT', error_message = NULL, retry_count = retry_count + 1, sent_at = ? WHERE id = ?",
      )
      .bind(nowIso(), logId)
      .run();
    return { status: "SENT" };
  } catch (err) {
    await db
      .prepare(
        "UPDATE email_logs SET status = 'FAILED', error_message = ?, retry_count = retry_count + 1 WHERE id = ?",
      )
      .bind(err?.message || "Retry failed", logId)
      .run();
    return { status: "FAILED", error: err?.message };
  }
}
