// Minimal PWA service worker with strict caching rules:
// - NEVER caches /api/* (posts, PIN unlock, signed file redirects)
// - NEVER caches cross-origin requests (e.g. Supabase Storage)
// - NEVER caches non-GET requests
// - ONLY caches same-origin static assets (/_next/static/*, icons, manifest)

const CACHE_NAME = "mycloud-static-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Never intercept cross-origin requests (Supabase Storage, external link images, etc.)
  if (url.origin !== self.location.origin) return;

  // Never cache API responses (keeps feed fresh & locked posts off disk cache)
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first only for immutable Next.js static assets and PWA icons/manifest
  const isStatic =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/icon-192.png" ||
    url.pathname === "/icon-512.png" ||
    url.pathname === "/manifest.webmanifest";

  if (!isStatic) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    }),
  );
});
