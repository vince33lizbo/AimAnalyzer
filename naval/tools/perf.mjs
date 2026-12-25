// Mesure du coût d'une image, sans carte graphique : node tools/perf.mjs [dossier] [scène…]      (Q=haut RES=1 N=150 URL_=… TEL=1 : écran d'iPhone 16 Pro à l'horizontale)
// Compte les appels de dessin et les triangles par étape, et le temps de calcul du processeur (médiane). Les ordres de dessin sont comptés sans être
// exécutés : le temps mesuré est celui du jeu seul. IMG=1 enregistre plutôt une vraie image par scène. Pas fixe et tirages figés : deux versions se comparent.
import { createRequire } from 'module'; import { mkdirSync, writeFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright'), [, , out = '/tmp/perf', ...only] = process.argv, IMG = !!process.env.IMG; mkdirSync(out, { recursive: true });
const armada = { mode: 'guerre', force: 'armada' };
const SCENES = {
  seul: { c: { mode: 'bataille', enemies: ['fregate'] }, t: 5 },
  flotte: { c: { mode: 'guerre', force: 'flotte' }, t: 150 },
  armada: { c: armada, t: 150 },
  tactique: { c: armada, t: 150, cam: 'tactique' },
  viseur: { c: armada, t: 150, cam: 'viseur' },
  portavions: { c: { ...armada, ship: 'porteavions' }, t: 150 },
  vol: { c: armada, t: 120, vol: 'poursuite' },
  cabine: { c: armada, t: 120, vol: 'cockpit' },
};
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), res = {};
for (const [name, S] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  const pg = await b.newPage(process.env.TEL ? { viewport: { width: 874, height: 402 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } }); pg.on('pageerror', e => console.log('ERR', e.message)); pg.on('console', m => m.type() === 'error' && console.log('ERR', m.text().slice(0, 600)));
  await pg.addInitScript(img => {
    window.__off = !img; for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'generateMipmap', 'blitFramebuffer']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { if (!window.__off) f.apply(this, a); }; }
    let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    // La boucle du jeu est coupée dès le départ : les images sont demandées une à une.
    let g; Object.defineProperty(window, 'game', { get: () => g, set: v => { g = v; g.frame = () => {}; } });
  }, IMG);
  await pg.goto((process.env.URL_ || 'http://localhost:5173/') + `?q=${process.env.Q || 'haut'}&res=${process.env.RES || 1}`);
  await pg.waitForFunction(() => window.game?.view, null, { timeout: 50000 });
  await pg.evaluate(c => { window.play0({ map: 'archipel', hour: 10, weather: 'nuageux', dynamic: false, seed: 4, diff: 1, ship: 'destroyer', allies: [], enemies: [], ...c }); }, S.c);
  await pg.waitForFunction(() => window.game.session && document.querySelector('#load').hidden, null, { timeout: 50000 });
  const r = await pg.evaluate(({ t, cam, vol, N, img }) => {
    const g = window.game, P = Object.getPrototypeOf(g), S = g.session, w = S.w, e = g.engine, v = g.view, info = e.r.info.render; window.__off = true;
    while (w.time < t && !S.result) { S.step(1 / 30); if (w.events.length > 300) { v.events(w.events); w.events.length = 0; } }
    if (cam) g.cam.set(cam, S.player);
    if (vol) { // un chasseur catapulté, laissé 25 s à cap constant : il survole la mêlée à moyenne altitude
      const o = g.pilot.offers().find(o => o.type === 'chasseur'); if (!o || !g.pilot.fly(o)) return { erreur: 'aucun chasseur' }; g.pilot.cam.set(vol); const a = g.pilot.a, t1 = w.time + 25; a.ctl.assist = true;
      while (w.time < t1 && g.pilot.a) { a.hp = 100; g.pilot.input(1 / 30); a.ctl.y = a.pos.y < 420 && w.time > t1 - 18 ? 0.25 : 0; S.step(1 / 30); if (w.events.length > 300) { v.events(w.events); w.events.length = 0; } } }
    const T = {}, D = {}, add = (o, k, x) => (o[k] ??= []).push(x); let cur = {}, cnt = {};
    const wrap = (o, k, n) => { const f = o[k]; if (f) o[k] = function (...a) { const t0 = performance.now(), r = f.apply(this, a); cur[n] = (cur[n] ?? 0) + performance.now() - t0; return r; }; };
    wrap(S, 'step', 'combat'); wrap(v, 'update', 'scène'); wrap(v.fx, 'update', 'dont particules'); wrap(e, 'render', 'dessin'); wrap(g, 'onFrame', 'affichage');
    const count = (o, m, name) => { const f = o[m]; o[m] = function (...a) { const c = info.calls, t = info.triangles; f.apply(this, a); const q = (cnt[name(a)] ??= [0, 0]); q[0] += info.calls - c; q[1] += info.triangles - t; }; };
    count(e.r, 'render', ([s, c]) => (s !== e.scene ? 'passes' : c === e.cam ? 'vue' : 'reflet')); count(e.r.shadowMap, 'render', () => 'ombres');
    let now = performance.now(); g.last = now; const frame = () => { cur = {}; cnt = {}; P.frame.call(g, (now += 33)); };
    if (img) for (const [o, k] of [[e.fft, 'update'], [e.wakes, 'render']]) { const f = o[k]; o[k] = function (...a) { const was = window.__off; window.__off = false; f.apply(this, a); window.__off = was; }; } // la mer garde la mémoire de son écume : elle doit vivre à chaque image
    for (let i = 0; i < 30; i++) frame();
    if (img) { window.__off = false; e.sky.rebuildNow(w.time); frame(); frame(); return { png: e.canvas.toDataURL('image/png').slice(22) }; }
    for (let i = 0; i < N; i++) { const t0 = performance.now(); frame(); cur.image = performance.now() - t0; for (const k in cur) add(T, k, cur[k]); for (const k in cnt) add(D, k, cnt[k]); add(D, 'total', [info.calls, info.triangles]); }
    const at = (a, f) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * f)], o = { ms: {}, dessin: {} };
    for (const k in T) o.ms[k] = +at(T[k], 0.5).toFixed(2); o.ms['image, 5 % les plus lentes'] = +at(T.image, 0.95).toFixed(1);
    for (const k in D) o.dessin[k] = [at(D[k].map(q => q[0]), 0.5), Math.round(at(D[k].map(q => q[1]), 0.5) / 1000) + 'k'];
    const px = [e.inW, e.inH, e.canvas.width, e.canvas.height].join(' '); return { ...o, définition: px, programmes: e.r.info.programs.length, vol: g.pilot.a ? Math.round(g.pilot.a.pos.y) + ' m' : '', navires: w.ships.length, particules: v.fx.parts.count, dessinées: v.fx.parts.drawn };
  }, { t: S.t, cam: S.cam, vol: S.vol, N: +(process.env.N || 150), img: IMG });
  if (IMG) { writeFileSync(`${out}/${name}.png`, Buffer.from(r.png, 'base64')); console.log('image', name); } else { res[name] = r; console.log(name, JSON.stringify(r)); }
  await pg.close();
}
if (!IMG) writeFileSync(`${out}/mesures.json`, JSON.stringify(res, null, 1)); await b.close();
