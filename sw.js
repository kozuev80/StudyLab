const scope = self.registration.scope;
const core = "studylab-110-core:" + scope;
const assets = [
  "./",
  "./index.html",
  "./app.js",
  "./pwa.js",
  "./format.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
].map((p) => new URL(p, scope).href);
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(core);
      await cache.addAll(
        assets.map((url) => new Request(url, { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (
          name.startsWith("studylab-") &&
          name.endsWith("-core:" + scope) &&
          name !== core
        )
          await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const r = event.request;
  if (r.method !== "GET" || !r.url.startsWith(scope)) return;
  const url = r.mode === "navigate" ? scope + "index.html" : r.url;
  if (assets.includes(url))
    event.respondWith(
      caches.open(core).then(async (c) => (await c.match(url)) || fetch(r)),
    );
});
