// Mode pirate sur PC, équipages à pied (sans affichage) : pirates sur le pont, combats au sabre et au pistolet,
// passage d'un navire à l'autre, navires tenus bord à bord, prise d'un navire. Rien de tout cela n'existe sur téléphone.
// Repère d'un homme : celui de son navire (x tribord, f avant) ; `h` est son cap par rapport à la proue.
import * as THREE from 'three';
import { TAU, approach, clamp, wrapPi } from '../sim/core';
import { AI, type PShip, type PWorld } from './sim';
import { MOW } from './posts';
import { type PSpec, gunF, hullX, pdeck } from './specs';

/** Réglages du jeu à pied. */
export const FOOT = {
  walk: 3.3, run: 5.7, /** portée du sabre, demi-angle du coup */ reach: 2.3, arc: 1.1,
  /** points de vie */ hp: { matelot: 3.5, officier: 10, chef: 10 }, sabre: 1.6, pistol: 4, reload: 2.8,
  /** distance à laquelle on saute d'un navire à l'autre, et portée du grappin lancé à la main */ leap: 9, grapple: 24,
  /** par difficulté : dégâts reçus par le joueur, adversaires au contact, coups lancés contre lui en même temps, secondes entre deux coups lancés */ hurt: [0.6, 1, 1.35], ring: [2, 4, 5], blows: [1, 2, 3], beat: [0.5, 0.35, 0.3],
  /** annonce d'un coup : ordinaire, puis lourd (rouge, imparable) */ tell: [0.95, 0.75, 0.6], tellBig: [1.3, 1.1, 0.92],
  /** parade levée depuis moins de… : parade juste */ just: 0.24, /** étourdi par une parade juste, une garde brisée */ dizzy: 1.7, /** vitesse du coup de pied, et vitesse minimale pour passer par-dessus bord */ boot: 9.5, over: 2.4,
};
export type Role = 'matelot' | 'officier' | 'chef';
/** Façon de se battre : sabreur, tireur, colosse aux coups imparables, bretteur qui pare et riposte, meneur (officier, chef). */
export type Kind = 'sabre' | 'tireur' | 'colosse' | 'bretteur' | 'meneur';
const LIFE: Record<Kind, number> = { sabre: FOOT.hp.matelot, tireur: FOOT.hp.matelot, colosse: 6, bretteur: 4, meneur: FOOT.hp.officier }, POISE: Record<Kind, number> = { sabre: 2, tireur: 1, colosse: 5, bretteur: 3, meneur: 5 };
export interface Leap { from: THREE.Vector3; to: PShip; x: number; f: number; t: number; d: number }
export interface Man {
  id: number; kind: Kind; /** équilibre : à zéro, l'homme chancelle */ poise: number; /** secondes étourdi, sans défense */ dizzy: number; /** depuis quand la garde est levée */ up: number; /** durée totale du coup annoncé, et s'il est lourd */ tell: number; big: boolean; /** élan reçu (m/s) */ vx: number; vf: number; /** passé par-dessus bord */ over: { p: THREE.Vector3; v: THREE.Vector3; wet: boolean } | null; /** sens du coup, tour complet, coup de pied (1 puis 0) */ alt: number; spin: number; boot: number;
  ship: PShip; /** navire d'origine */ home: PShip; side: number; role: Role; x: number; f: number; y: number; h: number;
  hp: number; max: number; musket: boolean; post: { x: number; f: number; h: number }; /** joué par le joueur */ me: boolean; foe: Man | null; seek: number;
  /** coup préparé : secondes avant qu'il porte */ wind: number; cd: number; aim: number; load: number; guard: boolean; leap: Leap | null; /** secondes depuis la chute */ down: number; /** ce qui l'a mis à terre */ by?: string; /** secondes sans pouvoir être touché, juste relevé */ safe?: number; yield: boolean; follow: boolean; /** navire à rejoindre */ goal: PShip | null; /** à terre : coffre sur l'épaule ou à aller prendre (descente.ts) */ box?: number; call: number; /** esquive en cours : intouchable */ dodge: number;
  /** animation : vitesse, phase de marche, coup donné, coup reçu, recul du pistolet, joie */ v: number; walk: number; swing: number; hurt: number; kick: number; cheer: number; seed: number;
}
export type CEvent = { t: 'lame' | 'touche' | 'parade' | 'juste' | 'brise' | 'esquive' | 'annonce' | 'botte' | 'cogne' | 'bord' | 'plouf' | 'tombe' | 'saut' | 'pose'; m: Man; p: THREE.Vector3; by?: Man; k?: number } | { t: 'pistolet'; m: Man; p: THREE.Vector3; to: THREE.Vector3 } | { t: 'aborde'; from: PShip; to: PShip } | { t: 'grappin'; a: PShip; b: PShip } | { t: 'pris' | 'vide'; ship: PShip };
/** Deux navires tenus bord à bord. */
export interface Moor { a: PShip; b: PShip; t: number; idle: number; gap: number }

