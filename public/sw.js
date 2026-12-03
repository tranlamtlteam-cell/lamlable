/* KIOT FOOD Service Worker — push notifications + minimal offline shell.
   Production-only. Registration is guarded against iframe contexts
   in src/lib/pwa-register.ts. */

const SW_VERSION = "shophome-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// --- Web Push ---
self.addEventListener("push", (event) => {
  let payload = { title: "🔔 Đơn hàng mới", body: "Bạn có đơn mới trên ShopHome", url: "/admin" };
  try {
    if (event.data) {
      const data = event.data.json();
      payload = { ...payload, ...data };
    }
  } catch (e) {
    if (event.data) payload.body = event.data.text();
  }

  const options = {
    body: payload.body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: payload.tag || "shophome-order",
    renotify: true,
    requireInteraction: true, // keep notification on screen until user taps
    vibrate: [300, 150, 300, 150, 300],
    data: { url: payload.url || "/admin" },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/admin";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    }),
  );
});
