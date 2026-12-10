const CACHE = "muj-zivot-v4";
const BASE = "/moje-finance";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const stale = keys.filter((key) => key !== CACHE);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();
      if (!stale.length) return;
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      await Promise.all(
        windows.map(async (client) => {
          if (!client.url.includes(BASE)) return;
          if (typeof client.navigate === "function") {
            try {
              await client.navigate(client.url);
            } catch {
              client.postMessage({ type: "RELOAD" });
            }
          } else {
            client.postMessage({ type: "RELOAD" });
          }
        }),
      );
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(`${BASE}/`) && url.pathname !== BASE) return;

  const navigation = request.mode === "navigate" || request.destination === "document";
  const workerScript = url.pathname.endsWith("/sw.js");
  event.respondWith(networkFirst(request, navigation || workerScript));
});

async function networkFirst(request, bypassCache) {
  const cache = await caches.open(CACHE);
  try {
    const response = bypassCache
      ? await fetch(request.url, { cache: "no-store", credentials: "same-origin", redirect: "follow" })
      : await fetch(request);
    if (response && response.ok && response.type === "basic") {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      const home = await caches.match(`${BASE}/`);
      if (home) return home;
    }
    return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
