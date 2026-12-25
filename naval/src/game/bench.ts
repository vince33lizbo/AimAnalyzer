// Mesure de fluidité : rejoue la même grande bataille à chaque qualité, sur la machine du joueur, et en déduit la meilleure qui reste fluide.
import * as THREE from 'three';
import type { Game } from './game';
import type { Quality } from '../render/engine';
import { type Config, Session } from './session';
export interface Row { q: Quality; /** images par seconde en moyenne */ fps: number; /** images par seconde pendant les 5 % d'images les plus lentes */ low: number; /** travail du processeur et de la carte graphique par image (ms) */ cpu: number; gpu: number; w: number; h: number; calls: number; tris: number }
export interface Report { rows: Row[]; best: Quality; smooth: boolean; card: string; /** temps de carte graphique en Moyenne quand on retire un élément (ms) : dit ce qui coûte */ parts?: [string, number][] }
export const ORDER: Quality[] = ['bas', 'moyen', 'haut', 'ultra'];
const SCENE: Config = { mode: 'guerre', force: 'flotte', map: 'archipel', hour: 10, weather: 'nuageux', dynamic: false, seed: 4, diff: 1, ship: 'destroyer', allies: [], enemies: [] };
/** Résume une série de durées d'image (ms) ; les coupures d'une page mise en arrière-plan sont ignorées. */
export function summary(d: number[]) { const s = d.filter(x => x > 0 && x < 2500).sort((a, b) => a - b); if (!s.length) return { fps: 0, low: 0 }; const n = Math.max(1, Math.ceil(s.length * 0.05)), slow = s.slice(-n).reduce((a, b) => a + b, 0) / n; return { fps: 1000 / (s.reduce((a, b) => a + b, 0) / s.length), low: 1000 / slow }; }
/** La meilleure qualité fluide : cadence tenue, moments lents acceptables, et un peu de marge pour les explosions proches. */
export function choose(rows: Row[]): { best: Quality; smooth: boolean } {
  const ok = rows.filter(r => r.fps >= 55 && r.low >= 38 && Math.max(r.cpu, r.gpu) <= 15), fair = rows.filter(r => r.fps >= 40 && r.low >= 25); const top = (L: Row[]) => L.reduce((a, b) => (ORDER.indexOf(b.q) > ORDER.indexOf(a.q) ? b : a)).q;
  return ok.length ? { best: top(ok), smooth: true } : fair.length ? { best: top(fair), smooth: false } : { best: 'bas', smooth: false };
}
const nap = () => new Promise<void>(r => setTimeout(r)), tick = () => new Promise<number>(r => requestAnimationFrame(r));
/** `on` : avancement de 0 à 1 et qualité en cours ; `stop` : vrai pour abandonner (rend null). La partie en cours est remise en place dans tous les cas. */
export async function measure(g: Game, on: (p: number, q: Quality | null) => void, stop: () => boolean): Promise<Report | null> {
  const back = g.lend(); try {
    on(0, null); await tick(); const S = new Session(structuredClone(SCENE), structuredClone(g.profile)), w = S.w; w.autopilot = true; let t0 = performance.now();
    while (w.time < 75) { S.step(1 / 15); w.events.length = w.logs.length = 0; if (performance.now() - t0 > 30) { on((w.time / 75) * 0.2, null); await nap(); t0 = performance.now(); if (stop()) return null; } }
    const rows: Row[] = [], parts: [string, number][] = []; let card = '';
    for (const [i, q] of ORDER.entries()) {
      on(0.2 + i * 0.2, q); await tick(); back.show(q, S); const e = g.engine, v = g.view, P = S.player, cam = e.cam, look = new THREE.Vector3(); await e.prepare(v.samples()); const gl = e.r.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); card = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      const draw = (dt: number, hide: THREE.Object3D[] = []) => { S.step(dt); v.events(w.events); w.events.length = 0; const yaw = P.heading + 2.4 + w.time * 0.03, d = P.spec.L * 1.15;
        cam.position.set(P.pos.x + Math.sin(yaw) * d, P.spec.D + 22, P.pos.z - Math.cos(yaw) * d); cam.lookAt(look.set(P.pos.x, P.spec.D + 4, P.pos.z)); cam.fov = 50; cam.near = 1; e.shadowAt.copy(P.pos); e.shadowR = P.spec.L * 0.72; v.update(dt, P.pos); const was = hide.map(o => o.visible); hide.forEach(o => (o.visible = false)); e.render(w.time, dt, v.wakeCenter, 900); hide.forEach((o, i) => (o.visible = was[i])); };
      const gaps: number[] = []; let last = await tick(), cpu = 0, n = 0, el = 0, warm = 0;
      while (el < 4200) { // les premières images préparent la carte graphique : elles ne comptent pas
        const now = await tick(), gap = now - last; last = now; if (stop()) return null; const dt = Math.min(0.05, Math.max(0.001, gap / 1000)), a0 = performance.now(); draw(dt);
        if (warm < 1500) { warm += Math.min(gap, 400); if (warm >= 1500) e.gpuN = 0; continue; } gaps.push(gap); cpu += performance.now() - a0; n++; el += gap; on(0.2 + (i + Math.min(1, el / 4200)) * 0.2, q);
      }
      rows.push({ q, ...summary(gaps), cpu: cpu / Math.max(1, n), gpu: e.gpuN ? e.gpuMs : 0, w: e.inW, h: e.inH, calls: e.r.info.render.calls, tris: e.r.info.render.triangles });
      if (q === 'moyen') { // où part le temps : la même scène, privée tour à tour d'un élément
        const time = async (n: string, hide: () => THREE.Object3D[]) => { let t = 0, a = await tick(); while (t < 1500) { const b = await tick(), d = b - a; a = b; if (stop()) return; if (t < 500) e.gpuN = 0; draw(Math.min(0.05, Math.max(0.001, d / 1000)), hide()); t += Math.min(d, 400); } if (e.gpuN) parts.push([n, e.gpuMs]); };
        await time('tout', () => []); await time('sans mer', () => [e.ocean.mesh]); await time('sans îles', () => [v.terr.group]); await time('sans navires', () => [...v.ships.values()].map(s => s.m.root)); await time('sans fumées', () => [v.fx.parts.mesh]); const s0 = e.scale; e.scale = s0 * 0.7; e.resize(); await time('moitié des pixels', () => []); e.scale = s0; e.resize(); if (stop()) return null;
      }
      if (rows[i].fps < 30) break; // inutile d'essayer plus lourd
    }
    return { rows, ...choose(rows), card, parts };
  } finally { back.restore(); }
}
