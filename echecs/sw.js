// Service worker : permet l'installation et le lancement hors connexion
// (parties contre l'ordinateur et sur le même écran).
const CACHE = "echiquier-v2";
const CORE = [
  "./", "./index.html", "./manifest.webmanifest", "./css/app.css",
  "./js/app.js", "./js/config.js", "./js/ui.js", "./js/prefs.js", "./js/pieces.js", "./js/pieces-cburnett.js",
  "./js/sound.js", "./js/supa.js", "./js/game-ui.js", "./js/engine-worker.js", "./js/pwa.js",
  "./js/views/home.js", "./js/views/local.js", "./js/views/game.js", "./js/views/join.js", "./js/views/profile.js",
  "./js/views/leaderboard.js", "./js/views/settings.js", "./js/views/auth.js",
  "./icons/icon-192.png", "./icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Jamais de cache pour Supabase (données en direct)
  if (url.hostname.endsWith("supabase.co") || url.pathname.includes("/rest/v1") || url.pathname.includes("/auth/v1")) return;
  const cdn = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname);
  if (url.origin !== location.origin && !cdn) return;

  if (cdn) {
    // Bibliothèques versionnées : cache d'abord
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  // Fichiers du site : réseau d'abord (mises à jour immédiates), cache si hors ligne
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html"))));
});
