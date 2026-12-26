// Mode pirate, simulation sans affichage : boulets, mâts qui cassent à l'endroit touché, trous dans la coque,
// eau embarquée selon la hauteur réelle de chaque trou, flottabilité, pompes, charpentiers, feu, soute aux poudres.
import { MOW, mow, relief, stations } from './posts';
import { GAGE, GALE, drive, gage, lithe, tack, SURGE, steady } from './weather';
import * as THREE from 'three';
import { DEG, G, Rng, TAU, approach, clamp, sat, smooth, wrapPi } from '../sim/core';
import { type PSpec, PIRATES, RAIL, gunF, hullX, keelY, pdeck, sheer } from './specs';
import { ALL } from './fleet';
import { type Lot, Tally, type Volley } from './stats';
import { SAGA } from './saga';
import type { Fuse } from './brulots';
import type { Fort } from './fort';
import type { Kraken } from './kraken';
import { Spouts } from './trombe';
import { type Rope, REACH, SNUG, cutRopes, gap, harpoon, stepRopes } from './rope';

export type Ammo = 'boulet' | 'ramé' | 'mitraille';
export const AMMO: Record<Ammo, { name: string; tip: string; v: number }> = { boulet: { name: 'Boulets', tip: 'Percent la coque', v: 135 }, ramé: { name: 'Chaînes', tip: 'Fauchent mâts et voiles', v: 115 }, mitraille: { name: 'Mitraille', tip: 'Décime l’équipage', v: 120 } };
/** Tranches de coque ; chacune a un côté bâbord (0) et un côté tribord (1). */
export const NS = 6;
/** Accélère les voies d'eau pour un rythme d'arcade (1 = débit réel). */
const LEAK = 2.3;
/** Secondes de travail d'une équipe pour boucher un trou. Distance où l'on est à l'abri pour un vrai radoub (m). */
/** Mortiers : portée mini et maxi (m), rechargement (s), rayon des éclats (m), angle de tir. */
export const MORTAR = { min: 75, max: 330, reload: 17, blast: 9, k: 52 * DEG };
/** Salve qui met un bateau en pièces : boulets de 18 (ou équivalent) reçus coup sur coup, pour un bateau de 12 m ; l'effort grandit très vite avec la taille. */
const SMASH = 8; /** Boulets de 18 pour abattre un bas mât. */ const MAST = 1.9; const smash = (s: PSpec) => SMASH * (s.L / 12) ** 4;
/** Élan d'un choc de plein flanc qui fait chavirer un bateau six fois plus léger (m/s). */
const TIP = 5.2;
/** Part des pertes qui ne sont que des blessés. */ const WOUND = 0.4;
export const PATCH = 28, SAFE = 225;
/** Solidité : pertes d'équipage par coup, boulets avant qu'un pan de coque cède (en boulets de 18), risque de toucher les poudres, vitesse à laquelle un navire perdu s'enfonce. */
const HURT = 0.2, BURST = 12, POWDER = 0.012, SINK = 0.011;
export const ARC = 34 * DEG;
export interface Hole { x: number; y: number; f: number; s: 0 | 1; sec: number; r: number; /** surface en m² */ a: number; plug: number; burst: boolean }
export interface Gun { /** mortier : tire des deux bords, en cloche */ m?: boolean; f: number; y: number; s: 0 | 1; cal: number; cd: number; ok: boolean; recoil: number }
export interface Sail { y: number; h: number; w: number; gaff: boolean; ok: boolean; /** toile restante, 0 à 1 */ k: number; holes: { u: number; v: number; r: number }[] }
export interface Mast { name: string; f: number; h: number; r: number; /** hauteur encore debout au-dessus du pont */ top: number; crack: boolean; /** coups encaissés, en boulets de 18 */ wound: number; sails: Sail[] }
/** Morceau de mât tombé : la partie [lo, hi] du mât, qui bascule autour de la cassure puis flotte. */
export interface Fallen { ship: PShip; mast: number; lo: number; hi: number; dir: number; a: number; w: number; state: 'chute' | 'traîne' | 'dérive'; t: number; pos: THREE.Vector3; quat: THREE.Quaternion; sails: number[]; wet: boolean }
export interface Ball { p: THREE.Vector3; v: THREE.Vector3; cal: number; ammo: Ammo; from: PShip; t: number; in: PShip | null; wet: number; skip: number; dead: boolean; done: Set<Mast>; /** déjà passé près des poudres */ pow?: boolean; /** mitraille passée par-dessus ce pavois */ thru?: PShip; /** bombe de mortier */ bomb?: boolean; /** transperce la coque */ crit?: boolean; id: number; /** coup de canon dont il fait partie (statistiques) */ lot?: Lot }
export type PEvent = { t: 'canon'; p: THREE.Vector3; d: THREE.Vector3; cal: number; ship: PShip } | { t: 'gerbe'; p: THREE.Vector3; cal: number } | { t: 'bois'; p: THREE.Vector3; d: THREE.Vector3; k: number; ship: PShip } | { t: 'trou'; hole: Hole; ship: PShip } | { t: 'voile'; ship: PShip; p: THREE.Vector3 } | { t: 'mât'; ship: PShip; p: THREE.Vector3; mast: number } | { t: 'mâté'; ship: PShip } | { t: 'chute'; ship: PShip; p: THREE.Vector3 } | { t: 'pièce'; ship: PShip; p: THREE.Vector3; gun: Gun } | { t: 'homme'; ship: PShip; p: THREE.Vector3 } | { t: 'explosion'; ship: PShip; p: THREE.Vector3 } | { t: 'choc'; p: THREE.Vector3; k: number } | { t: 'coule'; ship: PShip } | { t: 'rend'; ship: PShip } | { t: 'terre'; p: THREE.Vector3 } | { t: 'pierre'; p: THREE.Vector3; k: number } | { t: 'brèche'; p: THREE.Vector3 } | { t: 'bombe'; p: THREE.Vector3; ship: PShip | null } | { t: 'pièces'; ship: PShip } | { t: 'lance'; ship: PShip; p: THREE.Vector3 } | { t: 'grappin'; rope: Rope } | { t: 'corde'; rope: Rope; why: 'casse' | 'coupe' };
export interface Note { msg: string; lvl: 0 | 1 | 2; ship: PShip }
export interface Sea { height(x: number, z: number, it?: number): number }
const e = new THREE.Euler(0, 0, 0, 'YXZ'), A = new THREE.Vector3(), Bv = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
let ids = 1;

export class PShip {
  id = ids++; pos = new THREE.Vector3(); quat = new THREE.Quaternion(); inv = new THREE.Quaternion(); heading: number; roll = 0; pitch = 0; wr = 0; wp = 0; vy = 0; u = 0; yaw = 0; /** voilure demandée : 0, 0,5 ou 1 */ sail = 1; set = 1; helm = 0; rudder = 0;
  /** part des dégâts d'eau et d'équipage réellement subie, et des poudres : ménage le joueur */ guard = 1; /** lenteur au rechargement */ lag = 1; /** expérience de l'équipage et solidité gagnées aux batailles précédentes, 0 à 1 (saga.ts) */ drill = 0; stout = 0; private hurt = 0; /** attente avant le prochain lancer de harpons */ hookCd = 0; /** fatigue de la charpente, en boulets de 18 encaissés : l'équipage peine de plus en plus à garder le bateau à flot */ strain = 0; get worn() { return this.strain / (this.spec.L * 5); }
  holes: Hole[] = []; guns: Gun[] = []; masts: Mast[]; /** eau embarquée, 0 à 1, par tranche et par bord */ water = new Float64Array(NS * 2); fire = new Float64Array(NS); wear = new Float64Array(NS * 2); steer = 1; crew: number; /** marins du pont : 0 debout, sinon instant de la chute (posts.ts) */ posts: number[]; /** côté où le coup a projeté chacun : 1 tribord, -1 bâbord, 0 sans coup */ knock: number[]; drag = 0; dragS = 0;
  /** brûlot (brulots.ts) : bateau sans équipage, qui ne compte pas dans la flotte */ fuse: Fuse | null = null; /** a quitté la bataille : plus personne ne le poursuit */ out = false; /** avalé par le Kraken */ eaten = false; /** coffres à bord : plus il y en a, plus l'ennemi s'y intéresse */ gold = 0; lost = false; gone = false; broken = false; struck = false; lostT = 0; repair = false; hits = 0; sunkBy: PShip | null = null; lastHit = -99; kick = 0; ai: AI | null = null; jobs = 0;
  private cols: { f: number; x: number; A: number; i: number }[] = []; private mass = 0; private hG = 0; /** moment au repos : le lest le compense */ private trim = 0; private jobT = 0; readonly H: number; readonly vol: number;
  constructor(public spec: PSpec, public side: number, public name: string, x: number, z: number, heading: number) {
    this.pos.set(x, 0, z); this.heading = heading; this.crew = spec.crew; this.posts = stations(spec).map(() => 0); this.knock = this.posts.map(() => 0); this.H = spec.T + spec.D; let sum = 0, bm = 0;
    for (let i = 0; i < NS; i++) { const f = ((i + 0.5) / NS - 0.5) * spec.L * 0.94, w = hullX(spec, f, 0), a = (w * spec.L * 0.94) / NS; for (const s of [-1, 1]) { this.cols.push({ f, x: s * w * 0.56, A: a, i: i * 2 + (s > 0 ? 1 : 0) }); sum += a; bm += a * (w * 0.56) ** 2; this.trim += a * spec.T * f; } }
    this.mass = sum * spec.T; this.vol = sum * this.H; this.hG = bm / this.mass - 0.1 * spec.B;
    for (const b of spec.guns) for (let i = 0; i < b.n; i++) for (const s of [0, 1] as const) this.guns.push({ f: gunF(b, i), y: b.y + (sheer(spec, gunF(b, i)) - spec.D), s, cal: b.cal, cd: 0, ok: true, recoil: 0 });
    if (spec.mortars) for (const f of spec.mortars.f) this.guns.push({ f, y: pdeck(spec, f) + 0.75, s: 1, cal: spec.mortars.cal, cd: 0, ok: true, recoil: 0, m: true });
    this.masts = spec.masts.map(m => ({ name: m.name, f: m.f, h: m.h, r: m.r, top: m.h, crack: false, wound: 0, sails: [...m.sails.map(s => ({ ...s, gaff: false, ok: true, k: 1, holes: [] })), ...(m.gaff ? [{ y: m.h * 0.4, h: m.h * 0.33, w: m.h * 0.4, gaff: true, ok: true, k: 1, holes: [] }] : [])] }));
    this.sync();
  }
  sync() { e.set(this.pitch, -this.heading, -this.roll); this.quat.setFromEuler(e); this.inv.copy(this.quat).invert(); }
  world(x: number, y: number, f: number, o = new THREE.Vector3()) { return o.set(x, y, -f).applyQuaternion(this.quat).add(this.pos); }
  local(p: THREE.Vector3, o = new THREE.Vector3()) { return o.copy(p).sub(this.pos).applyQuaternion(this.inv); }
  get fx() { return Math.sin(this.heading); } get fz() { return -Math.cos(this.heading); }
  /** À l'abri : aucun ennemi proche (ou une île entre eux), et pas de coup reçu depuis un moment. Mis à jour deux fois par seconde. */ calm = false; /** ennemi le plus proche à découvert, en mètres */ near = 1e9; /** mât de rechange en cours de montage, 0 à 1 */ jury = 0; /** pire fatigue subie : le radoub n'efface pas tout */ private peak = 0; private refitG = 0;
  /** État général, 0 à 1 : eau, charpente, équipage, canons, voilure. */
  get health() { return clamp(1 - this.flood * 1.8, 0, 1) * (1 - 0.45 * Math.min(1, this.worn)) * (0.35 + (0.65 * this.crew) / this.spec.crew) * (0.45 + (0.55 * this.gunsOk) / Math.max(1, this.guns.length)) * (0.6 + 0.4 * this.rig) * (1 - 0.3 * Math.min(1, this.leaking / 5)); }
  /** Carcasse : hors de combat, mais encore à la surface. Elle ne compte plus, pourtant elle arrête les boulets et barre la route. */ get wreck() { return !this.alive && this.afloat; }
  /** Une partie de la coque dépasse encore de l'eau. */ get afloat() { if (this.over) return this.pos.y > -this.spec.T; return this.pos.y > -this.spec.D - (this.broken ? 3 : 0.5); }
  /** Coque brisée en deux : angle et écart de chaque moitié (la proue part devant, la poupe derrière). */ get apart() { return this.broken ? { a: Math.min(0.85, this.lostT * 0.03 + this.lostT ** 2 * 0.004), gap: Math.min(7, this.lostT * 0.8) } : { a: 0, gap: 0 }; }
  /** Point (repère du navire, z vers l'arrière) dans la coque, même brisée ? Rend la place le long de la quille, sinon null. */
  solid(l: THREE.Vector3): number | null {
    if (!this.broken) return Math.abs(l.x) < hullX(this.spec, -l.z, l.y) ? -l.z : null; const { a, gap } = this.apart;
    for (const q of [1, -1]) { const z = l.z + gap * q, c = Math.cos(a), k = Math.sin(a) * q, y = l.y * c + z * k, f = l.y * k - z * c; if (f * q > 0 && Math.abs(l.x) < hullX(this.spec, f, y)) return f; } return null;
  }
  /** Chaviré par un choc : sens de la bascule, 0 si le bateau est droit. */ over = 0;
  /** Le bateau se couche sur le côté `d`, se retourne, puis coule coque en l'air. */
  capsize(d: number, w: PWorld, by: PShip | null) { if (this.lost || this.over) return; this.over = d; this.wr = d * 0.9; if (by && by.side !== this.side) this.sunkBy = by; w.note(this, !by ? 'retourné par une vague' : by.side === this.side ? `renversé par un allié, ${by.name}` : `renversé par ${by.name}`, 2); this.lose(w); }
  /** Encore en état de se battre. */ get alive() { return !this.lost && !this.struck; }
  get flood() { let a = 0; for (const w of this.water) a += w; return a / this.water.length; }
  get leaking() { return this.holes.filter(h => h.plug < 1 && this.under(h)).length; } under(h: Hole) { return this.wet.has(h); } wet = new Set<Hole>();
  get rig() { let a = 0, b = 0; for (const m of this.masts) for (const s of m.sails) { const q = s.w * s.h; b += q; if (s.ok) a += q * s.k; } return b ? Math.max(a / b, 0.32 * this.jury) : 0; }
  get gunsOk() { return this.guns.filter(g => g.ok).length; } /** mortiers encore en état */ get mortars() { return this.guns.filter(g => g.ok && g.m).length; }
  sec(f: number) { return clamp(Math.floor((f / (this.spec.L * 0.94) + 0.5) * NS), 0, NS - 1); }
  ready(s: 0 | 1) { let n = 0; for (const g of this.guns) if (g.ok && (g.s === s || g.m) && g.cd <= 0) n++; return n; }
  /** Orientation des vergues : elles tournent pour prendre le vent. */
  brace(windTo: number) { return clamp(wrapPi(windTo - this.heading) * 0.42, -0.62, 0.62); }
  /** Position monde de la bouche d'une pièce. */
  muzzle(g: Gun, o = new THREE.Vector3()) { const q = g.s ? 1 : -1; if (g.m) return this.world(0, g.y + 1.2, g.f, o); return this.world(q * (hullX(this.spec, g.f, g.y) + 1.1), g.y, g.f, o); }

