// Mode pirate, le Kraken, sans affichage : présent seulement dans la chasse au Kraken (chasse.ts), il remonte au milieu de la mêlée, saisit les navires de tous les camps, les broie et les emporte.
// On tranche ses tentacules au canon (les chaînes coupent deux fois mieux) ou à la hache ; sa tête encaisse longtemps. L'image est dans krakenview.ts.
import * as THREE from 'three';
import { G, TAU, clamp, sat, smooth, wrapPi } from '../sim/core';
import type { Aim, Ball, PShip, PWorld } from './sim';
import { RAIL, hullX, pdeck } from './specs';
import { Rec } from './stats';

interface Mood { arms: number; /** solidité d'un tentacule et de la bête entière, en boulets de 18 */ hp: number; life: number; /** ce que lui coûte un tentacule tranché */ limb: number; /** attentes (s) : première venue, temps en surface, temps au fond, repousse d'un tentacule */ first: [number, number]; stay: [number, number]; away: [number, number]; regrow: number; /** entre deux attaques (s) */ pace: number; prey: number; crush: number; size: number;
  /** ruse : part de sa vie qu'un navire peut lui prendre de loin avant qu'il plonge le chercher ; temps au moins entre deux chasses (s) */ grudge: number; again: number; /** bouillonnement avant de surgir sous sa proie (s) : le temps de se dégager ; force du choc */ warn: number; burst: number; /** entre deux jets d'encre, et durée de l'encre (s) */ ink: number; blind: number; /** part des tentacules libres qu'il met devant sa tête */ shield: number; /** part de vie sous laquelle il devient fou */ rage: number; /** délai laissé au joueur saisi, par rapport aux autres */ mercy: number }
/** Trois bêtes : normale, enragée, monstrueuse. */
export type Level = 1 | 2 | 3;
export const MOODS: Record<Level, Mood> = {
  1: { arms: 8, hp: 3.3, life: 260, limb: 6, first: [55, 85], stay: [80, 100], away: [55, 80], regrow: 34, pace: 2.1, prey: 3, crush: 1, size: 1, grudge: 0.12, again: 60, warn: 7.5, burst: 0.55, ink: 45, blind: 6, shield: 0.35, rage: 0.22, mercy: 1.45 },
  2: { arms: 11, hp: 4.2, life: 320, limb: 6, first: [30, 45], stay: [120, 150], away: [28, 42], regrow: 20, pace: 1.4, prey: 4, crush: 1.35, size: 1.25, grudge: 0.055, again: 32, warn: 5.2, burst: 1, ink: 24, blind: 9, shield: 0.6, rage: 0.35, mercy: 1.25 },
  3: { arms: 12, hp: 4.6, life: 420, limb: 6, first: [30, 45], stay: [130, 160], away: [22, 34], regrow: 17, pace: 1.2, prey: 5, crush: 1.5, size: 1.35, grudge: 0.04, again: 24, warn: 4.4, burst: 1.3, ink: 18, blind: 11, shield: 0.7, rage: 0.42, mercy: 1 },
};
/** Secondes de bouillonnement avant qu'il surgisse ; portée de ses tentacules depuis la tête (m) ; points d'un tentacule. */
export const WARN = 9, REACH = 95, NP = 20;
/** Un coup de canon géant ne vide pas la bête : dégâts à la tête, au plus, par bordée. */
const SALVO = 42;
/** Tentacules qu'il faut pour emporter un navire de cette longueur, et secondes pour y arriver. */
export const need = (L: number) => clamp(Math.ceil(L / 14), 1, 6), doomTime = (L: number) => 12 + L * 0.36;
export type ArmState = 'caché' | 'libre' | 'lève' | 'frappe' | 'prise';
export interface Arm { id: number; state: ArmState; t: number; hp: number; ship: PShip | null; /** station et bord de la prise */ f: number; s: number; slam: boolean; x: number; z: number; yaw: number; lean: number; /** sorti de l'eau, 0 à 1 */ h: number; rest: number; pts: Float32Array; seed: number; hurt: number; squeeze: number }
/** Bout tranché, qui tombe puis coule. */
export interface Piece { pts: Float32Array; v: Float32Array; r0: number; t: number; yaw: number; seed: number }
export type KEvent = { t: 'bouillon' | 'surgit' | 'plonge' | 'tranche' | 'touche' | 'frappe' | 'serre' | 'avale' | 'mort' | 'jaillit' | 'encre' | 'rage'; p: THREE.Vector3; k: number; /** encre : où elle retombe */ to?: THREE.Vector3 };
export interface Cue { msg: string; lvl: 0 | 1 | 2 }
const V = new THREE.Vector3(), W = new THREE.Vector3(), goal = new Float32Array(NP * 3), ctl = Array.from({ length: 10 }, () => new THREE.Vector3());

