/// <reference lib="webworker" />
declare const revision: string, files: string[];
const worker = globalThis as unknown as ServiceWorkerGlobalScope;
const scopeUrl = worker.registration.scope;
const prefix = "jpos:" + scopeUrl + ":";
const cacheName = prefix + revision;
const indexHref = new URL("index.html", scopeUrl).href;
const urls = new Set(files.map((file) => new URL(file, scopeUrl).href));

worker.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll([...urls]))
      .then(() => worker.skipWaiting()),
  );
});

worker.addEventListener("message", (event) => {
  if ((event.data as { type?: string } | null)?.type === "SKIP_WAITING") {
    void worker.skipWaiting();
  }
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("jpos:") && key !== cacheName)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => worker.clients.claim()),
  );
});

worker.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.href.startsWith(scopeUrl)) {
    url.search = "";
    if (request.mode === "navigate" && url.href === scopeUrl) url.pathname += "index.html";
  }

  // Network-First with offline cache fallback for HTML navigations so PWAs never load stale hashed CSS/JS refs
  if (request.mode === "navigate" || url.href === indexHref) {
    event.respondWith(
      caches.open(cacheName).then(async (cache) => {
        try {
          const fresh = await fetch(request, { cache: "no-cache" });
          const ct = fresh.headers.get("content-type") || "";
          if (fresh.ok && (ct.includes("text/html") || fresh.type === "basic")) {
            await cache.put(indexHref, fresh.clone());
          }
          return fresh;
        } catch {
          return (await cache.match(indexHref)) ?? (await cache.match(request)) ?? Response.error();
        }
      }),
    );
    return;
  }

  // Cache-First for hashed static assets (/assets/*), icons, and WASM binaries
  if (urls.has(url.href)) {
    event.respondWith(
      caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) ?? fetch(request)),
    );
  }
});
