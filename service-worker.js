const APP_VERSION = "1.0.33";
const CACHE_NAME = `aranceles-${APP_VERSION}`;

const ARCHIVOS_CACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest?v=1.0.18",

  "./assets/styles.css?v=1.0.25",
  "./assets/tour.css?v=1.0.19",
  "./assets/header-fix.css?v=1.0.18",

  "./assets/data.js?v=1.0.18",
  "./assets/app.js?v=1.0.29",
  "./assets/busqueda-analisis.js?v=1.0.18",
  "./assets/plantillas.js?v=1.0.0",
  "./assets/tour.js?v=1.0.21",
  "./assets/tema.js?v=1.0.18",
  "./assets/pwa.js?v=1.0.18",
  "./assets/visitantes.js?v=1.0.19",

  "./assets/logo-rionegro.jpg",
  "./assets/favicon.ico",

  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ARCHIVOS_CACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nombresCache) =>
        Promise.all(
          nombresCache
            .filter((nombre) => nombre !== CACHE_NAME)
            .map((nombre) => caches.delete(nombre))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((respuesta) => {
          const copia = respuesta.clone();

          caches.open(CACHE_NAME).then((cache) => {
            cache.put("./index.html", copia);
          });

          return respuesta;
        })
        .catch(() => caches.match("./index.html"))
    );

    return;
  }

  event.respondWith(
    caches.match(request).then((respuestaCache) => {
      if (respuestaCache) {
        return respuestaCache;
      }

      return fetch(request).then((respuestaRed) => {
        if (
          !respuestaRed ||
          respuestaRed.status !== 200 ||
          respuestaRed.type !== "basic"
        ) {
          return respuestaRed;
        }

        const copia = respuestaRed.clone();

        caches.open(CACHE_NAME).then((cache) => {
          cache.put(request, copia);
        });

        return respuestaRed;
      });
    })
  );
});
