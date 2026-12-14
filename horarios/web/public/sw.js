// Modo sin conexión: guarda la aplicación (no los datos) para que abra sin internet.
// Los horarios viven en IndexedDB; este archivo nunca toca pedidos a Google ni a otros sitios.
const CACHE = 'horarios-v1';
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.add(new Request('./', { cache: 'reload' }));
    try { const files = await (await fetch('./archivos.json', { cache: 'no-store' })).json(); await c.addAll(files.filter((f) => /^assets\/[\w.-]+$/.test(f))); } catch (err) { /* se guardan al usarse */ }
  }));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  let keep = null; try { keep = new Set((await (await fetch('./archivos.json', { cache: 'no-store' })).json()).map((f) => new URL(f, self.registration.scope).href)); } catch (err) { /* sin red: no se borra nada */ }
  const c = await caches.open(CACHE);
  if (keep) for (const r of await c.keys()) if (r.url.includes('/assets/') && !keep.has(r.url)) await c.delete(r);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then((res) => { if (res.ok && !url.search) caches.open(CACHE).then((c) => c.put('./', res.clone())); return res; }).catch(() => caches.match('./').then((m) => m || Response.error()))); return; }
  if (url.pathname.includes('/assets/')) e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); } return res; })));
});
