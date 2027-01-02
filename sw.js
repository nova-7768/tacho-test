// Opens from the saved copy for a fast start. CHANGE THE VERSION BELOW WITH EVERY RELEASE, or phones keep the old one.
const CACHE = "tacho-pay-0.21.2";
const FILES = ["./", "index.html", "theme.css", "style.css", "changelog.js", "reader.js", "pay.js", "history.js", "project.js", "calendar.js", "extras.js", "report.js", "photos.js", "notices.js", "week.js", "months.js", "defaults.json"];

// A release is saved all at once: if any file fails, the old version stays in use.
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(FILES.map(f => new Request(f, {cache: "reload"}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(Promise.all(["shared", "tacho-pay-files"].map(k => caches.delete(k)))
    .then(() => caches.keys())
    .then(keys => Promise.all(keys.filter(k => /^tacho-pay-\d/.test(k) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Shared rates can change without a new release, so check them in the background.
async function refreshDefaults(cache, key, copy) {
  const fresh = await fetch(key, {cache: "no-store"});
  if (!fresh.ok) return;
  const changed = await fresh.clone().text() !== await copy.text();
  await cache.put(key, fresh);
  if (changed) for (const client of await self.clients.matchAll()) client.postMessage("update");
}

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  // Files the page has made for saving. They only ever exist on this phone.
  if (url.pathname.includes("/download/")) {
    event.respondWith(caches.open("tacho-pay-download").then(c => c.match(url.origin + url.pathname))
      .then(r => r || new Response("That file has gone. Go back and tap the button again.", {status: 404})));
    return;
  }
  const key = url.origin + url.pathname;
  const saved = caches.open(CACHE).then(async cache => ({cache, copy: await cache.match(key)}));
  event.respondWith(saved.then(({copy}) => copy ? copy.clone() : fetch(event.request)));
  if (url.pathname.endsWith("/defaults.json"))
    event.waitUntil(saved.then(({cache, copy}) => copy && refreshDefaults(cache, key, copy.clone())).catch(() => {}));
});
