// Végétation peinte des îles pirates : palmiers à longues palmes arquées et buissons ronds, en trois niveaux de détail.
import { Geo, colr, type V3 } from './geo';
import { Rng, TAU } from '../sim/core';
/** Cime commune aux trois niveaux, pour qu'un changement de modèle ne se voie pas. */
const TOP: V3 = [1.7, 8.1, 0], REACH = 4.3;
export function palmArt(lv: 0 | 1 | 2) {
  const g = new Geo(), r = new Rng(21), n = [6, 3, 1][lv], bark = colr(0.2, 0.125, 0.07); let p: V3 = [0, 0, 0];
  for (let i = 1; i <= n; i++) { const t = i / n, q: V3 = [TOP[0] * t * t, TOP[1] * t, 0], w = (u: number) => 0.34 - 0.18 * Math.sqrt(u); g.tube(p, q, w((i - 1) / n) + (lv ? 0 : 0.035), w(t), [6, 4, 3][lv], bark, false); p = q; }
  if (!lv) for (let i = 0; i < 4; i++) { const a = i * 1.7; g.sphere(TOP[0] + Math.cos(a) * 0.3, TOP[1] - 0.3, Math.sin(a) * 0.3, 0.2, colr(0.13, 0.07, 0.03), 5); }
  const N = [12, 10, 7][lv], S = [4, 2, 1][lv]; for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU + r.range(-0.12, 0.12), c = Math.cos(a), s = Math.sin(a), up = 0.9 + 0.75 * ((i * 0.618) % 1), R = REACH * r.range(0.86, 1.08), v = r.range(0.75, 1.3), m = colr(0.045 * v, 0.092 * v, 0.018 * v), at = (t: number): V3 => [TOP[0] + c * R * t * (1 - 0.13 * t), TOP[1] + up * Math.sin(t * 2.1) * 1.25 - 2.9 * t * t * t, s * R * t * (1 - 0.13 * t)], wd = (t: number) => (lv === 2 ? 0.74 : 0.72) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.87)), 0.75);
    for (let k = 0; k < S; k++) { const t0 = k / S, t1 = (k + 1) / S, A = at(t0), B = at(t1); if (S === 1) { const M = at(0.5), w = wd(0.5); g.tri(A, [M[0] - s * w, M[1] - 0.2, M[2] + c * w], [M[0] + s * w, M[1] - 0.2, M[2] - c * w], m); g.tri(B, [M[0] + s * w, M[1] - 0.2, M[2] - c * w], [M[0] - s * w, M[1] - 0.2, M[2] + c * w], m); continue; }
      for (const q of [-1, 1]) { const w0 = wd(t0) * q, w1 = wd(t1) * q, a0: V3 = [A[0] - s * w0, A[1] - Math.abs(w0) * 0.5, A[2] + c * w0], b0: V3 = [B[0] - s * w1, B[1] - Math.abs(w1) * 0.5, B[2] + c * w1]; if (q > 0) g.quad(A, a0, b0, B, m); else g.quad(A, B, b0, a0, m); } }
  }
  return g.all();
}
/** Buisson bas et rond ; quelques touffes fleuries. */
export function bushArt(lv: 0 | 1 | 2) {
  const g = new Geo(), r = new Rng(5), n = [6, 4, 1][lv]; if (lv === 2) { g.sphere(0, 1.1, 0, 2.1, colr(0.04, 0.085, 0.02), 4, false, 0.75); return g.all(); }
  for (let i = 0; i < n; i++) { const a = i * 2.4, q = i ? 1.15 : 0, v = r.range(0.75, 1.35), R = (i ? r.range(0.8, 1.15) : 1.5) * (lv ? 1.12 : 1); g.sphere(Math.cos(a) * q, 0.75 + (i ? r.range(-0.1, 0.35) : 0.55), Math.sin(a) * q, R, colr(0.042 * v, 0.088 * v, 0.02), lv ? 5 : 7, false, 0.85); } return g.all();
}
