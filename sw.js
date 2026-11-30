const CACHE_STATIC_NAME = "static-geo-modular-v1";
const STATIC_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./geo-helper.js",
  "./app.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  console.log("Service Worker instalado");
  event.waitUntil(
    caches.open(CACHE_STATIC_NAME).then((cache) => cache.addAll(STATIC_FILES)),
  );
});

self.addEventListener("activate", (event) => {
  console.log("Service Worker activado");
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_STATIC_NAME) {
            console.log("Service Worker: Limpiando cache antigua");
            return caches.delete(cacheName);
          }
        }),
      ),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(cacheFirst(event.request));
});

const cacheFirst = (request) => {
  return caches.match(request).then((resCache) => {
    if (resCache) return resCache;

    return fetch(request)
      .then((resNetwork) => {
        const guardable =
          resNetwork && resNetwork.ok && resNetwork.type === "basic";
        if (!guardable) return resNetwork;

        const copia = resNetwork.clone();
        caches.open(CACHE_STATIC_NAME).then((cache) => cache.put(request, copia));
        return resNetwork;
      })
      .catch(() => {
        if (request.mode === "navigate") return caches.match("./index.html");
      });
  });
};
