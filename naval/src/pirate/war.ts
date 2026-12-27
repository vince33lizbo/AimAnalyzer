// Guerre totale pirate : deux flottes entières présentes dès le début, ordres, relève quand on perd son navire.
import { clamp } from '../sim/core';
import { CORSAIRS, GIANTS, GIANTS_ROYAL, LEVIATHAN, ROYALS, SMALL } from './fleet';
import type { Pirate } from './game';
import { view } from '../ui/view';
import { trio } from './chasse';
import { AI, type PShip } from './sim';
import type { PSpec } from './specs';
/** Bateaux par camp, grands et petits mêlés, sur téléphone et sur ordinateur : tous là dès le début, aucun renfort. */
export const LINE = 24, LINE_PC = 32;
/** Bataille de géants : moins de navires, mais les plus gros de l'époque. */
export const LINE_G = 12, LINE_G_PC = 17; /** les vaisseaux du roi, plus puissants, sont moins nombreux */ const KING = 0.73;
/** Par difficulté : jugement des capitaines du roi, et combien d'entre eux s'en prennent au joueur à la fois. */
export const WIT = [0.4, 0.8, 1], PRESS = [2, 3, 4.5];
export type Order = 'attaque' | 'suivre' | 'cible';
export const ORDERS: Record<Order, { name: string; say: string }> = { attaque: { name: 'À l’attaque', say: 'Chaque navire choisit son adversaire' }, suivre: { name: 'Suivez-moi', say: 'La flotte se range derrière vous' }, cible: { name: 'Tous sur ma cible', say: 'Toute la flotte vise le navire que vous regardez' } };
export class Armada {
  /** navires par camp */ line: number; /** navires du roi au départ */ size: number; order: Order = 'attaque'; /** choix d'un nouveau navire en cours : secondes avant la relève d'office */ pick = 0; private focus: PShip | null = null; private down = new Map<PShip, number>(); private away = 0; private names = new Map<string, number>();
  constructor(private g: Pirate, ship: string, /** part de notre flotte présente */ part = 1) {
    this.names.set(ship + 0, 1); if (g.c.chapter) { /* aventure : la mer est vide, le chapitre met les navires à l'eau (sortie.ts) */ this.line = 8; this.size = 0; return; } if (g.c.hunt) { this.line = 12; trio(this, ship, g.c.seed, view.touch); this.size = this.count(); return; } const mine = CORSAIRS.filter(s => s.id !== ship), turn = <T,>(L: T[], n: number) => [...L.slice(n % L.length), ...L.slice(0, n % L.length)]; /* le Léviathan vaut une petite flotte : le roi envoie des géants en plus */ const levi = ship === LEVIATHAN.id, big = levi ? GIANTS_ROYAL.slice(0, 3) : ROYALS.filter(s => s.tier! > 3), rest = ROYALS.filter(s => s.tier! < 4);
    const big_ = !!g.c.giants, line = (this.line = big_ ? clamp(view.touch ? LINE_G : LINE_G_PC, 4, g.c.line ?? 60) : clamp(g.c.line ?? (view.touch ? LINE : LINE_PC), 4, 60)), nb = Math.min(line - 2, Math.max(8, Math.round(line / 3))), fill = (L: PSpec[], k: number) => Array.from({ length: k }, (_, i) => L[i % L.length]);
    if (big_) { /* géants : deux rangs espacés, chacun son type à tour de rôle */ const own = GIANTS.filter(s => s.id !== ship); const F = [fill([GIANTS.find(s => s.id === ship) ?? own[0], ...turn(own, g.c.seed)], line), fill(turn(GIANTS_ROYAL, g.c.seed), Math.round(line * (levi ? 0.84 : KING)))]; for (const side of [1, 0] as const) for (let i = side ? 0 : 1, m = F[side].length; i < m; i++) { if (!side && i >= m * part) break; const row = Math.ceil(m / 2), r = Math.floor(i / row), q = i % row, k = q % 2 ? -(q + 1) / 2 : q / 2, x = k * 118 + (r % 2) * 59, z = r * 125 + (Math.abs(k) % 2) * 26; if (side) this.add(1, F[1][i], x, -245 - z, Math.PI); else this.add(0, F[0][i], x, 235 + z, 0); } this.size = this.count(); return; }
    const L = [SMALL[3], SMALL[0], SMALL[2], SMALL[1], SMALL[0], SMALL[2]], F = [[null, ...fill(turn(mine, g.c.seed), nb - 1)], [...big, ...fill(turn(rest, g.c.seed), nb - big.length)]] as (PSpec | null)[][], sm = fill(L, line - nb);
    // les grands au centre de la première ligne, les petits en rangs autour d'eux
    for (const side of [1, 0] as const) { const place = (sp: PSpec, x: number, z: number) => (side ? this.add(1, sp, x, -225 - z, Math.PI) : this.add(0, sp, x, 235 + z, 0)); for (let i = side ? 0 : 1; i < nb; i++) place(F[side][i]!, (i % 2 ? -(i + 1) / 2 : i / 2) * 92, (i % 2) * 36); const row = Math.max(6, Math.ceil(sm.length / 2)); for (let i = 0; i < sm.length; i++) { if (!side && nb + i >= line * part) break; const q = i % row, r = Math.floor(i / row), k = q % 2 ? -(q + 1) / 2 : q / 2; place(sm[i], k * 56 + (r % 2) * 28, (r ? 85 + (r - 1) * 60 : -62) + (Math.abs(k) % 2) * 14); } }
    this.size = this.count();
  }
  private count() { return this.g.w.ships.filter(s => s.side === 1 && !s.fuse).length; }
  /** Met un navire à l'eau, confié à l'ordinateur. */
  add(side: 0 | 1 | 2, kind: PSpec | string, x: number, z: number, h: number) { const sp = typeof kind === 'string' ? SMALL.find(s => s.id === kind)! : kind, g = this.g, land = g.w.land; for (let k = 0; k < 12 && !land.empty && land.depth(x, z) < 14; k++) { x *= 0.8; z *= 0.95; } const id = sp.id + side, c = (this.names.get(id) ?? 0) + 1; this.names.set(id, c); const s = g.w.add(sp.id, side, SMALL.includes(sp) ? `${sp.name} ${c}` : c > 1 ? `${sp.name} ${'I'.repeat(Math.min(c, 3))}` : sp.name, x, z, h); s.u = 5; this.crew(s); return s; }
  /** Confie un navire à l'ordinateur. */ crew(s: PShip) { s.guard = 1; s.lag = s.side ? g0.lag[this.g.c.diff] : 2.4; s.ai = new AI(s.side ? g0.skill[this.g.c.diff] : 2, this.g.w.rng, s.side ? WIT[this.g.c.diff] : 0.8); }
  up(side: number) { return this.g.w.ships.filter(s => s.side === side && s.alive && !s.fuse && !s.out); }
  left(side: 0 | 1 | 2) { return this.up(side).length; }
  /** Alliés à commander, le plus utile d'abord : en état, bien armé, proche. */
  /** Alliés à qui donner des ordres, du plus vaillant au plus abîmé. */ mates() { const p = this.g.p, val = (s: PShip) => s.gunsOk * (1 - s.flood) * (0.4 + 0.6 * s.rig) * (0.4 + (0.6 * s.crew) / s.spec.crew) - s.pos.distanceTo(p.pos) * 0.02; return this.up(0).filter(s => s !== p && !s.ai?.order.to).sort((a, b) => val(b) - val(a)); }
  /** Navires dont le joueur peut prendre la barre. Dans l'aventure, aucun : il n'a que le sien, même coulé. */ choices(): PShip[] { return this.g.c.chapter ? [] : this.mates(); }
  /** Prend la barre de `s`. Dans l'aventure, seul le récit le peut (`tale`, chapitre de la Passe). */ take(s: PShip, tale = false) { const old = this.g.p; if ((this.g.c.chapter && !tale) || !s.alive || s === old) return; old.helm = 0; old.repair = false; if (old.alive) this.crew(old); this.pick = 0; this.g.board(s); this.g.hud.choose(null); this.g.hud.say(`${old.alive ? 'Vous prenez la barre' : 'Votre nouveau navire'} : ${s.name}`, 1); }
  set(o: Order) { const no = this.g.foot?.flag.mute(); if (no) { this.g.hud.say(no, 0); return; } this.order = o; if (o === 'cible') { this.focus = this.g.lock ?? this.g.w.ships.filter(s => s.side > 0 && s.alive && !s.out).sort((a, b) => a.pos.distanceTo(this.g.p.pos) - b.pos.distanceTo(this.g.p.pos))[0] ?? null; } this.g.hud.say(o === 'cible' && this.focus ? `Toute la flotte sur : ${this.focus.name}` : ORDERS[o].say, 1); }
  /** Rend 1 ou -1 quand la bataille est gagnée ou perdue. */
  step(dt: number): number {
    const g = this.g, w = g.w, hud = g.hud; g.fires?.step(dt); if (this.order === 'cible' && !this.focus?.alive) this.order = 'attaque';
    let k = 1; for (const s of w.ships) if (s.side === 0 && s.ai && s !== g.p) { const o = s.ai.order; o.focus = this.order === 'cible' ? this.focus : null; o.follow = this.order === 'suivre' && g.p.alive ? g.p : null; o.slot = k++; }
    // un navire rendu est sabordé : la mer se dégage
    for (const s of w.ships) if (s.struck && !s.lost) { const t = (this.down.get(s) ?? 0) + dt; this.down.set(s, t); if (t > (this.line > 12 ? 14 : 28)) { s.lose(w); this.down.delete(s); } }
    /* la chasse au Kraken et l'aventure ont leur propre fin */ if (!g.c.hunt && !g.c.chapter && !this.left(1)) return 1; if (!this.left(0)) return -1;
    /* à l'abordage, la perte du navire n'arrache pas le joueur au combat */ if (g.foot?.busy) { this.away = 0; return 0; }
    if (!g.p.alive) { const L = this.choices(); if (!L.length) return 0; this.away += dt; /* le temps de voir sombrer le sien */ if (this.away < 3.6) return 0; if (g.sky?.on) this.take(L[0]); else if (!this.pick) { this.pick = 9; hud.choose(L.slice(0, 4)); } else if ((this.pick -= dt) <= 0) this.take(L[0]); } else this.away = 0; return 0;
  }
}
/** Difficulté (mieux placés, les navires tirent bien plus souvent : le rechargement compense) : lenteur à recharger et dispersion des navires du roi. */
const g0 = { lag: [3.6, 2.7, 2.05], skill: [3.4, 2.3, 1.3] };
