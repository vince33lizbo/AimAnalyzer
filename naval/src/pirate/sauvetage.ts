// Mode pirate sur PC : les hommes d'un navire qui coule se jettent à l'eau, et les navires de l'ordinateur viennent les repêcher.
// Les deux camps le font pour les leurs. Le joueur n'a rien à faire : son propre équipage est secouru aussi.
import { clamp } from '../sim/core';
import { TRAITS } from './caracteres';
import { SAGA } from './saga';
import type { PShip, PWorld } from './sim';

/** Réglages : secondes avant les premières noyades, puis durée pour perdre tout le monde ; détour au plus (m) ; portée des canots (m) ; vitesse au plus pour embarquer ; canots à l'eau, puis chargement (s) ; temps laissé à un sauveteur ; ennemis qui rendent l'endroit trop dangereux. */
export const HELP = { calm: 90, drown: 150, far: 460, reach: 62, slow: 6.5, ready: 4, load: 13, patience: 85, hot: 1.5 };
/** Hommes à l'eau, comptés par navire d'origine : un sauveteur qui coule remet les siens et ses rescapés à la mer. */
type Souls = Map<PShip, number>;
export interface Raft { id: number; from: PShip; side: number; x: number; z: number; /** largeur du groupe (m) */ r: number; t: number; souls: Souls; /** hommes au départ */ n0: number; by: PShip | null; /** depuis l'envoi du sauveteur */ since: number; /** hommes embarqués par ce sauveteur */ got: number; /** secondes pendant lesquelles les canots font la navette */ row: number; /** déjà essayé, en vain */ failed: PShip[] }
const sum = (m: Souls) => { let n = 0; for (const k of m.values()) n += k; return n; };
const put = (m: Souls, s: PShip, n: number) => m.set(s, (m.get(s) ?? 0) + n);