// ------- Ponts -------
export const hatches = (s: PSpec) => [{ f: s.L * 0.09, w: s.B * 0.12 + 0.1, l: s.L * 0.035 + 0.1 }, ...(s.L > 28 ? [{ f: -s.L * 0.155, w: s.B * 0.1 + 0.1, l: s.L * 0.025 + 0.1 }] : [])];
export const wheelF = (s: PSpec) => -s.L * 0.28;
export function floorY(s: PSpec, x: number, f: number) { if (s.sol) return s.sol.h; const y = pdeck(s, f); for (const q of hatches(s)) if (Math.abs(x) < q.w && Math.abs(f - q.f) < q.l) return y + 0.37; return y; }
/** Demi-largeur où l'on peut marcher. */
export const width = (s: PSpec, f: number) => s.sol ? (f < -s.sol.r + 1 ? s.sol.w : Math.sqrt(Math.max(0, (s.sol.r - 0.8) ** 2 - f * f))) : Math.max(0.25, hullX(s, f, pdeck(s, f) + 0.02) - 0.55);
interface Disc { x: number; f: number; r: number }
const blocks = new Map<string, Disc[]>();
/** Mâts, roue, canons, tonneaux et chaloupe : ce que l'on contourne. */
export function obstacles(s: PSpec): Disc[] {
  if (s.sol) return s.sol.blocks;
  const c = blocks.get(s.id); if (c) return c; const L: Disc[] = s.masts.map(m => ({ x: 0, f: m.f, r: m.r + 0.35 }));
  for (const b of s.guns) if (b.y > s.D) for (let i = 0; i < b.n; i++) for (const q of [-1, 1]) { const f = gunF(b, i); L.push({ x: q * Math.max(0.6, hullX(s, f, b.y) - 0.6), f, r: 0.62 }); }
  L.push({ x: 0, f: wheelF(s), r: 0.55 }); for (let i = 0; i < 5; i++) { const f = -s.L * 0.04 - i * 0.75; if (!s.masts.some(m => Math.abs(m.f - f) < 0.9)) L.push({ x: (i % 2 ? 1 : -1) * s.B * 0.1 + 0.2, f, r: 0.5 }); } if (s.L > 28) for (let i = -2; i <= 2; i++) L.push({ x: s.B * 0.2, f: s.L * 0.02 + 1.6 + i * s.L * 0.032, r: 0.95 });
  blocks.set(s.id, L); return L;
}
/** Garde un homme sur le pont et hors des obstacles. */
export function settle(m: { x: number; f: number }, s: PSpec) {
  const E = s.L / 2; for (const o of obstacles(s)) { const dx = m.x - o.x, df = m.f - o.f, r = o.r + 0.22, d = Math.hypot(dx, df); if (d < r) { const k = d > 0.01 ? r / d : 0; m.x = o.x + (k ? dx * k : r); m.f = o.f + df * k; } }
  if (s.sol) { const G = s.sol, R = G.r - 0.8, d = Math.hypot(m.x, m.f); if (d > R) { if (m.f < 0 && Math.abs(m.x) < G.w + 0.8) { m.x = clamp(m.x, -G.w, G.w); m.f = Math.max(m.f, G.tip); } else { m.x *= R / d; m.f *= R / d; } } return; }
  m.f = clamp(m.f, -E + 0.9, E * 0.8); const w = width(s, m.f); m.x = clamp(m.x, -w, w);
}
/** Écart entre deux coques (négatif si elles se touchent), points les plus proches et direction de a vers b. */
export function between(a: PShip, b: PShip) {
  let gap = 1e9, nx = 1, nz = 0, fa = 0, fb = 0; const N = 7; for (let p = -N; p <= N; p++) { const u = (p / N) * a.spec.L * 0.46, ra = Math.max(0.6, hullX(a.spec, u, 0.8)), ax = a.pos.x + a.fx * u, az = a.pos.z + a.fz * u; for (let q = -N; q <= N; q++) { const v = (q / N) * b.spec.L * 0.46, dx = b.pos.x + b.fx * v - ax, dz = b.pos.z + b.fz * v - az, d = Math.hypot(dx, dz) || 0.01, g = d - ra - Math.max(0.6, hullX(b.spec, v, 0.8)); if (g < gap) { gap = g; nx = dx / d; nz = dz / d; fa = u; fb = v; } } } return { gap, nx, nz, fa, fb };
}
/** Endroit du pont de `s` le plus proche d'un point du monde, et sa distance au bord. */
export function landing(s: PShip, p: THREE.Vector3) {
  if (s.spec.sol) { const G = s.spec.sol, l = s.local(p, new THREE.Vector3()); return { x: 0, f: G.tip, d: Math.hypot(l.x, -l.z - G.tip) }; }
  const l = s.local(p, new THREE.Vector3()), sp = s.spec; let best = { x: 0, f: 0, d: 1e9 }; for (let i = -12; i <= 9; i++) { const f = (i / 12) * sp.L * 0.46, w = width(sp, f), x = clamp(l.x, -w, w), d = Math.hypot(l.x - x, -l.z - f); if (d < best.d) best = { x, f, d }; } const w = width(sp, best.f); return { x: clamp(best.x, -w + 0.5, w - 0.5), f: best.f, d: best.d };
}

