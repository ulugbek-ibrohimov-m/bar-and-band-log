const VERSION = "bb-v9"; /* raise this number every time you upload changed files */
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "data.js",
  "app.js",
  "manifest.json",
  "pwa.js",
  "spotify.js",
  "icons/192.png",
  "icons/512.png",
  "icons/maskable.png"
];

self.oninstall = e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" }))))
);

self.onactivate = e => e.waitUntil(
  caches.keys().then(k => Promise.all(
    k.filter(n => n.startsWith("bb-") && n !== VERSION && n !== "bb-fonts").map(n => caches.delete(n))
  ))
);

self.onmessage = e => {
  if (e.data === "skip") self.skipWaiting();
};

self.onfetch = e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin === location.origin) {
    e.respondWith(
      caches.open(VERSION).then(async c => (await c.match(e.request.mode === "navigate" ? "index.html" : e.request)) || fetch(e.request))
    );
    return;
  }
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(
      caches.open("bb-fonts").then(async c => (await c.match(e.request)) || fetch(e.request).then(r => {
        c.put(e.request, r.clone());
        return r;
      }))
    );
  }
  /* everything else, including Spotify, goes to the network and is never cached */
};