export class Rescue {
  rafts: Raft[] = []; /** rescapés à bord de chaque sauveteur */ aboard = new Map<PShip, Souls>(); /** repêchés par camp, pour le bilan */ saved: [number, number] = [0, 0];
  /** dernier navire du joueur à avoir sombré */ private own: PShip | null = null; private seen = new Set<PShip>(); private t = 0; private next = 1;
  constructor(private w: PWorld) {}
  left(r: Raft) { return sum(r.souls); }
  /** Ce navire est en train de porter secours. */ has(s: PShip) { return this.rafts.some(r => r.by === s); }
  /** Un navire sombre : son équipage, et ceux qu'il avait repêchés, se retrouvent à l'eau. */
  sink(s: PShip) {
    if (this.seen.has(s) || s.side > 1 || s.fuse) return; this.seen.add(s); if (s === this.w.tally.me) this.own = s; const k = s.broken ? SAGA.blast : 1, souls: Souls = new Map([[s, s.broken ? s.spec.crew * k : Math.min(s.spec.crew, s.crew + s.hurtMen)]]), held = this.aboard.get(s); if (held) { for (const [o, n] of held) put(souls, o, n * k); this.saved[s.side] -= sum(held); this.aboard.delete(s); }
    const n0 = sum(souls); if (n0 < 1) return; /* du bord opposé à l'ennemi le plus proche */ let foe: PShip | null = null, fd = 1e9; for (const o of this.w.ships) if (o.side !== s.side && o.alive) { const d = o.pos.distanceTo(s.pos); if (d < fd) { fd = d; foe = o; } } const q = foe && (foe.pos.x - s.pos.x) * -s.fz + (foe.pos.z - s.pos.z) * s.fx > 0 ? -1 : 1, off = q * (s.spec.B * 0.5 + 15);
    this.rafts.push({ id: this.next++, from: s, side: s.side, x: s.pos.x - s.fz * off, z: s.pos.z + s.fx * off, r: 5 + Math.sqrt(n0) * 0.6, t: 0, souls, n0, by: null, since: 0, got: 0, row: 0, failed: [] });
  }
  /** Marins de `s` qui rentreront : ceux qu'on a repêchés, et une partie de ceux qui flottent encore. Rien si le navire n'a pas sombré. */
  back(s: PShip): number | null { if (!this.seen.has(s)) return null; let n = 0; for (const m of this.aboard.values()) n += m.get(s) ?? 0; for (const r of this.rafts) n += (r.souls.get(s) ?? 0) * SAGA.rescue; return Math.min(s.spec.crew, n); }
  step(dt: number) {
    const w = this.w; if (!this.rafts.length) return; for (const r of this.rafts) this.live(r, dt); this.rafts = this.rafts.filter(r => { if (this.left(r) >= 0.5) return true; this.free(r); return false; });
    if ((this.t -= dt) > 0) return; this.t = 1; for (const side of [0, 1]) { const mine = w.ships.filter(s => s.side === side && s.alive && !s.fuse && !s.out), most = mine.length < 3 ? 1 : clamp(Math.round(mine.length / 6), 1, 3); let busy = this.rafts.filter(r => r.side === side && r.by).length; for (const r of this.rafts.filter(r => r.side === side && !r.by).sort((a, b) => this.left(b) - this.left(a))) { if (busy >= most) break; if (this.send(r, mine)) busy++; } }
  }
  /** Les hommes dérivent, fatiguent, et embarquent si un des leurs s'est arrêté près d'eux. */
  private live(r: Raft, dt: number) {
    const w = this.w; r.t += dt; r.x += Math.sin(w.windTo) * 0.25 * dt; r.z -= Math.cos(w.windTo) * 0.25 * dt; if (r.t > HELP.calm && !r.row) { const n = (r.n0 / HELP.drown) * dt, all = this.left(r); for (const [s, k] of r.souls) r.souls.set(s, Math.max(0, k - (n * k) / Math.max(all, 1e-6))); }
    const s = r.by; if (!s) return; r.since += dt; const o = s.ai?.order; if (!o || !s.alive || s.side !== r.side || s.health < (r.row ? 0.22 : 0.32) || r.since > HELP.patience + (r.row ? 25 : 0)) { r.failed.push(s); this.free(r); return; }
    const d = Math.hypot(r.x - s.pos.x, r.z - s.pos.z), near = d < HELP.reach + s.spec.L * 0.5; o.to = { x: r.x, z: r.z }; /* on coupe les voiles assez tôt pour s'arrêter à côté d'eux, pas dessus */ o.pace = d < s.spec.L * 0.5 + 32 + s.u * 4 ? 0 : d < 130 ? 0.5 : 1;
    if (!near || s.u > HELP.slow) return; r.row += dt; const all = this.left(r), n = Math.min(all, (r.n0 / HELP.load) * dt); if (r.row < HELP.ready) return; /* le temps de mettre les canots à l'eau */ let m = this.aboard.get(s); if (!m) this.aboard.set(s, (m = new Map())); for (const [k, v] of r.souls) { const q = (n * v) / all; r.souls.set(k, v - q); put(m, k, q); } r.got += n; this.saved[r.side as 0 | 1] += n;
    if (all - n < 0.5) { const N = Math.round(r.got); if (N) { w.note(s, `a repêché ${N} marin${N > 1 ? 's' : ''} ${de(r.from.name)}`, 0); const me = w.tally.me; if (r.from === this.own) w.staff.say(`${s.name} a repêché ${N} de vos marins`, 0, 0); else if (me?.side === r.side && N > 25) w.staff.say(`${s.name} a repêché ${N} marins ${de(r.from.name)}`, 0); } }
  }
  private free(r: Raft) { const s = r.by; r.by = null; r.since = r.got = r.row = 0; if (!s?.ai) return; const o = s.ai.order; o.to = null; o.pace = undefined; s.ai.mull = 0; }
  /** Choisit qui y va : un navire proche, léger, en bon état, qui n'est pas pris dans un duel. Les capitaines loyaux y vont plus volontiers. */
  private send(r: Raft, mine: PShip[]) {
    const w = this.w; let hot = 0; for (const o of w.ships) if (o.side !== r.side && o.alive && !o.out && Math.hypot(o.pos.x - r.x, o.pos.z - r.z) < 170) hot += o.spec.L > 26 ? 1 : 0.5; if (hot >= HELP.hot) return false;
    let B: PShip | null = null, bv = 1e9; for (const s of mine) { const a = s.ai, o = a?.order; if (!a || !o || o.to || o.wait || o.follow || a.back || s.gold || r.failed.includes(s) || s.health < 0.45 || s.rig < 0.45 || s.steer < 0.5 || w.linked(s).length) continue; const d = Math.hypot(s.pos.x - r.x, s.pos.z - r.z); if (d > HELP.far) continue; /* un duel serré ne s'abandonne pas */ const duel = s.near < 90 && d > 110 ? 160 : 0, v = (d + 60 + duel + s.spec.L * 2.5) / Math.sqrt(TRAITS[a.temper ?? 'loyal'].care); if (v < bv) { bv = v; B = s; } }
    if (!B) return false; r.by = B; r.since = r.got = r.row = 0; B.ai!.order.to = { x: r.x, z: r.z }; B.ai!.order.pace = 1; if (r.from === this.own) w.staff.say(`${B.name} vient chercher votre équipage`, 0, 0); return true;
  }
}
const de = (t: string) => (/^[AEIOUYÉH]/.test(t) && !/^(HMS|Henry)/.test(t) ? `d’${t}` : /^Le /.test(t) ? `du ${t.slice(3)}` : `de ${t}`);