export class Kraken {
  mode: 'guette' | 'monte' | 'là' | 'plonge' | 'mort' | 'fini' = 'guette'; x = 0; z = 0; yaw = 0; /** 0 au fond, 1 tête hors de l'eau */ up = 0; life: number; readonly M: Mood; arms: Arm[] = []; pieces: Piece[] = []; fx: KEvent[] = []; /** annonces ; la partie peut fournir sa propre liste */ cues: Cue[] = [];
  /** navires saisis : avancement vers le fond, 0 à 1 */ doom = new Map<PShip, number>(); hurt = 0; time = 0; visits = 0; /** auteur des dégâts dans les statistiques */ rec = new Rec('le Kraken', 2);
  private t: number; private next = 0; private think = 0; private salvo = new WeakMap<object, number>(); private warned = -99; private was = 0;
  /** rancune : ce que chacun lui a pris de loin ; proie qu'il est allé chercher ; dernier tireur, et direction gardée par les tentacules */ private spite = new Map<PShip, number>(); private quarry: PShip | null = null; private hunted = -99; private foe: { s: PShip; t: number } | null = null; private ward = 0; private spat = 0; private told = new Set<string>(); /** devenu fou */ mad = false; /** navires couverts d'encre : secondes restantes */ inked = new Map<PShip, number>(); private jets: { t: number; to: THREE.Vector3 }[] = [];
  /** Secondes de bouillonnement de cette venue. */ private warn = WARN;
  constructor(private w: PWorld, public level: Level) { this.M = MOODS[level]; this.life = this.M.life; this.t = w.rng.range(...this.M.first); for (let i = 0; i < this.M.arms; i++) this.arms.push({ id: i, state: 'caché', t: 0, hp: this.M.hp, ship: null, f: 0, s: 1, slam: false, x: 0, z: 0, yaw: 0, lean: 0, h: 0, rest: 0, pts: new Float32Array(NP * 3), seed: (i * 2.399) % TAU, hurt: 0, squeeze: 0 }); w.tally.beast.met = false; }
  /** navire du joueur */ get me() { return this.w.tally.me; }
  /** Visible, donc attaquable. */ get out() { return this.up > 0.05; }
  get R() { return 9.5 * this.M.size; }
  /** Centre de la tête : hauteur. */ get y() { return -1.5 + (this.up - 1) * 24 * this.M.size; }
  radius(i: number) { const u = i / (NP - 1); return (1.85 * (1 - u) ** 0.85 + 0.2) * this.M.size; }
  held(s: PShip) { let n = 0; for (const a of this.arms) if (a.state === 'prise' && a.ship === s) n++; return n; }
  private say(msg: string, lvl: 0 | 1 | 2) { this.cues.push({ msg, lvl }); if (this.cues.length > 20) this.cues.shift(); }
  private ev(t: KEvent['t'], p: THREE.Vector3, k = 1) { this.fx.push({ t, p: p.clone(), k }); if (this.fx.length > 120) this.fx.shift(); }
  /** L'attire : il remonte à cet endroit, dans `t` secondes. */ lure(t: number, x: number, z: number) { this.t = t; this.bait = { x, z }; }
  private bait: { x: number; z: number } | null = null; private deep(x: number, z: number) { return this.w.land.empty || this.w.land.depth(x, z) > 20; }