  /** Risque d'être couché par les vagues, 0 à 1 : à 1 le bateau se retourne. */ heel = 0; /** cap de la dernière grosse pente : le prendre, ou l'inverse, met le bateau à l'abri */ brow = 0;
  /** Virage le plus court pour présenter la proue ou la poupe aux vagues. */ get dodge() { const a = wrapPi(this.brow - this.heading); return Math.abs(a) < Math.PI / 2 ? a : wrapPi(a + Math.PI); }
  /** Grosse mer : une vague raide prise de flanc couche le bateau, d'autant plus vite qu'il est petit ; de face ou de dos, elle passe dessous. `sx`, `sf` : pente de l'eau vers tribord et vers l'avant. */
  private surge(sx: number, sf: number, dt: number, w: PWorld) {
    const k = Math.abs(sx) / steady(this.spec.L, this.flood) - 1; this.heel = Math.max(0, this.heel + dt * (w.gale > 0.4 && w.time > SURGE.grace && k > 0 ? Math.min(k, 1.2) * SURGE.rise : -SURGE.calm)); if (Math.hypot(sx, sf) > 0.1) this.brow = Math.atan2(sf * this.fx - sx * this.fz, -(sf * this.fz + sx * this.fx));
    if (k > 0) this.wr -= Math.sign(sx) * Math.min(1, this.heel) * 1.5 * dt; if (this.heel >= 1) this.capsize(-Math.sign(sx), w, null);
  }
  step(dt: number, w: PWorld) {
    const s = this.spec, sea = w.sea, alive = this.alive;
    // --- Voilure et barre ---
    this.set = approach(this.set, alive ? this.sail : 0, dt * 0.45); this.rudder = approach(this.rudder, alive ? this.helm : 0, dt * 1.6);
    const wind = drive(this.heading - w.windTo, lithe(s)) * (1 + GALE.speed * w.gale); // le vent aide sans jamais bloquer
    const full = s.v * wind * (0.1 + 0.9 * Math.pow(this.rig, 0.7)) * (1 - 0.55 * Math.min(1, this.flood * 1.8)), target = (this.lost ? 0 : full * this.set) * (1 - 0.45 * this.drag);
    this.u += (target - this.u) * dt * (target > this.u ? 0.4 : 0.24); this.drag = Math.max(0, this.drag - dt / 9);
    const grip = 0.3 + 0.7 * sat(Math.abs(this.u) / (s.v * 0.5)), yaw = this.rudder * s.turn * DEG * grip * (0.08 + 0.92 * this.steer) + this.dragS * this.drag * 3.5 * DEG; this.yaw += (yaw - this.yaw) * dt * 1.5; this.heading = (this.heading + this.yaw * dt + TAU) % TAU;
    this.pos.x += this.fx * this.u * dt; this.pos.z += this.fz * this.u * dt; w.shore(this, dt);
    // --- Eau embarquée : chaque trou ne coule que s'il est vraiment sous la surface ---
    this.sync(); this.leaks(dt, w);
    // --- Flottabilité par colonnes ---
    const cr = Math.cos(this.roll), sr = Math.sin(this.roll), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch); let F = 0, Tr = 0, Tp = -this.trim, Mw = 0, hx = 0, hf = 0, xx = 0, ff = 0;
    for (const c of this.cols) { const bot = this.pos.y - (cr > 0 ? s.T * cr * cp : -s.D * cr) - c.x * sr + c.f * sp, px = this.pos.x + this.fx * c.f - this.fz * c.x * cr, pz = this.pos.z + this.fz * c.f + this.fx * c.x * cr, h = sea.height(px, pz, 1), sub = clamp(h - bot, 0, this.H), wt = this.water[c.i] * this.H, n = c.A * (sub - wt); F += c.A * sub; Mw += c.A * wt; Tr -= n * c.x; Tp += n * c.f; hx += h * c.x; hf += h * c.f; xx += c.x * c.x; ff += c.f * c.f; }
    const M = this.mass + Mw; this.vy += ((F * G - M * G) / (M * 1.3)) * dt; this.vy *= 1 - dt * (this.lost ? 1.1 : 0.9); this.vy = clamp(this.vy, this.lost ? -0.55 : -5, 5); this.pos.y += this.vy * dt;
    const lean = this.lost ? 0 : Math.sin(wrapPi(w.windTo - this.heading)) * this.set * this.rig * 0.055 + this.yaw * this.u * 0.055; // gîte au vent et en virage
    Tr += this.mass * (this.hG * sr + lean * 0.1 * s.B) + this.kick; this.kick *= Math.exp(-dt * 7); Tr += this.dragS * this.drag * this.mass * 0.009 * s.B;
    this.wr += ((Tr * G) / (M * (0.4 * s.B) ** 2 * 1.25)) * dt; /* gros temps : l'équipage tient le bateau, seul un navire déjà plein d'eau peut chavirer */ const hold = this.lost ? 0 : w.gale * sat(1 - this.flood * 5); this.wr *= 1 - dt * (0.75 + 2.6 * hold); this.wr -= this.roll * 1.6 * hold * dt; this.roll += this.wr * dt; this.wp += ((Tp * G) / (M * (0.27 * s.L) ** 2 * 1.5)) * dt; this.wp *= 1 - dt * 0.95; this.pitch = clamp(this.pitch + this.wp * dt, -1.2, 1.2); if (Math.abs(this.roll) > Math.PI) this.roll = wrapPi(this.roll);
    if (w.gale > 0 && !this.lost) this.surge(hx / xx, hf / ff, dt, w);
    if (this.over) { /* il se couche, hésite sur le flanc, puis se retourne */ const left = Math.PI - Math.abs(this.roll); this.wr = left > 0.03 ? this.over * Math.min(1.15, 0.25 + Math.abs(Math.abs(this.roll) - 1.5) * 0.9) * Math.min(1, left * 2 + 0.1) : 0; if (Math.sign(this.roll) !== this.over && Math.abs(this.roll) > 2) this.roll = this.over * 3.12; } this.sync();
    // --- Équipage : pièces, pompes, charpentiers, feu ---
    const men = this.crew / s.crew, hands = 0.35 + 0.65 * men; for (const g of this.guns) { g.recoil = Math.max(0, g.recoil - dt * 1.4); if (g.cd > 0) g.cd -= dt * hands * (this.repair ? 0.3 : 1); }
    if (!this.lost) this.work(dt, hands * (this.repair ? 1.5 : 1) * (1 - 0.92 * Math.min(1, this.worn)), w);
    if (!this.lost && (this.flood > 0.5 || Math.abs(this.roll) > 1.15 || (this.flood > 0.3 && this.pos.y < sea.height(this.pos.x, this.pos.z, 1) - s.D - 0.2))) this.lose(w);
    if (this.lost) { this.lostT += dt; const k = dt * (this.broken ? 0.05 : SINK); for (let i = 0; i < this.water.length; i++) this.water[i] = Math.min(1, this.water[i] + k); if (this.pos.y < -s.L * 0.55 - 12) this.gone = true; }
  }
  private leaks(dt: number, w: PWorld) {
    const s = this.spec, sea = w.sea, cv = this.vol / (NS * 2); this.wet.clear();
    const pour = (x: number, y: number, f: number, i: number, a: number, hole?: Hole) => { this.world(x, y, f, A); if (this.pos.y > -3 && A.y > 3) return; const h = sea.height(A.x, A.z, 1) - A.y; if (h <= 0) return; if (hole) this.wet.add(hole); const inner = this.water[i] * this.H - s.T - y, head = h - Math.max(0, inner); if (head > 0) this.water[i] = Math.min(1, this.water[i] + ((this.over ? 0.12 : 0.6) * a * Math.sqrt(2 * G * head) * LEAK * this.guard * dt) / cv); };
    for (const h of this.holes) if (h.plug < 1) pour(h.x, h.y, h.f, h.sec * 2 + h.s, h.a * (1 - h.plug), h);
    // sabords ouverts et écoutilles : si le bateau s'enfonce ou se couche, la mer entre aussi par là
    if (s.guns[0].y < s.D) for (const g of this.guns) if (g.y < s.D && (this.flood > 0.12 || Math.abs(this.roll) > 0.25)) pour((g.s ? 1 : -1) * hullX(s, g.f, g.y), g.y - 0.4, g.f, this.sec(g.f) * 2 + g.s, 0.05);
    if (this.flood > 0.2) for (let i = 0; i < NS; i++) for (const q of [0, 1]) pour((q ? 1 : -1) * s.B * 0.12, s.D, this.cols[i * 2].f, i * 2 + q, 0.16);
    /* charpente à bout : les coutures s'ouvrent partout sous l'eau */ if (this.worn > 1) for (let i = 0; i < NS; i++) for (const q of [0, 1]) pour((q ? 1 : -1) * s.B * 0.3, -s.T * 0.5, this.cols[i * 2].f, i * 2 + q, 0.012 * Math.min(1.5, this.worn - 1) + 0.002);
    // l'eau cherche le point le plus bas : vers le bord penché, puis d'une tranche à l'autre
    const W = this.water, sr = Math.sin(this.roll), sp = Math.sin(this.pitch); for (let i = 0; i < NS; i++) { const a = i * 2, x = this.cols[a + 1].x, d = (W[a] + (x * sr) / this.H - (W[a + 1] - (x * sr) / this.H)) * 0.5 * dt * 0.9, m = d > 0 ? Math.min(d, W[a], 1 - W[a + 1]) : -Math.min(-d, W[a + 1], 1 - W[a]); W[a] -= m; W[a + 1] += m; if (i + 1 < NS) for (const q of [0, 1]) { const k = a + q, lf = s.L * 0.157, d2 = (W[k] - W[k + 2] - (lf * sp) / this.H) * 0.5 * dt * 0.16, m2 = d2 > 0 ? Math.min(d2, W[k], 1 - W[k + 2]) : -Math.min(-d2, W[k + 2], 1 - W[k]); W[k] -= m2; W[k + 2] += m2; } }
  }
  private work(dt: number, k: number, w: PWorld) {
    const s = this.spec, p = (0.0001 * s.pump * k * dt * NS * 2) / Math.max(4, this.water.reduce((a, b) => a + (b > 0.001 ? 1 : 0), 0)); for (let i = 0; i < this.water.length; i++) this.water[i] = Math.max(0, this.water[i] - p);
    // charpentiers : les trous noyés d'abord, un par équipe. Au combat on colmate ; à l'abri, tout le bord s'y met (radoub)
    const c = (1 + SAGA.mend * this.drill) * (0.15 + (0.85 * this.crew) / s.crew) * (this.repair ? (this.calm ? 2.6 : 1.25) : 0.8) * (1 - 0.6 * Math.min(1, this.worn)), dock = this.repair && this.calm;
    this.jobs = 0; const L = this.holes.filter(h => h.plug < 1 && (dock || this.wet.has(h) || h.y < 0.9)).sort((a, b) => (this.wet.has(b) ? 1 : 0) - (this.wet.has(a) ? 1 : 0) || b.plug - a.plug); for (const h of L.slice(0, s.teams)) { this.jobs++; h.plug += (dt * c) / (h.burst ? PATCH * 2.6 : PATCH); if (h.plug >= 1) { h.plug = 1; w.note(this, 'trou bouché par les charpentiers', 0); } }
    if (this.steer < 1) { this.steer = Math.min(1, this.steer + dt * c * (this.repair ? 0.02 : 0.009)); if (this.steer >= 1) w.note(this, 'gouvernail réparé', 0); }
    if (dock) this.dock(dt, c, w); this.peak = Math.max(this.peak, this.strain);
    for (let i = 0; i < NS; i++) if (this.fire[i] > 0) { const f = this.fire[i]; this.fire[i] = clamp(f + dt * (0.03 * (0.4 + f) - 0.032 * k / (1 + this.fire.filter(x => x > 0).length * 0.25) - w.rain * 0.03 - (this.water[i * 2] + this.water[i * 2 + 1]) * 0.03), 0, 1); if (f > 0.7 && w.rng.chance(dt * 0.05)) { const j = clamp(i + (w.rng.chance(0.5) ? 1 : -1), 0, NS - 1); this.fire[j] = Math.max(this.fire[j], 0.15); } if (w.rng.chance(dt * f * 0.3)) this.kill(1, w); const c = this.cols[i * 2].f; if (f > 0.4) for (const m of this.masts) if (Math.abs(m.f - c) < s.L / NS) for (const q of m.sails) if (q.ok && q.y - q.h < 8) q.k = Math.max(0.15, q.k - dt * f * 0.03); if (f > 0.9 && i === this.sec(this.magF) && w.rng.chance(dt * 0.0025)) this.explode(w); }
  }
  /** Radoub à l'abri : charpente resserrée, blessés de retour, canons remis en place un par un, voiles recousues, mâts de rechange dressés un par un. Les morts ne reviennent pas. */
  private dock(dt: number, c: number, w: PWorld) {
    const s = this.spec; this.strain = Math.max(Math.min(this.strain, this.peak * 0.4), this.strain - dt * c * s.L * 0.02); if (this.hurtMen >= 1) { this.cure += dt * s.crew * 0.0035; const n = Math.min(Math.floor(this.cure), Math.floor(this.hurtMen)); this.cure = Math.min(this.cure - n, 1); this.hurtMen -= n; this.crew += n; }
    for (const m of this.masts) for (const q of m.sails) if (q.ok && q.k < 0.9) q.k = Math.min(0.9, q.k + dt * c * 0.006);
    if (this.gunsOk < this.guns.length * 0.8 && (this.refitG += (dt * c) / 16) >= 1) { this.refitG = 0; const g = this.guns.find(g => !g.ok); if (g) { g.ok = true; g.cd = s.reload; w.note(this, 'canon réparé', 0); } }
    const down = this.masts.find(m => m.top < m.h - 0.1); if (down && (this.jury += (dt * c) / 85) >= 1) { /* mât de rechange dressé, voiles de rechange */ this.jury = 0; down.top = down.h; down.crack = false; down.wound = 0; for (const q of down.sails) { q.ok = true; q.k = Math.max(q.k, 0.8); q.holes.length = 0; } w.emit({ t: 'mâté', ship: this }); w.note(this, `${down.name.toLowerCase()} réparé`, 1); }
  }
  private cure = 0; /** blessés, soignés tout seuls à l'abri ; les autres pertes sont définitives */ hurtMen = 0;
  /** Soute aux poudres : sous la flottaison, un peu en arrière du milieu. */
  get magF() { return -this.spec.L * 0.1; }
  /** Pertes par le canon, atténuées ; `flat` retire exactement n marins (combat à bord). */
  kill(n: number, w: PWorld, flat = false) { if (this.fuse) return; this.hurt += flat ? n : n * this.guard * HURT * (1 - SAGA.spare * this.drill); const d = Math.floor(this.hurt + 1e-9); this.hurt -= d; const e = Math.min(d, this.crew); this.hurtMen += e * WOUND; this.crew -= e; w.tally.men(this, e); if (this.alive && this.crew < this.spec.crew * 0.22) { this.struck = true; this.sail = 0; w.note(this, 'baisse pavillon, son équipage est décimé', 2); w.emit({ t: 'rend', ship: this }); } }
  /** Choc des boulets reçus coup sur coup ; il retombe en quelques secondes. */ private jolt = 0; private joltT = 0;
  /** Une salve bien groupée disloque un petit bateau d'un coup ; un grand navire l'encaisse. */
  batter(k: number, w: PWorld) { this.jolt = this.jolt * Math.exp(-(w.time - this.joltT) / 4) + k * this.guard * (1 - SAGA.hull * this.stout); this.joltT = w.time; if (this.jolt > smash(this.spec) && !this.broken) this.shatter(w); }
  shatter(w: PWorld) { this.broken = this.wrecked = true; this.crew = 0; for (let i = 0; i < this.water.length; i++) this.water[i] = Math.max(this.water[i], 0.35); w.emit({ t: 'pièces', ship: this }); this.masts.forEach((_, i) => this.fell(i, 0.8 + w.rng.next() * 2, w.rng.range(0, TAU), w)); this.lose(w); } wrecked = false;
  lose(w: PWorld) { if (this.lost) return; this.lost = true; w.note(this, this.eaten ? 'emporté au fond par le Kraken' : this.wrecked ? 'mis en pièces, coule' : this.broken ? 'explose !' : this.over ? 'chavire, coque en l’air' : Math.abs(this.roll) > 0.8 ? 'chavire et coule' : 'coule', 2); w.emit({ t: 'coule', ship: this }); }
  explode(w: PWorld) { if (this.broken) return; this.broken = true; this.crew = 0; for (let i = 0; i < NS; i++) { this.fire[i] = Math.max(this.fire[i], 0.7); this.water[i * 2] = Math.max(this.water[i * 2], 0.4); this.water[i * 2 + 1] = Math.max(this.water[i * 2 + 1], 0.4); } this.vy += 3; w.emit({ t: 'explosion', ship: this, p: this.world(0, 1, this.magF) }); this.masts.forEach((_, i) => this.fell(i, 1 + w.rng.next() * 3, w.rng.range(0, TAU), w)); this.lose(w); }
  /** Casse le mât `i` à la hauteur `y` : tout ce qui est au-dessus tombe, le reste tient debout. La coque n'est pas touchée. */
  fell(i: number, y: number, dir: number, w: PWorld) {
    const m = this.masts[i]; if (y > m.top - 0.6) return; m.wound = 0; m.crack = false; const hi = m.top; m.top = Math.max(0.5, y); const lost: number[] = []; m.sails.forEach((s, j) => { if (s.ok && s.y > m.top) { s.ok = false; lost.push(j); } });
    w.fallen.push({ ship: this, mast: i, lo: m.top, hi, dir, a: 0.03, w: 0.12, state: 'chute', t: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), sails: lost, wet: false });
    w.emit({ t: 'mât', ship: this, mast: i, p: this.world(0, pdeck(this.spec, m.f) + m.top, m.f) }); if (!this.broken) w.note(this, m.top < m.h * 0.42 ? `${m.name.toLowerCase()} abattu !` : `${m.name.toLowerCase()} brisé en haut`, 1);
  }
  hole(x: number, y: number, f: number, cal: number, w: PWorld, burst = false) {
    const s: 0 | 1 = x >= 0 ? 1 : 0, sec = this.sec(f), r = burst ? 1.15 : 0.2 + cal * 0.0085, h: Hole = { x, y, f, s, sec, r, a: burst ? 0.15 : 0.017 + cal * 0.0011, plug: 0, burst }; this.holes.push(h); this.strain += (cal / 18) * this.guard * (1 - SAGA.hull * this.stout); w.tally.hole(this, cal); w.emit({ t: 'trou', hole: h, ship: this });
    if (!burst && (this.wear[sec * 2 + s] += cal / 18) > BURST) { this.wear[sec * 2 + s] = 0; w.note(this, 'un pan de coque cède', 2); this.hole(x, y * 0.6, f, cal, w, true); }
    return h;
  }
}

