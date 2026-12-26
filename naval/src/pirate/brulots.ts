// Mode pirate : les brûlots. Un petit deux-mâts bourré de poudre, déjà en feu, lancé sur l'ennemi. Il explose au premier navire touché,
// ami ou ennemi, met le feu autour de lui, et saute trop tôt si on le met en pièces avant.
import { clamp, wrapPi } from '../sim/core';
import type { PShip, PWorld } from './sim';
import { hullX } from './specs';
/** Réserve par camp, attente entre deux (s), durée de la mèche (s), rayon des flammes (m), secondes où il ne craint rien du lanceur, puis d'un voisin, durée d'un incendie avant que l'équipage le maîtrise (s). */
export const FIRE = { stock: 4, cd: 28, fuse: 60, r: 25, free: 7, arm: 3, burn: 32 };
/** Le roi, par difficulté : secondes avant le premier, puis entre deux. */
const KING = [[130, 120], [90, 85], [65, 60]] as const;
export interface Fuse { from: PShip; target: PShip | null; /** point visé quand aucun navire n'est désigné */ h: number; t: number; warned?: boolean; done?: boolean }
export interface Burnt { boat: PShip; from: PShip; hits: PShip[] }
/** Distance d'un point au bordé d'un navire (m), 0 à l'intérieur. */
export function toHull(s: PShip, x: number, z: number) { const dx = x - s.pos.x, dz = z - s.pos.z, f = dx * s.fx + dz * s.fz, a = Math.abs(-dx * s.fz + dz * s.fx), g = clamp(f, -s.spec.L * 0.48, s.spec.L * 0.48); return Math.hypot(Math.max(0, a - hullX(s.spec, g, 0.5)), f - g); }
/** Distance entre un brûlot et une coque : proue, milieu, poupe. */
const touch = (b: PShip, s: PShip) => Math.min(...[-0.48, 0, 0.48].map(k => toHull(s, b.pos.x + b.fx * b.spec.L * k, b.pos.z + b.fz * b.spec.L * k)));