  // ------- Allées et venues -------
  step(dt: number) {
    const w = this.w; this.time += dt; this.hurt = Math.max(0, this.hurt - dt * 2.5); for (const p of this.pieces) this.fall(p, dt); if (this.pieces.length) this.pieces = this.pieces.filter(p => p.t < 16);
    this.blot(dt); if (this.mode === 'fini') return; this.t -= dt;
    if (this.mode === 'guette') { if (this.t <= 0) this.t = this.spot() ? this.warn : 4; if (this.mode !== 'guette') return; return; }
    if (this.mode === 'monte') { if (this.t <= 0) { this.mode = 'là'; this.t = w.rng.range(...this.M.stay); this.visits++; w.tally.beast.met = true; this.next = 3; this.say(this.visits > 1 ? 'Le Kraken est de retour !' : 'LE KRAKEN !', 2); this.ev('surgit', V.set(this.x, 0, this.z), this.M.size); this.breach(); this.quarry = null; this.spat = 6; for (const a of this.arms) { a.state = 'libre'; a.hp = this.M.hp; a.rest = 1 + a.id * 0.25; a.h = 0; a.ship = null; this.ring(a); this.idle(a); a.pts.set(goal); } } return; }
    const live = this.mode === 'là'; this.up = clamp(this.up + dt * (live ? 0.38 : this.mode === 'mort' ? -0.09 : -0.28), 0, 1);
    if (live) { this.hunt(dt); this.swim(dt); this.scheme(dt); if (this.t <= 0 && !this.mad && !this.sinking() || this.arms.filter(a => a.state !== 'caché').length <= this.M.arms * 0.2) this.dive(); }
    for (const a of this.arms) this.move(a, dt, live); this.grip(dt); this.bump(dt); if (live && (this.think -= dt) <= 0) { this.think = 0.4; this.answer(); }
    if (!live && this.up <= 0 && this.arms.every(a => a.h <= 0)) { if (this.mode === 'mort') this.mode = 'fini'; else { this.mode = 'guette'; this.t = this.quarry ? 1.5 : w.rng.range(...this.M.away); } for (const a of this.arms) a.state = 'caché'; }
  }
  // ------- Ruse -------
  private once(k: string, msg: string, lvl: 1 | 2 = 2) { if (this.told.has(k)) return; this.told.add(k); this.say(msg, lvl); }
  /** Il garde sa tête, crache son encre, puis plonge chercher celui qui le canonne de loin. Presque mort, il devient fou. */
  private scheme(dt: number) {
    const M = this.M, w = this.w, F = this.foe; if (!this.mad && this.force01 < M.rage) { this.mad = true; this.say('Le Kraken devient fou de rage !', 2); this.ev('rage', V.set(this.x, 12, this.z), M.size); }
    for (const [s, v] of this.spite) { const q = v - dt * M.grudge * 0.008; if (q > 0 && s.alive && !s.out) this.spite.set(s, q); else this.spite.delete(s); }
    if (F && ((F.t -= dt) <= 0 || !F.s.alive)) this.foe = null; else if (F) { const b = Math.atan2(F.s.pos.x - this.x, -(F.s.pos.z - this.z)); this.ward += clamp(wrapPi(b - this.ward), -0.22 * dt, 0.22 * dt); if (F.s === this.me && this.up > 0.8) this.once('garde', 'Il protège sa tête ! Contournez-le, ou tranchez ses tentacules'); }
    if (this.up < 0.9) return; if ((this.spat -= dt * (this.mad ? 1.6 : 1)) <= 0 && this.foe) { const s = this.foe.s, d = Math.hypot(s.pos.x - this.x, s.pos.z - this.z); if (d > 45 && d < 330) { this.spat = M.ink * w.rng.range(0.8, 1.2); const t = 0.7 + d / 130, to = new THREE.Vector3(s.pos.x + s.fx * s.u * t, 4, s.pos.z + s.fz * s.u * t); this.jets.push({ t, to }); this.fx.push({ t: 'encre', p: new THREE.Vector3(this.x, this.y + 9 * M.size, this.z), k: t, to }); if (s === this.me) this.say('Il crache son encre !', 2); } }
    if (this.time - this.hunted < M.again * (this.mad ? 0.7 : 1) || this.sinking()) return; let q: PShip | null = null, m = M.grudge; for (const [s, v] of this.spite) if (v > m) { m = v; q = s; } if (!q) return;
    this.hunted = this.time; this.quarry = q; this.spite.clear(); this.foe = null; this.dive(q === this.me ? 'Il vous a repéré ! Il plonge vers vous' : `Le Kraken plonge vers ${q.name}`, q === this.me ? 2 : 1);
  }
  /** Il jaillit : tout navire au-dessus de lui est soulevé, percé, et ses hommes jetés à l'eau. */
  private breach() {
    const w = this.w, r = w.rng, k = this.M.burst; for (const s of w.ships) { if (!s.alive || s.out) continue; const dx = s.pos.x - this.x, dz = s.pos.z - this.z, f = clamp(-(dx * s.fx + dz * s.fz), -s.spec.L * 0.47, s.spec.L * 0.47), d = Math.hypot(dx + s.fx * f, dz + s.fz * f); if (d > this.R + 5) continue; const sp = s.spec, q = 1 - 0.5 * sat(d / (this.R + 5)); s.lastHit = w.time;
      this.as(() => { w.emit({ t: 'bois', p: s.world(0, sp.D * 0.5, f, new THREE.Vector3()), d: new THREE.Vector3(0, 1, 0), k: 3, ship: s }); s.kill((sp.crew * 0.16 + 4) * k * q, w); for (let i = 0; i < 4; i++) { const y = r.range(-0.6, 0.35) * sp.T, u = clamp(f + r.range(-6, 6), -sp.L * 0.44, sp.L * 0.44); s.hole((i % 2 ? 1 : -1) * hullX(sp, u, y), y, u, 24 * k * q, w); } s.masts.forEach((o, i) => { if (o.top > 5 && r.chance(0.3 * k * q)) s.fell(i, o.h * r.range(0.3, 0.7), r.range(0, TAU), w); }); });
      s.vy += 5 * k * q * Math.min(1, 30 / sp.L); s.wr += (r.chance(0.5) ? 1 : -1) * 0.3 * k * q * Math.min(1, 30 / sp.L); s.u *= 0.4; w.note(s, 'soulevé par le Kraken !', 2); if (s === this.me) this.say('Le Kraken vous a percuté !', 2); }
    if (this.quarry && this.quarry === this.me && !this.cues.some(c => c.msg.includes('percuté'))) this.say('Esquivé ! Il est tout près, éloignez-vous', 1);
  }
  /** Encre : elle retombe en nappe, et les canonniers rechargent à tâtons. */
  private blot(dt: number) {
    for (const j of this.jets) if ((j.t -= dt) <= 0) for (const s of this.w.ships) if (s.alive && Math.hypot(s.pos.x - j.to.x, s.pos.z - j.to.z) < 24 + s.spec.L * 0.4) { this.inked.set(s, this.M.blind); this.w.note(s, 'couvert d’encre', 1); if (s === this.me) this.say('Encre à bord : on recharge à tâtons', 1); } this.jets = this.jets.filter(j => j.t > 0);
    for (const [s, t] of this.inked) { if (t <= dt || !s.alive) { this.inked.delete(s); continue; } this.inked.set(s, t - dt); for (const g of s.guns) if (g.cd > 0) g.cd += dt * 0.5; }
  }
  /** Un navire est en train d'être avalé : il ne plonge pas avant la fin. */
  private sinking() { return this.t > -12 && this.arms.some(a => a.ship?.eaten); }
  /** Endroit où remonter : tout près d'un navire au contact de l'ennemi, en eau profonde et libre. */
  private spot() {
    const w = this.w, B = this.bait, Q = this.quarry; this.bait = null; this.warn = WARN; if (Q?.alive && !Q.out) { /* là où il sera : qui change de cap ou d'allure s'en tire */ const x = Q.pos.x + Q.fx * Q.u * this.M.warn, z = Q.pos.z + Q.fz * Q.u * this.M.warn; if (this.deep(x, z)) { this.x = x; this.z = z; this.yaw = Q.heading; this.warn = this.M.warn; this.rise(); return true; } } this.quarry = null; if (B && this.deep(B.x, B.z) && !w.ships.some(o => o.afloat && Math.hypot(o.pos.x - B.x, o.pos.z - B.z) < 24 + o.spec.L * 0.4)) { this.x = B.x; this.z = B.z; this.rise(); return true; } const L = w.ships.filter(s => s.alive && !s.out); if (!L.length) return false; const val = (s: PShip) => (12 + s.spec.L) * w.rng.range(0.5, 1.5) * (s.near < 170 ? 1.8 : 1) * (s === w.tally.me ? 1.5 : 1); const O = L.map(s => ({ s, v: val(s) })).sort((a, b) => b.v - a.v).slice(0, 6);
    for (const { s } of O) for (let k = 0; k < 8; k++) { const a = w.rng.range(0, TAU), d = s.spec.L * 0.5 + 34 * this.M.size, x = s.pos.x + s.fx * s.u * WARN * 0.8 + Math.sin(a) * d, z = s.pos.z + s.fz * s.u * WARN * 0.8 - Math.cos(a) * d; if (!this.deep(x, z) || w.ships.some(o => o.afloat && Math.hypot(o.pos.x - x, o.pos.z - z) < 20 + o.spec.L * 0.4)) continue; this.x = x; this.z = z; this.yaw = Math.atan2(s.pos.x - x, -(s.pos.z - z)); this.rise(); return true; }
    return false;
  }
  private rise() { this.mode = 'monte'; this.up = 0; this.say(this.quarry && this.quarry === this.me ? 'Il remonte SOUS VOUS ! Dégagez !' : 'L’eau bouillonne… quelque chose remonte !', 2); this.ev('bouillon', V.set(this.x, 0, this.z)); }
  private dive(msg = 'Le Kraken replonge. Pour l’instant.', lvl: 1 | 2 = 1) { this.mode = 'plonge'; this.say(msg, lvl); this.ev('plonge', V.set(this.x, 0, this.z), this.M.size); for (const a of this.arms) this.free(a); this.doom.clear(); }
  /** Il glisse vers sa proie, sans jamais aller en eau basse. */
  private swim(dt: number) {
    let b: PShip | null = null, d = 1e9; for (const s of this.w.ships) if (s.alive && !s.out) { const q = Math.hypot(s.pos.x - this.x, s.pos.z - this.z) - (this.held(s) ? 60 : 0); if (q < d) { d = q; b = s; } } if (!b) return;
    const h = Math.atan2(b.pos.x - this.x, -(b.pos.z - this.z)); this.yaw += clamp(wrapPi(h - this.yaw), -0.5 * dt, 0.5 * dt); if (d < 42) return; const v = Math.min(4.2, 1.2 + d * 0.03) * dt, x = this.x + Math.sin(h) * v, z = this.z - Math.cos(h) * v; if (this.deep(x, z)) { this.x = x; this.z = z; }
  }
  // ------- Tentacules -------
  /** Place d'un tentacule au repos, autour de la tête. */
  private ring(a: Arm) { const n = this.arms.length, G = this.foe ? Math.round(n * this.M.shield) : 0; if (a.id < G) { /* rideau devant la tête, du côté d'où l'on tire */ const b = this.ward + (a.id / Math.max(1, G - 1) - 0.5) * 1.9, r = this.R + (6 + (a.id % 2) * 4) * this.M.size; a.x = this.x + Math.sin(b) * r; a.z = this.z - Math.cos(b) * r; a.yaw = b; return; } const b = (a.id / n) * TAU + this.yaw * 0.3, r = this.R + (7 + (a.id % 3) * 3) * this.M.size; a.x = this.x + Math.sin(b) * r; a.z = this.z - Math.cos(b) * r; a.yaw = b; }
  /** Choisit une proie pour un tentacule libre, un à la fois : d'abord celles qu'il tient déjà, puis les plus proches. */
  private hunt(dt: number) {
    if ((this.next -= dt) > 0 || this.up < 0.8) return; const w = this.w, on = new Map<PShip, number>(); for (const a of this.arms) if (a.ship && a.state !== 'libre') on.set(a.ship, (on.get(a.ship) ?? 0) + 1);
    let P: PShip | null = null, m = -1e9; for (const s of w.ships) { if (!s.alive || s.out) continue; const d = Math.hypot(s.pos.x - this.x, s.pos.z - this.z), n = on.get(s) ?? 0; if (d > REACH + s.spec.L * 0.3 || n >= need(s.spec.L) || (!n && on.size >= this.M.prey + (this.mad ? 2 : 0))) continue; const v = (n ? 45 : 0) - d * 0.6 + w.rng.range(0, 40) + s.spec.L * 0.2; if (v > m) { m = v; P = s; } }
    if (!P) return; let a: Arm | null = null, d = 1e9; for (const q of this.arms) if (q.state === 'libre' && q.rest <= 0) { const k = Math.hypot(q.x - P.pos.x, q.z - P.pos.z); if (k < d) { d = k; a = q; } } if (!a) return; this.next = this.M.pace * w.rng.range(0.7, 1.4) * (this.mad ? 0.55 : 1);
    const s = P, l = s.local(V.set(this.x, 0, this.z), W), side = Math.sign(l.x) || 1; a.s = (on.get(s) ?? 0) % 3 === 2 ? -side : side; a.f = 0; for (let k = 0; k < 9; k++) { a.f = s.spec.L * w.rng.range(-0.36, 0.33); if (!s.masts.some(m => Math.abs(m.f - a!.f) < 2.2) && !this.arms.some(o => o !== a && o.ship === s && Math.abs(o.f - a!.f) < 3.4)) break; }
    a.ship = s; a.state = 'lève'; a.t = 0; a.slam = s.spec.L > 26 && w.rng.chance(0.32); if (s === w.tally.me && this.time - this.warned > 7) { this.warned = this.time; this.say('Un tentacule se dresse contre vous !', 2); } const p = this.root(a, V); a.x = p.x; a.z = p.z; a.h = 0; this.ev('jaillit', V.set(a.x, 0, a.z)); this.face(a); this.idle(a); a.pts.set(goal);
  }
  /** Pied du tentacule : à quelques mètres du flanc saisi, assez loin pour que les canons du bord portent dessus. */
  private root(a: Arm, o: THREE.Vector3) { const s = a.ship!; s.world(a.s * (s.spec.B * 0.5 + 9.5), 0, a.f, o); o.y = 0; return o; }
  private face(a: Arm) { const s = a.ship!; a.yaw = s.heading - (a.s * Math.PI) / 2; }
  private free(a: Arm, rest = 4) { a.ship = null; a.rest = rest; if (a.state !== 'caché') { a.state = 'libre'; a.t = 0; } }
  private move(a: Arm, dt: number, live: boolean) {
    a.t += dt; a.hurt = Math.max(0, a.hurt - dt * 3); a.rest -= dt; const s = a.ship;
    if (a.state === 'caché') { a.h = Math.max(0, a.h - dt * 0.9); if (live && a.rest <= 0) { a.state = 'libre'; a.hp = this.M.hp; a.rest = 1.5; this.ring(a); } if (a.h <= 0) return; }
    else if (!s) { a.h = clamp(a.h + dt * (live ? 0.6 : -0.45), 0, 1); a.lean += (0.2 - a.lean) * Math.min(1, dt * 1.5); if (live) { const x = a.x, z = a.z, y = a.yaw; this.ring(a); const d = Math.hypot(a.x - x, a.z - z), k = Math.min(1, (dt * (a.h < 0.15 ? 26 : 7)) / Math.max(d, 0.01)); /* il file sous l'eau pour regagner sa place */ if (d > 14) a.h = Math.max(0, a.h - dt * 1.8); a.x = x + (a.x - x) * k; a.z = z + (a.z - z) * k; a.yaw = y + clamp(wrapPi(a.yaw - y), -dt, dt); } }
    else {
      a.h = Math.min(1, a.h + dt * 0.75); if (s.gone || s.out || (!s.alive && !s.eaten) || (s.eaten && s.pos.y < -s.spec.T - s.spec.D - 9)) { this.free(a, s.eaten ? 7 : 2); return; } const p = this.root(a, V); a.x = p.x; a.z = p.z; this.face(a);
      if (Math.hypot(a.x - this.x, a.z - this.z) > REACH * 1.45 && !s.eaten) { this.free(a); return; }
      if (a.state === 'lève') { a.lean += (-0.3 - a.lean) * Math.min(1, dt * 2); if (a.t > 2.3) { a.state = a.slam ? 'frappe' : 'prise'; a.t = 0; a.squeeze = 2.4; if (!a.slam) { this.ev('serre', s.world(0, s.spec.D + 1, a.f, V), 1); if (this.held(s) === 1) this.w.tally.seized(s); if (s === this.w.tally.me) this.say('Il vous tient ! Visez le tentacule et feu, les chaînes tranchent mieux', 2); } } }
      else if (a.state === 'frappe') { a.lean += (1.42 - a.lean) * Math.min(1, dt * (a.t < 0.5 ? 9 : 4)); if (a.t - dt < 0.42 && a.t >= 0.42) this.slam(a, s); if (a.t > 1.5) { a.lean = 0.9; this.free(a, 3); } }
      else if (a.state === 'prise') this.hold(a, s, dt);
    }
    if (a.state === 'prise') this.wrap(a); else this.idle(a); const k = 1 - Math.exp(-dt * (a.state === 'prise' ? 3.5 + Math.min(10, a.t * 5) : a.state === 'frappe' ? 16 : 6)); for (let i = 0; i < goal.length; i++) a.pts[i] += (goal[i] - a.pts[i]) * k;
  }
  /** Tentacule dressé, qui ondule ; `lean` le couche vers `yaw`. */
  private idle(a: Arm) {
    const S = this.M.size, len = (29 + (a.id % 3) * 5 + (a.slam && a.ship ? 7 : 0)) * S, ds = len / (NP - 1), t = this.time; let x = a.x, z = a.z, y = -7 * S - (1 - a.h) * len + (a.slam && a.ship ? pdeck(a.ship.spec, a.f) + 1.5 : 0); for (let i = 0; i < NP; i++) { const u = i / (NP - 1), hit = a.state === 'frappe' ? 0.35 : 1, th = a.lean * smooth(0, 0.45, u) + hit * (0.55 * u * Math.sin(t * 1.1 + a.seed - u * 2) + 2.3 * u ** 3 * (0.65 + 0.35 * Math.sin(t * 0.7 + a.seed * 2))), ph = a.yaw + hit * 0.7 * u * Math.sin(t * 0.8 + a.seed * 3 - u * 3); goal[i * 3] = x; goal[i * 3 + 1] = y; goal[i * 3 + 2] = z; const h = Math.sin(th) * ds; x += Math.sin(ph) * h; z -= Math.cos(ph) * h; y += Math.cos(th) * ds; }
  }
  /** Tentacule enroulé en travers du pont, puis sous l'autre flanc. Il suit chaque mouvement du navire. */
  private wrap(a: Arm) {
    const s = a.ship!, sp = s.spec, q = a.s, D = pdeck(sp, a.f), hb = Math.max(1.4, hullX(sp, a.f, D * 0.6)), off = sp.B * 0.5 + 9.5 - hb, r = 1.1 * this.M.size, g = 1 + 0.06 * Math.sin(this.time * 2.4 + a.seed), C = (i: number, x: number, y: number, df: number) => s.world(q * x, y, a.f + df, ctl[i]);
    C(0, hb + off, 0, -1.5); ctl[0].y = -8; C(1, hb + off * 1.05, 0, -1.2); ctl[1].y = 0.2; C(2, hb + off * 0.8, D + 4.5 * g, -0.6); C(3, hb + off * 0.25, D + 7 * g, 0); C(4, hb * 0.55, D + RAIL + 2.2 * g, 0.4); C(5, 0, D + r + 0.5, 0.8); C(6, -hb * 0.8, D + RAIL + r * 0.7, 1.3); C(7, -hb - r * 0.75, D * 0.5, 1.9); C(8, -hb - r * 0.6, -0.8, 2.5); C(9, -hb * 0.6, -sp.T * 0.7, 3.2);
    for (let i = 0; i < NP; i++) { const u = (i / (NP - 1)) * 9, k = Math.min(8, Math.floor(u)), t = u - k, A = ctl[Math.max(0, k - 1)], B = ctl[k], E = ctl[k + 1], F = ctl[Math.min(9, k + 2)], c = (a: number, b: number, e: number, f: number) => b + 0.5 * t * (e - a + t * (2 * a - 5 * b + 4 * e - f + t * (3 * (b - e) + f - a))); goal[i * 3] = c(A.x, B.x, E.x, F.x); goal[i * 3 + 1] = c(A.y, B.y, E.y, F.y); goal[i * 3 + 2] = c(A.z, B.z, E.z, F.z); }
  }
  // ------- Ce qu'il fait aux navires -------
  /** Note les dégâts au compte du Kraken. */
  private as(f: () => void) { const T = this.w.tally, by = T.by, wild = T.wild; T.by = null; T.wild = this.rec; f(); T.by = by; T.wild = wild; }
  private slam(a: Arm, s: PShip) {
    const w = this.w, r = w.rng, sp = s.spec, p = s.world(0, pdeck(sp, a.f) + 1, a.f, new THREE.Vector3()), k = this.M.crush; this.ev('frappe', p, 1); if (s.lost) return; s.lastHit = w.time; this.as(() => { w.emit({ t: 'bois', p, d: new THREE.Vector3(0, 1, 0), k: 2.4, ship: s }); s.kill((sp.crew * 0.14 + 6) * k, w); for (let i = 0; i < 2; i++) { const y = r.range(0.4, sp.D), f = a.f + r.range(-1.5, 1.5); s.hole(a.s * hullX(sp, f, y), y, f, 22 * k, w); } for (const g of s.guns) if (g.ok && Math.abs(g.f - a.f) < 1.8 && g.y > sp.D - 0.5 && r.chance(0.5)) { g.ok = false; w.emit({ t: 'pièce', ship: s, p: s.muzzle(g), gun: g }); } s.masts.forEach((m, i) => { if (Math.abs(m.f - a.f) < 4.5 && m.top > 5 && r.chance(0.55)) s.fell(i, m.h * r.range(0.2, 0.6), Math.atan2(-a.s, 0) + r.range(-0.4, 0.4), w); }); }); s.vy -= 1.6 * Math.min(1, 30 / sp.L); s.wr += a.s * 0.12 * Math.min(1, 30 / sp.L); w.note(s, 'frappé par un tentacule !', 1);
  }
  /** Un tentacule serre : planches qui craquent, marins emportés, et l'équipage qui taille à la hache. */
  private hold(a: Arm, s: PShip, dt: number) {
    const w = this.w, r = w.rng, sp = s.spec, k = this.M.crush; if (s.eaten) return; if ((a.squeeze -= dt) <= 0) { a.squeeze = r.range(2.6, 3.8); s.lastHit = w.time; const p = s.world(-a.s * hullX(sp, a.f, sp.D * 0.7), sp.D * 0.7, a.f, new THREE.Vector3()); this.as(() => { w.emit({ t: 'bois', p, d: new THREE.Vector3(0, 1, 0), k: 1.1, ship: s }); const y = r.range(-0.7, sp.D * 0.7), f = a.f + r.range(-1.4, 1.4), q = r.chance(0.5) ? 1 : -1; s.hole(q * hullX(sp, f, y), y, f, 15 * k, w); s.kill((1 + sp.crew * 0.045) * k, w); if (r.chance(0.12)) s.masts.forEach((m, i) => { if (Math.abs(m.f - a.f) < 5 && m.top > 5) s.fell(i, m.h * r.range(0.25, 0.7), r.range(0, TAU), w); }); }); this.ev('serre', p, 0.5); }
    /* haches : chacun taille le tentacule qui le tient */ a.hp -= dt * Math.min(0.085, 0.012 + s.crew * 0.0011) * (s.ai ? 1 : 1.2); if (a.hp <= 0) this.sever(a, 9, s);
  }
  /** Navires tenus : freinés, tirés vers la bête, couchés, puis emportés quand assez de tentacules les tiennent. */
  private grip(dt: number) {
    const w = this.w; for (const s of w.ships) {
      const n = this.held(s), d0 = this.doom.get(s) ?? 0; if (!n) { if (d0 > 0) { const d = d0 - dt * 0.12; if (d > 0) this.doom.set(s, d); else this.doom.delete(s); } continue; }
      if (s.eaten) { s.pos.y -= 1.5 * dt; s.pitch += (0.55 - s.pitch) * dt * 0.25; s.u *= 1 - dt; for (let i = 0; i < s.water.length; i++) s.water[i] = Math.min(1, s.water[i] + dt * 0.12); continue; }
      const N = need(s.spec.L), k = Math.min(1, n / N), dx = this.x - s.pos.x, dz = this.z - s.pos.z, d = Math.hypot(dx, dz) || 1, v = d > this.R + s.spec.L * 0.42 + 9 ? 2.3 * k : 0; if (v && this.deep(s.pos.x + (dx / d) * 12, s.pos.z + (dz / d) * 12)) { s.pos.x += (dx / d) * v * dt; s.pos.z += (dz / d) * v * dt; } s.u *= 1 - dt * 0.55 * k; const me = s === w.tally.me, q = clamp(d0 + (n >= N ? dt / (doomTime(s.spec.L) * (me ? this.M.mercy : 1) / this.M.crush) : -dt * 0.04), 0, 1); this.doom.set(s, Math.max(q, 1e-3)); const side = Math.sign(dx * -s.fz + dz * s.fx) || 1; s.wr += side * (0.05 + 0.2 * q) * dt * (0.55 - Math.min(0.5, Math.abs(s.roll))); s.vy -= q * 1.3 * dt;
      if (me && q > 0.5 && this.was <= 0.5) this.say('Il vous entraîne au fond ! Tranchez, vite !', 2); if (me) this.was = q; if (q >= 1) { s.eaten = true; this.as(() => s.lose(w)); this.ev('avale', s.pos, s.spec.L / 30); if (me) this.say('Emporté par le Kraken…', 2); }
    }
  }
  /** On ne passe pas à travers la bête. */
  private bump(dt: number) { if (this.up < 0.4) return; for (const s of this.w.ships) { if (!s.afloat || s.eaten) continue; const dx = this.x - s.pos.x, dz = this.z - s.pos.z, f = clamp(dx * s.fx + dz * s.fz, -s.spec.L * 0.47, s.spec.L * 0.47), px = dx - s.fx * f, pz = dz - s.fz * f, d = Math.hypot(px, pz) || 0.01, o = this.R * 0.92 + hullX(s.spec, f, 0.5) - d; if (o > 0) { const v = Math.min(o, 26 * dt); s.pos.x -= (px / d) * v; s.pos.z -= (pz / d) * v; s.u *= 0.97; } } }
  // ------- Ce que les navires lui font -------
  /** Navires de l'ordinateur : ceux qui sont tenus se défendent, les voisins viennent au secours. Jamais à travers un ami. */
  private answer() {
    const w = this.w; for (const s of w.ships) {
      if (!s.ai || !s.alive || s.out || s.spec.mortars || s.ai.order.wait) continue; const mine = this.arms.filter(a => a.state === 'prise' && a.ship === s), D = Math.hypot(s.pos.x - this.x, s.pos.z - this.z); if (!mine.length && (D > 150 || !w.rng.chance(0.3))) continue;
      const T: { p: THREE.Vector3; w: number }[] = []; for (const a of this.arms) if (a.h > 0.7 && a.state !== 'caché') { const p = this.mark(a), d = Math.hypot(p.x - s.pos.x, p.z - s.pos.z); if (d < 150 && (!a.ship || a.ship === s || a.ship.side !== s.side || a.state === 'lève' || d < 60)) T.push({ p, w: d + (a.ship === s ? -200 : a.ship?.side === s.side ? -30 : 30) }); } T.push({ p: new THREE.Vector3(this.x, this.y + 11 * this.M.size, this.z), w: D + 10 }); T.sort((a, b) => a.w - b.w);
      for (const { p } of T.slice(0, 3)) { const q = Math.sin(Math.atan2(p.x - s.pos.x, -(p.z - s.pos.z)) - s.heading) > 0 ? 1 : 0; if (!s.guns.some(g => g.ok && g.s === q && g.cd <= 0 && w.bears(s, g, p)) || this.friend(s, p)) continue; const aim: Aim = { ship: null, x: p.x, y: p.y, f: -p.z }; if (w.broadside(s, q, aim, mine.length && w.rng.chance(0.5) ? 'ramé' : 'boulet', 1.6)) break; }
    }
  }
  private friend(s: PShip, p: THREE.Vector3) { const dx = p.x - s.pos.x, dz = p.z - s.pos.z, d = Math.hypot(dx, dz) || 1; return this.w.ships.some(o => { if (o === s || o.side !== s.side || o.lost) return false; const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, t = (ox * dx + oz * dz) / d; return t > 0 && t < d + 45 && Math.abs(ox * dz - oz * dx) / d < o.spec.L * 0.35 + 4; }); }
  /** Point à viser sur un tentacule : à mi-hauteur, au-dessus de l'eau. */
  mark(a: Arm) { let b = 1, m = 1e9; for (let i = 1; i < 12; i++) { const q = Math.abs(a.pts[i * 3 + 1] - 3.2); if (q < m) { m = q; b = i; } } return new THREE.Vector3(a.pts[b * 3], a.pts[b * 3 + 1], a.pts[b * 3 + 2]); }
  /** Un boulet va de `o` à `b.p` : touche-t-il la bête ? Rend vrai s'il s'arrête là. */
  stop(b: Ball, o: THREE.Vector3): boolean {
    if (!this.out && !this.arms.some(a => a.h > 0.2)) return false; const p = b.p; if (p.y > 45 || Math.hypot(p.x - this.x, p.z - this.z) > REACH * 1.5 + 30) return false; const n = Math.max(1, Math.ceil(o.distanceTo(p) / 0.7)); let hx = 1e9, hz = 1e9, lx = -1e9, lz = -1e9; hx = Math.min(o.x, p.x) - 3; lx = Math.max(o.x, p.x) + 3; hz = Math.min(o.z, p.z) - 3; lz = Math.max(o.z, p.z) + 3;
    for (const a of this.arms) { if (a.h < 0.2 || a.state === 'caché') continue; for (let i = 1; i < NP - 1; i++) { const x = a.pts[i * 3], y = a.pts[i * 3 + 1], z = a.pts[i * 3 + 2]; if (y < -1.5 || x < hx || x > lx || z < hz || z > lz) continue; const r = Math.max(this.radius(i), 0.95) + 0.3; for (let k = 1; k <= n; k++) if (V.lerpVectors(o, p, k / n).distanceToSquared(W.set(x, y, z)) < r * r) { this.wound(a, i, b); return true; } } }
    if (this.out) for (let k = 1; k <= n; k++) if (this.inside(V.lerpVectors(o, p, k / n))) { this.skull(b, V.clone()); return true; } return false;
  }
  private inside(p: THREE.Vector3) { const R = this.R, H = 18 * this.M.size; return ((p.x - this.x) ** 2 + (p.z - this.z) ** 2) / (R * R) + ((p.y - this.y) / H) ** 2 < 1; }
  /** Bombe de mortier qui éclate tout près. */
  blast(p: THREE.Vector3, from: PShip) { if (!this.out) return; for (const a of this.arms) if (a.h > 0.3 && a.state !== 'caché') { const q = this.mark(a); if (q.distanceTo(p) < 13) { a.hp -= 2.2; a.hurt = 1; this.w.tally.strike(null); if (a.hp <= 0) this.sever(a, 6, from); } } if (Math.hypot(p.x - this.x, p.z - this.z) < this.R + 9 && p.y < 24) { this.w.tally.strike(null); this.lose(14, from, p); } }
  private force(b: Ball) { return b.cal <= 1 ? 0.09 : (b.cal / 18) * (b.ammo === 'ramé' ? 2 : 1); }
  private wound(a: Arm, i: number, b: Ball) { a.hp -= this.force(b); a.hurt = 1; this.ev('touche', b.p, 0.6); this.w.tally.strike(b); if (a.hp <= 0) this.sever(a, clamp(i, 4, 12), b.from); }
  private skull(b: Ball, p: THREE.Vector3) { let k = b.cal <= 1 ? 0.05 : b.cal / 18; const v = b.lot?.v; if (v) { const n = this.salvo.get(v) ?? 0; k = Math.min(k, Math.max(0, SALVO - n)); this.salvo.set(v, n + k); } this.w.tally.strike(b); this.ev('touche', p, 1); this.lose(k, b.from, p); }
  private lose(k: number, by: PShip | null, p: THREE.Vector3) { if (this.mode === 'mort' || this.mode === 'fini') return; k = Math.min(k, this.life); this.life -= k; this.hurt = Math.min(1, this.hurt + 0.25); if (by) { this.w.tally.harm(by, k / this.M.life); if (Math.hypot(by.pos.x - this.x, by.pos.z - this.z) > REACH) { this.spite.set(by, (this.spite.get(by) ?? 0) + (k / this.M.life) * (by === this.me ? 1.6 : 1)); this.foe = { s: by, t: 9 }; } } if (this.life <= 0.001) this.die(by, p); }
  /** Tentacule tranché à la hauteur du point `i` : le bout tombe, le moignon rentre sous l'eau et repoussera. */
  private sever(a: Arm, i: number, by: PShip | null) {
    const n = NP - i, src = a.pts, P: Piece = { pts: new Float32Array(NP * 3), v: new Float32Array(NP), r0: i, t: 0, yaw: a.yaw, seed: a.seed }; for (let j = 0; j < NP; j++) { const u = i + (j / (NP - 1)) * (n - 1), k = Math.min(NP - 2, Math.floor(u)), t = u - k; for (let c = 0; c < 3; c++) P.pts[j * 3 + c] = src[k * 3 + c] * (1 - t) + src[(k + 1) * 3 + c] * t; } this.pieces.push(P); if (this.pieces.length > 10) this.pieces.shift();
    const s = a.ship, at = V.set(src[i * 3], src[i * 3 + 1], src[i * 3 + 2]).clone(); this.ev('tranche', at, 1); a.ship = null; a.state = 'caché'; a.hp = this.M.hp; a.rest = this.M.regrow * this.w.rng.range(0.8, 1.25); a.t = 0; const me = this.w.tally.me; let freed = false; if (s && s.alive && !this.held(s)) { freed = true; this.w.tally.free(s, by); if (s === me) this.say('Vous êtes libre !', 1); else if (by && by === me) this.say(s.side === me.side ? `${s.name} est libéré grâce à vous !` : `Vous avez sauvé ${s.name}… un ennemi !`, 1); } if (by) this.w.tally.sever(by); if (by && by === me && !freed) this.say('Tentacule tranché !', 1); this.lose(this.M.limb, by, at);
  }
  private die(by: PShip | null, p: THREE.Vector3) { this.mode = 'mort'; this.life = 0; void p; for (const a of this.arms) this.free(a, 99); this.doom.clear(); const me = by && by === this.w.tally.me; this.w.tally.slain(by); this.ev('mort', V.set(this.x, 4, this.z), this.M.size); this.say(me ? 'Vous avez tué le Kraken !' : by ? `Le Kraken est mort, achevé par ${by.name} !` : 'Le Kraken est mort !', 2); }
  private fall(p: Piece, dt: number) { p.t += dt; const sink = p.t > 9 ? (p.t - 9) * 0.9 : 0; for (let i = 0; i < NP; i++) { const y = i * 3 + 1, h = this.w.sea.height(p.pts[y - 1], p.pts[y + 1], 1) + 0.15 - sink; if (p.pts[y] > h && !sink) { p.v[i] -= G * dt; p.pts[y] = Math.max(h, p.pts[y] + p.v[i] * dt); } else p.pts[y] += (h - p.pts[y]) * Math.min(1, dt * 3); } }
  // ------- Visée -------
  /** Ce que désigne la croix sur la bête : point, distance et nom. */
  pick(o: THREE.Vector3, d: THREE.Vector3, assist = 0.35): { p: THREE.Vector3; t: number; part: string; arm: Arm | null } | null {
    let best: { p: THREE.Vector3; t: number; part: string; arm: Arm | null } | null = null; for (const a of this.arms) { if (a.state === 'caché' || a.h < 0.35) continue; for (let i = 1; i < NP - 1; i++) { V.set(a.pts[i * 3], a.pts[i * 3 + 1], a.pts[i * 3 + 2]); if (V.y < 0.2) continue; const t = V.clone().sub(o).dot(d); if (t < 2 || t > 700 || (best && t > best.t)) continue; const q = W.copy(o).addScaledVector(d, t).distanceTo(V), r = Math.max(this.radius(i), 0.95) + assist + t * 0.006; if (q < r) best = { p: V.clone(), t, part: a.state === 'prise' ? 'Tentacule qui serre' : 'Tentacule', arm: a }; } }
    if (this.up > 0.3) { const R = this.R, H = 18 * this.M.size, ox = (o.x - this.x) / R, oy = (o.y - this.y) / H, oz = (o.z - this.z) / R, dx = d.x / R, dy = d.y / H, dz = d.z / R, A = dx * dx + dy * dy + dz * dz, B = ox * dx + oy * dy + oz * dz, q = B * B - A * (ox * ox + oy * oy + oz * oz - 1); if (q > 0) { const t = (-B - Math.sqrt(q)) / A; if (t > 0 && t < 700 && (!best || t < best.t)) { const p = o.clone().addScaledVector(d, t); if (p.y > 0) best = { p: p.addScaledVector(d, 1.5), t, part: 'Tête du Kraken', arm: null }; } } } return best;
  }
  get force01() { return sat(this.life / this.M.life); }
}