/** Consignes données à un navire de l'ordinateur. `to` : route à tenir coûte que coûte, à l'allure `pace` ; `wait` : à l'affût, voiles serrées et canons muets. */
export interface Order { focus: PShip | null; follow: PShip | null; slot: number; to?: { x: number; z: number } | null; pace?: number; wait?: boolean }
/** Attrait d'un navire chargé de coffres : diviseur de sa distance ressentie, de 1 à 3,1 ; plafonné, pour que le reste de la bataille vive aussi. */
export const lure = (s: PShip) => 1 + 0.35 * Math.min(6, s.gold);
/** Commandant adverse (ou allié) : approche, présente le flanc, tire là où il a décidé. */
export class AI {
  aim: 'coque' | 'mât' | 'canons' = 'coque'; t = 0; side = 1; target: PShip | null = null; private hold = 0; private hush = 0; private grab = 14; /** cible cachée derrière une carcasse */ private shut: PShip | null = null; /** consignes du chef : même cible, ou place à tenir autour d'un navire */ order: Order = { focus: null, follow: null, slot: 1 };
  /** Repli en cours : secondes écoulées, 0 si le navire combat. */ back = 0; private trips = 0; private goal = 0;
  /** Se replier pour réparer, puis revenir. Vrai tant que le navire s'éloigne ou se répare. */
  private away(s: PShip, w: PWorld, foes: PShip[], dt: number): boolean {
    if (!this.back) { if (this.trips > 1 || (w.time + s.id) % 2 > dt || s.health > 0.62 || s.flood > 0.36 || /* sans mâts ni barre, on n'échappe à personne : autant se battre */ s.rig < 0.4 || s.steer < 0.5 || w.linked(s).length) return false; const L = w.ships.filter(o => o.side === s.side && o.alive); if (L.length < 4 || L.filter(o => o.ai?.back).length >= Math.max(1, L.length * 0.2)) return false; this.trips++; this.back = 0.01; this.goal = Math.min(0.78, s.health + 0.18); w.note(s, 'se replie pour réparer', 1); }
    if ((this.back += dt) > (s.health < 0.35 ? 130 : 105) || (s.calm && this.back > 20 && s.health > this.goal && s.leaking < 2)) { this.back = 0; this.t = 0; s.repair = false; w.note(s, 'revient au combat', 1); return false; }
    /* il s'éloigne des ennemis et s'arrête dès qu'il est à l'abri, sans filer au bout de la mer */ let x = 0, z = 0; for (const o of foes) { const dx = s.pos.x - o.pos.x, dz = s.pos.z - o.pos.z, q = 1 / (dx * dx + dz * dz + 400); x += dx * q; z += dz * q; } const R = Math.hypot(s.pos.x, s.pos.z); if (R > 600) { const k = ((R - 600) / 250) * Math.hypot(x, z); x -= (s.pos.x / R) * k; z -= (s.pos.z / R) * k; } this.salvo(s, w, foes);
    let turn = wrapPi(tack(s.spec, s.heading, Math.atan2(x, -z), w.windTo) - s.heading); for (const o of w.ships) if (o !== s && o.afloat) { const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, d = Math.hypot(ox, oz), room = (o.spec.L + s.spec.L) * 0.5 + 25; if (d < room && ox * s.fx + oz * s.fz > 0) turn = (s.fx * oz - s.fz * ox > 0 ? -1 : 1) * 1.2; }
    turn = this.brave(s, turn); const land = w.away(s); const out = land ?? w.spouts.flee(s); if (out !== null) turn = wrapPi(out - s.heading); s.helm = clamp(turn * 2.2, -1, 1); s.sail = s.near > SAFE * 1.2 ? 0 : 1; s.repair = s.calm || s.near > 170 || (s.leaking > 2 && s.near > 100); return true;
  }
  /** Vagues dangereuses de côté : on tourne la proue ou la poupe vers elles, au plus court. */
  private brave(s: PShip, turn: number) { if (this.wave ? s.heel < 0.08 : s.heel < SURGE.dodge) { this.wave = false; return turn; } this.wave = true; return s.dodge; } private wave = false;
  /** Tire de chaque bord chargé sur ce qui s'y présente : la cible choisie d'abord, sinon tout ennemi bien placé. Jamais à travers un ami ; une épave devant fait chercher un autre angle. */
  private salvo(s: PShip, w: PWorld, foes: PShip[]) {
    if (this.hush > 0) return; const R = 330 * (1 - GALE.range * w.gale), T = this.target; for (const q of [1, 0] as const) {
      let all = 0, up = 0, mort = false; for (const g of s.guns) if (g.ok) { if (g.m) mort ||= g.cd <= 0; else if (g.s === q) { all++; if (g.cd <= 0) up++; } } const guns = up >= Math.max(1, all * 0.6); if (!guns && !mort) continue; let B: PShip | null = null, bv = 1e9, bd = 0;
      for (const o of foes) { const dx = o.pos.x - s.pos.x, dz = o.pos.z - s.pos.z, d = Math.hypot(dx, dz); if (d > R) continue; const off = Math.abs(wrapPi(Math.atan2(dx, -dz) - s.heading - (q ? 1 : -1) * Math.PI / 2)), bomb = mort && d > MORTAR.min + 10 && d < MORTAR.max - 10 && off < ARC * 1.2; if (!bomb && (!guns || off > ARC * 0.85)) continue; const v = d * (o === T ? 0.5 : 1) * (1 + off * 0.5); if (v >= bv) continue; if (!bomb && this.friend(s, o, w, dx, dz, d)) { if (o === T && !this.back) { this.shut = T; this.t = Math.min(this.t, 1.5); } continue; } B = o; bv = v; bd = d; }
      if (!B) continue; const L = B.spec.L; if (!mort && w.blocked(s, q, { ship: B, x: 0, y: B.spec.D * 0.7, f: 0 })) { this.hush = 0.5; if (B === T) { this.shut = T; this.t = Math.min(this.t, 1.5); } continue; } if (B === T) this.shut = null;
      const m = B.masts.filter(m => m.top > 6), astern = L > 28 && s.spec.L < 28 && B.steer > 0.5 && w.rng.chance(0.25), p = astern ? { x: 0, y: 0.6, f: -L / 2 + 1 } : this.aim === 'mât' && m.length ? { x: 0, y: pdeck(B.spec, 0) + 5, f: w.rng.pick(m).f } : this.aim === 'canons' ? { x: 0, y: B.spec.guns[0].y, f: w.rng.range(-0.3, 0.3) * L } : { x: 0, y: w.rng.chance(0.3) ? 0.5 : B.spec.D * w.rng.range(0.45, 0.95), f: w.rng.range(-0.35, 0.35) * L };
      this.hush = 0.25; w.broadside(s, q, { ship: B, ...p }, !astern && this.aim === 'mât' ? 'ramé' : bd < 90 && w.rng.chance(0.25) ? 'mitraille' : 'boulet', this.skill * (1 + 0.9 * clamp((26 - L) / 14, 0, 1) * clamp(bd / 160, 0.3, 1)));
    }
  }
  /** Un ami est-il sur la route des boulets ? */
  private friend(s: PShip, T: PShip, w: PWorld, dx: number, dz: number, d: number) { for (const o of w.ships) if (o !== s && o !== T && o.side === s.side && !o.lost) { const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, al = (ox * dx + oz * dz) / d; if (al > -o.spec.L * 0.6 && al < d + 130 && Math.abs(ox * dz - oz * dx) / d < o.spec.L * 0.5 + s.spec.L * 0.4 + 6 + al * 0.03) return true; } return false; }
  constructor(public skill: number, r: Rng) { this.side = r.chance(0.5) ? 1 : -1; this.t = r.next() * 2; }
  step(s: PShip, w: PWorld, dt: number) {
    this.hush -= dt; const way = this.order.to; if (this.order.wait) { s.helm = 0; s.sail = 0; return; } const foes = w.ships.filter(o => o.side !== s.side && o.alive && !o.out); if (!foes.length) { this.target = null; const h = w.away(s) ?? (way ? Math.atan2(way.x - s.pos.x, -(way.z - s.pos.z)) : s.heading); s.helm = clamp(wrapPi(h - s.heading) * 2.2, -1, 1); s.sail = way ? (this.order.pace ?? 1) : 0.5; return; }
    if ((this.t -= dt) < 0 || !this.target?.alive || this.target.side === s.side || this.target.out) { this.t = 4 + w.rng.next() * 3; /* dans une mêlée, chacun prend un adversaire : au plus deux ou trois navires s'acharnent sur le même */ const busy = (o: PShip) => { let n = 0; for (const q of w.ships) if (q !== s && q.side === s.side && q.alive && q.ai?.target === o) n++; return (1 + 0.4 * n) * (o === this.shut ? 2.2 : 1); }, val = (o: PShip) => (s.pos.distanceTo(o.pos) + /* la bataille reste groupée : on ne poursuit pas un fuyard au large */ Math.max(0, Math.hypot(o.pos.x, o.pos.z) - 450) * 0.7) * (o === this.target ? 0.8 : 1) * busy(o) * /* les grands se cherchent entre eux */ (1 + (o.spec.L < 26 && s.spec.L > 28 ? 0.45 : 0)) * (o.ai?.back ? (s.pos.distanceTo(o.pos) < 60 ? 1 : 3) : 1) * /* couvrir un ami qui se replie */ (o.ai?.target?.ai?.back && o.ai.target.side === s.side ? 0.65 : 1) * /* défendre un ami chargé de coffres */ (o.ai?.target?.gold && o.ai.target.side === s.side ? 1 / Math.sqrt(lure(o.ai.target)) : 1) / lure(o); this.target = this.order.focus?.alive ? this.order.focus : foes.reduce((a, b) => (val(a) < val(b) ? a : b)); this.aim = w.rng.pick(['coque', 'coque', 'mât', 'canons'] as const); }
    if (!way && this.away(s, w, foes, dt)) return;
    const T = this.target!, dx = T.pos.x - s.pos.x, dz = T.pos.z - s.pos.z, d = Math.hypot(dx, dz), b = Math.atan2(dx, -dz), rel = wrapPi(b - s.heading), want = s.spec.mortars ? 210 : 95 + s.spec.L, nimble = s.spec.L < 26 && T.spec.L > 28 && d < 330; this.hold -= dt;
    if (this.hold < 0) { this.hold = 6; this.side = rel >= 0 ? 1 : -1; /* cible droit devant : on prend le bord où le vent pousse le mieux */ if (Math.abs(rel) < 0.6 && d < 330) this.side = drive(b - Math.PI / 2 - w.windTo) >= drive(b + Math.PI / 2 - w.windTo) ? 1 : -1; if (s.ready(this.side > 0 ? 1 : 0) === 0 && s.ready(this.side > 0 ? 0 : 1) > 3) this.side *= -1; }
    // loin : on se rapproche ; à bonne distance : route parallèle, la cible par le travers
    const k = clamp((d - want) / 130, -0.55, 1), loaded = d < 270 && s.ready(this.side > 0 ? 1 : 0) >= s.gunsOk * 0.3, /* bordée prête : on présente le flanc ; sinon on se rapproche en rechargeant */ off = Math.max((Math.PI / 2) * (1 - 0.82 * k), loaded ? 66 * DEG : 0), course = b - this.side * off; let turn = wrapPi(course - s.heading), stay = -1; if (nimble) { /* un petit contre un grand : il passe derrière, là où presque aucun canon ne porte, et prend la poupe en enfilade */ const px = T.pos.x - T.fx * (T.spec.L * 0.5 + 55) - s.pos.x, pz = T.pos.z - T.fz * (T.spec.L * 0.5 + 55) - s.pos.z, r = Math.hypot(px, pz); if (r > 28) turn = wrapPi(Math.atan2(px, -pz) - s.heading); } const L = this.order.follow;
    if (L?.alive) { const k = this.order.slot, q = k % 2 ? 1 : -1, back = -45 - 40 * Math.floor((k - 1) / 2), wide = 62 * q, px = L.pos.x + L.fx * back - L.fz * wide + L.fx * 40, pz = L.pos.z + L.fz * back + L.fx * wide + L.fz * 40, r = Math.hypot(px - s.pos.x, pz - s.pos.z); /* loin de sa place on la rejoint, à sa place on prend le cap du chef */ const go = Math.atan2(px - s.pos.x, -(pz - s.pos.z)); turn = wrapPi(L.heading + wrapPi(go - L.heading) * clamp((r - 12) / 60, 0, 1) - s.heading); stay = r > 45 ? 1 : L.u > 2 ? 0.5 : 0; }
    if (way) { turn = wrapPi(Math.atan2(way.x - s.pos.x, -(way.z - s.pos.z)) - s.heading); stay = this.order.pace ?? 1; }

    // loin du but et face au vent : louvoyer va plus vite que foncer dedans
    if (stay >= 0 ? stay === 1 : d > want * 1.5) turn = wrapPi(tack(s.spec, s.heading, s.heading + turn, w.windTo) - s.heading);
    // éviter les abordages : on prévoit où chacun sera dans les dix secondes, et on s'écarte du premier danger
    let risk = 0, dodge = 0, ram: PShip | null = null; for (const o of w.ships) if (o !== s && o.afloat) { /* un gros ne s'écarte pas devant un petit ennemi : il lui passe dessus */ if (o.side !== s.side && o.alive && !o.fuse && s.vol > 5 * o.vol) { const a = o.pos.x - s.pos.x, b = o.pos.z - s.pos.z, l = Math.hypot(a, b); if (l < 120 && (a * s.fx + b * s.fz) / l > 0.82 && (!ram || l < ram.pos.distanceTo(s.pos))) ram = o; continue; } const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, reach = (o.spec.L + s.spec.L) * 0.5; if (Math.abs(ox) > reach + 170 || Math.abs(oz) > reach + 170) continue; const vx = o.fx * o.u - s.fx * s.u, vz = o.fz * o.u - s.fz * s.u, vv = vx * vx + vz * vz, tc = vv > 0.01 ? clamp(-(ox * vx + oz * vz) / vv, 0, 10) : 0, mx = ox + vx * tc, mz = oz + vz * tc, near = Math.hypot(mx, mz), room = reach * (o.side === s.side ? 0.95 : 0.75) + 7 + (o.vol > 4 * s.vol ? 14 : 0) + (o.fuse ? 16 : 0); if (near > room) continue; const r = (1 - near / room) * 0.6 + 1 - tc / 11; if (r > risk) { risk = r; const side = s.fx * (Math.abs(mx) + Math.abs(mz) > 4 ? mz : oz) - s.fz * (Math.abs(mx) + Math.abs(mz) > 4 ? mx : ox); dodge = side > 0 ? -1 : 1; } }
    const tied = w.ropes.length ? w.linked(s) : []; if (tied.length && w.snug < 10) risk = 0; if ((this.grab -= dt) < 0) { this.grab = 9 + w.rng.next() * 9; /* de près, un commandant sur quelques-uns tente l'accrochage */ if (d < 70 && !tied.length && w.ropes.length < 18 && w.rng.chance(0.35) && gap(s, T) < REACH * 0.55) w.hook(s, T); }
    if (risk > 0.15) turn = clamp(turn + dodge * 2.2 * risk, -1.6, 1.6);
    if (ram && !way && risk < 0.3 && !tied.length && s.health > 0.45) { const t = clamp(ram.pos.distanceTo(s.pos) / Math.max(4, s.u), 0, 12), x = ram.pos.x + ram.fx * ram.u * t - s.pos.x, z = ram.pos.z + ram.fz * ram.u * t - s.pos.z; turn = clamp(wrapPi(Math.atan2(x, -z) - s.heading), -0.6, 0.6); stay = 1; }
    turn = this.brave(s, turn); const land = w.away(s); const out = land ?? w.spouts.flee(s); if (out !== null) turn = wrapPi(out - s.heading); s.helm = clamp(turn * 2.2, -1, 1); s.sail = risk > 0.9 ? 0.5 : stay >= 0 ? stay : d > want * 1.6 ? 1 : s.u > T.u + 1.5 ? 0.5 : 1; s.repair = (s.leaking > 2 && s.flood > 0.15) || s.steer < 0.5;
    this.salvo(s, w, foes);
  }
}
export interface Aim { ship: PShip | null; /** point visé : repère du navire visé, ou monde si `ship` est nul */ x: number; y: number; f: number }
interface Shot { v: Volley; /** pièces de la bordée */ n: number; g: Gun; s: PShip; t: number; aim: Aim; ammo: Ammo; err: number }
export interface Land { depth(x: number, z: number): number; empty: boolean }

