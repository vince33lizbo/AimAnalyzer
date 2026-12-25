// Mode pirate : postes des marins sur le pont, partagés par la simulation (un boulet les fauche) et par le dessin (model.ts).
import { clamp } from '../sim/core';
import type { PShip, PWorld } from './sim';
import { type PSpec, gunF, hullX, pdeck } from './specs';
/** Repère du navire : x tribord, y au pont, f avant. */
export interface Post { x: number; y: number; f: number }
/** Largeur d'un homme pour un boulet, sa taille ; part d'équipage perdue par homme touché, un homme dessiné en valant plusieurs ; secondes avant la relève, et pendant lesquelles le corps reste.
 * `grape` et `splinter` : rayon fauché par une balle de mitraille, et par les éclats d'un pavois que perce un boulet. */
export const MOW = { r: 0.42, h: 1.8, cost: 0.25, relief: 35, body: 16, grape: 0.75, splinter: 1.7 };
const cache = new Map<string, Post[]>();
/** À la roue, près des pièces du pont, puis étalés : 26 au plus. */
export function stations(s: PSpec): Post[] {
  const c = cache.get(s.id); if (c) return c; const H = s.L / 2, wf = -H * 0.56, mid = s.L * 0.09, dk = (f: number) => pdeck(s, f), inner = (f: number) => Math.max(0.02, hullX(s, f, dk(f)) - 0.16), L: Post[] = [{ x: 0, y: dk(wf), f: wf - 0.95 }];
  for (const b of s.guns) if (b.y > s.D) for (let i = 0; i < b.n; i++) for (const q of [-1, 1]) { const f = gunF(b, i); L.push({ x: q * (inner(f) - 1.5), y: dk(f), f: f - 0.5 }); }
  for (let i = 0; i < 16; i++) { const f = -H * 0.8 + ((i * 0.618) % 1) * s.L * 0.82, x = (((i * 0.387) % 1) * 2 - 1) * (inner(f) - 0.8); if (Math.abs(f - mid) < s.L * 0.045 && Math.abs(x) < s.B * 0.14) continue; L.push({ x, y: dk(f), f }); }
  L.length = Math.min(L.length, 26); cache.set(s.id, L); return L;
}
/** Un homme sur trois marche autour de son poste. Rend sa phase, qui sert aussi au dessin. */
export function place(s: PShip, i: number, t: number, o: Post): number { const p = stations(s.spec)[i], ph = t * (s.alive ? 2.2 : 5) + i * 2.4 + s.id * 1.7, w = i > 0 && i % 3 === 0; o.x = p.x + (w ? Math.sin(ph * 0.18) * 0.9 : 0); o.y = p.y; o.f = p.f - (w ? Math.cos(ph * 0.13) * 1.2 : 0); return ph; }
const P: Post = { x: 0, y: 0, f: 0 };
export interface Pose extends Post { rx: number; ry: number }
/** Pose d'un marin touché : projeté en arrière, il s'étale et reste à terre jusqu'à disparaître. Rend faux quand il n'est plus là. */
export function tumble(s: PShip, i: number, t: number, o: Pose): boolean {
  const fell = s.posts[i], age = t - fell, k = clamp(age / 0.65, 0, 1), w = s.knock[i]; if (age > MOW.body) return false; place(s, i, fell, o); o.rx = 1.5 * Math.min(1, k * 1.25) ** 1.5; o.ry = w ? (w * Math.PI) / 2 : o.x > 0 ? -Math.PI / 2 : Math.PI / 2;
  const side = Math.max(0.3, hullX(s.spec, o.f, o.y) - 1.9); if (w) o.x = clamp(o.x + w * 1.5 * k, Math.min(o.x, -side), Math.max(o.x, side)); o.y += 0.14 * k + (w ? 1.3 * Math.sin(Math.PI * k) : 0) - Math.max(0, age - MOW.body + 1) * 0.4; return true;
}
/** Fauche les marins à moins de `r` du point donné, sur un navire sans équipage à pied. Rend leur nombre. */
export function mow(w: PWorld, s: PShip, x: number, y: number, f: number, r: number, max: number, dir: number): number {
  let n = 0; for (let i = 0; i < s.posts.length && n < max; i++) { if (s.posts[i]) continue; place(s, i, w.time, P); if (y < P.y || y > P.y + MOW.h || Math.abs(P.f - f) > r || Math.hypot(P.x - x, P.f - f) > r) continue; s.posts[i] = w.time; s.knock[i] = dir; n++; w.emit({ t: 'homme', ship: s, p: s.world(P.x, P.y + 0.9, P.f) }); } return n;
}
/** Accorde les marins debout à l'équipage restant : un homme tombe s'il en manque, la relève monte plus tard s'il en reste. */
export function relief(w: PWorld, s: PShip) {
  if (!s.alive) return; const L = s.posts, want = Math.ceil(L.length * clamp(s.crew / s.spec.crew, 0, 1)); let up = 0, last = -1, back = -1; for (let i = 0; i < L.length; i++) if (!L[i]) { up++; last = i; } else if (back < 0 && w.time - L[i] > MOW.relief) back = i;
  if (up > want && last > 0) { L[last] = w.time; s.knock[last] = 0; } else if (up < want && back >= 0) L[back] = 0;
}
