// Receives the shared file and keeps it on this phone. Nothing is sent anywhere.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || !url.pathname.endsWith("/share-target")) return;
  event.respondWith((async () => {
    const cache = await caches.open("shared");
    let info = { error: "The share arrived but contained no file." };
    try {
      const file = (await event.request.formData()).get("card");
      if (file && file.name !== undefined) {
        const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        info = {
          name: file.name, type: file.type || "(none)", size: file.size,
          start: [...head].map(b => b.toString(16).padStart(2, "0")).join(" "),
          when: new Date().toISOString()
        };
      }
    } catch (err) {
      info = { error: String(err) };
    }
    await cache.put("last", new Response(JSON.stringify(info)));
    return Response.redirect("./?shared=1", 303);
  })());
});
