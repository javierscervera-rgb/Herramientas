/* Service worker de Artículos: permite abrir y leer sin conexión.
   Si cambias algo dentro de lib/, sube la versión. */
const VERSION = 'articulos-v1';
const BASICO = ['./', './app.js', './extraer.js', './manifest.webmanifest', './icono-192.png', './icono-180.png', '../tema.css', '../tema.js',
  './lib/pdf/pdf.min.mjs', './lib/pdf/pdf.worker.min.mjs', './lib/mammoth.browser.min.js'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await Promise.all(BASICO.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('articulos-') && k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || req.headers.has('range')) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    if (url.pathname.includes('/articulos/lib/')) {            // piezas grandes: lo guardado primero
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.status === 200) c.put(req, r.clone()); return r;
    }
    try {                                                      // lo demás: red primero
      const r = await fetch(req); if (r.status === 200) c.put(req, r.clone()); return r;
    } catch (err) { const hit = await c.match(req, { ignoreSearch: true }); if (hit) return hit; throw err; }
  })());
});
