// Scope is /schemes.html. Cache only the public guide and its assets, never credentials, calls or query strings.
const key = "trunk-schemes-v5";
const files = [
  "/schemes.html",
  "/schemes.css",
  "/schemes.json",
  "/schemes.js",
  "/theme.js",
  "/type.css",
  "/site.css",
  "/illustrations/mark.svg",
  "/fonts/anek-latin.woff2",
  "/fonts/anek-rupee.woff2",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      await cache.addAll(files.map((file) => new Request(file, { credentials: "omit", cache: "reload" })));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const old of await caches.keys())
        if (old.startsWith("trunk-schemes-") && old !== key) await caches.delete(old);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !files.includes(url.pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(key);
      try {
        const response = await fetch(url.pathname, { credentials: "omit" });
        if (response.ok) {
          await cache.put(url.pathname, response.clone()).catch(() => {});
          return response;
        }
        return (await cache.match(url.pathname)) || response;
      } catch {
        return (await cache.match(url.pathname)) || Response.error();
      }
    })(),
  );
});
