// Offline app shell. Cache name changes whenever the shipped files change.
const CACHE_NAME = "minna-vocab-v7";
const CACHE_PREFIX = "minna-vocab-";
const SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./effects.js",
  "./celebrate.js",
  "./data/vocab.js",
  "./data/audio-map.js",
  "./vendor/wanakana.min.js",
  "./manifest.webmanifest",
  "./icons/favicon.svg",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
];

const INDEX_URL = new URL("./index.html", self.location).href;
const ROOT_URL = new URL("./", self.location).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const stale = keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();
      if (stale.length) {
        const clients = await self.clients.matchAll({ type: "window" });
        for (const client of clients) {
          try {
            client.navigate(client.url);
          } catch {}
        }
      }
    })(),
  );
});

async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE_NAME);
  try {
    // Bypass the HTTP cache so a fresh deploy never mixes old assets with new HTML.
    const response = await fetch(request, { cache: "no-store" });
    if (response && response.ok && response.type === "basic") {
      cache.put(cacheKey || request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(cacheKey || request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pronunciation clips are immutable and fetched on demand; cache them once played.
  if (url.pathname.includes("/audio/")) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok && response.type === "basic") {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      }).catch(() => new Response("Offline", { status: 503 })),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      networkFirst(request, INDEX_URL).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const fallback = (await cache.match(INDEX_URL)) || (await cache.match(ROOT_URL));
        return fallback || new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
      }),
    );
    return;
  }

  event.respondWith(networkFirst(request).catch(() => new Response("Offline", { status: 503 })));
});
