/* Keeps Pip's Learning Garden working offline, and up to date when online.
   - The app page itself: try the internet first (up to 4 seconds), so a new version shows straight away;
     use the saved copy when offline.
   - Everything else (fonts, icons): the saved copy, since those rarely change.
   The cache name changes with every update, so old copies are cleared out. */
const CACHE = "pip-garden-27692e1f65";
const FILES = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "fonts/fonts.css", "fonts/Andika-400-latin-ext.woff2", "fonts/Andika-400-latin.woff2", "fonts/Andika-700-latin-ext.woff2", "fonts/Andika-700-latin.woff2", "fonts/Baloo2-600-latin-ext.woff2", "fonts/Baloo2-600-latin.woff2", "fonts/Baloo2-800-latin-ext.woff2", "fonts/Baloo2-800-latin.woff2"];

self.addEventListener("install", e => {
  // cache: "reload" skips the browser's own short-term cache, so an update never saves the old files again
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  // Other apps on the same site (Goodnight Stories) have caches here too: only clear out Pip's own old ones
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("pip-garden-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || e.request.url.includes("/voice/")) return; // the page looks after the narrator's recordings itself
  if (e.request.mode === "navigate") {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await Promise.race([
          fetch(e.request, { cache: "no-cache" }),
          new Promise((_, no) => setTimeout(() => no(new Error("slow")), 4000))
        ]);
        if (fresh.ok) { cache.put("./", fresh.clone()); return fresh; }
      } catch (err) {}
      return (await cache.match("./")) || (await cache.match("index.html")) || fetch(e.request);
    })());
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
