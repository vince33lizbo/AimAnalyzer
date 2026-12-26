// Jeu avec un ami : règles de la bataille, sans affichage. Ne tourne que chez celui qui calcule ; l'autre en reçoit l'état.
import { AI, type PShip, PWorld } from '../pirate/sim';
import { Ile } from '../pirate/ile';
import type { PConfig } from '../pirate/game';
import { FIELDS, GUARD0, type Fleet, ISLE, LINE0, type Rules0, cost, homeOf, lands, spec, spot } from './flotte';
export type Cmd = 'attaque' | 'suivre' | 'cible' | 'repli' | 'ile';
export type Why = 'flotte' | 'trésor' | 'assaut' | 'temps' | 'abandon';
/** Durée au plus d'une bataille (s) ; désordre d'une flotte qui perd son amiral, et ses effets. */
export const CAP = 900, SHOCK = 40, MESS = 1.5, LEAD = 0.88;
/** Commandants de l'ordinateur, les mêmes dans les deux flottes : dispersion, lenteur à recharger. Part des dégâts subie par un joueur. */
const SKILL = 1.7, LAG = 1.25, GUARD = 0.5;
export interface Setup { rules: Rules0; seed: number; /** camp qui débarque (assaut) */ attacker: 0 | 1; fleets: [Fleet, Fleet] }
/** Réglages du mode pirate pour cette partie. */
export const config = (o: Setup): PConfig => { const f = FIELDS[o.rules.field]; return { ship: o.fleets[0].ships[0].id, fight: 'guerre', diff: 1, hour: f.hour, weather: f.weather, isles: true, seed: o.seed, land: lands(o.rules.aim, o.seed), /* vent de travers : aucun des deux ne part face au vent */ wind: o.seed % 2 ? Math.PI / 2 : -Math.PI / 2 }; };
/** Pose les deux flottes. Même ordre et mêmes numéros sur les deux appareils ; `flip` : écran de celui qui ne calcule pas. */
export function muster(w: PWorld, o: Setup, flip: boolean) {
  let id = 1; const flag: PShip[] = []; for (const side of [0, 1] as const) { const seen = new Map<string, number>(), L = o.fleets[side]; L.ships.forEach((b, i) => { const sp = spec(b.id)!, line = o.rules.aim === 'assaut' && side !== o.attacker ? GUARD0 : LINE0, at = spot(side, b, line), n = (seen.get(b.id) ?? 0) + 1; seen.set(b.id, n); let { x, z } = at; const out = side ? -1 : 1; /* jamais posé sur la terre */ for (let k = 0; k < 14 && !w.land.empty && w.land.depth(x, z) < sp.T + 4; k++) z += out * 25; const many = L.ships.filter(q => q.id === b.id).length > 1, s = w.add(b.id, flip ? 1 - side : side, (i === L.flag ? '⚑ ' : '') + sp.name + (many ? ` ${n}` : ''), x, z, at.h); s.id = id++; s.u = 4; if (i === L.flag) flag[side] = s; }); }
  return flag as [PShip, PShip];
}
export const makeIle = (o: Setup, flip: boolean) => { if (o.rules.aim === 'bataille') return null; const a = homeOf(0), b = homeOf(1); return new Ile(o.rules.aim, ISLE, flip ? [b, a] : [a, b], (flip ? 1 - o.attacker : o.attacker) as 0 | 1); };
/** Navires d'en face que ce camp a repérés : à portée de vue d'un des siens, et pas derrière une île. */
export function scout(w: PWorld, side: number, sight: number): Set<number> { const out = new Set<number>(), us = w.ships.filter(s => s.side === side && s.alive); for (const o of w.ships) if (o.side !== side) { for (const s of us) { const d = s.pos.distanceTo(o.pos); if (d < sight && (d < 90 || !w.hidden(s.pos, o.pos))) { out.add(o.id); break; } } } return out; }
interface Side { cmd: Cmd; focus: PShip | null; helm: PShip | null; flag: PShip | null; shock: number; seen: Set<number> }
export class Rules {
  side: [Side, Side]; ile: Ile | null; winner = -1; why: Why = 'flotte'; private t = 0; private down = new Map<PShip, number>(); private worth: Map<PShip, number>; private sight: number;
  constructor(public w: PWorld, public o: Setup) {
    const flag = muster(w, o, false), mk = (i: 0 | 1): Side => ({ cmd: 'attaque', focus: null, helm: flag[i], flag: flag[i], shock: 0, seen: new Set() }); this.side = [mk(0), mk(1)]; this.ile = makeIle(o, false); this.sight = FIELDS[o.rules.field].sight; this.worth = new Map(w.ships.map(s => [s, cost(s.spec)]));
    for (const s of w.ships) this.crew(s); for (const i of [0, 1] as const) this.hold(flag[i]); w.spot = (s, q) => this.side[s.side as 0 | 1].seen.has(q.id); this.look();
  }
  private crew(s: PShip) { s.guard = 1; s.lag = LAG; s.ai = new AI(SKILL, this.w.rng); s.helm = 0; s.repair = false; }
  private hold(s: PShip) { s.ai = null; s.guard = GUARD; s.lag = 1; s.repair = false; if (s.sail < 0.5) s.sail = 0.5; }
  up(i: number) { return this.w.ships.filter(s => s.side === i && s.alive); }
  value(i: number) { return this.up(i).reduce((a, s) => a + this.worth.get(s)! * (0.4 + 0.6 * s.health), 0); }
  /** Plus personne à la barre : tout le camp à l'ordinateur (essais). */ auto(i: 0 | 1) { const S = this.side[i]; if (S.helm) this.crew(S.helm); S.helm = null; }
  /** Un joueur prend la barre d'un autre de ses navires. */
  take(i: 0 | 1, s: PShip) { const S = this.side[i]; if (s.side !== i || !s.alive || s === S.helm) return false; if (S.helm?.alive) this.crew(S.helm); S.helm = s; this.hold(s); return true; }
  order(i: 0 | 1, c: Cmd, focus: PShip | null = null) { const S = this.side[i]; if (S.shock > 0) return false; S.cmd = c; S.focus = c === 'cible' && focus && focus.side !== i ? focus : null; return true; }
  /** Abandon, ou ami parti pour de bon. */ yield(i: 0 | 1) { if (this.winner < 0) { this.winner = 1 - i; this.why = 'abandon'; } }
  private look() { for (const i of [0, 1] as const) { const S = this.side[i]; S.seen = scout(this.w, i, this.sight); /* un porteur de coffre se voit de partout */ if (this.ile) for (const c of this.ile.chests) if (c.at === 'bord' && c.side !== i) S.seen.add(c.ship); } }
  /** À chaque pas de la simulation. */
  step(dt: number) {
    if (this.winner >= 0) return; const w = this.w; if (this.ile) { const r = this.ile.step(w.ships, dt); if (r >= 0) { this.winner = r; this.why = this.ile.goal === 'trésor' ? 'trésor' : this.ile.taken >= 1 ? 'assaut' : 'temps'; return; } }
    if ((this.t -= dt) > 0) return; const d = 0.25; this.t += d; this.look();
    for (const s of w.ships) if (s.struck && !s.lost) { const t = (this.down.get(s) ?? 0) + d; this.down.set(s, t); if (t > 20) s.lose(w); }
    for (const i of [0, 1] as const) { const S = this.side[i]; if (S.helm) { S.helm.guard = GUARD; S.helm.lag = 1; } S.shock = Math.max(0, S.shock - d); if (S.flag && !S.flag.alive) { S.flag = null; S.shock = SHOCK; S.cmd = 'attaque'; S.focus = null; } this.lead(i); }
    const a = this.up(0).length, b = this.up(1).length; if (!a || !b) { this.winner = a ? 0 : b ? 1 : this.value(0) >= this.value(1) ? 0 : 1; this.why = 'flotte'; return; }
    if (w.time > CAP) { const I = this.ile, k = I && I.won[0] !== I.won[1] ? I.won[0] - I.won[1] : this.value(0) - this.value(1); this.winner = k >= 0 ? 0 : 1; this.why = 'temps'; }
  }
  /** Consignes à chaque navire de l'ordinateur. */
  private lead(i: 0 | 1) {
    const S = this.side[i], w = this.w, L = this.up(i).filter(s => s.ai), k = S.shock > 0 ? MESS : S.flag ? LEAD : 1, foe = w.ships.filter(s => s.side !== i && S.seen.has(s.id) && s.alive), H = homeOf(i); if (S.cmd === 'cible' && !S.focus?.alive) { S.cmd = 'attaque'; S.focus = null; } if (S.cmd === 'suivre' && !S.helm?.alive) S.cmd = 'attaque';
    /* à l'île : pour les coffres, trois navires rapides suffisent, les autres couvrent ; pour l'assaut, tout le monde */ const crew = S.cmd === 'ile' && this.ile ? (this.ile.goal === 'assaut' ? L : [...L].sort((a, b) => this.ile!.cargo(b) - this.ile!.cargo(a) || b.spec.v - a.spec.v || a.id - b.id).slice(0, 3)) : [];
    /* défendre l'île : attendre à côté, puis tomber sur ceux qui débarquent */ const guard = this.ile?.goal === 'assaut' && i !== this.o.attacker;
    let n = 1; for (const s of L) {
      s.lag = LAG * k; const A = s.ai!, o = A.order; A.skill = SKILL * k; o.focus = S.cmd === 'cible' ? S.focus : null; o.follow = S.cmd === 'suivre' ? S.helm : null; o.slot = n++; o.go = null;
      if (S.cmd === 'repli') { const q = o.slot, x = H.x + (q % 2 ? -1 : 1) * Math.ceil(q / 2) * 55, z = H.z, r = Math.hypot(x - s.pos.x, z - s.pos.z); o.go = { x, z, stop: r < 45 }; if (s.calm && s.health < 0.9) s.repair = true; } else if (crew.includes(s)) o.go = guard && foe.some(q => this.ile!.ashore(q)) ? null : this.ile!.errand(s);
      else if (this.ile?.cargo(s)) o.go = this.ile.errand(s); else if (!foe.length && !o.follow) { /* personne en vue : on va chercher l'ennemi en contournant le milieu */ const q = s.id % 2 ? 1 : -1, z = i ? 330 : -330, past = i ? s.pos.z > 60 : s.pos.z < -60; o.go = past ? { x: q * 120 * Math.cos(w.time / 40), z, stop: false } : { x: q * 330, z: i ? 90 : -90, stop: false }; }
    }
  }
  /** Où en est la partie. `flip` : pour l'ami, son camp à lui d'abord. */
  pack(flip: boolean) { const f = (i: 0 | 1) => { const S = this.side[i]; return [S.helm?.id ?? 0, S.flag?.id ?? 0, Math.ceil(S.shock), S.cmd] as [number, number, number, Cmd]; }; return { a: f(flip ? 1 : 0), b: f(flip ? 0 : 1), i: this.ile?.pack(flip) ?? null, w: this.winner < 0 ? -1 : flip ? 1 - this.winner : this.winner, y: this.why }; }
}
export type RulesState = ReturnType<Rules['pack']>;
