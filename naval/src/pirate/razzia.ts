// Mode pirate, le trésor de l'île, sans affichage : aborder une île gardée, y prendre les coffres, puis les ramener au mouillage.
// Règles seules, sans rien de la guerre totale : une mission d'aventure peut poser la même île (`cove`) et mener la même `Razzia`.
// Deux façons de débarquer : `send` envoie les hommes depuis le navire (téléphone) ; à pied, c'est descente.ts qui se bat et rend compte ici.
import * as THREE from 'three';
import { DEG, clamp, wrapPi } from '../sim/core';
import { type Flat, type Isle, Terrain } from '../sim/terrain';
import { ROYALS } from './fleet';
import { AMMO, PShip, PWorld } from './sim';
/** Réglages. Distances en mètres, durées en secondes ; par difficulté quand il y a trois valeurs. */
export const RAID = {
  chests: 5, /** coffres à ramener */ need: [2, 3, 3], /** soldats à terre */ guard: [30, 48, 63],
  /** distance du camp où l'on met les chaloupes à l'eau, et vitesse au plus */ reach: 185, slow: 4, /** au-delà, les hommes à terre attendent */ leash: 280,
  /** part de l'équipage qui débarque, et au plus */ part: 0.36, party: 60, /** trajet des chaloupes */ row: 7, /** coffre porté jusqu'à la chaloupe */ lift: 11,
  /** coups portés par homme et par seconde : les nôtres, les leurs */ hit: 0.028, back: [0.018, 0.024, 0.031], /** on se replie sous cette part des débarqués */ flee: 0.3,
  /** boulets de 18 sur le camp : rayon, soldats fauchés */ blast: 46, shell: 0.75,
  /** batterie du camp : pièces, portée, secteur, calibre, rechargement ; dispersion par difficulté */ guns: 4, range: 270, arc: 62 * DEG, cal: 24, reload: 15, aim: [0.024, 0.017, 0.012],
  /** allure par coffre à bord */ drag: 0.9, /** repêcher un coffre qui flotte */ grab: 36, /** rayon du mouillage */ home: 95,
};
/** Terre-plein du camp : rayon plat, hauteur au-dessus de la mer, bout du ponton (vers le large, donc négatif). */
export const CAMP = { r: 30, h: 2.6, tip: -54, w: 1.6 };
/** Pièces de la batterie, tournées vers le large. */
export const GUNS: [number, number][] = [[-22, -15], [-10, -24], [10, -24], [22, -15]];
/** Coffres du camp, repère du terre-plein (x vers l'est, f vers l'intérieur). */
const CACHE: [number, number][] = [[0, 19], [-17, 9], [17, 11], [-9, -7], [12, -8]];
export interface Spot { x: number; z: number }
/** L'île, son camp au bord de l'eau, plein sud, et le terrain à aplanir dessous. */
export interface Cove { isle: Isle; flat: Flat; at: Spot }
/** Pose l'île au trésor : le camp fait face au sud (z croissant). */
export function cove(x: number, z: number, seed: number): Cove {
  /* on garde la première île dont l'eau est assez profonde au bout du ponton et dans la rade */ for (let k = 0; ; k++) {
    const isle: Isle = { x, z, r: 165, h: 92, seed: 3 + ((seed + k) % 12), kind: 'tropical' }, T = Object.assign(Object.create(Terrain.prototype), { isles: [isle], flats: [], floor: -60 }) as Terrain; let s = z + isle.r; for (let q = z + isle.r * 1.9; q > z; q -= 3) if (T.exact(x, q) > 2) { s = q; break; }
    const at = { x, z: s - 20 }; if (k < 12 && (T.exact(x, at.z - CAMP.tip) > -1.8 || [-60, 0, 60].some(d => T.exact(x + d, at.z + 100) > -11))) continue; return { isle, at, flat: { ...at, r: CAMP.r, h: CAMP.h } };
  }
}
/** Coffres qu'un navire peut porter. */
export const hold = (s: PShip) => (s.spec.L < 18 ? 1 : s.spec.L < 26 ? 2 : s.spec.L < 30 ? 3 : 5);
export type Where = 'île' | 'porté' | 'canot' | 'bord' | 'mer' | 'abri';
export interface Chest { at: Where; x: number; z: number; /** navire qui le porte */ ship: PShip | null; /** camp qui l'a mis à l'abri */ side: number }
/** Hommes à terre. `foot` : le joueur mène lui-même (descente.ts tient le compte), sinon tout se règle ici. */
export interface Party { ship: PShip; men: number; all: number; foot: boolean; phase: 'aller' | 'terre' | 'retour'; t: number; lift: number; /** le joueur les rappelle */ call: boolean }
export type RaidEvent = { t: 'débarque' | 'alerte' | 'coffre' | 'reddition' | 'repli' | 'retour' | 'repêché' | 'perdu' | 'abri' | 'repris'; ship: PShip; n: number };
export class Razzia {
  chests: Chest[]; /** soldats encore debout, et au départ */ guard: number; readonly guard0: number; party: Party | null = null; /** la cloche a sonné : les soldats savent */ alert = false; events: RaidEvent[] = []; /** mis à l'abri, par camp */ won: [number, number] = [0, 0]; private pace = new Map<PShip, PShip['spec']>(); private acc = 0;
  /** pièces prêtes à tirer : secondes d'attente */ cds: number[]; /** tient lieu de tireur ; n'est jamais dans `w.ships` */ readonly crew: PShip;
  /** `homes` : mouillage de chaque camp ; celui du roi sert aux navires qui lui reprennent un coffre. */
  constructor(private w: PWorld, public cove: Cove, public homes: [Spot, Spot], public diff = 1, public raiders: 0 | 1 = 0) { const { at } = cove; this.chests = CACHE.map(([x, f]) => ({ at: 'île', x: at.x + x, z: at.z - f, ship: null, side: -1 })); this.guard = this.guard0 = RAID.guard[diff]; this.crew = new PShip(ROYALS.find(s => s.id === 'rose')!, 1 - raiders, 'Batterie de l’île', at.x, at.z, 0); this.crew.u = 0; this.crew.pos.y = CAMP.h; this.cds = GUNS.map(() => 4 + w.rng.next() * 6); }
  get at() { return this.cove.at; } get need() { return RAID.need[this.diff]; }
  /** Où jeter l'ancre : au large du ponton. */ get road(): Spot { return { x: this.at.x, z: this.at.z + 105 }; }
  count(at: Where) { let n = 0; for (const c of this.chests) if (c.at === at) n++; return n; }
  cargo(s: PShip) { let n = 0; for (const c of this.chests) if (c.at === 'bord' && c.ship === s) n++; return n; }
  dist(s: PShip) { return Math.hypot(s.pos.x - this.at.x, s.pos.z - this.at.z); }
  /** Coffres qui peuvent encore rentrer chez nous, ceux déjà rentrés compris. */ get hope() { return this.chests.length - this.won[1 - this.raiders]; }
  /** Ce qui manque à ce navire pour débarquer, ou nul s'il peut. `loin` : rien à proposer. */
  bar(s: PShip): 'loin' | 'vitesse' | 'plein' | 'vide' | 'hommes' | null { if (!s.alive || this.party || this.dist(s) > RAID.reach) return 'loin'; if (!this.count('île')) return 'vide'; if (this.cargo(s) >= hold(s)) return 'plein'; if (s.crew < s.spec.crew * 0.35) return 'hommes'; return Math.abs(s.u) > RAID.slow ? 'vitesse' : null; }
  /** Envoie les hommes, ou les mène (`foot`). Rend le nombre d'hommes, 0 si c'est impossible. */
  send(s: PShip, foot = false): number { if (this.bar(s)) return 0; const n = Math.max(4, Math.min(RAID.party, Math.round(s.crew * RAID.part))); this.party = { ship: s, men: n, all: n, foot, phase: 'aller', t: RAID.row, lift: 0, call: false }; this.emit('débarque', s, n); return n; }
  /** Rappelle les hommes : ils reviennent avec ce qui est déjà dans la chaloupe. */
  recall() { if (this.party && !this.party.foot) this.party.call = true; }
  private emit(t: RaidEvent['t'], ship: PShip, n = 1) { this.events.push({ t, ship, n }); }
  /** Un soldat, ou plusieurs, hors de combat. */ slay(n: number) { this.guard = Math.max(0, this.guard - n); this.ring(); }
  /** Donne l'alarme. */ ring() { if (!this.alert) { this.alert = true; const s = this.party?.ship; if (s) this.emit('alerte', s); } }
  /** Boulet tombé à terre : près du camp, il fauche des soldats, de moins en moins à mesure qu'ils se dispersent. Rend les hommes touchés. */
  shell(x: number, z: number, cal: number) { if (!this.guard || Math.hypot(x - this.at.x, z - this.at.z) > RAID.blast) return 0; const n = RAID.shell * (cal / 18) * (this.guard / this.guard0); this.slay(n); return n; }
  /** Met dans la chaloupe un coffre du camp ; depuis la terre, descente.ts le fait lui-même. */
  private load() { const c = this.chests.find(c => c.at === 'île'); if (!c || !this.party) return; c.at = 'canot'; this.emit('coffre', this.party.ship, this.count('canot')); }
  /** Les hommes rentrent à bord avec la chaloupe. */
  home() { const P = this.party; if (!P) return; this.party = null; const L = this.chests.filter(c => c.at === 'canot' || c.at === 'porté'); let n = 0; for (const c of L) if (c.at === 'canot' && P.ship.alive && this.cargo(P.ship) < hold(P.ship)) { c.at = 'bord'; c.ship = P.ship; n++; } else { c.at = 'île'; const k = this.chests.indexOf(c); c.x = this.at.x + CACHE[k][0]; c.z = this.at.z - CACHE[k][1]; } this.emit('retour', P.ship, n); }
  /** Pièces servies : il faut des soldats pour les charger. */ get battery() { return Math.min(GUNS.length, Math.ceil((this.guard / this.guard0) * GUNS.length * 1.25)); }
  /** La batterie tire sur les navires qui approchent, tant que le camp est défendu. */
  private salvo(dt: number) {
    const w = this.w, n = this.battery; for (let i = 0; i < n; i++) {
      if ((this.cds[i] -= dt) > 0) continue; this.cds[i] = 0.5; const m = new THREE.Vector3(this.at.x + GUNS[i][0], CAMP.h + 1.5, this.at.z - GUNS[i][1] + 3), bear = (s: PShip) => Math.abs(wrapPi(Math.atan2(s.pos.x - m.x, -(s.pos.z - m.z)) - Math.PI)); let T: PShip | null = null, best = 1e9; for (const s of w.ships) { if (s.side !== this.raiders || !s.alive || s.fuse || bear(s) > RAID.arc) continue; const d = s.pos.distanceTo(m); if (d < RAID.range && d < best) { best = d; T = s; } } if (!T) continue;
      const p = T.world(0, T.spec.D * 0.4, w.rng.range(-0.3, 0.3) * T.spec.L), d = p.distanceTo(m), a = Math.atan2(p.x - m.x, -(p.z - m.z)); if (w.ships.some(o => o.side !== this.raiders && o.alive && o.pos.distanceTo(m) < d && Math.abs(wrapPi(Math.atan2(o.pos.x - m.x, -(o.pos.z - m.z)) - a)) < 0.12)) continue; const t = d / AMMO.boulet.v; p.x += T.fx * T.u * t; p.z += T.fz * T.u * t; const V = PWorld.solve(m, p, AMMO.boulet.v), l = V.length() * RAID.aim[this.diff]; V.x += w.rng.gauss() * l; V.y += w.rng.gauss() * l * 0.6; V.z += w.rng.gauss() * l;
      this.cds[i] = RAID.reload * w.rng.range(0.85, 1.2); w.balls.push({ p: m.clone(), v: V, cal: RAID.cal, ammo: 'boulet', from: this.crew, t: 0, in: null, wet: 0, skip: 9, dead: false, done: new Set(), id: 0, lot: w.tally.shot(this.crew, 'boulet', RAID.cal, m.clone(), w.tally.salvo(this.crew, 1)) }); w.emit({ t: 'canon', p: m, d: V.clone().normalize(), cal: RAID.cal, ship: this.crew });
    }
  }
  step(dt: number) {
    const w = this.w; if (this.guard > 0) this.salvo(dt); if (this.party) this.fight(this.party, dt);
    for (const c of this.chests) if (c.at === 'bord' && c.ship) { const s = c.ship; c.x = s.pos.x; c.z = s.pos.z; if (!s.alive) { const a = this.chests.indexOf(c) * 2.4; c.at = 'mer'; c.ship = null; c.x += Math.cos(a) * 12; c.z += Math.sin(a) * 12; this.emit('perdu', s); } }
    for (const s of w.ships) {
      if (!s.alive || s.fuse || s.out || s.side > 1) { if (s.gold && this.pace.has(s)) s.gold = 0; continue; } let n = this.cargo(s); const H = this.homes[s.side];
      for (const c of this.chests) if (c.at === 'mer' && n < hold(s) && Math.hypot(c.x - s.pos.x, c.z - s.pos.z) < RAID.grab) { c.at = 'bord'; c.ship = s; n++; this.emit(s.side === this.raiders ? 'repêché' : 'repris', s); }
      if (n && Math.hypot(s.pos.x - H.x, s.pos.z - H.z) < RAID.home) { for (const c of this.chests) if (c.at === 'bord' && c.ship === s) { c.at = 'abri'; c.side = s.side; } this.won[s.side as 0 | 1] += n; this.emit('abri', s, n); n = 0; }
      this.burden(s, n);
    }
  }
  /** Chargé, un navire va moins vite et attire l'ennemi ; vidé, il retrouve son allure. */
  private burden(s: PShip, n: number) { const own = this.pace.get(s); if (!own && !n) return; if (!own) this.pace.set(s, s.spec); if (s.gold === n) return; s.gold = n; const base = this.pace.get(s)!; s.spec = n ? { ...base, v: base.v * RAID.drag ** n } : base; if (!n) this.pace.delete(s); }
  /** Combat à terre vu du navire : les hommes avancent, tombent, et portent les coffres. */
  private fight(P: Party, dt: number) {
    const s = P.ship; if (!s.alive) { if (!P.foot) this.home(); return; } if (P.foot) return; P.t -= dt; if (P.phase === 'aller') { if (P.t <= 0) P.phase = 'terre'; return; } if (P.phase === 'retour') { if (P.t <= 0 && this.dist(s) < RAID.leash) this.home(); return; }
    const G = this.guard, up = P.men; if (G > 0) { this.guard = Math.max(0, G - up * RAID.hit * dt * (0.55 + 0.45 * Math.min(1, G / 12))); P.men = Math.max(0, up - G * RAID.back[this.diff] * dt); this.acc += up - P.men; if (this.acc >= 1) { const n = Math.floor(this.acc); this.acc -= n; s.kill(n, this.w, true); } if (G > 0.5 && this.guard <= 0.5) { this.guard = 0; this.emit('reddition', s); } this.ring(); }
    /* on ne porte que si l'on tient le terrain */ const free = clamp((up - G * 0.8) / 14, 0, 1.4), full = this.count('canot') + this.cargo(s) >= hold(s); if (this.count('île') && !full && (P.lift += (free * dt) / RAID.lift) >= 1) { P.lift = 0; this.load(); }
    const beat = P.men < P.all * RAID.flee && G > 0; if (P.call || beat || !this.count('île') || full) { if (beat) this.emit('repli', s, this.count('canot')); P.phase = 'retour'; P.t = RAID.row; }
  }
  /** Où aller pour servir l'objectif : navire mené par l'ordinateur. `stop` : rester sur place. Envoie aussi ses hommes. */
  errand(s: PShip): (Spot & { stop: boolean }) | null {
    const n = this.cargo(s), H = this.homes[s.side as 0 | 1], P = this.party; if (P) return P.ship === s ? { x: s.pos.x, z: s.pos.z, stop: true } : null; const f = this.adrift(s);
    if (n && (n >= hold(s) || n + this.won[0] >= this.need || !this.count('île'))) return { ...this.clear(s, H), stop: false }; if (f && s.side === this.raiders) return { x: f.x, z: f.z, stop: false }; if (!this.count('île') || s.side !== this.raiders) return n ? { ...this.clear(s, H), stop: false } : null;
    if (this.dist(s) < RAID.reach - 25) { this.send(s); return { x: s.pos.x, z: s.pos.z, stop: true }; } return { ...this.clear(s, this.road), stop: false };
  }
  /** Coffre à la dérive le plus proche. */
  adrift(s: PShip) { let b: Chest | null = null, bd = 1e9; for (const c of this.chests) if (c.at === 'mer') { const d = Math.hypot(c.x - s.pos.x, c.z - s.pos.z); if (d < bd) { bd = d; b = c; } } return b; }
  /** Route vers un point, en contournant l'île. */
  clear(s: PShip, p: Spot): Spot { const c = this.cove.isle, R = c.r * 1.3, dx = p.x - s.pos.x, dz = p.z - s.pos.z, l = Math.hypot(dx, dz) || 1, t = clamp(((c.x - s.pos.x) * dx + (c.z - s.pos.z) * dz) / (l * l), 0, 1), nx = s.pos.x + dx * t - c.x, nz = s.pos.z + dz * t - c.z, d = Math.hypot(nx, nz); if (t < 0.03 || d > R || Math.hypot(p.x - c.x, p.z - c.z) < R) return p; const q = Math.hypot(nx, nz) > 1 ? { x: nx / d, z: nz / d } : { x: -dz / l, z: dx / l }; return { x: c.x + q.x * R * 1.4, z: c.z + q.z * R * 1.4 }; }
}
