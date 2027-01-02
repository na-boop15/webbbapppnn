const version = "raum-shell-8";
const shell = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.png",
  "./ui.css",
  "./ui.js",
  "./read.js",
  "./series.js",
  "./covers.js",
  "./zip.js",
  "./mobile.js",
  "./Pretendard-Regular.woff",
  "./Pretendard-Bold.woff",
  "./OFL.txt",
  "./sleep.png",
  "./default.png",
  "./logo.png",
  "./introhead.png",
  "./flip.gif",
].map((n) => new URL(n, self.registration.scope).href);
self.oninstall = (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await cache.addAll(shell.map(url=>new Request(url,{cache:"reload"})));
      await self.skipWaiting();
    })(),
  );
self.onactivate = (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("raum-shell-") && k !== version)
          await caches.delete(k);
      await self.clients.claim();
    })(),
  );
self.onfetch = (e) => {
  if (e.request.method !== "GET" || !shell.includes(e.request.url)) return;
  e.respondWith(
    caches
      .open(version)
      .then((c) => c.match(e.request))
      .then((hit) => hit || fetch(e.request)),
  );
};
