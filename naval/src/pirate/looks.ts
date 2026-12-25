// Mode pirate, silhouettes : marins trapus et caricaturaux, figures de proue, lanternes et volutes sculptées.
import * as THREE from 'three';
import { Geo, colr, type M, type V3 } from '../render/geo';
import { W } from './wood';
const c = (r: number, g: number, b: number, k = 0.9): M => colr(r, g, b, k, 3);
const SKIN = [c(0.42, 0.2, 0.11), c(0.2, 0.085, 0.045), c(0.46, 0.26, 0.17)], BONE = c(0.46, 0.4, 0.28), LEATHER = c(0.1, 0.045, 0.02, 0.7), IRON = W.iron, GOLD = W.gold;
/** Allures, répétées sur tout le pont. 0 : capitaine à tricorne ; 1 : gabier rayé à bandana ; 2 : costaud barbu en gilet. */
export const CREWS = 3;
const men = new Map<string, THREE.BufferGeometry>();
/** Même sculpture à gros traits : moins de facettes, menus détails omis. Pour les téléphones. */
class Rough extends Geo {
  override tube(a: V3, b: V3, r0: number, r1: number, n: number, m: M, caps = true) { if (Math.max(r0, r1) >= 0.05) super.tube(a, b, r0, r1, Math.min(n, 4), m, caps && r0 > 0.2); }
  override sphere(x: number, y: number, f: number, r: number, m: M, n = 12, half = false, sy = 1) { if (r >= 0.05) super.sphere(x, y, f, r, m, Math.min(n, r > 0.13 ? 5 : 3), half, sy); }
  override obox(o: V3, u: V3, v: V3, w: V3, m: M) { if (Math.hypot(...u) * Math.hypot(...v) >= 0.004) super.obox(o, u, v, w, m); }
}
/** Un marin debout, regard vers -z, pieds à l'origine. Tête, mains et bottes grossies : elles se lisent de loin. `side` 1 : marine du roi, en bleu et blanc. */
export function crewman(v: number, side: number, rough = false): THREE.BufferGeometry {
  const key = v + '/' + side + rough, old = men.get(key); if (old) return old; const g = rough ? new Rough() : new Geo(), king = side === 1, skin = SKIN[v], fat = v === 2 ? 1.25 : v === 1 ? 0.92 : 1.05, B = 1.42;
  const coat = king ? c(0.03, 0.07, 0.24) : v === 0 ? c(0.3, 0.02, 0.025) : v === 1 ? c(0.42, 0.37, 0.27) : c(0.09, 0.13, 0.05), trou = king ? c(0.42, 0.38, 0.3) : v === 0 ? c(0.05, 0.035, 0.04) : v === 1 ? c(0.05, 0.13, 0.2) : c(0.22, 0.12, 0.05), sash = king ? c(0.42, 0.38, 0.3) : v === 0 ? c(0.4, 0.24, 0.03) : v === 1 ? c(0.4, 0.03, 0.02) : c(0.08, 0.22, 0.24), hair = v === 0 ? c(0.03, 0.015, 0.01) : v === 1 ? c(0.2, 0.07, 0.02) : c(0.26, 0.24, 0.22), dark = c(0.012, 0.01, 0.012);
  for (const q of [-1, 1]) { // jambes arquées, bottes à revers, bras écartés aux grosses mains
    g.tube([q * 0.13 * fat, 0.42, 0], [q * 0.1, 0.8, 0], 0.115, 0.13 * fat, 7, trou); g.tube([q * 0.16 * fat, 0.02, 0.01], [q * 0.135 * fat, 0.44, 0], 0.095, 0.125, 7, LEATHER); g.tube([q * 0.137 * fat, 0.38, 0], [q * 0.133 * fat, 0.47, 0], 0.145, 0.15, 7, tone(LEATHER, 1.35)); g.obox([q * 0.17 * fat, 0.05, -0.08], [0.085, 0, 0], [0, 0.055, 0], [0, 0, 0.17], LEATHER);
    const sh: V3 = [q * 0.27 * fat, B - 0.1, 0], el: V3 = [q * 0.43 * fat, 1.08, 0.03], ha: V3 = [q * 0.3, 0.93, -0.32]; g.tube(sh, el, 0.105 * fat, 0.09, 7, v === 2 ? skin : coat); g.tube(el, ha, 0.085, 0.07, 7, v === 0 || king ? coat : skin); if (v === 0) g.tube([ha[0] + q * 0.03, ha[1] + 0.03, ha[2] + 0.1], ha, 0.12, 0.115, 7, sash); g.sphere(ha[0], ha[1], -ha[2] + 0.04, 0.095, skin, 7); g.sphere(sh[0], sh[1] + 0.02, 0, 0.125 * fat, v === 2 ? skin : coat, 7);
  }
  g.tube([0, 0.74, 0], [0, 1.02, -0.02], 0.2 * fat, 0.235 * fat, 10, v === 1 ? coat : trou); g.tube([0, 1.0, -0.02], [0, B, 0], 0.235 * fat, 0.25 * (v === 2 ? 1.12 : 1), 10, coat); g.sphere(0, B - 0.01, 0, 0.245, coat, 9, true, 0.45);
  if (v === 1 && !king) for (const y of [0.98, 1.12, 1.26]) g.tube([0, y, -0.02], [0, y + 0.06, -0.015], 0.242 * fat, 0.246 * fat, 10, c(0.05, 0.09, 0.2), false); // tricot rayé
  if (v === 2) { g.sphere(0, 1.06, 0.1, 0.24, skin, 9); g.obox([0, 1.22, -0.235], [0.1, 0, 0], [0, 0.17, 0], [0, 0, 0.05], skin); } // ventre
  if (v === 0) { for (const q of [-1, 1]) g.obox([q * 0.16, 0.66, 0.08], [0.1, 0, 0.04], [q * 0.035, 0.2, 0], [0, 0, 0.13], coat); for (const y of [1.08, 1.2, 1.32]) for (const q of [-1, 1]) g.sphere(q * 0.09, y, 0.25, 0.022, GOLD, 5); g.obox([0, 1.33, -0.25], [0.07, 0, 0], [0, 0.1, 0], [0, 0, 0.03], c(0.46, 0.43, 0.36)); }
  g.tube([0, 0.8, 0], [0, 0.92, 0], 0.222 * fat, 0.232 * fat, 10, sash); g.obox([0.03, 0.86, -0.235 * fat], [0.055, 0, 0], [0, 0.05, 0], [0, 0, 0.02], GOLD); g.obox([0, 1.17, -0.01], [0.17, 0.25, 0], [-0.03, 0.03, 0], [0, 0, 0.268 * fat], LEATHER);
  if (v !== 1) { g.tube([-0.3 * fat, 0.9, -0.12], [-0.38 * fat, 0.4, 0.38], 0.03, 0.018, 5, IRON); g.sphere(-0.3 * fat, 0.92, 0.14, 0.055, GOLD, 6); }
  // tête : gros nez, sourcils froncés, moustache ou barbe
  const y = B + 0.25; g.tube([0, B - 0.02, 0], [0, y - 0.08, -0.01], 0.09, 0.09, 7, skin); g.sphere(0, y, 0.01, 0.175, skin, 10, false, 1.08); g.obox([0, y - 0.13, -0.06], [0.1, 0, 0], [0, 0.055, 0], [0, 0, 0.1], skin); g.sphere(0, y - 0.03, 0.2, 0.05, tone(skin, 1.12), 6);
  for (const q of [-1, 1]) { g.sphere(q * 0.178, y - 0.02, -0.01, 0.042, skin, 5); g.sphere(q * 0.066, y + 0.03, 0.158, 0.026, v === 0 && q > 0 && !king ? dark : c(0.48, 0.46, 0.42), 5); if (v !== 0 || q < 0 || king) g.sphere(q * 0.064, y + 0.028, 0.18, 0.013, dark, 4); g.obox([q * 0.07, y + 0.07, -0.165], [0.045, -q * 0.014, 0], [0, 0.012, 0], [0, 0, 0.018], hair); if (v < 2) g.tube([q * 0.01, y - 0.075, -0.185], [q * 0.1, y - 0.1, -0.15], 0.024, 0.008, 5, hair); }
  if (v === 0 && !king) { g.obox([0.066, y + 0.03, -0.176], [0.045, 0, 0], [0, 0.04, 0], [0, 0, 0.012], dark); g.obox([0, y + 0.075, 0], [0.18, 0.02, 0], [0, 0.009, 0], [0, 0, 0.182], dark); }
  if (v === 2) { g.sphere(0, y - 0.13, 0.075, 0.145, hair, 8, false, 1.05); g.tube([0, y - 0.18, -0.09], [0, y - 0.42, -0.13], 0.11, 0.02, 7, hair); } else if (v === 0) { g.tube([0, y - 0.13, -0.13], [0, y - 0.28, -0.17], 0.055, 0.01, 6, hair); g.sphere(0, y - 0.06, -0.09, 0.16, hair, 8); }
  if (v === 0 || king) { const h = v === 0 && !king ? c(0.03, 0.02, 0.022) : c(0.02, 0.03, 0.08), t = GOLD; g.sphere(0, y + 0.08, -0.005, 0.185, h, 9, true, 0.95); const P: V3[] = [[0, y + 0.1, -0.36], [0.33, y + 0.14, 0.2], [-0.33, y + 0.14, 0.2]]; for (let i = 0; i < 3; i++) { const a = P[i], b = P[(i + 1) % 3], m: V3 = [(a[0] + b[0]) * 0.36, y + 0.27, (a[2] + b[2]) * 0.36]; for (const [p, q] of [[a, m], [m, b]] as [V3, V3][]) { g.quad([p[0] * 0.5, y + 0.07, p[2] * 0.5], [q[0] * 0.5, y + 0.07, q[2] * 0.5], q, p, h, [0, y, 0]); g.quad([p[0] * 0.5, y + 0.07, p[2] * 0.5], p, q, [q[0] * 0.5, y + 0.07, q[2] * 0.5], h, [p[0] * 3, y, p[2] * 3]); g.tube(p, q, 0.017, 0.017, 4, t, false); } } if (!king) { g.tube([0.2, y + 0.2, 0.05], [0.3, y + 0.42, 0.26], 0.03, 0.05, 5, c(0.45, 0.4, 0.3)); g.tube([0.3, y + 0.42, 0.26], [0.27, y + 0.36, 0.42], 0.05, 0.01, 5, c(0.45, 0.4, 0.3)); } }
  else if (v === 1) { const b = c(0.42, 0.025, 0.02); g.sphere(0, y + 0.045, 0, 0.19, b, 9, true, 0.95); g.tube([0, y + 0.03, 0], [0, y + 0.075, 0], 0.195, 0.192, 10, tone(b, 0.75)); g.sphere(0.1, y + 0.05, -0.17, 0.05, b, 5); g.tube([0.12, y + 0.04, 0.18], [0.2, y - 0.2, 0.26], 0.045, 0.012, 5, b); g.tube([-0.19, y - 0.06, 0], [-0.19, y - 0.1, 0], 0.03, 0.03, 6, GOLD); }
  else { const h = c(0.4, 0.27, 0.09); g.cyl(0, y + 0.09, 0, 0.36, 0.33, 0.03, 12, h); g.cyl(0, y + 0.11, 0, 0.19, 0.16, 0.13, 10, h); g.cyl(0, y + 0.11, 0, 0.196, 0.19, 0.045, 10, sash); }
  const o = g.all(); men.set(key, o); return o;
}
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
