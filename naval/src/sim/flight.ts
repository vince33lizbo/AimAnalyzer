// Pilotage d'un aéronef par le joueur : modèle de vol, armes, contre-mesures, assistance et appontage.
// Repère de trajectoire : `dir` (vitesse), portance dans le plan incliné de l'angle `bank` (positif = à droite).
import * as THREE from 'three';
import { DEG, G, TAU, clamp, damp, dist2d, lerp, sat, wrapPi } from './core';
import { type AirType, WEAPONS } from './specs';
import type { Aircraft } from './air';
import { type Ship, newId } from './ship';
import { type Missile, Site, type Track, type World, shellK } from './world';
export type Arm = 'canon' | 'asm' | 'leger' | 'bombe' | 'aam' | 'torp' | 'nuke';
export const ARMS: Record<Arm, { name: string; short: string; range: number }> = {
  canon: { name: 'Canon', short: 'Canon', range: 2200 }, asm: { name: 'Missiles antinavires', short: 'Antinavire', range: 26000 }, leger: { name: 'Missiles légers', short: 'Léger', range: 9000 },
  bombe: { name: 'Bombes guidées', short: 'Bombes', range: 9000 }, aam: { name: 'Missiles air-air', short: 'Air-air', range: 14000 }, torp: { name: 'Torpilles', short: 'Torpilles', range: 5000 },
  nuke: { name: 'Bombe nucléaire', short: 'Nucléaire', range: 20000 },
};
export interface Load { id: string; name: string; desc: string; arms: Partial<Record<Arm, number>> }
export const LOADS: Record<AirType, Load[]> = {
  chasseur: [
    { id: 'frappe', name: 'Frappe', desc: '4 missiles antinavires, 2 air-air, canon', arms: { asm: 4, aam: 2, canon: 480 } },
    { id: 'bombes', name: 'Bombardement', desc: '6 bombes guidées, 2 air-air, canon', arms: { bombe: 6, aam: 2, canon: 480 } },
    { id: 'chasse', name: 'Interception', desc: '8 missiles air-air, canon', arms: { aam: 8, canon: 480 } }],
  helico: [
    { id: 'attaque', name: 'Attaque', desc: '8 missiles légers, 1 torpille, mitrailleuse', arms: { leger: 8, torp: 1, canon: 600 } },
    { id: 'asm', name: 'Chasse aux sous-marins', desc: '3 torpilles, sonar trempé, mitrailleuse', arms: { torp: 3, canon: 600 } }],
  dronec: [{ id: 'dronec', name: 'Frappe', desc: '2 missiles antinavires, 2 bombes guidées', arms: { asm: 2, bombe: 2 } }],
  drone: [{ id: 'recon', name: 'Reconnaissance', desc: 'Sans arme. Tout ce qu’il voit, la flotte le voit.', arms: {} }],
  bombardier: [{ id: 'nuke', name: 'Bombe nucléaire', desc: 'Une bombe. Survolez l’ennemi et larguez-la vous-même.', arms: { nuke: 1 } }],
};
interface Perf { vs: number; vmax: number; thrust: number; ind: number; nmax: number; roll: number; bank: number }
/** vs : vitesse de décrochage à 1 g ; ind : traînée induite ; nmax : facteur de charge limite. */
export const PERF: Partial<Record<AirType, Perf>> = {
  chasseur: { vs: 58, vmax: 345, thrust: 10.8, ind: 5200, nmax: 7.5, roll: 3.3, bank: 80 * DEG }, dronec: { vs: 46, vmax: 215, thrust: 6, ind: 2600, nmax: 4.5, roll: 2, bank: 70 * DEG }, drone: { vs: 25, vmax: 82, thrust: 2.4, ind: 420, nmax: 3, roll: 1.5, bank: 55 * DEG }, bombardier: { vs: 55, vmax: 260, thrust: 6, ind: 4200, nmax: 3, roll: 1.2, bank: 60 * DEG },
};
/** Pilotage arcade. q : cabrage (rad/s), turn : virage à plat (rad/s), roll : roulis (rad/s), slow : vitesse gaz coupés. */
const ARC: Partial<Record<AirType, { q: number; turn: number; roll: number; slow: number }>> = {
  chasseur: { q: 1.02, turn: 0.62, roll: 4.4, slow: 70 }, dronec: { q: 0.98, turn: 0.62, roll: 3.8, slow: 56 }, drone: { q: 0.95, turn: 0.6, roll: 3, slow: 30 }, bombardier: { q: 0.6, turn: 0.4, roll: 2, slow: 90 },
};
export type Trick = 'looping' | 'tonneau';
/** Munitions infinies de l'arcade : secondes entre deux tirs, qui remplacent la dotation comme limite. */
const PAUSE: Partial<Record<Arm, number>> = { asm: 3, leger: 1.3, bombe: 0.9, aam: 1.4, torp: 5 };
/** Mitrailleuse d'arcade : écart au nez (rad) que le canon rattrape seul, puis écart au-delà duquel les balles partent tout droit. */
const SWING = 0.7, BLIND = 1.7;
const HMAX: Partial<Record<AirType, number>> = { helico: 80, drone: 42 };
const U = new THREE.Vector3(), R = new THREE.Vector3(), A = new THREE.Vector3(), L = new THREE.Vector3(), Q = new THREE.Vector3(), M = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const YAX = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1), SQ = new THREE.Quaternion();
const expo = (v: number, k: number) => Math.sign(v) * Math.pow(Math.abs(v), k);
export const FLIGHT_DECK = 21.6;
/** Hauteur du pont d'envol sous un point (repère monde), ou null. `pad` : plateforme hélicoptère. */
export function deckAt(s: Ship, p: THREE.Vector3): { y: number; f: number; x: number } | null {
  if (!s.alive || Math.hypot(p.x - s.pos.x, p.z - s.pos.z) > s.spec.L * 0.55) return null; const l = s.toLocal(p, L), f = -l.z, id = s.spec.id; let y = -1;
  if (id === 'porteavions') { if (Math.abs(f) < 158 && l.x > -30 && l.x < 19) y = FLIGHT_DECK; } else if (id === 'amphibie') { if (Math.abs(f) < 92 && Math.abs(l.x) < 14) y = 17.5; } else { const h = s.spec.helipad; if (h && Math.hypot(l.x, f - h.f) < h.r + 1.5) y = h.y; }
  return y < 0 ? null : { y: s.toWorld(l.x, y, f, L).y, f, x: l.x };
}
export class Flight {
  /** Commandes : manche (x à droite, y à cabrer), gaz 0 à 1, montée/descente (hélicoptère), détente. */
  x = 0; y = 0; thr = 0.8; climb = 0; trigger = false; assist = true; auto = false; dip = false; arm: Arm; target = 0; arms: Partial<Record<Arm, number>>; flares: number; flareT = -99; fuel = 1; dir = new THREE.Vector3(0, 0, -1); n = 1; aoa = 0; stall = false; pull = false; gear = true; cd = 0; hitT = -99; shots = 0; result: '' | 'pose' | 'perdu' = ''; deck: Ship | null = null; note = ''; noteT = -99; /** palmarès du vol */ hits = 0; planes = 0; ships = 0; markT = -99; markWhat = ''; private victims = new Map<number, number>(); private free = 0; private up0 = new THREE.Vector3(0, 1, 0); private om = 0; private hold: number | null = null; private acc = 0; private aimT = 0; private init = false; readonly full: number;
  /** Pilotage arcade : virages et boucles courts, pas de décrochage, figures. */
  /** Répit après le décollage (s), en arcade : ni missile ni obus ne blessent l'appareil. */
  grace = 8;
  arcade = false; /** pendant la caméra de frappe nucléaire, l'appareil ne risque rien */ safe = false; /** dessus de l'appareil, sans la rotation du tonneau */ up = new THREE.Vector3(0, 1, 0); trick: { k: Trick; dir: number; t: number; a: number } | null = null; spin = 0; trickT = -99;
  constructor(public a: Aircraft, load?: Load) { this.arms = load ? { ...load.arms } : a.type === 'helico' ? { torp: a.torp, canon: 400 } : a.type === 'chasseur' ? { asm: a.ssm, aam: a.aam, canon: 400 } : a.type === 'dronec' ? { asm: a.ssm } : {}; this.arm = (Object.keys(this.arms)[0] as Arm) ?? 'canon'; this.flares = a.type === 'chasseur' || a.type === 'bombardier' ? 16 : a.type === 'helico' ? 12 : 0; this.stock = { ...this.arms }; a.hp = 100; this.full = 100; a.mission = 'patrouille'; }
  /** dotation, rendue en permanence en arcade */ private stock: Partial<Record<Arm, number>>;
  get list() { return Object.keys(this.arms) as Arm[]; } get heli() { return this.a.vtol; } get ab() { return !this.heli && this.thr > 0.9 && this.fuel > 0 && this.a.type === 'chasseur'; } get kmh() { return Math.hypot(this.a.vel.x, this.a.vel.y, this.a.vel.z) * 3.6; }
  /** Axe de l'appareil (canon, viseur). */
  nose(out = new THREE.Vector3()) { return out.set(0, 0, -1).applyQuaternion(this.a.quat); }
  /** Reprise en main après le décollage ou le pilotage automatique. */
  sync() { const a = this.a; if (a.vel.lengthSq() > 25) this.dir.copy(a.vel).normalize(); else this.dir.set(Math.sin(a.heading), 0, -Math.cos(a.heading)); this.up0.set(0, 1, 0).addScaledVector(this.dir, -this.dir.y).normalize(); this.gear = this.heli; this.aimed = false; U.copy(this.up0); this.up.copy(U).multiplyScalar(Math.cos(a.bank)).addScaledVector(R.crossVectors(this.dir, U), Math.sin(a.bank)); this.trick = null; this.spin = 0; this.hold = null; this.n = 1; this.init = true; this.free = a.t + 2.5; }
  /** Direction du mouvement (cap de l'appareil s'il est presque arrêté). */
  course(out: THREE.Vector3) { const v = this.a.vel; return v.x * v.x + v.y * v.y + v.z * v.z > 16 ? out.copy(v).normalize() : out.set(Math.sin(this.a.heading), 0, -Math.cos(this.a.heading)); }
  private warn(t: string, w: World) { this.note = t; this.noteT = w.time; }
  /** Une arme de cet appareil a porté. */
  credit(e: any, w: World) { if (e.w) { this.markT = w.time; this.markWhat = 'Missile intercepté'; return; } this.hits++; if (e.spec?.L) this.victims.set(e.id, w.time); else if (e.dead) { this.planes++; this.markT = w.time; this.markWhat = 'Appareil abattu'; return; } if (w.time - this.markT > 0.5 || this.markWhat === 'Coup au but') { this.markT = w.time; this.markWhat = 'Coup au but'; } }
  /** Ce navire coule-t-il après avoir été touché par cet appareil (moins de deux minutes avant) ? */
  sunk(id: number, w: World) { const t = this.victims.get(id); if (t === undefined || w.time - t > 120 || w.ship(id)?.side === this.a.side) return false; this.victims.delete(id); this.ships++; return true; }
  step(dt: number, w: World) {
    const a = this.a; if (w.pace > 1) { this.grace -= dt; for (const k of this.list) if (k !== 'nuke') this.arms[k] = this.stock[k]; this.flares = Math.max(this.flares, a.type === 'helico' ? 12 : a.type === 'chasseur' || a.type === 'bombardier' ? 16 : 0); this.fuel = 1; if (w.time - this.hitT > 5) a.hp = Math.min(100, a.hp + 1.5 * dt); /* répit : l'appareil se remet doucement */ } if (!this.init) this.sync(); if (this.cd > 0) this.cd -= dt; this.fuel = Math.max(0, this.fuel - (dt * (0.3 + this.thr * 0.7 + (this.ab ? 1.6 : 0))) / a.spec.endu); Q.copy(a.pos);
    this.figure(dt, w); if (this.heli) { if (this.trick?.k === 'looping') this.heliLoop(dt); else this.rotor(dt, w); } else if (this.arcade) this.arc(dt, w); else this.wing(dt, w); if (this.spin) a.quat.multiply(SQ.setFromAxisAngle(ZAX, -this.spin));
    if (this.contact(w, Q)) return; this.gun(dt, w); if ((this.aimT -= dt) < 0) { this.aimT = 0.4; if (!this.valid(w)) this.pick(w); } a.torp = this.arms.torp ?? 0; a.ssm = this.arms.asm ?? 0; a.aam = this.arms.aam ?? 0;
  }
  /** Lance une figure. Renvoie l'empêchement éventuel. */
  stunt(k: Trick, dir = 1, w?: World): string {
    const a = this.a; if (a.state === 'pont' || a.dead) return 'encore sur le pont'; if (this.trick) return 'figure en cours'; if (!this.arcade) return 'réservé au pilotage arcade'; if (this.heli && k === 'looping' && w && this.pad(w)) return 'trop près du pont'; if (this.gear && !this.heli) return 'appontage en cours';
    this.trick = { k, dir: Math.sign(dir) || 1, t: 0, a: 0 }; this.climb = 0; return '';
  }
  private figure(dt: number, w: World) { const T = this.trick; if (!T) return; T.t += dt; this.trickT = w.time; if (T.k !== 'tonneau') return; const D = 0.95, p = Math.min(1, T.t / D); this.spin = T.dir * TAU * (p * p * (3 - 2 * p)); if (p >= 1) { this.trick = null; this.spin = 0; } }
  /** Boucle d'hélicoptère : cercle vertical de 45 m de rayon environ. */
  private heliLoop(dt: number) {
    const a = this.a, T = this.trick!, V = clamp(a.vel.length(), 44, 80), hx = Math.sin(a.heading), hz = -Math.cos(a.heading); T.a += (V / 46) * dt; const e = T.a >= TAU, t = e ? 0 : T.a, c = Math.cos(t), s = Math.sin(t); this.dir.set(hx * c, s, hz * c); this.up.set(-hx * s, c, -hz * s); a.vel.copy(this.dir).multiplyScalar(V); a.speed = V; a.pos.addScaledVector(a.vel, dt); a.pitch = 0; a.bank = 0; this.om = 0; this.n = 3; this.pull = false; this.hold = null; a.dipping = this.dip = false;
    R.crossVectors(this.dir, this.up); M.makeBasis(R, this.up, A.copy(this.dir).negate()); a.quat.setFromRotationMatrix(M); if (e) this.trick = null;
  }
  // ------- Voilure fixe, pilotage arcade : on commande directement la rotation, sans singularité à la verticale -------
  private arc(dt: number, w: World) {
    const a = this.a, P = PERF[a.type] ?? PERF.chasseur!, K = ARC[a.type] ?? ARC.chasseur!, d = this.dir, up = this.up, V = Math.max(a.speed, 15), qm = K.q * clamp(V / (P.vs * 1.7), 0.6, 1); let x = clamp(this.x, -1, 1), y = clamp(this.y, -1, 1), T = this.trick;
    if (T?.k === 'looping') { x = 0; y = 1; } const app = this.approach(w) && !T; this.gear = app; const cg = Math.sqrt(Math.max(0, 1 - d.y * d.y)), rad = V / qm;
    // Assistance : redresse avant la mer et le relief, sans casser une boucle qui a la place de se finir
    this.pull = false; if (this.assist && !app) {
      const h = a.pos.y - this.ground(w, a.pos.x, a.pos.z), mg = 9 + w.ocean.hs * 0.8, thru = up.y < 0 && y > 0.6 && Math.abs(x) < 0.3; let need = -9; const loss = thru ? rad * (d.y < 0 ? 1 + cg : 2) : d.y < 0 ? rad * (1 - cg) - d.y * V * 0.25 : 0; if (h - loss < (thru ? 6 : mg)) need = 0.05 + sat((mg - h) / 30) * 0.2;
      if (!w.terrain.empty) for (const t of [0.8, 1.6, 2.6, 4, 6]) { const g = this.ground(w, a.pos.x + d.x * V * t, a.pos.z + d.z * V * t); if (g > 1) need = Math.max(need, Math.min(0.9, (g + 40 - a.pos.y) / (V * t))); }
      if (d.y < need) { if (T?.k === 'looping') this.trick = T = null; this.pull = true; x *= 0.3; y = 0; U.set(0, 1, 0).addScaledVector(d, -d.y); if (U.lengthSq() < 1e-6) U.copy(up); U.normalize(); R.crossVectors(d, U); const k = clamp((need - d.y) * 5, 0.2, 1) * qm * dt; d.applyAxisAngle(R, k); up.applyAxisAngle(R, k); }
    }
    // Repère horizontal, inclinaison
    U.set(0, 1, 0).addScaledVector(d, -d.y); const l = U.length(), steep = l < 0.25; if (l > 1e-3) U.divideScalar(l); else U.copy(up); R.crossVectors(d, U); const bank = Math.atan2(up.dot(R), up.dot(U)), over = y > 0.35 && Math.abs(x) < 0.35 && !this.pull && (Math.abs(bank) > 1.4 || Math.abs(d.y) > 0.4);
    const gl = this.assist && app && a.speed < 110 ? this.glide(w) : null, path = gl && gl.d > 0 && gl.d < 4200 ? gl : null, line = path && Math.abs(x) < 0.04 ? clamp(wrapPi(path.s.heading + clamp(-path.dx / 260, -0.3, 0.3) - a.heading) * 1.6, -0.5, 0.5) : 0;
    const e = wrapPi(expo(x, 1.3) * 1.3 + line - bank), p = steep || over ? expo(x, 1.4) * K.roll * 0.7 : clamp(e * 5, -K.roll, K.roll), dr = p * dt; R.crossVectors(d, up); up.multiplyScalar(Math.cos(dr)).addScaledVector(R, Math.sin(dr));
    // Virage à plat, puis cabrage dans le plan de l'appareil
    const ty = -Math.sin(bank) * K.turn * sat(up.y * 5) * (path ? 0.5 : 1) * dt; d.applyAxisAngle(YAX, ty); up.applyAxisAngle(YAX, ty); let q = expo(y, 1.5) * qm; if (T?.k === 'looping') { T.a += q * dt; if (T.a >= TAU) this.trick = null; } const c = Math.cos(q * dt), s = Math.sin(q * dt); L.copy(d); d.multiplyScalar(c).addScaledVector(up, s); up.multiplyScalar(c).addScaledVector(L, -s);
    // Manche lâché : palier, ou pente d'appontage
    if (!this.pull && Math.abs(y) < 0.05 && up.y > 0 && (path || Math.abs(d.y) < 0.16)) { const want = path ? clamp(-0.061 - path.dy / Math.max(260, path.d * 0.6), -0.17, 0.06) : 0, k = clamp((want - d.y) * 1.8, -0.35, 0.35) * dt; U.set(0, 1, 0).addScaledVector(d, -d.y).normalize(); R.crossVectors(d, U); d.applyAxisAngle(R, k); up.applyAxisAngle(R, k); }
    d.normalize(); up.addScaledVector(d, -up.dot(d)).normalize();
    // Vitesse : elle suit la manette, la pente ne joue qu'un peu
    const t = this.fuel <= 0 ? 0 : this.thr, top = P.vmax * (a.hp < 40 ? 0.75 : 1), vt = path && t < 0.5 ? Math.max(K.slow * 1.08, P.vs * 1.3) : t > 0.9 ? lerp(top * 0.82, top, (t - 0.9) * 10) : lerp(K.slow, top * 0.82, t / 0.9); a.speed = clamp(V + (clamp((vt - V) * 0.5, -26, 34) - G * 0.55 * d.y - Math.abs(q) * 5) * dt, K.slow * 0.85, P.vmax * 1.15);
    a.vel.copy(d).multiplyScalar(a.speed); a.pos.addScaledVector(a.vel, dt); if (this.spin) { R.crossVectors(d, up); a.pos.addScaledVector(R, this.trick!.dir * Math.sin(Math.abs(this.spin) / 2) * 34 * dt); }
    if (Math.abs(d.x) + Math.abs(d.z) > 0.02) a.heading = Math.atan2(d.x, -d.z); a.pitch = Math.asin(clamp(d.y, -1, 1)); U.set(0, 1, 0).addScaledVector(d, -d.y); if (U.lengthSq() > 0.0025) { U.normalize(); R.crossVectors(d, U); a.bank = Math.atan2(up.dot(R), up.dot(U)); } this.up0.copy(U.lengthSq() > 0.5 ? U : up); this.stall = false; this.n = damp(this.n, 1 + (Math.abs(q) + Math.abs(ty / dt)) * 6.2, 6, dt);
    this.aoa = damp(this.aoa, 0.035 + q * 0.09, 7, dt); const ca = Math.cos(this.aoa), sa = Math.sin(this.aoa); A.copy(d).multiplyScalar(ca).addScaledVector(up, sa); L.copy(up).multiplyScalar(ca).addScaledVector(d, -sa); R.crossVectors(A, L); M.makeBasis(R, L, A.negate()); a.quat.setFromRotationMatrix(M);
  }
  private ground(w: World, x: number, z: number) { return w.terrain.empty ? 0 : Math.max(0, w.terrain.at(x, z)); }
  // ------- Voilure fixe : portance, facteur de charge, traînée, décrochage -------
  private wing(dt: number, w: World) {
    const a = this.a, P = PERF[a.type] ?? PERF.chasseur!, d = this.dir, V = Math.max(a.speed, 15), cg = Math.sqrt(Math.max(0, 1 - d.y * d.y)), hurt = a.hp < 40 ? 0.7 : 1; let x = clamp(this.x, -1, 1), y = clamp(this.y, -1, 1); const nav = (V / P.vs) ** 2;
    // Repère de portance ; au passage de la verticale il se retourne, l'inclinaison suit pour rester continue
    U.set(0, 1, 0).addScaledVector(d, -d.y); const l = U.length(); if (l > 0.05) U.divideScalar(l); else U.copy(this.up0); if (U.dot(this.up0) < 0) a.bank = wrapPi(a.bank + Math.PI); this.up0.copy(U); R.crossVectors(d, U);
    // Assistance : ressource automatique avant la mer, le relief ou un pont trop haut
    const app = this.approach(w); this.gear = app; this.pull = false; if (this.assist && !app) { const na = Math.max(0.35, Math.min(P.nmax * 0.8, nav) - 1), mg = 9 + w.ocean.hs * 0.8, h = a.pos.y - this.ground(w, a.pos.x, a.pos.z), loss = d.y < 0 ? -d.y * V * (0.4 + Math.abs(a.bank) / P.roll) + (V * V * (1 - cg)) / (G * na) : 0; let need = h - loss < mg ? 0.05 + sat((mg - h) / 30) * 0.15 : -9; if (!w.terrain.empty) for (const t of [1, 2, 3, 4.5, 6, 8]) { const g = this.ground(w, a.pos.x + d.x * V * t, a.pos.z + d.z * V * t); if (g > 1) need = Math.max(need, (g + 45 - a.pos.y) / (V * t)); } if (d.y < need) { this.pull = true; y = Math.max(y, clamp((need - d.y) * 9, 0.25, 1)); x *= 0.35; } }
    // Présentation à l'appontage : manche lâché, l'assistance suit l'axe et la pente ; la vitesse reste au pilote
    const gl = this.assist && app && a.speed < 100 ? this.glide(w) : null, path = gl && gl.d > 0 && gl.d < 4200 ? gl : null, line = path && Math.abs(x) < 0.04 ? clamp(wrapPi(path.s.heading + clamp(-path.dx / 260, -0.3, 0.3) - a.heading) * 2.2, -0.5, 0.5) : 0;
    const inv = Math.abs(a.bank) > 1.75, want = inv && y > 0.5 && Math.abs(x) < 0.3 ? Math.sign(a.bank) * Math.PI : expo(x, 1.45) * P.bank + line, auth = clamp(V / (P.vs * 1.7), 0.35, 1); a.bank = wrapPi(a.bank + clamp(wrapPi(want - a.bank) * 5.5, -P.roll, P.roll) * auth * dt);
    const cb = Math.cos(a.bank); let n0 = cb > 0.16 ? Math.min(cg / cb, P.nmax * 0.92) : 0.5; if (path && Math.abs(y) < 0.04) n0 += clamp(((clamp(-0.061 - path.dy / Math.max(260, path.d * 0.6), -0.17, 0.06) - d.y) * V * 0.9) / G, -0.8, 1); else if (Math.abs(y) < 0.04 && Math.abs(d.y) < 0.09 && cb > 0.4) n0 += clamp((-d.y * V * 0.7) / G, -1, 1) / Math.max(cb, 0.35); const ye = expo(y, 1.35), nw = ye >= 0 ? n0 + ye * (P.nmax - n0) : n0 + ye * (n0 + 2.2), lim = Math.min(P.nmax, nav); this.stall = V < P.vs * 1.12 || (nw > nav * 1.04 && nav < 2.2); this.n = damp(this.n, clamp(nw, -Math.min(2.2, nav * 0.6), lim), 7, dt);
    A.copy(U).multiplyScalar(cb).addScaledVector(R, Math.sin(a.bank)).multiplyScalar(this.n * G); A.y -= G; const along = -G * d.y, T = this.fuel <= 0 ? 0 : P.thrust * hurt * (this.thr < 0.9 ? (this.thr / 0.9) * 0.66 : 0.66 + (this.thr - 0.9) * 3.4), k0 = (P.thrust / (P.vmax * P.vmax)) * (this.thr < 0.04 ? 2.8 : 1) * (this.gear ? 1.7 : 1), D = k0 * V * V + (P.ind * this.n * this.n) / (V * V);
    A.addScaledVector(d, -A.dot(d)); d.addScaledVector(A, dt / V).normalize(); a.speed = Math.max(12, V + (T - D + along) * dt); if (this.stall && V < P.vs) a.bank += Math.sin(a.t * 3.1) * 0.35 * dt;
    a.vel.copy(d).multiplyScalar(a.speed); a.pos.addScaledVector(a.vel, dt); a.heading = Math.atan2(d.x, -d.z); a.pitch = Math.asin(clamp(d.y, -1, 1));
    // Assiette : l'incidence s'ajoute dans le plan de portance
    this.aoa = damp(this.aoa, clamp(this.n / Math.max(nav, 0.3), -0.6, 1.15) * 13 * DEG, 8, dt); U.set(0, 1, 0).addScaledVector(d, -d.y); if (U.lengthSq() > 0.0025) U.normalize(); else U.copy(this.up0); R.crossVectors(d, U); const s = Math.sin(a.bank), c = Math.cos(a.bank), ca = Math.cos(this.aoa), sa = Math.sin(this.aoa); L.copy(U).multiplyScalar(c).addScaledVector(R, s); A.copy(d).multiplyScalar(ca).addScaledVector(L, sa); L.multiplyScalar(ca).addScaledVector(d, -sa); R.crossVectors(A, L); M.makeBasis(R, L, A.negate()); a.quat.setFromRotationMatrix(M);
  }
  /** Présentation à l'appontage : derrière un porte-avions ami, dans l'axe, à vitesse réduite. */
  private approach(w: World) { const a = this.a; if (a.speed > 125) return false; for (const s of w.ships) if (s.side === a.side && s.alive && s.spec.id === 'porteavions') { const l = s.toLocal(a.pos, L), f = -l.z; if (f < 160 && f > -4200 && Math.abs(l.x) < 45 + Math.max(0, -f - 150) * 0.22 && a.pos.y < 420 && Math.abs(wrapPi(a.heading - s.heading)) < 0.6) return true; } return false; }
  /** Écarts à la pente d'appontage, pour le viseur : latéral, vertical, distance au premier brin. */
  glide(w: World): { s: Ship; dx: number; dy: number; d: number } | null { const a = this.a; if (this.heli) return null; let b: Ship | null = null, bd = 14000; for (const s of w.ships) if (s.side === a.side && s.alive && s.spec.id === 'porteavions') { const d = dist2d(s.pos, a.pos); if (d < bd) { bd = d; b = s; } } if (!b) return null; const l = b.toLocal(a.pos, L), d = -110 + l.z; /* distance avant la zone de touche */ if (d < -30 || Math.abs(wrapPi(a.heading - b.heading)) > 1) return null; return { s: b, dx: l.x + 3, dy: a.pos.y - (b.pos.y + FLIGHT_DECK + 2 + Math.max(0, d) * 0.061), d }; }
  // ------- Voilure tournante : vitesse commandée, stationnaire automatique -------
  private rotor(dt: number, w: World) {
    const a = this.a, arc = this.arcade, vm = (HMAX[a.type] ?? 60) * (arc ? 1.15 : 1), hx = Math.sin(a.heading), hz = -Math.cos(a.heading), vf = a.vel.x * hx + a.vel.z * hz, vr = a.vel.x * -hz + a.vel.z * hx, x = expo(clamp(this.x, -1, 1), 1.3), y = expo(clamp(this.y, -1, 1), 1.2), P = this.pad(w), bx = P ? P.s.vel : { x: 0, z: 0 }, bf = bx.x * hx + bx.z * hz, br = bx.x * -hz + bx.z * hx;
    const af = clamp(((y >= 0 ? y * vm : y * (arc ? 32 : 18)) + (Math.abs(y) < 0.05 ? bf : 0) - vf) / (arc ? 0.5 : 1.3), arc ? -28 : -6.5, arc ? 20 : 4.8) * (a.hp < 40 ? 0.75 : 1), ar = clamp((br - vr) / (arc ? 0.3 : 0.7), arc ? -70 : -7, arc ? 70 : 7); this.om = damp(this.om, x * (arc ? lerp(1.9, 1.05, sat(Math.abs(vf) / vm)) : lerp(1.15, 0.5, sat(Math.abs(vf) / vm))), arc ? 8 : 4, dt); a.heading = wrapPi(a.heading + this.om * dt); a.vel.x += (hx * af - hz * ar) * dt; a.vel.z += (hz * af + hx * ar) * dt;
    const g = P ? P.y : this.ground(w, a.pos.x, a.pos.z), min = P ? 0 : g + 6 + w.ocean.hs * 0.7; let vy: number; if (Math.abs(this.climb) > 0.02) { this.hold = null; vy = this.climb * (this.climb > 0 ? (arc ? 18 : 10) : P ? 5 : arc ? 16 : 8); } else { this.hold ??= a.pos.y; vy = clamp((this.hold - a.pos.y) * 0.8, -4, 5); } this.pull = false; if (this.assist && !P) { let need = min; if (!w.terrain.empty) for (const t of [1.5, 3, 5, 7]) need = Math.max(need, this.ground(w, a.pos.x + a.vel.x * t, a.pos.z + a.vel.z * t) + 22); if (a.pos.y < need) { vy = Math.max(vy, Math.min(11, (need - a.pos.y) * 1.1)); this.hold = null; this.pull = a.pos.y < need - 4; } } if (this.fuel <= 0) vy = Math.min(vy, -5); a.vel.y += clamp((vy - a.vel.y) / (arc ? 0.22 : 0.5), arc ? -45 : -7, arc ? 45 : 8) * dt;
    a.pos.addScaledVector(a.vel, dt); a.speed = Math.hypot(a.vel.x, a.vel.z); this.dir.copy(a.vel).normalize(); a.pitch = damp(a.pitch, arc ? clamp(-af * 0.008 - (0.13 * vf) / vm, -0.24, 0.24) : clamp((-af / G) * 0.9 - (0.12 * vf) / vm, -0.42, 0.42), arc ? 4.5 : 3.4, dt); a.bank = damp(a.bank, arc ? clamp(x * (0.1 + 0.5 * sat(vf / 45)), -0.6, 0.6) : clamp(((vf * this.om) / G) * 0.95 + x * 0.05, -0.95, 0.95), 4, dt); this.up.set(0, 1, 0); a.quat.setFromEuler(E.set(a.pitch, -a.heading, -a.bank)); this.n = 1 / Math.max(0.3, Math.cos(a.bank)); this.stall = false; this.dip = this.dip && a.speed < 5 && a.pos.y < 45 && a.type === 'helico'; a.dipping = this.dip && a.pos.y < 40; this.gear = true;
  }
  private pad(w: World): { s: Ship; y: number } | null { const a = this.a; for (const s of w.ships) if (s.side === a.side && s.alive) { const d = deckAt(s, a.pos); if (d && a.pos.y > d.y - 1.5 && a.pos.y < d.y + 45) return { s, y: d.y + 1.6 }; } return null; }
  /** Contacts : pont (appontage), coque, mer, sol. */
  private contact(w: World, prev: THREE.Vector3): boolean {
    const a = this.a; for (const s of w.ships) { if (s.gone || s.submerged || Math.hypot(s.pos.x - a.pos.x, s.pos.z - a.pos.z) > s.spec.L * 0.55 + 20 || a.pos.y > s.pos.y + 75) continue; const D = s.side === a.side && a.t > this.free ? deckAt(s, a.pos) : null; if (s === a.home && a.t < this.free) continue;
      if (D) { const top = D.y + 1.8; if (a.pos.y <= top && prev.y > D.y - 2.5) { const v = s.vel, rel = Math.hypot(a.vel.x - v.x, a.vel.z - v.z); if (this.heli) { if (a.vel.y < -7 || rel > 14) { this.crash(w, s); return true; } if (this.climb <= 0) { if (rel < 7) { this.land(w, s); return true; } a.vel.y = Math.max(0, a.vel.y); } a.pos.y = top; return false; } const al = Math.abs(wrapPi(a.heading - s.heading)); if (a.vel.y < -12 || Math.abs(a.bank) > 0.6) { this.crash(w, s); return true; } a.pos.y = top; if (rel < 95 && al < 0.45 && D.f < 70) { this.land(w, s); return true; } this.warn(rel >= 95 ? 'Trop vite. Remettez les gaz et représentez-vous.' : 'Trop long. Remettez les gaz et représentez-vous.', w); this.dir.y = 0.035; this.dir.normalize(); return false; } }
      const p = s.sweep(prev, a.pos); if (p) { if (a.vel.length() < 9 && this.heli) { a.vel.multiplyScalar(-0.4); a.pos.copy(prev); return false; } s.hit(p, { dmg: a.type === 'chasseur' ? 520 : 200, pen: 18, blast: 11, from: a.home.id, label: 'appareil' }, w); this.crash(w, s); return true; } }
    const g = this.ground(w, a.pos.x, a.pos.z), sea = g > 0 ? g : w.ocean.height(a.pos.x, a.pos.z, 1); if (a.pos.y < sea + (this.heli ? 1.2 : 1.6)) { this.crash(w, null, g > 0); return true; }
    const H = w.terrain.size / 2 + 9000; if (Math.abs(a.pos.x) > H || Math.abs(a.pos.z) > H) this.warn('Vous quittez la zone de combat. Faites demi-tour.', w); return false;
  }
  private crash(w: World, s: Ship | null, land = false) { const a = this.a; a.dead = true; a.gone = true; a.hp = 0; this.result = 'perdu'; if (s || land) w.emit({ t: s ? 'missile-hit' : 'ground-hit', pos: a.pos.clone(), size: 1.6 }); else { w.emit({ t: 'splash', pos: a.pos.clone().setY(0), cal: 300 }); w.emit({ t: 'air-burst', pos: a.pos.clone(), size: 1 }); } w.log(0, `${a.spec.name} perdu${s ? ` contre ${s.name}` : land ? ' au sol' : ' en mer'}. Pilote récupéré.`, 2); }
  private land(w: World, s: Ship) { const a = this.a; a.gone = true; this.result = 'pose'; this.deck = s; s.air[a.type] = (s.air[a.type] ?? 0) + 1; w.log(0, `${a.spec.name} posé sur ${s.name}.`, 1, s.id); w.emit({ t: 'catapult', pos: a.pos.clone(), ship: s.id }); }
  // ------- Menaces et contre-mesures -------
  threats(w: World): Missile[] { const id = this.a.id; return w.missiles.filter(m => m.target === id && m.w.kind === 'sam' && !m.dead).sort((p, q) => p.pos.distanceToSquared(this.a.pos) - q.pos.distanceToSquared(this.a.pos)); }
  flare(w: World): boolean { const a = this.a; if (this.flares <= 0 || w.time - this.flareT < 0.8 || a.state === 'pont') return false; this.flares--; this.flareT = w.time; w.emit({ t: 'flare', pos: a.pos.clone(), dir: a.vel.clone() }); for (const m of this.threats(w)) if (m.pos.distanceTo(a.pos) < 3600 && w.rng.chance(0.42)) m.target = 0; return true; }
  /** Probabilité qu'un missile qui arrive fasse but : un vol en ligne droite est presque condamné, une évasive serrée au bon moment y échappe souvent. */
  exposed(w: World) { const a = this.a, g = this.heli ? Math.abs(this.om) * 2.2 + a.speed / 60 : Math.abs(this.n); return (w.time - this.trickT < 0.6 ? 0.35 : 1) * 0.84 * lerp(1, 0.3, sat((g - 1.8) / 4.4)) * (w.time - this.flareT < 3 ? 0.5 : 1) * (a.pos.y < 45 ? 0.62 : 1); }
  // ------- Armes -------
  /** Cibles possibles pour l'arme choisie, telles que la flotte les détecte. */
  targets(w: World, arm = this.arm): { id: number; x: number; y: number; z: number; d: number; off: number; t?: Track }[] {
    const a = this.a, f = this.nose(new THREE.Vector3()), out: ReturnType<Flight['targets']> = [], add = (id: number, x: number, y: number, z: number, t?: Track) => { A.set(x - a.pos.x, y - a.pos.y, z - a.pos.z); const d = A.length(); out.push({ id, x, y, z, d, off: A.angleTo(f), t }); }; const air = arm === 'aam', sub = arm === 'torp';
    for (const t of w.tracks[a.side].values()) { if (air ? t.kind !== 'avion' && t.kind !== 'missile' : sub ? t.kind !== 'sous-marin' && t.kind !== 'surface' : t.kind !== 'surface' && !(arm === 'canon' && t.kind === 'avion')) continue; const e = w.ent(t.id); if (!e || e.dead || e.gone || e.sinking || (t.kind === 'missile' && e.w?.kind !== 'ssm')) continue; add(t.id, t.x, t.kind === 'surface' ? (e.spec?.D ?? 8) * 0.8 : t.y, t.z, t); }
    if (!air && !sub) for (const s of w.sites) if (s.side !== a.side && !s.dead) add(s.id, s.pos.x, s.pos.y + 6, s.pos.z); return out;
  }
  private valid(w: World) { const t = this.targets(w).find(t => t.id === this.target); if (!t) this.target = 0; return !!t; }
  private score(t: { d: number; off: number; t?: Track }) { return t.off * 9000 + t.d * 0.55 + (t.t?.kind === 'sous-marin' ? -6000 : 0); }
  pick(w: World) { const c = this.targets(w).filter(t => t.d < ARMS[this.arm].range * 1.8 && t.off < 1.1).sort((p, q) => this.score(p) - this.score(q))[0]; this.target = c?.id ?? 0; }
  cycle(w: World, dir = 1) { const c = this.targets(w).filter(t => t.d < 45000).sort((p, q) => this.score(p) - this.score(q)); if (!c.length) return false; const i = c.findIndex(t => t.id === this.target); this.target = c[(i + dir + c.length) % c.length].id; return true; }
  select(k: Arm, w: World) { if (this.arms[k] === undefined) return; this.arm = k; if (!this.valid(w)) this.pick(w); }
  /** Pourquoi l'arme choisie ne peut pas partir ('' = prête). */
  block(w: World): string {
    const a = this.a, k = this.arm; if (a.state === 'pont') return 'encore sur le pont'; if (!(this.arms[k]! > 0)) return 'plus de munitions'; if (k === 'nuke') return w.nukes.busy ? 'une explosion est en cours' : ''; if (k === 'canon' || (k === 'bombe' && this.cd <= 0)) return ''; if (this.cd > 0) return 'rechargement'; const t = this.targets(w).find(t => t.id === this.target);
    if (k === 'torp') return a.pos.y > 160 ? 'descendez sous 160 mètres' : a.speed > 90 ? 'ralentissez' : ''; if (!t) return 'aucune cible désignée'; if (t.d > ARMS[k].range) return 'hors de portée'; if (t.d < (k === 'aam' ? 350 : 700)) return 'trop près'; if (t.off > (k === 'aam' ? 1.05 : 0.95)) return 'cible hors du secteur avant'; if (k !== 'aam' && a.pos.y < 18) return 'trop bas'; return '';
  }
  /** Tire un missile, une bombe ou une torpille. Renvoie l'empêchement éventuel. */
  shoot(w: World): string {
    const a = this.a, k = this.arm, e = this.block(w); if (e) return e; if (k === 'canon') return ''; if (k === 'nuke') { const m = w.nukes.drop(a, this.target); if (!m) this.arms.nuke = 0; return m; } const done = this.release(w, k); if (w.pace > 1) this.cd = PAUSE[k] ?? this.cd; return done;
  }
  private release(w: World, k: Arm): string {
    const a = this.a; this.arms[k]!--; this.shots++; const t = this.targets(w).find(t => t.id === this.target), o = a.pos.clone().addScaledVector(A.set(0, -1.6, 0).applyQuaternion(a.quat), 1), f = this.nose(new THREE.Vector3()), V = Math.max(a.speed, 40);
    if (k === 'bombe') { const h = this.homing(w); this.cd = 0.35; w.shells.push({ pos: o.clone(), prev: o.clone(), vel: a.vel.clone(), k: BOMBK, w: WEAPONS.bombe, from: a.home.id, side: a.side, t: 0, id: newId(), tracer: false, guide: h, by: this }); w.emit({ t: 'drop', pos: o }); return ''; }
    if (k === 'torp') { this.cd = 3; const s = t && t.d < 6000 ? t : null; const T = w.addTorp(WEAPONS.tl, o, a.heading, a.side, a.home.id, s?.id ?? 0, s?.x ?? a.pos.x + f.x * 1800, s?.z ?? a.pos.z + f.z * 1800); T.seekAt = 0; T.by = this; w.emit({ t: 'drop', pos: o }); return ''; }
    if (k === 'aam') { this.cd = 0.8; const m = w.spawnMissile({ ...WEAPONS.ram, id: 'aam', range: 14000, pk: 0.8, dmg: 60, body: '' }, o, f, a.side, a.home.id, t!.id, t!.x, t!.z); m.t = 1.2; m.speed = V + 60; m.by = this; w.emit({ t: 'launch', pos: o.clone(), dir: f, kind: 'sam', ship: 0 }); return ''; }
    this.cd = 0.9; const lg = k === 'leger', m = w.spawnMissile({ ...WEAPONS.ssm, id: lg ? 'leger' : 'asm', range: ARMS[k].range, dmg: lg ? 300 : a.type === 'dronec' ? 420 : 900, pen: lg ? 70 : 160, blast: lg ? 8 : 15 }, o, f, a.side, a.home.id, t!.id, t!.x, t!.z); m.t = 5; m.speed = Math.max(V, 90); m.state = 'croisiere'; m.by = this; w.stats.missiles[a.side]++; w.emit({ t: 'launch', pos: o.clone(), dir: f, kind: 'ssm', ship: 0 }); return '';
  }
  /** Direction du tir : tourelle stabilisée sous le nez pour l'hélicoptère, axe de l'appareil pour les autres. */
  readonly aim = new THREE.Vector3(0, 0, -1); private aim0 = new THREE.Vector3(0, 0, -1); private aimed = false;
  /** Bouche du canon, repère monde, toujours hors de la cellule. */
  muzzle(out: THREE.Vector3) { const a = this.a; return this.heli ? out.copy(GUN).applyQuaternion(a.quat).add(a.pos).addScaledVector(this.aim, 1.7) : out.set(0, -0.3, -9.4).applyQuaternion(a.quat).add(a.pos); }
  /** L'hélicoptère garde sa tourelle sur la cible, ou vers l'avant : elle ne suit ni le tangage ni les secousses. */
  private lay(dt: number, w: World) {
    const a = this.a, f = this.aim; this.aim0.copy(f); if (!this.heli) { this.nose(f); const l = w.pace > 1 ? this.lead(w) : null; if (l) { l.sub(a.pos).normalize(); const q = l.angleTo(f); if (q < SWING) f.copy(l); else if (q < BLIND) f.lerp(l, SWING / q).normalize(); } if (!this.aimed) { this.aimed = true; this.aim0.copy(f); } return; }
    let yaw = 0, el = -clamp((a.pos.y - 4) / 750, 0.03, 0.5); const l = this.lead(w), e = l ?? (this.arm === 'canon' ? w.ent(this.target)?.pos : null); if (e && e.distanceTo(a.pos) < 3200) { A.copy(e).sub(a.pos); const y = wrapPi(Math.atan2(A.x, -A.z) - a.heading), p = Math.atan2(A.y, Math.hypot(A.x, A.z)); if (Math.abs(y) < 1.9) { yaw = y; el = p; } }
    // Débattement : jamais au-dessus du nez ni à travers la cellule
    el = clamp(el, -1.1, a.pitch * Math.cos(yaw) + 0.05); const h = a.heading + yaw, c = Math.cos(el); U.set(Math.sin(h) * c, Math.sin(el), -Math.cos(h) * c); if (!this.aimed) { this.aimed = true; f.copy(U); this.aim0.copy(U); return; }
    // Pointage : par le cap, pour ne jamais balayer l'appareil
    const h0 = Math.atan2(f.x, -f.z), e0 = Math.asin(clamp(f.y, -1, 1)), m = 4.5 * dt, r0 = clamp(wrapPi(h0 - a.heading), -1.95, 1.95), r1 = r0 + clamp(yaw - r0, -m, m), e1 = Math.min(e0 + clamp(el - e0, -m, m), a.pitch * Math.cos(r1) + 0.05), c1 = Math.cos(e1), h1 = a.heading + r1; f.set(Math.sin(h1) * c1, Math.sin(e1), -Math.cos(h1) * c1);
  }
  private pickT = -9; private shot = 0;
  private gun(dt: number, w: World) {
    this.lay(dt, w); const a = this.a, S = WEAPONS.av20; if (!(this.trigger && this.arm === 'canon' && (this.arms.canon ?? 0) > 0)) { this.acc = 0; return; } if (w.pace > 1 && !w.ent(this.target) && w.time - this.pickT > 0.4) { this.pickT = w.time; this.pick(w); } const T0 = this.acc; this.acc += dt * 30; const mz = this.muzzle(new THREE.Vector3()), n = Math.floor(this.acc), home = w.pace > 1 && this.lead(w) ? this.target : 0;
    for (let i = 1; i <= n && this.arms.canon! > 0; i++) {
      // Instant du départ dans le pas : la balle a déjà parcouru `age` seconde depuis la bouche, dans la direction pointée à cet instant
      this.arms.canon!--; const age = dt * (1 - clamp((i - T0) / (dt * 30), 0, 1)), v = this.aim.clone().lerp(this.aim0, dt > 0 ? age / dt : 0).normalize(), dir = v.clone(); v.x += w.rng.gauss() * 0.0018; v.y += w.rng.gauss() * 0.0018; v.z += w.rng.gauss() * 0.0018; v.normalize().multiplyScalar(S.v0!); const o = mz.clone().addScaledVector(v, age); v.add(a.vel);
      w.shells.push({ pos: o, prev: mz.clone(), vel: v, k: shellK(20) * 0.55, w: S, from: a.home.id, side: a.side, t: age, id: newId(), tracer: this.shot++ % 2 === 0, by: this, seek: home }); if (this.shot % 3 === 0) w.emit({ t: 'rafale', pos: mz.clone(), dir, id: a.id }); w.stats.shots[a.side]++;
    }
    this.acc -= n;
  }
  /** Point d'impact prévu d'une bombe lâchée maintenant. */
  impact(w: World): { x: number; y: number; z: number; t: number } { const p = this.a.pos.clone(), v = this.a.vel.clone(); let t = 0; const dt = 0.06; while (t < 60) { const s = v.length(); v.multiplyScalar(1 - BOMBK * s * Math.exp(-Math.max(0, p.y) / 9000) * dt); v.y -= G * dt; p.addScaledVector(v, dt); t += dt; if (p.y < (w.terrain.empty ? 0 : Math.max(0, w.terrain.at(p.x, p.z))) + 6) break; } return { x: p.x, y: p.y, z: p.z, t }; }
  /** Navire que la bombe peut encore rejoindre : la cible désignée si elle est près du point d'impact, sinon le plus proche. */
  homing(w: World): number { const i = this.impact(w), far = (e: any, id: number) => { const v = e.vel ?? { x: 0, z: 0 }; return Math.hypot(e.pos.x + v.x * i.t - i.x, e.pos.z + v.z * i.t - i.z) - (id === this.target ? 260 : 0); }; let b = 0, bd = 420; for (const t of this.targets(w, 'bombe')) { const e = w.ent(t.id); if (!e) continue; const d = far(e, t.id); if (d < bd) { bd = d; b = t.id; } } return b; }
  /** But futur pour le canon : direction à viser, ou null hors de portée. */
  lead(w: World): THREE.Vector3 | null { const a = this.a, e = w.ent(this.target); if (!e || e.dead || e.gone || (e instanceof Site && w.pace <= 1) || this.arm !== 'canon') return null; const d = e.pos.distanceTo(a.pos); if (d > 2600) return null; const v = e.vel ?? { x: 0, y: 0, z: 0 }; let t = d / WEAPONS.av20.v0!; const p = new THREE.Vector3(); for (let i = 0; i < 3; i++) { p.set(e.pos.x + (v.x - a.vel.x) * t, e.pos.y + ((v.y ?? 0) - a.vel.y) * t + 0.5 * G * t * t + (e.spec?.D ? e.spec.D * 0.6 : e instanceof Site ? 6 : 0), e.pos.z + (v.z - a.vel.z) * t); t = p.distanceTo(a.pos) / WEAPONS.av20.v0!; } return p; }
}
/** Tourelle de l'hélicoptère, sous le nez. */
export const GUN = new THREE.Vector3(0, -1.25, -4.5);
const BOMBK = 0.00006;
