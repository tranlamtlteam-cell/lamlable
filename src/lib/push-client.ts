/**
 * Web Push client-side helpers. Used by the order-monitor pages so a shop
 * owner can opt-in to receive push notifications when their store gets a
 * new order — even if the tab is closed.
 */
import { api } from "@/lib/api";

// Public key — safe to expose in client. Matches VAPID_PRIVATE_KEY secret.
export const VAPID_PUBLIC_KEY =
  "BGeeDN7TQ34-QIno0WUhzjoYFLRL_RVAoyJWc_lai3O54xW8fj_VU0etA0LSz7kUwMBdr1b4mT6QbnG8TbOI9iA";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function arrayBufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function subscribeToPush(opts: {
  storeId: string | null;
  mode: "food" | "retail" | "admin";
  deviceLabel?: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!isPushSupported()) return { ok: false, reason: "Trình duyệt không hỗ trợ thông báo đẩy." };

  // Service worker only registers in production (not in iframe/preview).
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    return {
      ok: false,
      reason: "Cần cài đặt ứng dụng (PWA) trên domain production trước khi bật thông báo.",
    };
  }

  const perm = await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, reason: "Bạn chưa cho phép gửi thông báo." };

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const key = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      // Cast: TS lib types are too strict about ArrayBuffer vs ArrayBufferLike
      applicationServerKey: key.buffer as ArrayBuffer,
    });
  }

  const json = sub.toJSON();
  const endpoint = sub.endpoint;
  const p256dh = json.keys?.p256dh ?? arrayBufferToBase64(sub.getKey("p256dh"));
  const auth = json.keys?.auth ?? arrayBufferToBase64(sub.getKey("auth"));

  const { data: { user } } = await api.auth.getUser();
  if (!user) return { ok: false, reason: "Vui lòng đăng nhập tài khoản quản trị để bật thông báo." };

  // Upsert by endpoint
  const { error } = await api.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint,
      p256dh_key: p256dh,
      auth_key: auth,
      store_id: opts.storeId,
      mode: opts.mode,
      device_label: opts.deviceLabel || navigator.userAgent.slice(0, 80),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}

export async function unsubscribeFromPush(): Promise<void> {
  if (!isPushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    await api.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
}

export async function getCurrentPushEndpoint(): Promise<string | null> {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return null;
  const sub = await reg.pushManager.getSubscription();
  return sub?.endpoint ?? null;
}
