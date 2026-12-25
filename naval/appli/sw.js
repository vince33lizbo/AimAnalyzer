// Appli hors ligne. VERSION et FILES (chemin → empreinte SHA-256) sont remplis par tools/appli.mjs.
// Une version n'est gardée que si tous ses fichiers sont arrivés entiers : jamais de mélange entre deux versions.
const VERSION = '__VERSION__', FILES = __FILES__, NAME = 'mer-de-fer-' + VERSION;
const hex = async r => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
/** Fichier déjà présent dans une version précédente et resté identique : inutile de le retélécharger. */
const kept = async (path, sum) => { const r = await caches.match(new URL(path, registration.scope).href); return r && (await hex(r.clone())) === sum ? r : null; };
const grab = async (cache, path, sum) => {
  let r = await kept(path, sum);
  if (!r) { r = await fetch(new URL(path, registration.scope).href, { cache: 'reload' }); if (!r.ok || (await hex(r.clone())) !== sum) throw new Error('Fichier incomplet : ' + path); }
  await cache.put(new URL(path, registration.scope).href, r);
};
addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(NAME);
  try { await Promise.all(Object.entries(FILES).map(([p, s]) => grab(c, p, s))); } catch (x) { await caches.delete(NAME); throw x; }
})()));
addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mer-de-fer-') && k !== NAME) await caches.delete(k);
  await clients.claim();
})()));
addEventListener('message', e => { if (e.data === 'installer') skipWaiting(); });
addEventListener('fetch', e => {
  const u = new URL(e.request.url), home = new URL(registration.scope).pathname;
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(home)) return;
  const path = u.pathname.slice(home.length) || 'index.html'; if (!(path in FILES)) return;
  e.respondWith((async () => (await (await caches.open(NAME)).match(new URL(path, registration.scope).href)) ?? fetch(e.request))());
});
