// Offline support: caches the whole app (including every fact) on first visit.
const VERSION = "a757e2ab";
const CACHE = `wild-facts-${VERSION}`;
const FILES = [
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "learn.js",
  "manifest.webmanifest",
  "data/facts.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  // cache: "reload" skips the browser's HTTP cache so a new version never stores stale files.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// App files: always ask the server for the newest copy (a quick "not modified" check when
// nothing changed), falling back to the cache when offline. Photos: cache first, since they
// rarely change and this keeps scrolling fast and offline-friendly.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const save = (res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  };
  if (new URL(req.url).pathname.includes("/images/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(save)));
    return;
  }
  e.respondWith(
    fetch(req.url, { cache: "no-cache" })
      .then(save)
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))),
  );
});
