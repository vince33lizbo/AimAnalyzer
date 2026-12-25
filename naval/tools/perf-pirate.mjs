// Coût d'une image en mêlée pirate, sans carte graphique : node tools/perf-pirate.mjs [dossier]      (N=48 navires, T=secondes jouées, Q=moyen, IMG=1 : vraie image, URL_=…)
// Même principe que tools/perf.mjs : les ordres de dessin sont comptés sans être exécutés, au format d'un iPhone 16 Pro à l'horizontale.
import { createRequire } from 'module'; import { mkdirSync, writeFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright'), out = process.argv[2] ?? '/tmp/perf-pirate', E = process.env, IMG = !!E.IMG; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 874, height: 402 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }); pg.on('pageerror', e => console.log('ERR', e.message)); pg.on('console', m => m.type() === 'error' && console.log('ERR', m.text().slice(0, 900)));
await pg.addInitScript(img => {
  window.__off = !img; for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'generateMipmap', 'blitFramebuffer']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { if (!window.__off) f.apply(this, a); }; }
  let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (const n of ['game', 'pirate']) { let g; Object.defineProperty(window, n, { get: () => g, set: v => { g = v; v.__frame = v.frame; v.frame = () => {}; } }); }
}, IMG);
await pg.goto((E.URL_ || 'http://localhost:5173/') + `?q=${E.Q || 'moyen'}&res=${E.RES || 1}`); await pg.waitForFunction(() => window.game?.view && window.pirate, null, { timeout: 50000 });
const r = await pg.evaluate(async ({ N, T, n, img, dist, zoom }) => {
  const g = window.game, p = window.pirate, { AI } = await import('/src/pirate/sim.ts'), F = await import('/src/pirate/fleet.ts');
  await p.start({ ship: F.CORSAIRS[0].id, fight: 'guerre', diff: 1, hour: 10, weather: 'nuageux', isles: true, seed: 4 }, () => {}); const w = p.w; if (p.war) p.war.reserve = [[], []]; p.war.step = () => 0;
  const S = [F.SMALL ?? F.CORSAIRS.filter(s => s.tier < 3), F.SMALL ?? F.ROYALS.filter(s => s.tier < 3)]; for (let i = 0; w.ships.length < N; i++) { const side = i % 2, k = i >> 1, L = S[side], sp = L[k % L.length], s = w.add(sp.id, side, sp.name, ((k % 12) - 5.5) * 62, (side ? -1 : 1) * (300 + 70 * Math.floor(k / 12)), side ? Math.PI : 0); s.u = 5; s.ai = new AI(2, w.rng); }
  while (w.time < T) { p.env.step(1 / 30); w.advance(1 / 30); w.notes.length = 0; if (w.events.length > 200) { p.view.events(w.events); w.events.length = 0; } }
  const e = g.engine, info = e.r.info.render, t = {}, D = {}; let cur = {}, cnt = {}; const add = (o, k, x) => (o[k] ??= []).push(x), wrap = (o, k, l) => { const f = o[k]; o[k] = function (...a) { const t0 = performance.now(), r = f.apply(this, a); cur[l] = (cur[l] ?? 0) + performance.now() - t0; return r; }; };
  wrap(w, 'advance', 'combat'); wrap(p.view, 'update', 'navires'); wrap(p.view, 'events', 'événements'); wrap(p.view, 'wakes', 'sillages'); wrap(g.view, 'update', 'scène'); wrap(e, 'render', 'dessin'); wrap(p.hud, 'update', 'affichage');
  const count = (o, m, name) => { const f = o[m]; o[m] = function (...a) { const c = info.calls, q = info.triangles; f.apply(this, a); const x = (cnt[name(a)] ??= [0, 0]); x[0] += info.calls - c; x[1] += info.triangles - q; }; }; count(e.r, 'render', ([s, c]) => (s !== e.scene ? 'passes' : c === e.cam ? 'vue' : 'reflet')); count(e.r.shadowMap, 'render', () => 'ombres');
  let now = performance.now(); p.last = now; const frame = () => { cur = {}; cnt = {}; p.__frame.call(p, (now += 17)); }; p.yaw = Math.atan2(-p.p.pos.x, p.p.pos.z) + 0.2; if (zoom) p.zoom = true;
  if (img) { for (const [o, k] of [[e.fft, 'update'], [e.wakes, 'render']]) { const f = o[k]; o[k] = function (...a) { window.__off = false; f.apply(this, a); window.__off = was; }; } let was = true; window.__off = true; for (let i = 0; i < 40; i++) frame(); was = window.__off = false; e.sky.rebuildNow(w.time); e.expose(0, true); frame(); frame(); return { png: e.canvas.toDataURL('image/png').slice(22) }; }
  for (let i = 0; i < 20; i++) frame(); for (let i = 0; i < n; i++) { const t0 = performance.now(); frame(); cur.image = performance.now() - t0; for (const k in cur) add(t, k, cur[k]); for (const k in cnt) add(D, k, cnt[k]); add(D, 'total', [info.calls, info.triangles]); }
  const at = (a, f) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * f)], o = { ms: {}, dessin: {} }; for (const k in t) o.ms[k] = +at(t[k], 0.5).toFixed(2); o.ms['image, 5 % les plus lentes'] = +at(t.image, 0.95).toFixed(1); for (const k in D) o.dessin[k] = [at(D[k].map(q => q[0]), 0.5), Math.round(at(D[k].map(q => q[1]), 0.5) / 1000) + 'k'];
  return { ...o, navires: w.ships.length, boulets: w.balls.length, particules: g.view.fx.parts.count, dessinées: g.view.fx.parts.drawn };
}, { N: +(E.N || 48), T: +(E.T || 45), n: +(E.F || 150), img: IMG, zoom: !!E.ZOOM });
if (IMG) writeFileSync(`${out}/melee.png`, Buffer.from(r.png, 'base64')); else { writeFileSync(`${out}/mesures.json`, JSON.stringify(r, null, 1)); console.log(JSON.stringify(r)); } await b.close();
