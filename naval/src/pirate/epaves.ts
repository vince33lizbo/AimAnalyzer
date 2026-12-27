// Aventure, butin en mer : un navire coulé laisse des caisses à repêcher, un navire capturé se vide bord à bord. Règles seulement ; l'image est dans flottaison.ts.
import type { PShip, PWorld } from './sim';
/** Réglages. */
export const EPAVES = { /** pièces : base, puis par canon */ base: 15, gun: 4, /** un navire capturé rapporte plus que ses caisses */ taken: 1.5, /** on repêche en passant à cette distance (m), en plus de la demi-longueur du bateau */ reach: 16, /** les caisses coulent au bout de (s) */ last: 420, /** vider un navire : distance, vitesse au plus, secondes */ side: 34, slow: 4, time: 5 };
export interface Crate { x: number; z: number; /** pièces d'or */ n: number; /** coffre du chargement, compté en plus à l'arrivée */ chest: boolean; t: number; from: PShip | null; /** dérive lente */ vx: number; vz: number }
export const value = (s: PShip) => EPAVES.base + EPAVES.gun * s.spec.guns.reduce((a, b) => a + 2 * b.n, 0);
export class Epaves {
  crates: Crate[] = []; /** pièces ramassées, à bord jusqu'au port */ haul = 0; /** coffres ramassés */ chests = 0; /** navire en train d'être vidé : secondes */ work: { s: PShip; t: number } | null = null;
  private seen = new Set<PShip>(); private empty = new Set<PShip>(); private got = new Map<PShip, number>();
  constructor(private w: PWorld, private rich = 1, private say: (t: string, lvl: 0 | 1 | 2) => void = () => {}) {}
  /** Caisses à l'eau autour d'un point. */
  spill(x: number, z: number, n: number, gold: number, chests = 0, from: PShip | null = null) { const r = this.w.rng, all = n + chests; for (let i = 0; i < all; i++) { const a = (i / all) * 6.28 + r.range(-0.4, 0.4), d = r.range(6, 13 + all * 2.4); this.crates.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, n: i < n ? Math.max(1, Math.round(gold / n)) : 0, chest: i >= n, t: 0, from, vx: Math.cos(a) * 0.12, vz: Math.sin(a) * 0.12 }); } }
  /** Un navire dont on a ramassé quelque chose, ou tout vidé. */ taken(s: PShip) { return this.empty.has(s) || (this.got.get(s) ?? 0) > 0; }
  /** Reste-t-il quelque chose à prendre ? */ left() { return this.crates.length + this.w.ships.filter(s => this.full(s)).length; }
  /** Navire du roi capturé, encore plein. */ full(s: PShip) { return s.struck && !s.lost && !s.fuse && !this.empty.has(s) && (s.side === 1 || this.seen.has(s)); }
  /** Butin à moins de `d` mètres d'un point. */ near(p: { x: number; z: number }, d: number) { return this.crates.some(c => Math.hypot(c.x - p.x, c.z - p.z) < d) || this.w.ships.some(s => this.full(s) && Math.hypot(s.pos.x - p.x, s.pos.z - p.z) < d); }
  step(dt: number, me: PShip, danger: boolean) {
    const w = this.w; for (const s of w.ships) { if (s.side !== 1 || s.fuse) continue; if (s.struck) this.seen.add(s); if (!s.lost || this.empty.has(s)) continue; this.empty.add(s); if ((s as { eaten?: boolean }).eaten) continue; const v = value(s) * (s.broken ? 0.6 : 1); this.spill(s.pos.x, s.pos.z, Math.max(2, Math.min(6, Math.round(v / 28))), v, s.gold, s); s.gold = 0; }
    const R = me.spec.L * 0.5 + EPAVES.reach; let n = 0, c = 0; this.crates = this.crates.filter(o => { o.t += dt; o.x += o.vx * dt; o.z += o.vz * dt; if (me.alive && Math.hypot(o.x - me.pos.x, o.z - me.pos.z) < R) { if (o.chest) { c++; this.chests++; } else n += o.n; if (o.from) this.got.set(o.from, (this.got.get(o.from) ?? 0) + 1); return false; } return o.t < EPAVES.last && w.land.depth(o.x, o.z) > 0.2; });
    if (n || c) { this.haul += n; this.say(c ? `${c > 1 ? `${c} coffres repêchés` : 'Coffre repêché'}${n ? `, et ${n} pièces` : ''}` : `Repêché : ${n} pièces`, 0); }
    if (!me.alive) { this.work = null; return; } const s = w.ships.find(q => q !== me && this.full(q) && q.pos.distanceTo(me.pos) < (q.spec.L + me.spec.L) * 0.35 + EPAVES.side); if (!s) { this.work = null; return; }
    if (this.work?.s !== s) { this.work = { s, t: 0 }; this.say(danger ? `${s.name} est à prendre, mais l’ennemi est trop près` : `Restez le long de ${s.name} pour le vider`, 0); } if (danger) return; if (Math.abs(me.u) > EPAVES.slow) { me.halt(); return; } if ((this.work.t += dt) < EPAVES.time) return;
    const v = Math.round(value(s) * EPAVES.taken * this.rich); this.haul += v; this.chests += s.gold; this.say(`${s.name} est vidé : ${v} pièces${s.gold ? `, et ${s.gold} coffre${s.gold > 1 ? 's' : ''}` : ''}`, 1); s.gold = 0; this.empty.add(s); this.work = null;
  }
  /** Navire perdu : ce qui était à bord est perdu aussi. */ sink() { const n = this.haul; this.haul = this.chests = 0; return n; }
}