export class Brulots {
  stock = [FIRE.stock, FIRE.stock]; cd = [0, 0]; /** l'ordinateur lance pour ce camp */ auto = [false, true]; private wait: [number, number]; private blaze = new Map<PShip, { t: number; from: PShip; next: number }>(); /** explosions et mises à feu depuis la dernière image */ burnt: Burnt[] = []; lit: PShip[] = []; private look = 0;
  constructor(private w: PWorld, private diff: number) { const k = KING[diff]; this.wait = [k[0] * 0.8, k[0]]; }
  get boats() { return this.w.ships.filter(s => s.fuse); }
  /** Endroit de la mise à l'eau. */ private berth(s: PShip, q: 0 | 1) { const e = q ? 1 : -1, x = s.spec.B * 0.5 + 6; return { x: s.pos.x - s.fz * e * x, z: s.pos.z + s.fx * e * x }; }
  /** Le bord est-il dégagé ? */ room(s: PShip, q: 0 | 1) { const p = this.berth(s, q), a = p.x + s.fx * 12, b = p.z + s.fz * 12; return !this.w.ships.some(o => o !== s && !o.lost && Math.min(toHull(o, p.x, p.z), toHull(o, a, b)) < 9); }
  /** Met un brûlot à l'eau le long de `s`, du bord `q`, vers `target` ou droit au cap `h`. */
  launch(s: PShip, q: 0 | 1, target: PShip | null, h: number): PShip | null {
    const k = s.side ? 1 : 0; if (!s.alive || this.cd[k] > 0 || !this.stock[k] || !this.room(s, q)) return null; this.stock[k]--; this.cd[k] = FIRE.cd; const w = this.w, e = q ? 1 : -1, p = this.berth(s, q), b = w.add('lougre', s.side, 'Brûlot', p.x, p.z, s.heading + e * 0.45);
    b.u = Math.max(4, s.u + 1.5); b.crew = 8; b.fuse = { from: s, target, h, t: 0 }; for (const g of b.guns) g.ok = false; b.fire[1] = b.fire[4] = 0.8; w.tally.launch(s); this.lit.push(b); return b;
  }
  step(dt: number) {
    const w = this.w; for (const k of [0, 1]) this.cd[k] = Math.max(0, this.cd[k] - dt); for (const b of w.ships) if (b.fuse && !b.fuse.done) this.sail(b, b.fuse, dt);
    for (const [s, o] of this.blaze) { /* le feu saute sur un voisin collé, puis l'équipage finit par le maîtriser */ if (s.gone || !s.fire.some(f => f > 0)) { this.blaze.delete(s); continue; } if ((o.t += dt) > FIRE.burn) for (let i = 0; i < s.fire.length; i++) s.fire[i] = Math.max(0, s.fire[i] - dt * 0.09); else if (o.t > o.next) { o.next = o.t + 3; for (const n of w.ships) if (n !== s && !n.fuse && !n.lost && !this.blaze.has(n) && n.pos.distanceTo(s.pos) < (n.spec.L + s.spec.L) * 0.5 + 6 && touch(s, n) < 6 && w.rng.chance(0.3)) { const c = n.sec(n.local(s.pos).z * -1); n.fire[c] = Math.max(n.fire[c], 0.4); this.blaze.set(n, { t: FIRE.burn * 0.4, from: o.from, next: 1e9 }); w.note(n, `prend feu au contact de ${s.name}`, 1); } } }
    if ((this.look -= dt) < 0) { this.look = 1; for (const k of [0, 1] as const) if (this.auto[k] && this.stock[k] && w.time > this.wait[k] && this.pick(k)) this.wait[k] = w.time + KING[this.diff][1] * w.rng.range(0.8, 1.25); }
  }
  private sail(b: PShip, o: Fuse, dt: number) {
    const w = this.w, T = o.target; o.t += dt; if (b.broken || b.gone) { if (!b.gone) this.blast(b, o); else o.done = true; return; } if (b.lost) { /* coulé avant d'arriver : la poudre est mouillée */ o.done = true; b.fire.fill(0); return; }
    b.fire[1] = b.fire[4] = 0.8; for (const m of b.masts) for (const s of m.sails) s.k = Math.max(s.k, 0.75); b.sail = b.set = 1; let h = o.h; if (T && !T.lost) { const d = b.pos.distanceTo(T.pos), t = clamp(d / 11, 0, 9); h = Math.atan2(T.pos.x + T.fx * T.u * t - b.pos.x, -(T.pos.z + T.fz * T.u * t - b.pos.z)); o.h = h; } h = w.away(b) ?? h; b.helm = clamp(wrapPi(h - b.heading) * 2.2, -1, 1);
    if (o.t > FIRE.fuse) { this.blast(b, o); return; } if (o.t < FIRE.arm) return; for (const s of w.ships) if (s !== b && !s.lost && !s.fuse && !(s === o.from && o.t < FIRE.free) && s.pos.distanceTo(b.pos) < (s.spec.L + b.spec.L) * 0.5 + 4 && touch(b, s) < 1.6) { this.blast(b, o); return; }
  }
  /** La poudre saute : tout ce qui est près est troué et prend feu, sans regarder le pavillon. */
  private blast(b: PShip, o: Fuse) {
    const w = this.w, hits: PShip[] = []; o.done = true; if (b.broken) w.emit({ t: 'explosion', ship: b, p: b.world(0, 1, 0) }); else b.explode(w);
    for (const s of w.ships) { if (s === b || s.broken || s.fuse || s.pos.distanceTo(b.pos) > s.spec.L * 0.5 + FIRE.r + 10) continue; const off = touch(b, s); if (off > FIRE.r) continue; const k = off < 4 ? 1 : (1 - off / FIRE.r) * 0.6, sp = s.spec, l = s.local(b.pos), f = clamp(-l.z, -sp.L * 0.44, sp.L * 0.44), q = Math.sign(l.x) || 1; if (k < 0.06) continue; if (!s.lost) { hits.push(s); w.tally.scorch(o.from, s); } w.tally.by = o.from; s.lastHit = w.time; if (o.from.side !== s.side) s.sunkBy = o.from;
      for (let i = 0; i < Math.round(9 * k); i++) { const g = clamp(f + w.rng.range(-6, 6), -sp.L * 0.46, sp.L * 0.46), y = w.rng.range(0.2, sp.D); s.hole(q * hullX(sp, g, y), y, g, 24, w); } if (k > 0.35) s.hole(q * hullX(sp, f, -0.4), -0.4, f, 40 * k, w, true); s.batter(18 * k, w);
      if (!s.lost) { s.kill(Math.ceil(sp.crew * 0.1 * k) + 8 * k, w); for (const g of s.guns) if (g.ok && Math.abs(g.f - f) < 6 && (g.s ? 1 : -1) === q && w.rng.chance(0.4 * k)) { g.ok = false; w.emit({ t: 'pièce', ship: s, p: s.muzzle(g), gun: g }); } const c = s.sec(f); for (const i of k > 0.7 ? [c - 1, c, c + 1] : [c]) if (i >= 0 && i < s.fire.length) s.fire[i] = Math.max(s.fire[i], 0.35 + 0.35 * k); this.blaze.set(s, { t: 0, from: o.from, next: 3 }); w.note(s, 'incendié par un brûlot !', 2); } w.tally.end(); }
    this.burnt.push({ boat: b, from: o.from, hits });
  }
  /** L'ordinateur choisit un lanceur et une proie : une grosse cible à bonne distance, sans ami sur la route. */
  private pick(k: 0 | 1) {
    const w = this.w; let best: { s: PShip; T: PShip; v: number } | null = null; for (const s of w.ships) { if (s.side !== k || !s.alive || s.fuse || s.ai?.back || (k === 0 && !s.ai)) continue; for (const T of w.ships) { if (T.side === k || !T.alive || T.fuse || T.spec.L < 26) continue; const dx = T.pos.x - s.pos.x, dz = T.pos.z - s.pos.z, d = Math.hypot(dx, dz); if (d < 90 || d > 270) continue; if (w.ships.some(o => o !== s && o !== T && o.side === k && !o.lost && (() => { const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, al = (ox * dx + oz * dz) / d; return al > -5 && al < d && Math.abs(ox * dz - oz * dx) / d < o.spec.L * 0.5 + 12; })())) continue; const v = T.spec.L * (T === w.tally.me ? 1.5 : 1) - d * 0.08 + w.rng.next() * 10; if (!best || v > best.v) best = { s, T, v }; } }
    if (!best) return false; const { s, T } = best, h = Math.atan2(T.pos.x - s.pos.x, -(T.pos.z - s.pos.z)); return !!this.launch(s, Math.sin(h - s.heading) >= 0 ? 1 : 0, T, h);
  }
}