export class PWorld {
  ships: PShip[] = []; /** forteresses (fort.ts) */ forts: Fort[] = []; balls: Ball[] = []; fallen: Fallen[] = []; events: PEvent[] = []; notes: Note[] = []; time = 0; rng: Rng; rain = 0; windTo = 0; /** tempête, 0 à 1 */ gale = 0; private shots: Shot[] = []; private acc = 0; private bump = new Map<string, number>(); /** cordes en vol ou accrochées */ ropes: Rope[] = []; /** boulets reçus d'un ami depuis la dernière image */ oops: { from: PShip; to: PShip }[] = []; /** hommes perdus sous les boulets depuis la dernière image */ reaped: { from: PShip; to: PShip; n: number }[] = []; private nb = 1; private tick = 0; /** coups critiques depuis la dernière image */ crits: { from: PShip; to: PShip; what: 'gouvernail' | 'coque' }[] = []; /** longueur où le treuil des harpons s'arrête (m) : bord à bord, ou à distance si on ne peut pas aborder */ snug = SNUG; /** équipages à pied (crew.ts) : fauche leurs hommes, ou rend -1 si le navire n'en a pas */ deck: ((s: PShip, x: number, y: number, f: number, r: number, max: number) => number) | null = null;
  /** le Kraken, s'il est de la partie */ kraken: Kraken | null = null; /** trombes marines, en pleine tempête */ spouts: Spouts;
  constructor(public sea: Sea, public land: Land, seed = 1) { this.rng = new Rng(seed); this.spouts = new Spouts(this, seed); }
  add(id: string, side: number, name: string, x: number, z: number, h: number) { const s = new PShip(PIRATES[id] ?? ALL.find(r => r.id === id)!, side, name, x, z, h); this.ships.push(s); return s; }
  /** statistiques de la bataille */ tally = new Tally(); emit(e: PEvent) { this.events.push(e); this.tally.event(e); } note(ship: PShip, msg: string, lvl: 0 | 1 | 2) { this.notes.push({ ship, msg, lvl }); }
  /** Avance à pas fixe ; `n` limite le rattrapage sur appareil lent. */
  advance(dt: number, tick?: (dt: number) => void) { this.acc = Math.min(this.acc + dt, 0.1); const h = 1 / 60; while (this.acc >= h) { this.acc -= h; tick?.(h); this.step(h); } }
  step(dt: number) {
    this.time += dt; this.tick++; this.tally.step(dt, this.ships); /* les décisions se prennent vingt fois par seconde, chacun son tour */ for (const s of this.ships) { if (s.ai && s.alive && (this.tick + s.id) % 3 === 0) s.ai.step(s, this, dt * 3); s.step(dt, this); if ((this.tick + s.id) % 30 === 0) relief(this, s); } this.watch(); this.collide(dt); stepRopes(this, dt); for (const f of this.forts) f.step(dt); this.kraken?.step(dt); this.spouts.step(dt);
    for (const q of this.shots) if ((q.t -= dt) <= 0) this.shoot(q); this.shots = this.shots.filter(q => q.t > 0);
    for (const b of this.balls) this.fly(b, dt); this.balls = this.balls.filter(b => !b.dead); for (const f of this.fallen) this.topple(f, dt); this.fallen = this.fallen.filter(f => f.t < 75 && !(f.state !== 'dérive' && f.ship.gone)); if (this.ships.some(s => s.gone)) this.ships = this.ships.filter(s => !s.gone);
  }
  /** Qui est à l'abri ? Chaque navire est revu deux fois par seconde. */
  private watch() {
    for (const s of this.ships) { if ((this.tick + s.id) % 30 || !s.alive) continue; let n = 1e9; for (const o of this.ships) { if (o.side === s.side || !o.alive || o.out) continue; const d = s.pos.distanceTo(o.pos); if (d < n && !(d < SAFE && d > 90 && this.hidden(s.pos, o.pos))) n = d; } for (const f of this.forts) if (!f.fallen && f.side !== s.side) { const d = Math.hypot(s.pos.x - f.x, s.pos.z - f.z); /* sous les canons d'un fort, on n'est pas à l'abri */ if (d < 320) n = Math.min(n, d * (SAFE / 320)); } s.near = n; s.calm = n > SAFE && this.time - s.lastHit > 8; }
  }
  /** Une île cache-t-elle un point à l'autre ? */
  hidden(a: THREE.Vector3, b: THREE.Vector3) { if (this.land.empty) return false; for (let i = 1; i < 8; i++) if (this.land.depth(a.x + ((b.x - a.x) * i) / 8, a.z + ((b.z - a.z) * i) / 8) < -5) return true; return false; }
  /** Navires reliés à `s` par une corde accrochée. */
  linked(s: PShip): PShip[] { const L: PShip[] = []; for (const r of this.ropes) if (r.state === 'prise' && !r.dead) { const o = r.from === s ? r.to : r.to === s ? r.from : null; if (o && !L.includes(o)) L.push(o); } return L; }
  /** Coupe toutes les cordes entre deux navires, ou toutes celles de `a`. */ cut(a: PShip, b: PShip | null = null) { return cutRopes(this, a, b); }
  /** Lance les harpons de `s` vers `to`. */ hook(s: PShip, to: PShip) { return harpoon(this, s, to); }
  // ------- Tir -------
  /** Bordée : toutes les pièces chargées du bord `side` qui portent sur le point visé. Rend le nombre de coups partis. */
  broadside(s: PShip, side: 0 | 1, aim: Aim, ammo: Ammo, err = 1, /** toutes les pièces chargées partent, même hors de l'axe : elles tirent alors au plus près du point visé */ free = false) {
    if (!s.alive) return 0; this.where(aim, P); /* au vent, la fumée part vers l'ennemi : on vise et on recharge mieux ; dans la tempête, tout le monde tire moins juste */ const up = gage(s.pos, P, this.windTo); err *= (1 - SAGA.aim * s.drill) * (1 - GAGE.err * up) * (1 + GALE.err * this.gale); const L = s.guns.filter(g => (g.s === side || g.m) && g.ok && g.cd <= 0 && (free || this.bears(s, g, P))); L.sort((a, b) => b.f - a.f); const v = this.tally.salvo(s, L.length); L.forEach((g, i) => { g.cd = (g.m ? MORTAR.reload : s.spec.reload) * s.lag * (1 - SAGA.load * s.drill) * (1 - GAGE.load * up) * this.rng.range(0.95, 1.12); this.shots.push({ v, n: L.length, g, s, t: 0.02 + i * (g.m ? 0.4 : Math.min(0.055, 2.4 / L.length)) + this.rng.next() * 0.05, aim, ammo, err }); }); return L.length;
  }
  /** Carcasse qui arrêterait la bordée avant le point visé : on suit la vraie courbe de trois boulets, et il faut qu'au moins deux soient arrêtés. */
  blocked(s: PShip, side: 0 | 1, aim: Aim, ammo: Ammo = 'boulet'): PShip | null {
    const L = this.ships.filter(o => o !== s && o !== aim.ship && o.wreck); if (!L.length || s.spec.mortars) return null; const G3 = s.guns.filter(g => g.ok && g.s === side); if (!G3.length) return null; G3.sort((a, b) => a.f - b.f); const to = this.where(aim, new THREE.Vector3()), m = new THREE.Vector3(), v = new THREE.Vector3(), p = new THREE.Vector3(), l = new THREE.Vector3(); let n = 0, by: PShip | null = null;
    for (const g of [G3[0], G3[G3.length >> 1], G3[G3.length - 1]]) { s.muzzle(g, m); PWorld.solve(m, to, AMMO[ammo].v, v); const vh = Math.hypot(v.x, v.z), d = Math.hypot(to.x - m.x, to.z - m.z); let hit: PShip | null = null; for (const o of L) { const ox = o.pos.x - m.x, oz = o.pos.z - m.z, al = (ox * v.x + oz * v.z) / vh, R = o.spec.L * 0.5 + 8; if (al < -R || al > d + R || Math.abs(ox * v.z - oz * v.x) / vh > R) continue; for (let x = Math.max(0, al - R); x < Math.min(d, al + R); x += 0.8) { const t = x / vh; p.set(m.x + v.x * t, m.y + v.y * t - (G * t * t) / 2, m.z + v.z * t); if (o.solid(o.local(p, l)) !== null) { hit = o; break; } } if (hit) break; } if (hit) { n++; by = hit; } }
    return n >= 2 ? by : null;
  }
  bears(s: PShip, g: Gun, p: THREE.Vector3) { const m = s.muzzle(g, Q); if (g.m) { const d = Math.hypot(p.x - m.x, p.z - m.z); if (d < MORTAR.min || d > MORTAR.max) return false; const a = Math.abs(wrapPi(Math.atan2(p.x - m.x, -(p.z - m.z)) - s.heading)); return Math.abs(a - Math.PI / 2) < ARC * 1.3; } const a = wrapPi(Math.atan2(p.x - m.x, -(p.z - m.z)) - s.heading - (g.s ? 1 : -1) * Math.PI / 2); return Math.abs(a) < ARC; }
  /** Ramène le point `p` dans le secteur (et la portée, pour un mortier) que la pièce peut battre. */
  private rake(s: PShip, g: Gun, m: THREE.Vector3, p: THREE.Vector3) { const dx = p.x - m.x, dz = p.z - m.z, d0 = Math.hypot(dx, dz), a = Math.atan2(dx, -dz) - s.heading, q = g.m ? (Math.sin(a) >= 0 ? 1 : -1) : g.s ? 1 : -1, lim = ARC * (g.m ? 1.3 : 1), r = wrapPi(a - (q * Math.PI) / 2), c = clamp(r, -lim, lim), d = g.m ? clamp(d0, MORTAR.min, MORTAR.max) : d0; if (c === r && d === d0) return; const h = s.heading + (q * Math.PI) / 2 + c; p.x = m.x + Math.sin(h) * d; p.z = m.z - Math.cos(h) * d; }
  where(a: Aim, o: THREE.Vector3) { return a.ship ? a.ship.world(a.x, a.y, a.f, o) : o.set(a.x, a.y, -a.f); }
  /** Vitesse initiale pour toucher `p` depuis `m` ; tir tendu. */
  static solve(m: THREE.Vector3, p: THREE.Vector3, v: number, o = new THREE.Vector3()) { const dx = p.x - m.x, dz = p.z - m.z, d = Math.max(1, Math.hypot(dx, dz)), y = p.y - m.y, k = v * v, q = k * k - G * (G * d * d + 2 * y * k), t = Math.atan2(k - Math.sqrt(Math.max(0, q)), G * d); return o.set((dx / d) * Math.cos(t) * v, Math.sin(t) * v, (dz / d) * Math.cos(t) * v); }
  /** Étalement de la bordée le long de la cible. Au ras du pont, elle balaie presque toute la longueur au lieu de frapper un seul endroit. */
  private static sweep(q: Shot, s: PShip) { const T = q.aim.ship!; /* tir précis sur le gouvernail : les pièces convergent */ if (q.aim.f < -T.spec.L / 2 + 2.2 && q.aim.y < T.spec.D * 0.8) return 0.05; return q.ammo !== 'ramé' && q.aim.y > pdeck(T.spec, q.aim.f) - 0.1 && q.aim.y < pdeck(T.spec, q.aim.f) + 2.2 ? Math.max(0.3, ((q.ammo === 'mitraille' ? 0.85 : 0.6) * T.spec.L) / s.spec.L) : 0.3; }
  private shoot(q: Shot) {
    const { s, g } = q; if (!g.ok || s.lost) return; if (g.m) { this.lob(q); return; } const m = s.muzzle(g), sp = AMMO[q.ammo].v, p = this.where({ ...q.aim, f: q.aim.f + (q.aim.ship ? g.f * PWorld.sweep(q, s) * Math.sign(Math.cos(q.aim.ship.heading - s.heading) || 1) : 0) }, new THREE.Vector3()); // la bordée s'étale un peu le long de la cible
    const T = q.aim.ship; if (T) { const t = m.distanceTo(p) / sp; p.x += T.fx * T.u * t; p.z += T.fz * T.u * t; } this.rake(s, g, m, p); const v = PWorld.solve(m, p, sp), n = q.ammo === 'mitraille' ? /* très grande bordée : moins de balles par pièce, l'appareil doit suivre */ clamp(Math.round(400 / q.n), 4, 9) : 1, d0 = v.clone().normalize(), lot = this.tally.shot(s, q.ammo, g.cal, m, q.v);
    for (let i = 0; i < n; i++) { const k = (n > 1 ? 0.024 : 0.0062) * q.err, w = v.clone(), l = w.length(); w.x += this.rng.gauss() * k * l; w.y += this.rng.gauss() * k * l * 0.75; w.z += this.rng.gauss() * k * l; this.balls.push({ p: m.clone(), v: w, cal: n > 1 ? 1 : g.cal, ammo: q.ammo, from: s, t: 0, in: null, wet: 0, skip: 0, dead: false, done: new Set(), id: this.nb++, lot }); }
    g.recoil = 1; s.kick += (g.s ? -1 : 1) * g.cal * 0.35 * (s.spec.B / 9); this.emit({ t: 'canon', p: m, d: d0, cal: g.cal, ship: s });
  }
  /** Mortier : angle fixe, la charge règle la portée. La bombe monte haut et passe par-dessus tout ce qui est entre les deux. */
  private lob({ g, s, aim, err, v: volley }: Shot) {
    const m = s.muzzle(g), p = this.where(aim, new THREE.Vector3()), T = aim.ship, tk = Math.tan(MORTAR.k), ck = Math.cos(MORTAR.k); let v = 0, dx = 0, dz = 0, d = 1; this.rake(s, g, m, p); const X = p.x, Z = p.z; for (let i = 0; i < 4; i++) { dx = p.x - m.x; dz = p.z - m.z; d = Math.max(20, Math.hypot(dx, dz)); v = Math.sqrt((G * d * d) / (2 * ck * ck * Math.max(5, d * tk - (p.y - m.y)))); if (T) { const t = d / (v * ck); p.x = X + T.fx * T.u * t; p.z = Z + T.fz * T.u * t; } }
    const k = 0.022 * err, a = Math.atan2(dx, dz) + this.rng.gauss() * k; v *= 1 + this.rng.gauss() * k * 0.6; const V = new THREE.Vector3(Math.sin(a) * ck * v, Math.sin(MORTAR.k) * v, Math.cos(a) * ck * v); this.balls.push({ p: m.clone(), v: V, cal: g.cal, ammo: 'boulet', from: s, t: 0, in: null, wet: 0, skip: 9, dead: false, done: new Set(), id: this.nb++, bomb: true, lot: this.tally.shot(s, 'bombe', g.cal, m, volley) });
    g.recoil = 1; s.vy -= 0.7; this.emit({ t: 'canon', p: m, d: V.clone().normalize(), cal: 60, ship: s });
  }
  /** Explosion d'une bombe : elle éventre ce qu'elle touche, et ses éclats blessent tout ce qui est près, ami ou ennemi. */
  private boom(p: THREE.Vector3, hit: PShip | null, from: PShip) {
    this.emit({ t: 'bombe', p: p.clone(), ship: hit }); this.kraken?.blast(p, from); for (const f of this.forts) f.shock(p, 9, from); for (const s of this.ships) {
      if (s.pos.distanceToSquared(p) > (s.spec.L * 0.5 + MORTAR.blast + 4) ** 2 || s.broken) continue; const sp = s.spec, l = s.local(p, new THREE.Vector3()), f = clamp(-l.z, -sp.L * 0.46, sp.L * 0.46), side = Math.sign(l.x) || 1, off = Math.hypot(Math.max(0, Math.abs(l.x) - hullX(sp, f, 0.3)), -l.z - f), k = s === hit ? 1 : (1 - off / MORTAR.blast) * 0.45; if (k <= 0.05) continue; this.tally.touch(s);
      s.hits++; s.lastHit = this.time; if (from.side !== s.side) s.sunkBy = from; else this.oops.push({ from, to: s });
      for (let i = 0; i < Math.round(6 * k); i++) { const g = f + this.rng.range(-3.5, 3.5), y = this.rng.range(-0.3, sp.D); s.hole(side * hullX(sp, g, y), y, g, 24, this); } if (k > 0.3) s.hole(side * hullX(sp, f, -0.4), -0.4, f, 40 * k, this, true); s.batter(16 * k, this); if (s.lost) continue;
      s.kill(Math.ceil(sp.crew * 0.05 * k) + 6 * k, this); for (const g of s.guns) if (g.ok && Math.abs(g.f - f) < 4 && this.rng.chance(0.5 * k)) { g.ok = false; this.emit({ t: 'pièce', ship: s, p: s.muzzle(g), gun: g }); }
      if (s === hit) { for (let i = 0; i < s.masts.length; i++) if (Math.abs(s.masts[i].f - f) < 4 && this.rng.chance(0.5)) s.fell(i, this.rng.range(1, 5), this.rng.range(0, TAU), this); const c = s.sec(f); if (this.rng.chance(0.5)) s.fire[c] = Math.max(s.fire[c], 0.3); this.note(s, 'éventré par une bombe !', 2); }
    }
  }
  private bomb(b: Ball, dt: number) {
    b.t += dt; b.v.y -= G * dt; const a = A.copy(b.p); b.p.addScaledVector(b.v, dt); if (b.t < 0.5) return; const n = 3; for (const s of this.ships) { if (s === b.from && b.t < 2) continue; if (s.pos.distanceToSquared(b.p) > (s.spec.L * 0.5 + 6) ** 2) continue; for (let i = 1; i <= n; i++) if (s.solid(s.local(Bv.lerpVectors(a, b.p, i / n), P)) !== null) { b.dead = true; this.tally.begin(b); this.boom(b.p.clone(), s, b.from); this.tally.end(); return; } }
    if (this.forts.some(f => f.part(b.p)) || b.p.y < this.sea.height(b.p.x, b.p.z, 1) || (!this.land.empty && b.p.y < -this.land.depth(b.p.x, b.p.z))) { b.dead = true; this.tally.begin(b); this.boom(b.p.clone(), null, b.from); this.tally.end(); }
  }
  // ------- Vol et impacts -------
  private fly(b: Ball, dt: number) {
    if (b.bomb) { this.bomb(b, dt); return; }
    if ((b.t += dt) > 9) { b.dead = true; return; } const a = b.p.clone(); if (!b.in) b.v.y -= G * dt; if (b.wet > 0) b.v.multiplyScalar(1 - dt * 14); b.p.addScaledVector(b.v, dt); const len = a.distanceTo(b.p); for (const f of this.forts) if (f.stop(b, a, len)) return; if (this.kraken && !b.in && this.kraken.stop(b, a)) { b.dead = true; return; }
    for (const s of this.ships) { if (s === b.from || (b.in && b.in !== s)) continue; const R = s.spec.L * 0.6 + s.masts[0].h * 0.5 + 4; if (s.pos.distanceToSquared(b.p) > (R + len) ** 2) continue; 
      if (s.broken) { const l0 = s.local(a, new THREE.Vector3()), l1 = s.local(b.p, new THREE.Vector3()), n = Math.max(1, Math.ceil(len / 0.5)); for (let i = 1; i <= n; i++) if (s.solid(A.lerpVectors(l0, l1, i / n)) !== null) { this.emit({ t: 'bois', p: a.clone().lerp(b.p, i / n), d: b.v.clone().normalize(), k: 0.6, ship: s }); b.dead = true; return; } continue; }
      const h = s.hits, w = s.wreck, c = s.crew; this.tally.begin(b); const stop = this.strike(b, s, a, len); this.tally.end(); if (s.crew < c && !s.broken) this.reaped.push({ from: b.from, to: s, n: c - s.crew }); if (stop) return; /* une carcasse pleine d'eau garde le boulet */ if (w && s.hits > h) { b.dead = true; return; } }
    if (b.in) { const s = b.in, l = s.local(b.p, A); if (Math.abs(-l.z) > s.spec.L / 2 || l.y > pdeck(s.spec, -l.z) + 2) b.in = null; else if (b.v.length() < 28) { b.dead = true; return; } }
    const h = this.sea.height(b.p.x, b.p.z, 1); if (!b.in && b.p.y < h) { if (!b.wet) { this.emit({ t: 'gerbe', p: new THREE.Vector3(b.p.x, h, b.p.z), cal: b.cal }); const v = b.v.length(); if (b.ammo === 'boulet' && b.skip < 2 && -b.v.y / v < 0.13 && v > 60 && this.rng.chance(0.4)) { b.skip++; b.p.y = h + 0.05; b.v.y = Math.abs(b.v.y) * 0.55; b.v.multiplyScalar(0.72); return; } } b.wet += len; if (b.wet > 5) b.dead = true; }
    if (!this.land.empty && b.p.y < -this.land.depth(b.p.x, b.p.z) && b.p.y > -2) { this.emit({ t: 'terre', p: b.p.clone() }); b.dead = true; }
  }
  /** Hommes du pont touchés autour d'un point du navire : ils tombent, et l'équipage perd leur part. */
  private mow(b: Ball, s: PShip, x: number, y: number, f: number, r: number, max: number) {
    const k = this.deck ? this.deck(s, x, y, f, r, max) : -1, n = k < 0 ? mow(this, s, x, y, f, r, max, Math.sign(b.v.x * s.fz * -1 + b.v.z * s.fx)) : k; if (!n) return 0; s.lastHit = this.time; if (b.from.side !== s.side) s.sunkBy = b.from; else this.oops.push({ from: b.from, to: s });
    s.kill(n * (s.spec.crew / s.posts.length) * MOW.cost * s.guard, this, true); return n;
  }
  /** Gouvernail emporté : le navire ne répond presque plus à la barre tant qu'il n'est pas réparé. */
  private rudder(b: Ball, s: PShip, p: THREE.Vector3) { if (s.steer < 0.1) return; s.steer = 0; s.lastHit = this.time; if (b.from.side !== s.side) s.sunkBy = b.from; else this.oops.push({ from: b.from, to: s }); this.emit({ t: 'bois', p, d: b.v.clone().normalize(), k: 2.2, ship: s }); this.tally.crit(); this.crits.push({ from: b.from, to: s, what: 'gouvernail' }); this.note(s, 'gouvernail brisé !', 2); }
  /** Vrai si le boulet s'arrête. */
  private strike(b: Ball, s: PShip, a: THREE.Vector3, len: number): boolean {
    const sp = s.spec, l0 = s.local(a, new THREE.Vector3()), l1 = s.local(b.p, new THREE.Vector3()), d = l1.clone().sub(l0), n = Math.max(1, Math.ceil(len / 0.4)), r = b.ammo === 'ramé' ? 0.75 : 0.1; const wp = (x: number, y: number, f: number) => s.world(x, y, f, new THREE.Vector3());
    for (let i = 1; i <= n; i++) { const t = i / n, x = l0.x + d.x * t, y = l0.y + d.y * t, f = -(l0.z + d.z * t), dk = pdeck(sp, f);
      // Mâts : seule la partie debout au-dessus du pont compte
      for (let k = 0; k < s.masts.length; k++) { const m = s.masts[k], dm = pdeck(sp, m.f), h = y - dm; if (h < 0 || h > m.top || b.done.has(m)) continue; const rm = m.r * (1 - 0.55 * (h / m.h)); if (Math.hypot(x, f - m.f) > rm + r + 0.12) continue; b.done.add(m); this.emit({ t: 'bois', p: wp(x, y, f), d: b.v.clone().normalize(), k: 0.7, ship: s }); s.lastHit = this.time; if (b.ammo === 'mitraille') { b.dead = true; return true; }
        m.wound += (b.cal / 18) * (b.ammo === 'ramé' ? 2.2 : 1); if (m.wound >= (h > m.h * 0.42 ? 0.85 : MAST) * clamp(m.h / 26, 0.6, 1.4) ** 0.5) s.fell(k, h, Math.atan2(Math.sign(d.x || 1), 0) + this.rng.range(-0.5, 0.5), this); else { m.crack = true; this.note(s, `${m.name.toLowerCase()} fendu`, 0); } b.v.multiplyScalar(0.45); if (b.v.length() < 30) { b.dead = true; return true; } b.p.copy(wp(x, y, f)); return false; }
      // Voiles
      for (const m of s.masts) { const dm = pdeck(sp, m.f), h = y - dm; if (h < 0 || h > m.top) continue; for (const q of m.sails) { if (!q.ok || h > q.y || h < q.y - q.h) continue; let u: number; if (q.gaff) { u = (m.f - f) / q.w; if (u < 0 || u > 1 || Math.abs(x) > Math.abs(d.x / n) + 0.05) continue; } else { const br = s.brace(this.windTo), c = Math.cos(br), z = Math.sin(br), ff = f - m.f, across = x * c - ff * z, out = x * z + ff * c; const step = Math.abs((d.x * z - d.z * c) / n); if (Math.abs(out - 0.6) > step * 0.5 + 0.02 || Math.abs(across) > q.w / 2) continue; u = across / q.w + 0.5; } const big = b.ammo === 'ramé' ? 1.5 : b.ammo === 'mitraille' ? 0.14 : 0.42; if (q.holes.length < 10) q.holes.push({ u, v: (q.y - h) / q.h, r: big }); q.k = Math.max(0.2, q.k - big * 0.045); this.emit({ t: 'voile', ship: s, p: wp(x, y, f) }); break; } }
      // Marins debout sur le pont
      if (y > dk && y < dk + 2.4 && Math.abs(x) < sp.B * 0.6 && Math.abs(f) < sp.L / 2 && this.mow(b, s, x, y, f, b.ammo === 'mitraille' ? MOW.grape : MOW.r + (b.ammo === 'ramé' ? 0.4 : 0), 2)) { if (b.ammo === 'mitraille') { b.dead = true; return true; } b.v.multiplyScalar(0.94); }
      /* le safran, pendu derrière la coque */ if (!b.in && b.cal > 1 && f < -sp.L / 2 && f > -sp.L / 2 - 1.4 && Math.abs(x) < 0.6 && y < sp.D * 0.7 && y > -sp.T) { this.rudder(b, s, wp(x, y, f)); b.dead = true; return true; }
      const hx = hullX(sp, f, y), inside = hx > 0 && Math.abs(x) < hx; if (b.thru === s) { if (inside && y < dk) { b.dead = true; return true; } continue; }
      if (inside && b.in !== s) { // --- Le boulet atteint la coque
        s.hits++; s.lastHit = this.time; const dir = b.v.clone().normalize(), at = wp(x, y, f), bul = y > dk; if (b.from.side !== s.side) s.sunkBy = b.from; else this.oops.push({ from: b.from, to: s }); this.emit({ t: 'bois', p: at, d: dir, k: b.cal > 1 ? 0.5 + b.cal * 0.03 : 0.15, ship: s }); if (b.cal > 1) { s.batter(b.cal / 18, this); if (s.broken) { b.dead = true; return true; } }
        if (b.ammo === 'mitraille') { if (bul && this.rng.chance(0.65)) { b.thru = s; b.v.multiplyScalar(0.8); continue; } if (bul || (b.cal === 1 && this.rng.chance(0.2))) s.kill(1 + Math.floor(this.rng.next() * 2 + sp.crew * 0.006), this); b.dead = true; return true; }
        const v = b.v.length(), need = bul ? 20 : (52 + sp.T * 7) * (b.ammo === 'ramé' ? 1.9 : 1) * (1 - 0.012 * (b.cal - 12)); if (v < need) { b.v.multiplyScalar(-0.12); b.v.y = 2; b.p.copy(at); b.done = new Set(s.masts); if (this.rng.chance(0.3)) this.note(s, 'un boulet rebondit sur la coque', 0); b.t = 8.5; b.in = null; return true; }
        if (f < -sp.L * 0.42 && Math.abs(dir.x * s.fx + dir.z * s.fz) > 0.75) { /* enfilade par la poupe : le boulet traverse tout le navire */ s.kill(2 + sp.crew * 0.02, this); s.strain += b.cal / 18; if (this.rng.chance(0.3)) this.note(s, 'pris en enfilade par la poupe', 1); }
        if (bul && b.cal > 1) this.mow(b, s, x - Math.sign(x) * 0.8, dk + 0.9, f, MOW.splinter, 2); /* au même endroit pour la troisième fois : la coque est transpercée, le boulet ressort en éventrant l'autre bord */ let n = 0; if (!bul && b.cal > 1) for (const o of s.holes) if (o.s === (x >= 0 ? 1 : 0) && Math.abs(o.f - f) < 0.75 && Math.abs(o.y - y) < 0.55) n++; if (n % 4 === 2) { b.crit = true; s.strain += (b.cal / 9) * s.guard; s.kill(3 + sp.crew * 0.03, this); this.tally.crit(); this.crits.push({ from: b.from, to: s, what: 'coque' }); this.note(s, 'coque transpercée de part en part !', 1); } b.in = s; b.v.multiplyScalar(bul ? 0.88 : b.crit ? 0.95 : 0.6); s.hole(x, y, f, b.cal, this); if (!bul && y < 0.35) this.note(s, 'touché à la flottaison', 1); if (!bul && this.rng.chance(0.55)) s.kill(1 + Math.floor(this.rng.next() * (1 + sp.crew * 0.012)), this);
      } else if (!inside && b.in === s) { b.in = null; if (y <= dk + RAIL && y > keelY(sp, f)) { if (!b.crit && y <= dk && this.rng.chance(0.35)) { /* arrêté par l'autre bord */ b.dead = true; return true; } s.hole(x, b.crit ? Math.min(y, 0.3) : y, f, b.cal * 1.2, this, b.crit); this.emit({ t: 'bois', p: wp(x, y, f), d: b.v.clone().normalize(), k: 0.6, ship: s }); b.v.multiplyScalar(0.7); } b.done = new Set(s.masts); continue; }
      if (b.in === s) { // --- Ce qu'il rencontre à l'intérieur
        if (f < -sp.L / 2 + 2 && Math.abs(x) < 1.1 && y < sp.D * 0.8) this.rudder(b, s, wp(x, y, f));
        for (const g of s.guns) if (g.ok && Math.abs(g.f - f) < 0.75 && Math.abs(g.y - y) < 0.75 && Math.abs((g.s ? 1 : -1) * (hullX(sp, g.f, g.y) - 0.7) - x) < 0.9) { g.ok = false; this.emit({ t: 'pièce', ship: s, p: wp(x, y, f), gun: g }); this.note(s, 'un canon détruit', 0); if (g.y < sp.D || !this.mow(b, s, (g.s ? 1 : -1) * (hullX(sp, g.f, g.y) - 1.4), pdeck(sp, g.f) + 0.9, g.f - 0.4, 1.3, 2)) s.kill(2 + Math.floor(sp.crew * 0.01), this); if (this.rng.chance(0.12)) { const c = s.sec(f); if (!s.fire[c]) this.note(s, 'le feu prend à bord', 1); s.fire[c] = Math.max(s.fire[c], 0.25); } b.v.multiplyScalar(0.4); break; }
        if (!s.broken && !b.pow && Math.abs(f - s.magF) < sp.L * 0.045 && Math.abs(x) < sp.B * 0.2 && y < -0.1 && (b.pow = true) && this.rng.chance(POWDER * s.guard ** 2)) { b.dead = true; this.note(s, 'touché dans la soute aux poudres !', 2); s.explode(this); return true; } }
    }
    return false;
  }
  private topple(f: Fallen, dt: number) {
    f.t += dt; const s = f.ship, m = s.masts[f.mast], len = f.hi - f.lo;
    if (f.state === 'dérive') { const h = this.sea.height(f.pos.x, f.pos.z, 1), sink = f.t > 50 ? (f.t - 50) * 0.4 : 0; f.pos.y += (h - 0.15 - sink - f.pos.y) * Math.min(1, dt * 2.5); f.pos.x += Math.sin(this.windTo) * 0.5 * dt; f.pos.z -= Math.cos(this.windTo) * 0.5 * dt; return; }
    const lim = Math.min(2.3, Math.acos(clamp(-(f.lo + pdeck(s.spec, m.f) + s.pos.y * 0.5) / len, -0.7, 0.4)) + 0.05);
    if (f.state === 'chute') { f.w += ((1.5 * G) / Math.max(5, len)) * Math.sin(f.a) * dt; f.a += f.w * dt; if (f.a >= lim) { f.a = lim; f.state = 'traîne'; f.t = 0; const side = Math.sin(f.dir) >= 0 ? 1 : -1; if (f.lo < m.h * 0.42) { s.drag = Math.min(1, s.drag + len / s.masts[0].h); s.dragS = side; } this.pose(f); const tip = new THREE.Vector3(0, f.hi, 0).applyQuaternion(f.quat).add(f.pos); this.emit({ t: 'chute', ship: s, p: tip }); if (!s.lost) { s.kill(1 + Math.floor(s.spec.crew * 0.015), this); for (const g of s.guns) if (g.ok && g.y > s.spec.D && (g.s ? 1 : -1) === side && Math.abs(g.f - m.f) < 1.2 && this.rng.chance(0.5)) { g.ok = false; this.emit({ t: 'pièce', ship: s, p: s.muzzle(g), gun: g }); this.note(s, 'le mât écrase un canon', 0); } } } }
    else if (f.t > 8 || s.gone || s.pos.y < -4) { this.pose(f); f.state = 'dérive'; f.t = 0; /* il flotte à plat */ const ax = new THREE.Vector3(0, 1, 0).applyQuaternion(f.quat), mid = ax.clone().multiplyScalar(f.lo + len * 0.5).add(f.pos), flat = ax.clone().setY(0); if (flat.lengthSq() < 0.01) flat.set(1, 0, 0); flat.normalize(); f.quat.setFromUnitVectors(UP, flat); f.pos.copy(mid).addScaledVector(flat, -(f.lo + len * 0.5)); return; }
    this.pose(f);
  }
  /** Place le morceau : `pos` et `quat` sont ceux du pied de mât d'origine, tournés autour de la cassure. */
  private pose(f: Fallen) { const s = f.ship, m = s.masts[f.mast], q = new THREE.Quaternion().setFromAxisAngle(A.set(-Math.cos(f.dir), 0, -Math.sin(f.dir)), f.a), piv = new THREE.Vector3(0, f.lo, 0); f.quat.copy(s.quat).multiply(q); f.pos.copy(piv).sub(Bv.copy(piv).applyQuaternion(q)); f.pos.y += pdeck(s.spec, m.f); f.pos.z -= m.f; f.pos.applyQuaternion(s.quat).add(s.pos); }
  // ------- Abordages et côte -------
  private collide(dt: number) {
    for (const [k, t] of this.bump) if (t < dt) this.bump.delete(k); else this.bump.set(k, t - dt);
    for (let i = 0; i < this.ships.length; i++) for (let j = i + 1; j < this.ships.length; j++) { const a = this.ships[i], b = this.ships[j]; const ga = a.apart.gap, gb = b.apart.gap; if (!a.afloat || !b.afloat || a.pos.distanceToSquared(b.pos) > ((a.spec.L + b.spec.L) * 0.5 + 1 + ga + gb) ** 2) continue; let best = 0, nx = 0, nz = 0, fa = 0, fb = 0;
      for (let p = -5; p <= 5; p++) for (let q = -5; q <= 5; q++) { const u = (p / 5) * a.spec.L * 0.47, v = (q / 5) * b.spec.L * 0.47, ra = Math.max(0.6, hullX(a.spec, u, 0.5)), rb = Math.max(0.6, hullX(b.spec, v, 0.5)), U = u + Math.sign(p) * ga, V = v + Math.sign(q) * gb, dx = b.pos.x + b.fx * V - a.pos.x - a.fx * U, dz = b.pos.z + b.fz * V - a.pos.z - a.fz * U, d = Math.hypot(dx, dz) || 0.01, o = ra + rb - d; if (o > best) { best = o; nx = dx / d; nz = dz / d; fa = u; fb = v; } }
      if (best <= 0) continue; /* gorgée d'eau, une carcasse pèse lourd : on bute dessus au lieu de la pousser */ const ma = a.vol * (a.lost ? 3 : 1), mb = b.vol * (b.lost ? 3 : 1), ka = mb / (ma + mb), kb = 1 - ka; a.pos.x -= nx * best * ka; a.pos.z -= nz * best * ka; b.pos.x += nx * best * kb; b.pos.z += nz * best * kb; const vr = (a.fx * a.u - b.fx * b.u) * nx + (a.fz * a.u - b.fz * b.u) * nz; const spin = (s: PShip, f: number, sx: number, sz: number, k: number) => { s.yaw += clamp(((s.fx * sz - s.fz * sx) * f * best * k) / s.spec.L, -0.15, 0.15) * 0.4; }; spin(a, fa, -nx, -nz, ka); spin(b, fb, nx, nz, kb);
      if (vr > 0) { a.u -= vr * (a.fx * nx + a.fz * nz) * ka * dt * 6; b.u += vr * (b.fx * nx + b.fz * nz) * kb * dt * 6; } const key = a.id + ':' + b.id; if (vr > 1.3 && !this.bump.has(key)) { this.bump.set(key, 3); this.crash(a, fa, b, fb, nx, nz, vr); } }
  }
  /** Choc entre deux coques à la vitesse `vr` : une étrave ouvre le flanc sous l'eau, un frottement arrache bordage et canons, un grand choc casse un mât. Le plus léger souffre le plus. */
  private crash(a: PShip, fa: number, b: PShip, fb: number, nx: number, nz: number, vr: number) {
    const p = new THREE.Vector3(a.pos.x + a.fx * fa + nx * hullX(a.spec, fa, 0.5), 1, a.pos.z + a.fz * fa + nz * hullX(a.spec, fa, 0.5)), bow = (s: PShip, f: number) => f > s.spec.L * 0.33 && s.u > 1;
    const hurt = (s: PShip, f: number, by: PShip, bf: number, sx: number, sz: number) => { const rel = Math.min(1.6, (2 * by.vol) / (by.vol + s.vol)), k = vr * rel, x = Math.sign(sx * -s.fz + sz * s.fx) || 1, hx = (y: number) => x * hullX(s.spec, f, y), ram = bow(by, bf) && !bow(s, f); s.wr += x * Math.min(0.22, k * 0.022) * -1; s.lastHit = this.time; if (by.side !== s.side && !by.lost) s.sunkBy = by; this.tally.by = by.lost ? null : by;
      /* un gros navire lancé dans le flanc d'un petit le renverse ; de biais ou lentement, ce n'est qu'un choc */ if (bow(by, bf) && !by.lost && vr * Math.abs(sx * s.fz - sz * s.fx) * clamp(Math.sqrt(by.vol / s.vol / 6), 0, 1.4) > TIP) s.capsize(Math.sign(-sx * -s.fz - sz * s.fx) || 1, this, by);
      if (ram && k > 1.6) { this.tally.ram(by, s); s.hole(hx(-0.3), -0.3, f, 18 + k * 2, this, true); if (k > 7) s.hole(hx(-0.5), -0.5, f - 1.8, 24, this, true); this.note(s, by.side === s.side ? `éperonné par un allié, ${by.name}` : 'éperonné, la coque est ouverte', 2); } else if (!s.lost) this.note(s, by.lost ? `heurte l’épave de ${by.name}` : `choc contre ${by.name}`, 1);
      for (let i = 0; i < Math.min(4, 1 + k * 0.5); i++) { const f2 = f + this.rng.range(-2.6, 2.6), y = this.rng.range(0.8, s.spec.D); s.hole(x * hullX(s.spec, f2, y), y, f2, 9 + k, this); }
      for (const g of s.guns) if (g.ok && (g.s ? 1 : -1) === x && Math.abs(g.f - f) < 2.6 && this.rng.chance(clamp(k * 0.09, 0, 0.7))) { g.ok = false; this.emit({ t: 'pièce', ship: s, p: s.muzzle(g), gun: g }); }
      if (k > 5.5) for (let i = 0; i < s.masts.length; i++) if (s.masts[i].top > 6 && this.rng.chance((k - 4) * 0.05)) s.fell(i, s.masts[i].h * this.rng.range(0.35, 0.75), Math.atan2(s.fx, 1) + this.rng.range(-0.6, 0.6), this); s.kill(Math.ceil(k * 0.6), this); };
    hurt(a, fa, b, fb, nx, nz); hurt(b, fb, a, fa, -nx, -nz); this.tally.end(); this.emit({ t: 'choc', p, k: vr }); for (const s of [a, b]) this.emit({ t: 'bois', p, d: new THREE.Vector3(s === a ? -nx : nx, 0.7, s === a ? -nz : nz), k: clamp(vr * 0.4, 0.7, 2.4), ship: s }); this.emit({ t: 'gerbe', p: p.clone(), cal: 6 + vr * 3 });
  }
  /** Près de la côte : le bateau racle et glisse au large. */
  shore(s: PShip, dt: number) { if (this.land.empty || s.lost) return; const D = this.land.depth.bind(this.land), t = s.spec.T + 1.2; for (const k of [0.5, -0.4]) { const x = s.pos.x + s.fx * s.spec.L * k, z = s.pos.z + s.fz * s.spec.L * k, d = D(x, z); if (d > t) continue; const gx = D(x + 8, z) - D(x - 8, z), gz = D(x, z + 8) - D(x, z - 8), g = Math.hypot(gx, gz) || 1; s.pos.x += (gx / g) * (t - d + 1) * dt * 2.5; s.pos.z += (gz / g) * (t - d + 1) * dt * 2.5; s.u *= 1 - dt * 1.2; } }
  /** Cap de dégagement si la terre barre la route. */
  away(s: PShip): number | null { if (this.land.empty) return null; const ok = (h: number) => { for (let d = 30; d < 190; d += 32) if (this.land.depth(s.pos.x + Math.sin(h) * d, s.pos.z - Math.cos(h) * d) < s.spec.T + 3) return d; return 999; }; if (ok(s.heading) > 190) return null; let b = s.heading, bd = -1; for (let i = -6; i <= 6; i++) { const h = s.heading + i * 0.45, d = ok(h) - Math.abs(i) * 6; if (d > bd) { bd = d; b = h; } } return b; }
}
/** Ce que désigne une ligne de visée : premier élément du navire rencontré. */
export function pick(s: PShip, o: THREE.Vector3, d: THREE.Vector3, assist = 0.5): { x: number; y: number; f: number; t: number; part: string } | null {
  const l = s.local(o, new THREE.Vector3()), v = d.clone().applyQuaternion(s.inv), sp = s.spec, mid = -(l.dot(v)), R = sp.L * 0.62 + 20; if (mid < -R || l.lengthSq() - mid * mid > (R + 16) ** 2) return null; let mastHit: { x: number; y: number; f: number; t: number; part: string } | null = null;
  for (const m of s.masts) { const a = v.x * v.x + v.z * v.z; if (a < 1e-6) continue; const t = -(l.x * v.x + (l.z + m.f) * v.z) / a, y = l.y + v.y * t, h = y - pdeck(sp, m.f); if (t < 0 || h < 0.4 || h > m.top) continue; const g = Math.hypot(l.x + v.x * t, l.z + m.f + v.z * t); if (g < m.r + assist && (!mastHit || t < mastHit.t)) mastHit = { x: 0, y, f: m.f, t, part: m.name }; }
  for (let t = Math.max(0, mid - R); t < mid + R; t += 0.35) { const x = l.x + v.x * t, y = l.y + v.y * t, f = -(l.z + v.z * t); if (mastHit && t > mastHit.t) break; const hx = hullX(sp, f, y); if (hx > 0 && Math.abs(x) < hx) { const part = f < -sp.L / 2 + 2 && y < sp.D * 0.8 ? 'Gouvernail' : y > pdeck(sp, f) ? 'Pont et équipage' : y < 0.55 ? (Math.abs(f - s.magF) < sp.L * 0.05 && y < 0.2 ? 'Soute aux poudres' : 'Flottaison') : s.guns.some(g => g.ok && Math.abs(g.y - y) < 0.6 && Math.abs(g.f - f) < 1.1) ? 'Canons' : 'Coque'; return { x, y, f, t, part }; } }
  return mastHit;
}