let ids = 1;
export class Crews {
  men: Man[] = []; events: CEvent[] = []; moors: Moor[] = []; /** difficulté 0 à 2 */ diff = 1; private strength = new Map<number, number>(); private wait = new Map<number, number>(); private near = new Map<number, number>(); /** navires rendus : secondes avant la prise */ private prize = new Map<PShip, number>(); private slow = 0; /** consigne à terre : vrai si elle occupe cet homme (descente.ts) */ task: ((m: Man, dt: number) => boolean) | null = null; /** un homme vient de tomber */ onFall: ((m: Man) => void) | null = null; /** le joueur est à pied : lui aussi peut être fauché */ afoot = false; /** secondes avant la prochaine relève */ private rest = new Map<number, number>();
  constructor(public w: PWorld, public player: () => PShip) { w.deck = (s, x, y, f, r, max, from) => this.mow(s, x, y, f, r, max, from); }
  // ------- Équipages présents -------
  /** Nombre de pirates montrés pour un équipage complet. */
  static size(s: PSpec) { return clamp(Math.round(5 + s.crew * 0.07), 6, 24); }
  /** Station au hasard, étalée sur tout le pont, loin de la roue. */
  private spread(sp: PSpec, i: number) { const f = (-0.42 + 0.76 * ((i * 0.618 + this.w.rng.next() * 0.12) % 1)) * sp.L, w = wheelF(sp); return Math.abs(f - w) < 3 ? w + 3.5 + this.w.rng.next() * 2 : f; }
  private make(s: PShip, i: number, role: Role): Man {
    const r = this.w.rng, sp = s.spec, g = sp.guns.filter(b => b.y > sp.D), slots: { x: number; f: number; h: number }[] = []; for (const b of g) for (let k = 0; k < b.n; k++) for (const q of [-1, 1]) { const f = gunF(b, k) + 0.75; slots.push({ x: q * Math.max(0.4, width(sp, f) - 1), f, h: (q * Math.PI) / 2 }); }
    let post = i > 0 && i - 1 < slots.length && i % 2 ? slots[((i - 1) * 7) % slots.length] : { x: r.range(-0.8, 0.8) * width(sp, 0), f: this.spread(sp, i), h: r.range(0, TAU) }; if (role !== 'matelot') post = { x: role === 'chef' ? 0 : 1, f: wheelF(sp) - 0.95, h: 0 }; const musket = role === 'matelot' && i % 4 === 2, kind: Kind = role !== 'matelot' ? 'meneur' : musket ? 'tireur' : i % 6 === 5 ? 'colosse' : i % 6 === 3 ? 'bretteur' : 'sabre', hp = LIFE[kind];
    const m: Man = { id: ids++, kind, poise: POISE[kind], dizzy: 0, up: 9, tell: 0.6, big: false, vx: 0, vf: 0, over: null, alt: 1, spin: 0, boot: 0, ship: s, home: s, side: s.side, role, x: post.x, f: post.f, y: 0, h: post.h, hp, max: hp, musket, post, me: false, foe: null, seek: r.next(), wind: 0, cd: r.range(0.3, 1.2), aim: 0, load: 0, guard: false, leap: null, down: 0, yield: false, follow: false, goal: null, call: 0, dodge: 0, v: 0, walk: r.next() * 6, swing: 0, hurt: 0, kick: 0, cheer: 0, seed: r.next() };
    settle(m, sp); m.y = floorY(sp, m.x, m.f); this.men.push(m); return m;
  }
  /** Poste un homme à un endroit précis. */
  post(s: PShip, i: number, role: Role, x: number, f: number, h: number) { const m = this.make(s, i, role); m.x = x; m.f = f; m.h = h; settle(m, s.spec); m.y = floorY(s.spec, m.x, m.f); m.post = { x: m.x, f: m.f, h }; return m; }
  /** Hommes debout à bord d'un navire, d'un camp donné. */
  aboard(s: PShip, side = s.side) { return this.men.filter(m => m.ship === s && m.side === side && !m.down && !m.yield && !m.leap); }
  manned(s: PShip) { return this.strength.has(s.id); }
  /** Arme ou désarme les navires selon leur distance. Le chef est ajouté par `chief`. */
  private muster() {
    const w = this.w, P = this.player(), L = w.ships.filter(s => !s.lost && !s.broken).map(s => ({ s, d: s.pos.distanceTo(P.pos) })).sort((a, b) => a.d - b.d); let n = 0;
    for (const { s, d } of L) { const has = this.strength.has(s.id), busy = s === P || this.moored(s) || this.men.some(m => m.me && m.ship === s); if ((d < (has ? 175 : 140) && n < 6) || busy) { n++; if (!has && !s.struck) { const c = Crews.size(s.spec), k = Math.max(2, Math.ceil(c * clamp(s.crew / s.spec.crew, 0, 1))); this.strength.set(s.id, c); for (let i = 0; i < k; i++) if (i || s !== P) this.make(s, i, i ? 'matelot' : 'officier'); } } else if (has) this.leave(s); }
    for (const id of [...this.strength.keys()]) if (!w.ships.some(s => s.id === id && !s.lost && !s.broken)) this.strength.delete(id);
  }
  private leave(s: PShip) { this.strength.delete(s.id); this.men = this.men.filter(m => m.me || m.role === 'chef' || m.ship !== s); }
  /** Le chef pirate, incarné par le joueur. */
  chief(s: PShip) { const old = this.men.find(m => m.role === 'chef'); if (old) { this.seat(old, s); return old; } return this.make(s, 0, 'chef'); }
  /** Ramène un homme à la barre de `s`. */
  seat(m: Man, s: PShip) { Object.assign(m, { over: null, vx: 0, vf: 0, dizzy: 0, ship: s, home: s, side: s.side, x: 0, f: wheelF(s.spec) - 0.95, h: 0, leap: null, down: 0, foe: null, wind: 0, guard: false, v: 0, yield: false }); m.post = { x: 0, f: m.f, h: 0 }; m.y = floorY(s.spec, 0, m.f); }
  at(m: Man, o = new THREE.Vector3(), up = 0) { return m.ship.world(m.x, m.y + up, m.f, o); }
  // ------- Boucle -------
  step(dt: number) {
    if (dt <= 0) return; const w = this.w; if ((this.slow -= dt) < 0) { this.slow = 0.5; this.muster(); this.toll(); this.raid(0.5); }
    this.beat -= dt; this.hold(dt); for (const m of this.men) this.live(m, dt); this.crowd(); this.surrender(dt);
    this.men = this.men.filter(m => { if (m.role === 'chef' || m.me) return true; if (m.down > 5) return false; if (m.ship.spec.sol) return true; if (m.ship.lost && !m.leap) return m.ship.lostT < 1.5; return w.ships.includes(m.ship); });
  }
  /** Pertes au canon : des hommes tombent ; hors du combat, la relève monte de la cale. */
  private toll() {
    for (const s of this.w.ships) { const c = this.strength.get(s.id); if (!c || s.struck || s.lost) continue; const L = this.men.filter(m => m.home === s && !m.down && m.role === 'matelot'), want = Math.ceil((c - 1) * clamp(s.crew / s.spec.crew, 0, 1)); if (L.length > want + 1) { const m = L.find(m => m.ship === s && !m.foe && !m.me && !m.leap); if (m) this.fall(m, false); } else if ((this.rest.get(s.id) ?? 0) > 0) this.rest.set(s.id, this.rest.get(s.id)! - 0.5); else if (!this.men.some(m => m.ship === s && m.side !== s.side && !m.down)) { const boss = s !== this.player() && !this.men.some(m => m.home === s && m.role === 'officier' && !m.down); if (!boss && L.length >= want) continue; const m = this.make(s, boss ? 0 : 1 + Math.floor(this.w.rng.next() * 20), boss ? 'officier' : 'matelot'), q = hatches(s.spec)[0]; m.x = q.w + 0.5; m.f = q.f; settle(m, s.spec); } }
  }
  // ------- Navires bord à bord -------
  moored(s: PShip) { return this.moors.some(m => m.a === s || m.b === s); }
  linked(a: PShip, b: PShip) { return this.moors.some(m => (m.a === a && m.b === b) || (m.a === b && m.b === a)); }
  moor(a: PShip, b: PShip) { if (a === b || a.lost || b.lost || this.linked(a, b)) return; this.moors.push({ a, b, t: 0, idle: 0, gap: between(a, b).gap }); this.events.push({ t: 'grappin', a, b }); }
  /** Largue les amarres de `s` là où personne n'est passé d'un bord à l'autre. Rend le nombre de navires encore tenus. */
  loose(s: PShip) { const away = (a: PShip, b: PShip) => this.men.some(m => !m.down && !m.yield && ((m.home === a && (m.leap?.to ?? m.ship) === b) || (m.home === b && (m.leap?.to ?? m.ship) === a))); this.moors = this.moors.filter(m => (m.a !== s && m.b !== s) || away(m.a, m.b)); return this.moors.filter(m => m.a === s || m.b === s).length; }
  free(s: PShip) { this.moors = this.moors.filter(m => m.a !== s && m.b !== s); }
  /** Navires où l'on peut sauter depuis la position d'un homme. */
  reachable(m: Man, max = FOOT.leap) { const p = this.at(m), L: { s: PShip; d: number }[] = []; for (const s of this.w.ships) if (s !== m.ship && !s.lost && s.pos.distanceTo(p) < s.spec.L * 0.6 + max + 5) { const d = landing(s, p).d - 0.5; if (d < max) L.push({ s, d }); } return L.sort((a, b) => a.d - b.d); }
  private hold(dt: number) {
    for (const m of this.moors) { const { a, b } = m; m.t += dt; const g = between(a, b); m.gap = g.gap; const ma = a.vol, mb = b.vol, ka = mb / (ma + mb), kb = 1 - ka, k = Math.min(1, dt * 1.6), u = (a.u * ma + b.u * mb * Math.sign(Math.cos(a.heading - b.heading) || 1)) / (ma + mb), sg = Math.cos(a.heading - b.heading) >= 0 ? 1 : -1;
      a.u += (u * 0.6 - a.u) * k; b.u += (u * 0.6 * sg - b.u) * k; a.yaw *= 1 - k; b.yaw *= 1 - k; const pull = clamp(g.gap - 1.1, -0.5, 2.4) * dt; a.pos.x += g.nx * pull * ka; a.pos.z += g.nz * pull * ka; b.pos.x -= g.nx * pull * kb; b.pos.z -= g.nz * pull * kb;
      const d = wrapPi(b.heading - a.heading - (sg > 0 ? 0 : Math.PI)), t = clamp(d, -0.09 * dt, 0.09 * dt); if (g.gap < 14) { a.heading = (a.heading + t * ka + TAU) % TAU; b.heading = (b.heading - t * kb + TAU) % TAU; }
      const cross = this.men.some(q => !q.down && ((q.ship === a && q.home === b) || (q.ship === b && q.home === a))); m.idle = cross ? 0 : m.idle + dt; }
    this.moors = this.moors.filter(m => m.a.pos.y > -3 && m.b.pos.y > -3 && !m.a.lost && !m.b.lost && m.gap < 34 && m.idle < (m.a.side === m.b.side ? 4 : 30));
  }
  // ------- Abordages décidés par l'ordinateur -------
  /** Un navire du roi collé au nôtre envoie ses hommes. */
  private raid(dt: number) {
    const P = this.player(); if (!P.alive) return; for (const s of this.w.ships) { if (s.side === P.side || !s.alive || !this.strength.has(s.id)) continue; const wait = (this.wait.get(s.id) ?? 6) - dt; this.wait.set(s.id, wait); if (s.pos.distanceTo(P.pos) > (s.spec.L + P.spec.L) * 0.5 + 12 || between(s, P).gap > 5) { this.near.set(s.id, 0); continue; } const t = (this.near.get(s.id) ?? 0) + dt; this.near.set(s.id, t); if (t < 3 || wait > 0) continue; const L = this.aboard(s).filter(m => m.role === 'matelot' && m.ship === m.home && !m.foe); if (L.length < 4 || this.aboard(P, s.side).length > 5) continue;
      this.wait.set(s.id, 26 - this.diff * 5); this.moor(P, s); this.events.push({ t: 'aborde', from: s, to: P }); this.send(L, P, 3 + this.diff); }
  }
  /** Fait sauter jusqu'à `n` hommes à bord de `to`, l'un après l'autre. */
  send(L: Man[], to: PShip, n: number) { const c = L.filter(m => m.ship !== to && !m.leap && !m.down).map(m => ({ m, d: this.at(m).distanceTo(to.pos) })).sort((a, b) => a.d - b.d).slice(0, n); c.forEach(({ m }, i) => { m.follow = true; m.call = 0.25 + i * 0.4; m.foe = null; m.goal = to; }); return c.length; }
  /** « Avec moi ! » : les hommes du navire du joueur le rejoignent. */
  rally(me: Man) { const own = this.men.filter(m => m.side === me.side && m.role === 'matelot' && !m.me && !m.down && !m.leap && m.ship !== me.ship && (m.ship === me.home || this.linked(m.ship, me.ship))), keep = Math.ceil(own.length * 0.3); return this.send(own, me.ship, own.length - keep); }
  leap(m: Man, to: PShip) { const p = this.at(m), q = landing(to, p), r = this.w.rng, f = clamp(q.f + (m.me ? 0 : r.range(-2.5, 2.5)), -to.spec.L * 0.44, to.spec.L * 0.36), w = width(to.spec, f); m.leap = { from: p, to, x: clamp(q.x, -w + 0.3, w - 0.3), f, t: 0, d: 0.55 + Math.max(0, q.d) * 0.075 }; m.foe = null; m.wind = 0; m.guard = false; this.events.push({ t: 'saut', m, p }); }
  // ------- Vie d'un homme -------
  private live(m: Man, dt: number) {
    const sp = m.ship.spec, w = this.w, r = w.rng; m.swing = Math.max(0, m.swing - dt * 3.2); m.hurt = Math.max(0, m.hurt - dt * 3); m.kick = Math.max(0, m.kick - dt * 3); m.cheer = Math.max(0, m.cheer - dt); m.cd = Math.max(0, m.cd - dt); m.load = Math.max(0, m.load - dt); m.dodge = Math.max(0, m.dodge - dt); if (m.safe) m.safe = Math.max(0, m.safe - dt);
    m.dizzy = Math.max(0, m.dizzy - dt); m.spin = Math.max(0, m.spin - dt * 2.6); m.boot = Math.max(0, m.boot - dt * 3.2); m.up = m.guard ? m.up + dt : 0; if (!m.dizzy && m.poise < POISE[m.kind]) m.poise = Math.min(POISE[m.kind], m.poise + dt * 0.35);
    if (m.over) { this.drop(m, dt); m.down += dt; m.v = 0; return; } if (!m.leap && (m.vx || m.vf)) this.shove(m, dt);
    if (m.down) { m.down += dt; m.v = 0; return; }
    if (m.leap) { const l = m.leap; l.t += dt / l.d; m.v = 0; if (l.t >= 1) { m.ship = l.to; m.x = l.x; m.f = l.f; m.leap = null; settle(m, l.to.spec); m.y = floorY(l.to.spec, m.x, m.f); if (!m.me) m.h = r.range(-1, 1); this.events.push({ t: 'pose', m, p: this.at(m) }); if (l.to.side !== m.side) this.moor(m.home, l.to); } return; }
    if (m.me) { m.y = approach(m.y, floorY(sp, m.x, m.f), dt * 6); return; }
    if (m.yield) { m.v = 0; return; } const x0 = m.x, f0 = m.f; this.think(m, dt); const d = Math.hypot(m.x - x0, m.f - f0) / dt; m.v += (Math.min(d, 6) - m.v) * Math.min(1, dt * 8); m.walk += m.v * dt * 2.1; m.y = approach(m.y, floorY(sp, m.x, m.f), dt * 6);
  }
  // ------- Élan, chocs et chutes à la mer -------
  /** Homme projeté : il glisse, renverse ceux qu'il heurte, s'arrête contre un mât, ou passe par-dessus bord. */
  private shove(m: Man, dt: number) {
    const sp = m.ship.spec, v = Math.hypot(m.vx, m.vf), x = m.x + m.vx * dt, f = m.f + m.vf * dt; m.x = x; m.f = f; settle(m, sp); const w = width(sp, m.f), off = Math.hypot(m.x - x, m.f - f);
    if (!sp.sol && v > FOOT.over && Math.abs(x) >= w - 0.02 && m.vx * x > 0 && Math.abs(m.vx) > v * 0.3 && (m.down || m.role === 'matelot' || m.me || m.hp < m.max * 0.45)) { this.tip(m); return; }
    if (off > 0.02 && v > 4 && !m.down) { m.vx = m.vf = 0; m.dizzy = Math.max(m.dizzy, m.me ? 0.3 : 1.1); this.events.push({ t: 'cogne', m, p: this.at(m, undefined, 1) }); return; }
    if (v > 4) for (const o of this.men) if (o !== m && o.ship === m.ship && o.side === m.side && !o.me && !o.down && !o.leap && !o.yield && !o.vx && !o.vf && Math.hypot(o.x - m.x, o.f - m.f) < 0.95) { o.vx = m.vx * 0.6; o.vf = m.vf * 0.6; o.wind = 0; o.dizzy = Math.max(o.dizzy, 0.8); this.events.push({ t: 'cogne', m: o, p: this.at(o, undefined, 1) }); }
    const k = Math.exp(-4.6 * dt); m.vx *= k; m.vf *= k; if (v < 0.35) m.vx = m.vf = 0;
  }
  /** Par-dessus bord. */
  private tip(m: Man) { const p = this.at(m, new THREE.Vector3(), 0.5), h = m.ship.heading, c = Math.cos(h), s = Math.sin(h), x = clamp(m.vx, -5, 5), f = clamp(m.vf, -4, 4); m.over = { p, v: new THREE.Vector3(x * c + f * s, 4.2, x * s - f * c), wet: false }; m.vx = m.vf = 0; m.by = 'une chute à la mer'; this.events.push({ t: 'bord', m, p: p.clone() }); if (!m.down) this.fall(m, true); }
  private drop(m: Man, dt: number) { const o = m.over!; if (o.wet) return; o.v.y -= 13 * dt; o.p.addScaledVector(o.v, dt); if (o.p.y < this.w.sea.height(o.p.x, o.p.z) - 0.4) { o.wet = true; this.events.push({ t: 'plouf', m, p: o.p.clone() }); } }
  private push(m: Man, dx: number, df: number, v: number) { const k = m.kind === 'colosse' ? 0.5 : m.kind === 'meneur' ? 0.6 : 1; m.vx = dx * v * k; m.vf = df * v * k; }
  /** Chancelle : garde ouverte, plus de défense. */
  private daze(m: Man, t: number, by?: Man) { m.dizzy = Math.max(m.dizzy, t); m.wind = 0; m.aim = 0; m.guard = false; m.poise = POISE[m.kind]; this.events.push({ t: 'brise', m, p: this.at(m, undefined, 1.8), by }); }
  private beat = 0;
  /** Le coup d'un homme de l'ordinateur arrive : s'il est esquivé, le lourd laisse son auteur ouvert. */
  private land(m: Man, e: Man, dx: number, df: number) {
    const d = Math.hypot(dx, df) || 0.01, big = m.big; m.big = false; m.swing = 1; m.alt = -m.alt; if (big) m.spin = 1; m.cd = (e.me ? 0.7 : 2.2) + this.w.rng.next() * (e.me ? 0.9 : 2) + (big ? 0.7 : 0); this.events.push({ t: 'lame', m, p: this.at(m, undefined, 1.3), k: big ? 1.8 : 1 });
    if (d > (big ? 2.5 : 2.1) || Math.abs(wrapPi(Math.atan2(dx, df) - m.h)) > 0.9) { if (big) m.dizzy = 0.9; return; } if (e.dodge > 0 && big) m.dizzy = 1.2; this.damage(e, (m.role === 'matelot' ? 1 : 1.6) * (big ? 1.6 : 1) * (e.me ? 1.7 : 1), m, dx / d, df / d, false, big);
  }
  private think(m: Man, dt: number) {
    if (m.dizzy > 0) { m.wind = 0; m.aim = 0; m.guard = false; return; }
    const goal = m.goal; if (m.follow && goal) { m.call -= dt; if (goal.lost || goal === m.ship) m.follow = false; else { const q = landing(goal, this.at(m)); if (q.d > FOOT.leap + 14) m.follow = false; else { const l = m.ship.local(goal.world(q.x, 0, q.f, new THREE.Vector3())); const wd = width(m.ship.spec, clamp(-l.z, -m.ship.spec.L * 0.4, m.ship.spec.L * 0.35)); this.walk(m, Math.sign(l.x) * wd, clamp(-l.z, -m.ship.spec.L * 0.42, m.ship.spec.L * 0.36), FOOT.run * 0.9, dt); if (m.call <= 0 && landing(goal, this.at(m)).d < FOOT.leap * 0.75) { m.follow = false; this.leap(m, goal); } return; } } }
    if (this.task?.(m, dt)) return;
    if ((m.seek -= dt) < 0 || (m.foe && (m.foe.down || m.foe.ship !== m.ship || m.foe.yield))) { m.seek = 0.35 + this.w.rng.next() * 0.3; m.foe = this.pickFoe(m); }
    const e = m.foe; if (!e) { m.wind = 0; m.aim = 0; if (m.ship !== m.home) { const back = m.home.alive && !m.ship.alive; if (m.ship.side !== m.side && m.ship.alive) { this.walk(m, this.w.rng.range(-1, 1), wheelF(m.ship.spec), FOOT.walk, dt); return; } if (back || m.ship.side === m.side) { const q = landing(m.home, this.at(m)); if (!m.cheer && q.d < FOOT.leap) { this.send([m], m.home, 1); return; } if (q.d > 60) { m.home = m.ship; m.post = { x: m.x, f: m.f, h: m.h }; } } return; }
      const dx = m.post.x - m.x, df = m.post.f - m.f; if (Math.hypot(dx, df) > 0.7) this.walk(m, m.post.x, m.post.f, FOOT.walk * 0.7, dt); else { m.h += wrapPi(m.post.h - m.h) * Math.min(1, dt * 4); if (m.role === 'matelot' && this.w.rng.chance(dt * 0.03)) { const f = this.spread(m.ship.spec, m.id); m.post = { x: this.w.rng.range(-0.9, 0.9) * width(m.ship.spec, f), f, h: this.w.rng.range(0, TAU) }; settle({ ...m.post }, m.ship.spec); } } return; }
    const dx = e.x - m.x, df = e.f - m.f, d = Math.hypot(dx, df) || 0.01; m.h += wrapPi(Math.atan2(dx, df) - m.h) * Math.min(1, dt * 7);
    // tireur : il met en joue, laisse le temps de réagir, puis fait feu
    if (m.musket && m.load <= 0 && d > 4 && d < 22) { m.aim += dt; if (m.aim > 1.5) { m.aim = 0; m.load = 7 + this.w.rng.next() * 3; m.kick = 1; const p = this.at(m, undefined, 1.4), hit = !e.guard && this.w.rng.chance(clamp(0.85 - d * 0.03, 0.2, 0.75) * (e.me && e.v > 4 ? 0.45 : 1)); this.events.push({ t: 'pistolet', m, p, to: this.at(e, undefined, hit ? 1.2 : 2.3) }); if (hit) this.damage(e, 2, m, dx / d, df / d, true); } return; } m.aim = 0;
    if (m.wind > 0) { m.wind -= dt; /* il se rapproche en armant, puis se fend */ if (d > 1.5 && m.wind < 0.45) this.walk(m, e.x - (dx / d) * 1.4, e.f - (df / d) * 1.4, m.wind < 0.2 ? 6 : 2.2, dt, false); if (m.wind <= 0) this.land(m, e, e.x - m.x, e.f - m.f); return; }
    // au plus quelques adversaires à la fois sur le joueur ; les autres tournent autour
    const ring = e.me ? this.men.filter(o => o !== m && o.foe === e && !o.down && Math.hypot(o.x - e.x, o.f - e.f) < d).length : 0, wide = e.me && ring >= FOOT.ring[this.diff], want = wide ? 4.2 : e.me ? 2 : 1.45, sm = m.kind === 'colosse' || m.kind === 'meneur';
    if (d > want + 0.2) this.walk(m, e.x - (dx / d) * want, e.f - (df / d) * want, d > 5 ? FOOT.run * 0.8 : FOOT.walk * 0.85, dt, false); else if (wide) { const a = Math.atan2(m.x - e.x, m.f - e.f) + (m.seed > 0.5 ? 0.6 : -0.6); this.walk(m, e.x + Math.sin(a) * want, e.f + Math.cos(a) * want, 1.3, dt, false); } else if (m.cd <= 0 && (!e.me || (this.beat <= 0 && this.men.filter(o => o !== m && o.foe === e && o.wind > 0).length < FOOT.blows[this.diff]))) { m.big = sm && this.w.rng.chance(m.kind === 'colosse' ? 0.65 : 0.35); m.tell = m.wind = e.me ? (m.big ? FOOT.tellBig : FOOT.tell)[this.diff] : m.big ? 0.75 : 0.4; m.guard = false; if (e.me) { this.beat = FOOT.beat[this.diff] + (this.diff ? 0 : m.wind); this.events.push({ t: 'annonce', m, p: this.at(m, undefined, 1.9), k: m.big ? 2 : 1 }); } return; }
    m.guard = !wide && d < 2.8 && (m.kind === 'bretteur' ? m.cd > 0.15 : m.cd > 0.5 && m.kind !== 'tireur' && m.kind !== 'colosse' && m.seed > 0.7);
  }
  pickFoe(m: Man) { let b: Man | null = null, bd = m.ship.spec.sol ? 13 : m.ship === m.home ? 16 : 99; for (const o of this.men) { if (o.ship !== m.ship || o.side === m.side || o.down || o.leap || o.yield) continue; let d = Math.hypot(o.x - m.x, o.f - m.f); for (const q of this.men) if (q !== m && q.foe === o && !q.down) d += 1.6; if (o === m.foe) d *= 0.7; if (o.me) d -= 3; /* on vise d'abord le chef */ if (d < bd) { bd = d; b = o; } } return b; }
  walk(m: Man, x: number, f: number, v: number, dt: number, turn = true) { const dx = x - m.x, df = f - m.f, d = Math.hypot(dx, df); if (d < 0.05) return; const k = Math.min(1, (v * dt) / d); m.x += dx * k; m.f += df * k; if (turn) m.h += wrapPi(Math.atan2(dx, df) - m.h) * Math.min(1, dt * 8); settle(m, m.ship.spec); }
  /** Les hommes ne se traversent pas. */
  private crowd() { const L = this.men.filter(m => !m.down && !m.leap); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.ship !== b.ship) continue; const dx = b.x - a.x, df = b.f - a.f, d = Math.hypot(dx, df), o = 0.75 - d; if (o <= 0 || d < 0.001) continue; const ka = a.me ? 0.15 : b.me ? 0.85 : 0.5, nx = dx / d, nf = df / d; a.x -= nx * o * ka; a.f -= nf * o * ka; b.x += nx * o * (1 - ka); b.f += nf * o * (1 - ka); settle(a, a.ship.spec); settle(b, b.ship.spec); } }
  // ------- Coups -------
  /** Coup de sabre du joueur devant lui. Rend le nombre d'adversaires touchés. */
  slash(m: Man, k = 1, round = false) { m.swing = 1; m.alt = -m.alt; if (round) m.spin = 1; let n = 0; this.events.push({ t: 'lame', m, p: this.at(m, undefined, 1.3), k }); for (const o of this.men) { if (o.ship !== m.ship || o.side === m.side || o.down || o.leap || o.yield) continue; const dx = o.x - m.x, df = o.f - m.f, d = Math.hypot(dx, df); if (d > FOOT.reach || (!round && Math.abs(wrapPi(Math.atan2(dx, df) - m.h)) > FOOT.arc)) continue; /* un bretteur voit venir : il lève sa garde */ if (o.kind === 'bretteur' && !o.dizzy && o.wind <= 0 && this.w.rng.chance(0.45)) o.guard = true; this.damage(o, FOOT.sabre * k, m, dx / (d || 1), df / (d || 1), false, false, round); if (++n >= (round ? 6 : 2)) break; } return n; }
  /** Coup de pied : ouvre une garde et projette. Contre le bastingage, l'homme passe par-dessus bord. */
  kick(m: Man): Man | null { m.boot = 1; let b: Man | null = null, bd = 2.5; for (const o of this.men) { if (o.ship !== m.ship || o.side === m.side || o.down || o.leap || o.yield) continue; const d = Math.hypot(o.x - m.x, o.f - m.f); if (d < bd && Math.abs(wrapPi(Math.atan2(o.x - m.x, o.f - m.f) - m.h)) < 1.15) { bd = d; b = o; } } if (!b || b.dodge > 0 || (b.safe ?? 0) > 0) return null; const dx = (b.x - m.x) / (bd || 1), df = (b.f - m.f) / (bd || 1); b.foe ??= m; this.daze(b, 0.9, m); this.push(b, dx, df, FOOT.boot); this.events.push({ t: 'botte', m: b, p: this.at(b, undefined, 1), by: m }); return b; }
  /** Coup de pistolet le long d'une ligne de visée du monde : le premier homme touché, ou null. */
  shoot(m: Man, o: THREE.Vector3, d: THREE.Vector3, max = 55): Man | null {
    let b: Man | null = null, bt = max; const p = new THREE.Vector3(), c = new THREE.Vector3(); for (const q of this.men) { if (q.side === m.side || q.down || q.yield || q === m) continue; if (q.leap) this.flight(q, p); else this.at(q, p); p.y += 1; const t = c.copy(p).sub(o).dot(d); if (t < 0.4 || t > bt) continue; c.copy(o).addScaledVector(d, t).sub(p); if (Math.hypot(c.x, c.z) < 0.5 + t * (m.me ? 0.03 : 0.006) /* le joueur est un peu aidé */ && Math.abs(c.y) < 1) { b = q; bt = t; } }
    m.kick = 1; this.events.push({ t: 'pistolet', m, p: this.at(m, undefined, 1.45), to: o.clone().addScaledVector(d, b ? bt : max) }); if (b) { const l = Math.hypot(d.x, d.z) || 1, h = b.ship.heading, x = d.x / l, z = d.z / l; this.damage(b, FOOT.pistol, m, x * Math.cos(h) + z * Math.sin(h), x * Math.sin(h) - z * Math.cos(h), true); } return b;
  }
  damage(m: Man, n: number, by: Man, dx: number, df: number, shot = false, big = false, hard = false) {
    if (m.down || m.yield || (m.safe ?? 0) > 0) return; if (m.dodge > 0) { if (m.me && !shot) this.events.push({ t: 'esquive', m, p: this.at(m, undefined, 1.2), by }); return; }
    if (m.guard && !shot && !big && Math.abs(wrapPi(Math.atan2(-dx, -df) - m.h)) < (m.me ? 1.7 : 1.2)) {
      const p = this.at(m, undefined, 1.35); if (m.me && m.up < FOOT.just) { this.events.push({ t: 'juste', m, p, by }); by.wind = 0; by.cd = Math.max(by.cd, 1.2); if (by.role === 'matelot' || (by.poise -= 2.5) <= 0) this.daze(by, FOOT.dizzy, m); return; }
      this.events.push({ t: 'parade', m, p, by }); by.cd = Math.max(by.cd, m.me ? 1 : 0.35); by.wind = 0; this.push(m, dx, df, 1.4); if ((m.poise -= hard ? 2 : 1) <= 0) this.daze(m, m.me ? 0.6 : 1.4, by); else if (m.kind === 'bretteur' && !m.me) { m.cd = 0.1; this.beat = Math.min(this.beat, 0.1); } return;
    }
    /* un homme étourdi est à la merci du coup suivant */ const open = m.dizzy > 0; if (open && !m.me) n *= by.me && m.role === 'matelot' ? 9 : 1.8; m.hp -= n * (m.me ? FOOT.hurt[this.diff] : 1); m.hurt = 1; const firm = (m.kind === 'colosse' || m.kind === 'meneur') && !shot;
    if (!m.me && !firm) { m.wind = 0; m.aim = 0; m.cd = Math.max(m.cd, 0.5); } if (shot) m.wind = 0; const dead = m.hp <= 0; if (!dead && firm && !m.me && !open && (m.poise -= hard ? 2 : 1) <= 0) this.daze(m, 2, by);
    if (!m.leap) this.push(m, dx, df, dead ? (by.me ? 6.5 : 3) : big ? 7.5 : hard ? 5.5 : m.me ? 1.2 : 2); this.events.push({ t: 'touche', m, p: this.at(m, undefined, 1.2), by, k: dead ? 3 : open || hard || big ? 2 : 1 }); if (!m.foe && by.ship === m.ship) m.foe = by; if (dead) { if (by.side !== m.side) m.home.sunkBy = by.home; m.by = shot ? 'une balle de mousquet' : big ? 'un coup lourd' : 'un coup de sabre'; this.fall(m, true); }
  }
  /** Boulet ou mitraille qui passe : les hommes sur son chemin tombent. À la barre, le chef est épargné. -1 : navire sans équipage à pied. */
  private mow(s: PShip, x: number, y: number, f: number, r: number, max: number, from: PShip | null = null) { if (!this.strength.has(s.id)) return -1; let n = 0; for (const m of this.men) { if (n >= max) break; if (m.ship !== s || m.down || m.leap || y < m.y || y > m.y + MOW.h || Math.hypot(m.x - x, m.f - f) > r || (!this.afoot && (m.me || m.role === 'chef')) || (m.me && ((m.safe ?? 0) > 0 || from?.side === m.side)) /* jamais fauché par les siens */) continue; m.by = 'un boulet'; this.rest.set(m.home.id, MOW.relief); this.fall(m, false); if (m.home === s) n++; else m.home.kill((m.home.spec.crew / m.home.posts.length) * MOW.cost * m.home.guard, this.w, true); } return n; }
  /** Hors de combat. `toll` : son navire perd la part d'équipage qu'il représentait. */
  private fall(m: Man, toll: boolean) { m.down = 0.001; m.hp = 0; m.wind = 0; m.guard = false; m.leap = null; m.follow = false; this.events.push({ t: 'tombe', m, p: this.at(m) }); this.onFall?.(m); if (toll && m.role !== 'chef' && !m.home.spec.sol) m.home.kill((m.home.spec.crew / Crews.size(m.home.spec)) * (m.home === this.player() ? m.home.guard : 1), this.w, true); }
  /** Relève un homme là où il est tombé. */
  raise(m: Man, hp: number) { m.over = null; m.vx = m.vf = m.dizzy = 0; m.down = 0; m.hp = hp; m.hurt = 0; m.safe = 2; m.foe = null; m.wind = 0; }
  /** Position dans le monde pendant un saut. */
  flight(m: Man, o = new THREE.Vector3()) { const l = m.leap!, t = clamp(l.t, 0, 1), b = l.to.world(l.x, floorY(l.to.spec, l.x, l.f), l.f, new THREE.Vector3()), d = l.from.distanceTo(b); o.lerpVectors(l.from, b, t); o.y += Math.sin(Math.PI * t) * (0.9 + d * 0.16); return o; }
  // ------- Reddition et prise -------
  /** Défenseurs restants et force de départ d'un navire. */
  defence(s: PShip) { return { left: this.aboard(s).length, all: this.strength.get(s.id) ?? 0, captain: this.men.find(m => m.home === s && m.role === 'officier' && !m.down) ?? null }; }
  private surrender(dt: number) {
    for (const s of this.w.ships) { if ((!this.strength.has(s.id) && !s.struck) || s.lost) continue; const inv = this.men.filter(m => m.ship === s && m.side !== s.side && !m.down && !m.leap && !m.yield);
      if (s.alive && inv.length) { const D = this.defence(s); if (s === this.player()) { if (!D.left) this.strike(s); } else if (D.left === 0 || (!D.captain && D.left <= D.all * 0.3)) this.strike(s); }
      if (s.struck) { for (const m of this.men) if (m.home === s && !m.yield && !m.down) { m.yield = true; m.wind = 0; m.guard = false; m.foe = null; } if (s.side > 0 && inv.some(m => m.side === 0) && !this.prize.has(s)) { this.prize.set(s, 4.5); this.events.push({ t: 'vide', ship: s }); for (const m of inv) m.cheer = 3.5; } } }
    for (const [s, t] of this.prize) { if (s.lost) { this.prize.delete(s); continue; } if (t > dt) this.prize.set(s, t - dt); else if (this.alone) { this.prize.set(s, Infinity); if (t < Infinity) this.events.push({ t: 'pris', ship: s }); } else { this.prize.delete(s); this.take(s); } }
  }
  /** Aventure : un navire pris reste rendu, il ne rejoint personne. */
  alone = false;
  private strike(s: PShip) { s.struck = true; s.sail = 0; this.w.note(s, 'baisse pavillon, son pont est pris', 2); this.w.tally.out(s, this.men.find(m => m.ship === s && m.side !== s.side && !m.down)?.home ?? null); this.w.emit({ t: 'rend', ship: s }); }
  /** Le navire rendu passe dans la flotte de ses vainqueurs, avec un équipage de prise. */
  private take(s: PShip) { this.men = this.men.filter(m => m.home !== s || m.side === 0); s.side = 0; s.struck = false; s.crew = Math.max(s.crew, Math.round(s.spec.crew * 0.45)); s.guard = 1; s.lag = 1.4; s.sail = 0.5; s.repair = false; s.ai = new AI(1.9, this.w.rng); this.strength.delete(s.id); this.events.push({ t: 'pris', ship: s }); }
}
