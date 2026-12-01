// Service worker : l'application s'ouvre même sans connexion internet.
// Les DONNÉES ne passent jamais par ici : elles restent dans IndexedDB.
// Valeurs injectées par scripts/build.mjs --server (version et liste des pages).
const CACHE = "rhx-1.8.0";
const SHELL = [
  "./",
  "./index.html",
  "./supervision.html",
  "./tableau-de-bord.html",
  "./billetage.html",
  "./virtuels.html",
  "./vola-any-olona.html",
  "./fonds-a-deduire.html",
  "./transactions.html",
  "./tarifs.html",
  "./simulateur.html",
  "./messagerie.html",
  "./preuves.html",
  "./entraide.html",
  "./commissions.html",
  "./historique.html",
  "./erreurs.html",
  "./bilan.html",
  "./admin.html",
  "./profil.html",
  "./assets/rhx.js?v=1.8.0",
  "./assets/rhx.css?v=1.8.0",
  "./assets/favicon.svg",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./media/logos/rhservice-xchange-logo.svg",
  "./media/logos/MVola_brand_new_vert04.png",
  "./media/logos/Orange_Money-Logo.wine.svg",
  "./media/logos/Airtel-Money-Logo-PNG.png",
  "./media/billets/100AR.jfif",
  "./media/billets/200AR.jfif",
  "./media/billets/500AR.jfif",
  "./media/billets/1000AR.jfif",
  "./media/billets/2000AR.jfif",
  "./media/billets/5000AR.jfif",
  "./media/billets/10000AR.jfif",
  "./media/billets/20000AR.jfif"
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rhx-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  // API du serveur local (base partagée) : jamais en cache, toujours le réseau.
  if (new URL(event.request.url).pathname.startsWith('/api/')) return;
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Pages HTML : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html'))),
    );
    return;
  }

  // Fichiers de l'application (noms versionnés) : cache d'abord.
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
