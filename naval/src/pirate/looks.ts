// Mode pirate, silhouettes : figures de proue, lanternes et volutes sculptées.
import * as THREE from 'three';
import { Geo, colr, type M, type V3 } from '../render/geo';
import { W } from './wood';
const c = (r: number, g: number, b: number, k = 0.9): M => colr(r, g, b, k, 3);
const BONE = c(0.46, 0.4, 0.28), LEATHER = c(0.1, 0.045, 0.02, 0.7), IRON = W.iron, GOLD = W.gold;
function tone(m: M, f: number): M { return { ...m, c: [m.c[0] * f, m.c[1] * f, m.c[2] * f] }; }
/** Volute sculptée, dans un plan x constant : départ (y, f), rayon, sens d'enroulement. */
export function scroll(g: Geo, x: number, y: number, f: number, r: number, dir: number, m: M, th = 0.1) { let p: V3 | null = null, w = th; for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * 7.6, q = r * (1 - t * 0.82), n: V3 = [x, y + Math.sin(a) * q, -(f + dir * Math.cos(a) * q)], w1 = th * (1 - t * 0.6); if (p) g.tube(p, n, w, w1, 5, m, false); p = n; w = w1; } g.sphere(x, y, f, r * 0.2, m, 6); }
/** Figure de proue plus grande que nature : crâne cornu pour les pirates, aigle couronné pour les rois. Origine au bout de la guibre, avant vers -z. */
export function figurehead(g: Geo, k: number, side: number, lo = false) {
  const G = GOLD, s = k; if (!side) {
    g.sphere(0, 0.95 * s, 0.55 * s, 0.52 * s, BONE, 12, false, 1.05); g.obox([0, 0.52 * s, -0.78 * s], [0.27 * s, 0, 0], [0, 0.2 * s, 0.04 * s], [0, 0, 0.24 * s], BONE); g.obox([0, 0.24 * s, -0.7 * s], [0.24 * s, 0, 0], [0, 0.07 * s, 0.02 * s], [0, 0, 0.24 * s], BONE); for (let i = -2; i <= 2; i++) g.obox([i * 0.1 * s, 0.35 * s, -1.0 * s], [0.035 * s, 0, 0], [0, 0.09 * s, 0], [0, 0, 0.03 * s], tone(BONE, 1.05)); g.sphere(0, 0.72 * s, 1.0 * s, 0.09 * s, W.black, 6);
    for (const q of [-1, 1]) { g.sphere(q * 0.21 * s, 0.98 * s, 0.93 * s, 0.17 * s, W.black, 8); g.sphere(q * 0.21 * s, 0.98 * s, 1.06 * s, 0.05 * s, W.lamp, 6); g.obox([q * 0.22 * s, 1.17 * s, -1.0 * s], [0.18 * s, q * 0.05 * s, 0], [0, 0.05 * s, 0], [0, 0, 0.1 * s], BONE); let a: V3 = [q * 0.4 * s, 1.2 * s, -0.5 * s], r = 0.17 * s; for (const [x, y, z] of [[0.85, 1.38, -0.42], [1.1, 1.75, -0.6], [1.0, 2.15, -0.95]]) { const b: V3 = [q * x * s, y * s, z * s], r1 = r * 0.66; g.tube(a, b, r, r1, 7, G); a = b; r = r1; } }
  } else {
    g.sphere(0, 1.25 * s, 0.75 * s, 0.3 * s, G, 9); g.tube([0, 1.2 * s, -0.98 * s], [0, 1.05 * s, -1.32 * s], 0.13 * s, 0.02 * s, 6, W.ochre); g.tube([0, 1.15 * s, -0.7 * s], [0, 0.2 * s, -0.2 * s], 0.27 * s, 0.42 * s, 9, G); g.cyl(0, 1.5 * s, 0.75 * s, 0.2 * s, 0.27 * s, 0.2 * s, 8, G); for (const q of [-1, 1]) { g.sphere(q * 0.17 * s, 1.32 * s, 0.98 * s, 0.05 * s, W.black, 5); for (let i = 0; i < 5; i++) { const a = 0.5 + i * 0.28; g.obox([q * (0.3 + Math.cos(a) * 0.55) * s, (0.55 + Math.sin(a) * 0.75) * s, (0.05 + i * 0.05) * s], [q * Math.cos(a) * 0.55 * s, Math.sin(a) * 0.55 * s, 0.25 * s], [-Math.sin(a) * 0.1 * s * q, Math.cos(a) * 0.1 * s, 0], [0, 0, 0.05 * s], G); } }
  }
  if (!lo) for (const q of [-1, 1]) scroll(g, q * 0.24 * s, -0.25 * s, 0.1 * s, 0.55 * s, 1, G, 0.12 * s);
}
/** Grosse lanterne de poupe sur col de cygne. `p` : pied, au ras du couronnement ; f vers l'arrière négatif. */
export function lantern(g: Geo, x: number, y: number, f: number, s: number, trim: M, lo = false, lamp: M = W.lamp) {
  if (lo) { g.cyl(x, y + 0.75 * s, f - 0.42 * s, 0.3 * s, 0.38 * s, 0.75 * s, 5, lamp); g.cyl(x, y + 1.5 * s, f - 0.42 * s, 0.47 * s, 0.05 * s, 0.4 * s, 5, trim); return; }
  g.tube([x, y, -f], [x, y + 0.35 * s, -f + 0.4 * s], 0.06 * s, 0.05 * s, 6, IRON); g.tube([x, y + 0.35 * s, -f + 0.4 * s], [x, y + 0.75 * s, -f + 0.42 * s], 0.05 * s, 0.05 * s, 6, IRON); const F = f - 0.42 * s, y0 = y + 0.75 * s; g.cyl(x, y0, F, 0.16 * s, 0.34 * s, 0.14 * s, 8, trim); g.cyl(x, y0 + 0.14 * s, F, 0.26 * s, 0.38 * s, 0.62 * s, 6, lamp); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, C = Math.cos(a), S = Math.sin(a); g.tube([x + C * 0.28 * s, y0 + 0.14 * s, -F + S * 0.28 * s], [x + C * 0.41 * s, y0 + 0.78 * s, -F + S * 0.41 * s], 0.035 * s, 0.035 * s, 4, trim, false); } g.cyl(x, y0 + 0.76 * s, F, 0.47 * s, 0.12 * s, 0.36 * s, 8, trim); g.sphere(x, y0 + 1.2 * s, F, 0.1 * s, trim, 6);
}
