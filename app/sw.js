const cacheName = "lifewealth-app-v3";
const files = [
  "./", "./index.html", "./story.html", "./styles.css", "./sandbox.css",
  "./main.mjs", "./finance.mjs", "./sandbox.mjs", "./sandbox-ui.mjs",
  "./journey.mjs", "./assets/wukang-road.webp", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png",
];
const urls = new Set(files.map((path) => new URL(path, self.registration.scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("lifewealth-app-") && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  url.search = "";
  if (request.method !== "GET" || !urls.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(url.href, response.clone());
      return response;
    } catch {
      return await cache.match(url.href) ?? Response.error();
    }
  })());
});
