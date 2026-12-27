// Mode pirate : les ruses du plus faible, valables dans les deux camps. Faire le mort puis tirer à bout portant, recharger à couvert,
// démâter plus gros que soi puis l'agripper, et emporter un navire chargé d'or pendant que les autres font écran.
import { wrapPi } from '../sim/core';
import type { PShip, PWorld } from './sim';

/** Faire le mort : état du navire (plus bas, plus haut), jugement voulu, distance du réveil (m), durée au plus (s), chance de tenter. */
export const DEAD = { low: 0.2, high: 0.62, wit: 0.7, wake: 62, hold: 40, odds: 0.45 };
/** Force d'un navire, en gros : pièces, hommes et taille, d'après son état. */
export const might = (s: PShip) => s.spec.L ** 1.5 * (0.35 + 0.65 * s.health) * (0.3 + (0.7 * s.gunsOk) / Math.max(1, s.guns.length));

export class Tricks {
  /** navires qui font le mort */ dead = new Map<PShip, { foe: PShip; until: number; hp: number }>(); private tried = new Set<PShip>();
  /** navires de l'ordinateur qui emportent un navire chargé d'or */ haul = new Map<PShip, PShip>(); /** ruses réussies, pour les essais */ sprung = 0;
  constructor(private w: PWorld, private say: (msg: string, lvl: 0 | 1 | 2, wait?: number) => void) {}
  /** Une fois par seconde : qui tient un navire au trésor ? */
  step() { const w = this.w; this.haul.clear(); if (!w.ropes.length) return; for (const r of w.ropes) if (r.state === 'prise' && !r.dead && r.to.gold && r.to.alive && r.from.side !== r.to.side && r.from.ai && r.from.alive) this.haul.set(r.from, r.to); }
  /** Intérêt de `o` pour un ami de celui qui emporte la prise : on arrête d'abord ceux qui viennent la reprendre. */
  screen(s: PShip, o: PShip) { for (const [h, g] of this.haul) if (h !== s && h.side === s.side && o !== g && h.pos.distanceTo(s.pos) < 420) { const d = o.pos.distanceTo(h.pos); if (d < 260) return o.ai && o.ai.target !== h ? 0.8 : 0.5; } return 1; }
  /** Cap pour emporter la prise : loin de ceux qui viennent la reprendre, vers les siens. */
  tow(s: PShip): number | null {
    const w = this.w, g = this.haul.get(s); if (!g) return null; let x = 0, z = 0; for (const o of w.ships) { if (o === s || o === g || !o.alive || o.out) continue; const dx = s.pos.x - o.pos.x, dz = s.pos.z - o.pos.z, d = Math.hypot(dx, dz) || 1; if (d > 420) continue; const k = (o.side === s.side ? -0.5 : o === w.tally.me ? 1.8 : 1) / (d + 40); x += (dx / d) * k; z += (dz / d) * k; } return x || z ? Math.atan2(x, -z) : null;
  }
  /** Vrai tant que le navire fait le mort : ni voile, ni barre, ni canon. Une fois par navire. */
  corpse(s: PShip, foes: PShip[], dt: number, wit: number, bold: number): boolean {
    const w = this.w, q = this.dead.get(s); if (q) {
      const T = foes.reduce((a, b) => (a.pos.distanceToSquared(s.pos) < b.pos.distanceToSquared(s.pos) ? a : b)), d = T.pos.distanceTo(s.pos) - (T.spec.L + s.spec.L) * 0.35, abeam = Math.abs(Math.sin(Math.atan2(T.pos.x - s.pos.x, -(T.pos.z - s.pos.z)) - s.heading)) > 0.75, hit = s.health < q.hp - 0.12, close = d < DEAD.wake && (abeam || d < 25);
      if (!close && !hit && w.time < q.until && s.flood < 0.36) return true; this.dead.delete(s); if (!close) return false; this.sprung++; w.note(s, 'faisait le mort !', 2); const me = w.tally.me; if (T === me && !me.ai) this.say(`${s.name} faisait le mort ! Il vous attendait`, 2, 0); else if (me && T.side === me.side) this.say(`${s.name} faisait le mort et surprend ${T.name}`, 1, 0); s.ai!.strike(T); return false; }
    const h = s.health; if (h > DEAD.high || h < DEAD.low || wit < DEAD.wit || s.fuse || s.gold || s.flood > 0.3 || this.tried.has(s) || (w.time + s.id) % 1 > dt || s.near > 230 || s.near < 45 || w.linked(s).length || s.gunsOk < s.guns.length * 0.4) return false;
    const T = foes.find(o => o.pos.distanceTo(s.pos) < 230 && might(o) > might(s) * 1.3); if (!T) return false; this.tried.add(s); if (!w.rng.chance(DEAD.odds * bold) || [...this.dead.keys()].some(o => o.side === s.side)) return false; this.dead.set(s, { foe: T, until: w.time + DEAD.hold, hp: h }); w.note(s, 'semble à la dérive', 0); return true;
  }
  /** Ce qui peut arrêter un boulet autour de lui : carcasses et navires du camp de sa cible. */
  shields(s: PShip, T: PShip) { return this.w.ships.filter(o => o !== s && o !== T && o.afloat && !o.fuse && (o.wreck || o.side === T.side) && o.spec.L > s.spec.L * 0.8 && Math.abs(o.pos.x - s.pos.x) < 220 && Math.abs(o.pos.z - s.pos.z) < 220).slice(0, 4); }
}
/** `b` est-il caché de `a` par un des écrans ? Places dans `t` secondes. */
export function covered(ax: number, az: number, bx: number, bz: number, L: PShip[], t: number) { const dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz) || 1; for (const o of L) { const ox = o.pos.x + o.fx * o.u * t - bx, oz = o.pos.z + o.fz * o.u * t - bz, al = (ox * dx + oz * dz) / d; if (al > 8 && al < d - 8 && Math.abs(ox * dz - oz * dx) / d < o.spec.L * (0.15 + 0.3 * Math.abs(Math.sin(wrapPi(Math.atan2(dx, -dz) - o.heading))))) return true; } return false; }
