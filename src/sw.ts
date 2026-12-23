/// <reference lib="webworker" />
declare const revision: string, files: string[];
const worker = globalThis as unknown as ServiceWorkerGlobalScope;
const scopeUrl = worker.registration.scope;
const prefix = "jpos:" + scopeUrl + ":";
const cacheName = prefix + revision;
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
        Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== cacheName).map((key) => caches.delete(key))),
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
  if (urls.has(url.href))
    event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) ?? fetch(request)));
});
