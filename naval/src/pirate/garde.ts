// Mode pirate : la place du joueur dans sa flotte. Il est le chef : deux ou trois navires restent près de lui, les autres accourent
// quand il est en danger, tapent sur la proie qu'il a choisie, dégagent sa ligne de tir, et vengent son navire s'il sombre.
import { clamp } from '../sim/core';
import type { PShip, PWorld } from './sim';

/** Réglages : gardes au plus, distance où l'on entend l'appel du chef (m), durée d'un serment (s), attente entre deux appels, temps pendant lequel sa proie reste désignée, distance à laquelle l'ennemi le voit venir sur son or (m). */
export const COURT = { guards: 3, hear: 460, oath: 24, cool: 20, prey: 16, shield: 320 };

export class Court {
  /** navires qui restent près de lui */ guards: PShip[] = []; /** ce que chacun a juré d'abattre */ private oaths = new Map<PShip, { foe: PShip; until: number }>();
  private prey: PShip | null = null; private till = 0; /** danger couru par le chef, 0 à 1 */ danger = 0; private cool = 0; private last: PShip | null = null; private met = false; private pickT = 0;
  constructor(private w: PWorld, private say: (msg: string, lvl: 0 | 1 | 2, wait?: number) => void) {}
  /** Le navire du joueur, s'il le commande lui-même. */ get chief(): PShip | null { const m = this.w.tally.me; return m && m.alive && !m.ai ? m : null; }
  /** Le chef tire sur `o` : ses amis l'ont vu. */ point(o: PShip) { this.prey = o; this.till = this.w.time + COURT.prey; }
  /** Navire que `o` menace : sa cible s'il est mené par l'ordinateur ; pour le joueur, celui qu'il canonne, sinon un navire chargé d'or qu'il approche. */
  threat(o: PShip): PShip | null { if (o.ai) return o.ai.target; if (o !== this.w.tally.me || !COURT.shield) return null; const m = this.mark; if (m && m.side !== o.side) return m; let b: PShip | null = null, bd = COURT.shield; for (const g of this.w.ships) if (g.gold && g.side !== o.side && g.alive && !g.out) { const d = g.pos.distanceTo(o.pos); if (d < bd) { bd = d; b = g; } } return b; }
  get mark() { return this.prey?.alive && this.w.time < this.till ? this.prey : null; }
  /** Ennemi juré de ce navire. */ oath(s: PShip) { const q = this.oaths.get(s); if (!q) return null; if (this.w.time > q.until || !q.foe.alive || q.foe.out || q.foe.side === s.side) { this.oaths.delete(s); return null; } return q.foe; }
  /** Intérêt d'un ennemi `o` pour un allié `s` du chef : multiplie sa distance, donc plus c'est petit, plus il est visé. */
  pull(s: PShip, o: PShip) {
    const c = this.chief; if (!c || c.side !== s.side) return 1; let k = 1; if (o.ai?.target === c) k *= 0.75 - 0.3 * this.danger; if (o === this.mark) k *= 0.75; if (this.guards.includes(s)) k *= clamp(0.55 + o.pos.distanceTo(c.pos) / 420, 0.6, 1.7); return k;
  }
  /** Une fois par seconde. */
  step() {
    const w = this.w, me = this.chief; if (this.last && this.last !== me && this.last.lost) this.avenge(this.last); this.last = me; this.cool--; if (!me) { this.guards = []; this.danger = 0; return; }
    const fit = (s: PShip) => s.side === me.side && s !== me && s.alive && !!s.ai && !s.fuse && !s.gold && !s.ai.back && !s.ai.order.to && !s.ai.order.wait && s.health > 0.5 && s.rig > 0.45, mine = w.ships.filter(fit);
    this.guards = this.guards.filter(fit); const want = Math.min(COURT.guards, mine.length < 5 ? +(mine.length > 1) : Math.floor(mine.length / 5)); if (--this.pickT < 0 && this.guards.length < want) { this.pickT = 6; const L = mine.filter(s => !this.guards.includes(s) && s.pos.distanceTo(me.pos) < COURT.hear).sort((a, b) => this.worth(b, me) - this.worth(a, me)).slice(0, want - this.guards.length); this.guards.push(...L); if (L.length && !this.met) { this.met = true; this.say(`${list(this.guards)} rest${this.guards.length > 1 ? 'ent' : 'e'} près de vous, chef`, 0, 0); } }
    const foes = w.staff.attackers(me).filter(s => s.pos.distanceTo(me.pos) < 270), tied = w.linked(me).filter(s => s.side !== me.side && s.alive); this.danger = clamp((foes.length - 1) * 0.3 + (tied.length ? 0.5 : 0) + (foes.length ? 1.2 * Math.max(0, 0.75 - me.health) : 0), 0, 1); if (this.danger < 0.5 || this.cool > 0) return;
    /* à l'aide ! les plus proches lâchent ce qu'ils font */ const from = [...tied, ...foes.filter(s => !tied.includes(s)).sort((a, b) => a.pos.distanceToSquared(me.pos) - b.pos.distanceToSquared(me.pos))]; if (!from.length) return; const L = mine.filter(s => !this.oath(s) && s.pos.distanceTo(me.pos) < COURT.hear).sort((a, b) => a.pos.distanceToSquared(me.pos) - b.pos.distanceToSquared(me.pos)).slice(0, this.danger > 0.8 ? 4 : 3); if (!L.length) return;
    this.cool = COURT.cool; L.forEach((s, i) => this.swear(s, from[i % from.length], COURT.oath)); this.say(`${list(L)} vien${L.length > 1 ? 'nent' : 't'} à votre secours !`, 1, 0);
  }
  /** Gros, proche et solide : un bon garde. */ private worth(s: PShip, me: PShip) { return Math.min(s.spec.L, 42) * 3 * s.health - s.pos.distanceTo(me.pos) * 0.25; }
  private swear(s: PShip, foe: PShip, t: number) { this.oaths.set(s, { foe, until: this.w.time + t }); s.ai!.t = 0; s.ai!.mull = 0; }
  private avenge(old: PShip) { const w = this.w, K = old.sunkBy; this.guards = []; this.cool = 0; if (!K?.alive || K.out || K.side === old.side) return; const L = w.ships.filter(s => s.side === old.side && s.alive && s.ai && !s.fuse && !s.ai.back && !s.ai.order.to && !s.ai.order.wait && s.health > 0.4 && s.pos.distanceTo(K.pos) < COURT.hear).sort((a, b) => a.pos.distanceToSquared(K.pos) - b.pos.distanceToSquared(K.pos)).slice(0, 5); if (!L.length) return; for (const s of L) this.swear(s, K, 32); this.say(`Ils ont vu couler leur chef : ${L.length > 1 ? `${L.length} navires foncent` : `${L[0].name} fonce`} sur ${K.name} !`, 2, 0); }
}
const list = (L: PShip[]) => (L.length < 2 ? (L[0]?.name ?? '') : `${L.slice(0, -1).map(s => s.name).join(', ')} et ${L[L.length - 1].name}`);
