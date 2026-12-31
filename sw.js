// Offline use: try the network first, fall back to the last saved copy.
const CACHE = "tacho-pay-files";
const FILES = ["./", "index.html", "theme.css", "style.css", "reader.js", "pay.js", "history.js", "project.js", "calendar.js", "extras.js", "report.js", "photos.js", "notices.js", "defaults.json"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => Promise.all(FILES.map(f => fetch(f, {cache: "reload"}).then(r => r.ok && cache.put(f, r)))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.delete("shared").then(() => self.clients.claim()));   // "shared" was the old share test
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  // Files the page has made for saving. They only ever exist on this phone.
  if (url.pathname.includes("/download/")) {
    event.respondWith(caches.open("tacho-pay-download").then(c => c.match(url.origin + url.pathname))
      .then(r => r || new Response("That file has gone. Go back and tap the button again.", {status: 404})));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE), key = url.origin + url.pathname;
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch (err) {
      const copy = await cache.match(key);
      if (copy) return copy;
      throw err;
    }
  })());
});
