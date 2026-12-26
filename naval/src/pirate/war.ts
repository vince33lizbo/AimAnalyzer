// Guerre totale pirate : deux flottes entières, réserves qui montent en ligne, ordres, relève quand on perd son navire.
import { clamp } from '../sim/core';
import { CORSAIRS, GIANTS, GIANTS_ROYAL, ROYALS, SMALL } from './fleet';
import type { Pirate } from './game';
import { view } from '../ui/view';
import { AI, type PShip } from './sim';
import type { PSpec } from './specs';
/** Bateaux en ligne par camp, grands et petits mêlés, sur téléphone et sur ordinateur ; les autres attendent en réserve. */
export const LINE = 24, LINE_PC = 24;
/** Bataille de géants : moins de navires, mais les plus gros de l'époque. */
export const LINE_G = 11, LINE_G_PC = 13; /** les vaisseaux du roi, plus puissants, sont moins nombreux */ const KING = 0.73;
export type Order = 'attaque' | 'suivre' | 'cible';
export const ORDERS: Record<Order, { name: string; say: string }> = { attaque: { name: 'À l’attaque', say: 'Chaque navire choisit son adversaire' }, suivre: { name: 'Suivez-moi', say: 'La flotte se range derrière vous' }, cible: { name: 'Tous sur ma cible', say: 'Toute la flotte vise le navire que vous regardez' } };
export class Armada {
  /** noms des deux camps, à l'écran */ tags: [string, string] = ['Pirates', 'Roi'];
  /** navires en ligne par camp, et flotte entière de chaque camp */ line: number; total: number; reserve: [PSpec[], PSpec[]]; order: Order = 'attaque'; /** choix d'un nouveau navire en cours : secondes avant la relève d'office */ pick = 0; private focus: PShip | null = null; private wait = [0, 0]; private down = new Map<PShip, number>(); private away = 0; private names = new Map<string, number>();
  private lineK = 0;
  constructor(private g: Pirate, ship: string) {
    this.names.set(ship + 0, 1); const mine = CORSAIRS.filter(s => s.id !== ship), turn = <T,>(L: T[], n: number) => [...L.slice(n % L.length), ...L.slice(0, n % L.length)]; const big = ROYALS.filter(s => s.tier! > 3), rest = ROYALS.filter(s => s.tier! < 4);
    const big_ = !!g.c.giants, line = (this.line = big_ ? clamp(view.touch ? LINE_G : LINE_G_PC, 4, g.c.line ?? 60) : clamp(g.c.line ?? (view.touch ? LINE : LINE_PC), 4, 60)), n = (this.total = Math.round(line * 1.5)), nb = Math.min(n - 2, Math.max(8, Math.round(line / 3))), fill = (L: PSpec[], k: number) => Array.from({ length: k }, (_, i) => L[i % L.length]);
    if (big_) { /* géants : deux rangs espacés, chacun son type à tour de rôle, réserve de même taille */ const own = GIANTS.filter(s => s.id !== ship); this.reserve = [fill([...turn(own, g.c.seed), GIANTS.find(s => s.id === ship) ?? own[0]], n - 1), fill(turn(GIANTS_ROYAL, g.c.seed), Math.round(n * KING))]; this.lineK = Math.round(line * KING); for (const side of [1, 0] as const) for (let i = side ? 0 : 1, m = side ? this.lineK : line; i < m; i++) { const row = Math.ceil(m / 2), r = Math.floor(i / row), q = i % row, k = q % 2 ? -(q + 1) / 2 : q / 2, x = k * 118 + (r % 2) * 59, z = r * 125 + (Math.abs(k) % 2) * 26; if (side) this.add(1, x, -245 - z, Math.PI); else this.add(0, x, 235 + z, 0); } return; }
    const L = [SMALL[3], SMALL[0], SMALL[2], SMALL[1], SMALL[0], SMALL[2]], first = Math.max(2, Math.round(line / 4)); // grands navires présents dès le début
    const mix = (B: PSpec[], own: number) => { const front = B.slice(0, first - own), back = B.slice(first - own), sm = fill(L, n - own - B.length), start = sm.slice(0, line - first), rest = sm.slice(line - first), out = [...front, ...start]; /* réserve : un grand tous les trois petits, le vaisseau amiral en dernier */ while (rest.length || back.length) { out.push(...rest.splice(0, 2)); if (back.length > 1 || !rest.length) { const s = back.shift(); if (s) out.push(s); } } return out; };
    this.reserve = [mix(fill(turn(mine, g.c.seed), nb - 1), 1), mix([...fill(turn(rest, g.c.seed), nb - big.length), ...big], 0)];
    // les grands au centre de la première ligne, les petits en rangs autour d'eux
    for (const side of [1, 0] as const) { const place = (x: number, z: number) => (side ? this.add(1, x, -225 - z, Math.PI) : this.add(0, x, 235 + z, 0)); for (let i = side ? 0 : 1; i < first; i++) place((i % 2 ? -(i + 1) / 2 : i / 2) * 92, (i % 2) * 36); const row = Math.max(6, Math.ceil((line - first) / 2)); for (let i = 0; i < line - first; i++) { const q = i % row, r = Math.floor(i / row), k = q % 2 ? -(q + 1) / 2 : q / 2; place(k * 56 + (r % 2) * 28, (r ? 85 + (r - 1) * 60 : -62) + (Math.abs(k) % 2) * 14); } }
  }
  private add(side: 0 | 1, x: number, z: number, h: number) { const g = this.g, sp = this.reserve[side].shift()!, land = g.w.land; for (let k = 0; k < 12 && !land.empty && land.depth(x, z) < 14; k++) { x *= 0.8; z *= 0.95; } const id = sp.id + side, c = (this.names.get(id) ?? 0) + 1; this.names.set(id, c); const s = g.w.add(sp.id, side, SMALL.includes(sp) ? `${sp.name} ${c}` : c > 1 ? `${sp.name} ${'I'.repeat(Math.min(c, 3))}` : sp.name, x, z, h); s.u = 5; this.crew(s); return s; }
  private crew(s: PShip) { s.guard = 1; s.lag = s.side ? g0.lag[this.g.c.diff] : 1.25; s.ai = new AI(s.side ? g0.skill[this.g.c.diff] : 1.7, this.g.w.rng); }
  up(side: number) { return this.g.w.ships.filter(s => s.side === side && s.alive); }
  left(side: 0 | 1) { return this.up(side).length + this.reserve[side].length; }
  /** Alliés à commander, le plus utile d'abord : en état, bien armé, proche. */
  choices() { const p = this.g.p, val = (s: PShip) => s.gunsOk * (1 - s.flood) * (0.4 + 0.6 * s.rig) * (0.4 + (0.6 * s.crew) / s.spec.crew) - s.pos.distanceTo(p.pos) * 0.02; return this.up(0).filter(s => s !== p).sort((a, b) => val(b) - val(a)); }
  take(s: PShip) { const old = this.g.p; if (!s.alive || s === old) return; old.helm = 0; old.repair = false; if (old.alive) this.crew(old); this.pick = 0; this.g.board(s); this.g.hud.choose(null); this.g.hud.say(`Vous commandez : ${s.name}`, 1); }
  set(o: Order) { const no = this.g.foot?.flag.mute(); if (no) { this.g.hud.say(no, 0); return; } this.order = o; if (o === 'cible') { this.focus = this.g.lock ?? this.up(1).sort((a, b) => a.pos.distanceTo(this.g.p.pos) - b.pos.distanceTo(this.g.p.pos))[0] ?? null; } this.g.hud.say(o === 'cible' && this.focus ? `Toute la flotte sur : ${this.focus.name}` : ORDERS[o].say, 1); }
  /** Rend 1 ou -1 quand la bataille est gagnée ou perdue. */
  step(dt: number): number {
    const g = this.g, w = g.w, hud = g.hud; if (this.order === 'cible' && !this.focus?.alive) this.order = 'attaque';
    let k = 1; for (const s of w.ships) if (s.side === 0 && s.ai) { const o = s.ai.order; o.focus = this.order === 'cible' ? this.focus : null; o.follow = this.order === 'suivre' && g.p.alive ? g.p : null; o.slot = k++; }
    // un navire rendu est sabordé : la mer se dégage et la place revient à la réserve
    for (const s of w.ships) if (s.struck && !s.lost) { const t = (this.down.get(s) ?? 0) + dt; this.down.set(s, t); if (t > (this.line > 12 ? 14 : 28)) { s.lose(w); this.down.delete(s); } }
    for (const side of [0, 1] as const) { const n = this.up(side).length; if (!this.reserve[side].length || n >= (side && this.lineK ? this.lineK : this.line)) { this.wait[side] = 0; continue; } if ((this.wait[side] += dt) < (n ? 42 / this.line : 1.5)) continue; this.wait[side] = 0; const [x, z] = this.entry(side), T = this.up(1 - side)[0]?.pos ?? g.p.pos, s = this.add(side, x, z, Math.atan2(T.x - x, -(T.z - z))); if (s.spec.tier! > 0) hud.say(side ? `Renfort du roi : ${s.name}` : `Renfort pirate : ${s.name}`, side ? 2 : 1); }
    if (!this.left(1)) return 1; if (!this.left(0)) return -1;
    if (!g.p.alive) { const L = this.choices(); if (!L.length) return 0; this.away += dt; if (this.away < 2.2) return 0; if (!this.pick) { this.pick = 9; hud.choose(L.slice(0, 4)); } else if ((this.pick -= dt) <= 0) this.take(L[0]); } else this.away = 0; return 0;
  }
  /** Arrivée d'un renfort : derrière sa flotte, à l'opposé de l'ennemi, en eau profonde. */
  private entry(side: number): [number, number] { const mid = (L: PShip[]) => L.length ? [L.reduce((a, s) => a + s.pos.x, 0) / L.length, L.reduce((a, s) => a + s.pos.z, 0) / L.length] : [this.g.p.pos.x, this.g.p.pos.z]; const e = mid(this.up(1 - side)), m = this.up(side).length ? mid(this.up(side)) : e, a0 = Math.hypot(m[0] - e[0], m[1] - e[1]) > 30 ? Math.atan2(m[0] - e[0], m[1] - e[1]) : side ? Math.PI : 0, land = this.g.w.land; for (let i = 0; i < 16; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35, x = clamp(e[0] + Math.sin(a) * 340, -1500, 1500), z = clamp(e[1] + Math.cos(a) * 340, -1500, 1500); if ((land.empty || land.depth(x, z) > 14) && !this.g.w.ships.some(s => Math.hypot(s.pos.x - x, s.pos.z - z) < 70)) return [x, z]; } return [e[0] + Math.sin(a0) * 340, e[1] + Math.cos(a0) * 340]; }
}
/** Difficulté : lenteur à recharger et dispersion des navires du roi. */
const g0 = { lag: [2, 1.4, 1.05], skill: [3.2, 2, 1.15] };
