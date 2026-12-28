// Service Worker: guarda os ficheiros da aplicação para funcionar sem Internet.
// NÃO guarda nem toca nos dados (esses estão no IndexedDB).
// Ao publicar uma versão nova, mude VERSAO: o telemóvel mostra «Há uma versão nova» e atualiza quando o utilizador tocar em Atualizar.
const VERSAO = 'rv-1.3.1';
const FICHEIROS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/ui.js', 'js/store.js', 'js/db.js', 'js/backup.js', 'js/util.js', 'js/talao.js', 'js/rascunho.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(FICHEIROS.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSAO && k.startsWith('rv-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSAO);
    if (r.mode === 'navigate') { const m = await c.match('index.html'); if (m) return m; }
    const m = await c.match(r, { ignoreSearch: true });
    if (m) return m;
    try { return await fetch(r); }
    catch (err) { return (r.mode === 'navigate' && await c.match('index.html')) || Response.error(); }
  })());
});
