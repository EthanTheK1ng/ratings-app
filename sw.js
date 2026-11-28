/* Keeps cover pictures on the device. Book covers come from a slow archive
   server, so once a picture has loaded it is saved here and shown instantly
   from then on, even offline. Only pictures are saved: the app itself always
   loads fresh, so updates show up right away. */
const CACHE = "ratings-covers-v1";
const MAX_PICTURES = 600;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET" || request.destination !== "image") return;
    if (new URL(request.url).origin === self.location.origin) return;
    event.respondWith(picture(request));
});

async function picture(request) {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request.url);
    if (saved) return saved;
    let response;
    try {
        // Readable copy when the server allows it (Open Library and Wikipedia do).
        response = await fetch(request.url, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" });
    } catch {
        response = await fetch(request);
    }
    if (response.ok || response.type === "opaque") {
        cache.put(request.url, response.clone()).then(() => trim(cache)).catch(() => {});
    }
    return response;
}

async function trim(cache) {
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_PICTURES))) await cache.delete(key);
}
