// Shows notifications while Glimmer is closed or in the background.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const { title, body, url, tag } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, {
    body, tag, renotify: true, data: { url }, icon: "/icon-192.png", badge: "/icon-badge.png",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only pages of Glimmer itself.
  const url = new URL(event.notification.data.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (!open) return self.clients.openWindow(url.href);
    open.postMessage({ type: "open", url: url.pathname + url.search });
    return open.focus();
  })());
});
