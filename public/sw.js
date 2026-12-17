const CACHE_NAME = "real-chigi-cache-v8";
// Immagini viste in navigazione (loghi Enjore, ecc.): cache a parte, con un tetto.
const IMAGE_CACHE = "real-chigi-images-v1";
const IMAGE_CACHE_MAX = 150;
// Offline in campo: le pagine aperte con la rete si riaprono senza; le letture
// Supabase le salva l'app (service-status.ts) in DATA_CACHE, qui solo preservata.
const PAGES_CACHE = "real-chigi-pages-v1";
const PAGES_CACHE_MAX = 50;
const DATA_CACHE = "supabase-data-v1";
const OFFLINE_PAGE = "/offline";

const STATIC_ASSETS = [
  "/manifest.json",
  "/site.webmanifest",
  "/brand/icons/icon-192x192.png?v=2",
  "/brand/icons/icon-512x512.png?v=2",
  "/brand/icons/icon-maskable-512x512.png?v=3",
  "/apple-touch-icon.png?v=2",
  "/favicon.ico?v=2",
  "/brand/logos/logo-circolo-chigi.webp?v=2",
  "/brand/logos/logo-circolo-chigi-light.webp?v=2",
  "/brand/logos/logo-circolo-chigi-mark.webp?v=2",
  "/teams/chigi.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)),
      // Senza pagina offline il SW funziona lo stesso: non deve bloccare l'install.
      caches.open(PAGES_CACHE).then((cache) => cache.add(OFFLINE_PAGE)).catch(() => {}),
    ])
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => ![CACHE_NAME, IMAGE_CACHE, PAGES_CACHE, DATA_CACHE].includes(k))
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // Never cache auth, API, or Supabase requests
  if (
    url.pathname.startsWith("/auth") ||
    url.pathname.startsWith("/api") ||
    url.hostname.includes("supabase")
  ) {
    return;
  }

  // Cache-first for static assets (le voci precaricate hanno il ?v= nel path)
  const isPrecached = STATIC_ASSETS.includes(url.pathname + url.search);
  const isImage = /\.(png|jpg|jpeg|svg|ico|webp|woff2?)$/.test(url.pathname);
  // Altri domini (Supabase anche in locale su 127.0.0.1): passano diretti. Una
  // risposta 503 inventata qui sembrerebbe un disservizio, non la rete assente.
  if (url.origin !== self.location.origin && !isImage) return;
  if (isPrecached || isImage) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response.status === 200) {
            const clone = response.clone();
            const cacheName = isPrecached ? CACHE_NAME : IMAGE_CACHE;
            caches.open(cacheName).then(async (cache) => {
              await cache.put(event.request, clone);
              if (!isPrecached) await trimCache(cache, IMAGE_CACHE_MAX);
            });
          }
          return response;
        });
      })
    );
    return;
  }

  // Pagine: network-first; senza rete la copia salvata, altrimenti /offline.
  // La chiave è il solo path. Un redirect (es. al login) non si salva: offline
  // riaprirebbe la pagina sbagliata.
  if (event.request.mode === "navigate") {
    const pageKey = url.origin + url.pathname;
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.status === 200 && !response.redirected) {
            const clone = response.clone();
            caches.open(PAGES_CACHE).then(async (cache) => {
              await cache.put(pageKey, clone);
              await trimCache(cache, PAGES_CACHE_MAX);
            });
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(PAGES_CACHE);
          return (
            (await cache.match(pageKey)) ??
            (await cache.match(OFFLINE_PAGE)) ??
            new Response("Offline", { status: 503 })
          );
        })
    );
    return;
  }

  // Network-first for everything else (RSC, _next/static chunks)
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.status === 200 && url.pathname.startsWith("/_next/static/")) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached ?? new Response("Offline", { status: 503 })))
  );
});

// keys() restituisce le voci in ordine di inserimento: si tolgono le più vecchie.
async function trimCache(cache, max) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = { body: event.data?.text() ?? "" };
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || "Calcio Circolo Chigi", {
      body: payload.body || "Hai una nuova notifica.",
      icon: "/brand/icons/icon-192x192.png?v=2",
      badge: "/brand/icons/icon-192x192.png?v=2",
      tag: payload.tag || undefined,
      data: { url: payload.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || "/", self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const matchingClient = clients.find((client) => client.url === targetUrl);
      if (matchingClient) return matchingClient.focus();
      return self.clients.openWindow(targetUrl);
    }),
  );
});
