/* AGENTiX CRM service worker.
 * - Never caches or intercepts /api/* (all CRM data stays live and per-user).
 * - Hashed build assets are cache-first; page navigations are network-first with an offline fallback.
 */
const VERSION = "v3";
const STATIC_CACHE = `agentix-static-${VERSION}`;
const SHELL = ["/offline.html", "/icon-192.png", "/icon-512.png", "/favicon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("agentix-") && k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Page loads: always try the network, fall back to the offline page
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
    return;
  }

  // Fingerprinted build assets never change, so serve them from cache first
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Icons and other small static files: cache, refresh in the background
  if (SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then((hit) => {
        const refresh = fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => hit);
        return hit || refresh;
      }),
    );
  }
});

// ---- Anant's alarm (push) ----
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { /* plain text push */ }
  event.waitUntil(
    self.registration.showNotification(d.title || "Anant Sanadhya", {
      body: d.body || "Open the CRM and update your work.",
      icon: "/anant.png",
      badge: "/icon-192.png",
      tag: d.tag || "anant-alarm",
      renotify: true,
      requireInteraction: true,
      vibrate: [600, 200, 600, 200, 600, 200, 600, 200, 600, 200, 600],
      actions: [{ action: "snooze5", title: "Snooze 5 min" }, { action: "snooze10", title: "Snooze 10 min" }],
      data: { url: d.url || "/?alarm=open" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  const action = event.action;
  event.notification.close();
  if (action === "snooze5" || action === "snooze10") {
    event.waitUntil(
      fetch("/api/alarm/snooze", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ minutes: action === "snooze5" ? 5 : 10 }) }).catch(() => {}),
    );
    return;
  }
  const url = (event.notification.data && event.notification.data.url) || "/?alarm=open";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ("navigate" in c) { c.focus(); return c.navigate(url); } }
      return self.clients.openWindow(url);
    }),
  );
});
