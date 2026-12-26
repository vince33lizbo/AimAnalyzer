// Bombe nucléaire : largage par le bombardier du joueur, chute sous parachute, explosion, souffle et raz de marée. Arme d'arcade, réservée au joueur.
import * as THREE from 'three';
import type { Aircraft } from './air';
import { bearing, dist2d, sat, smooth } from './core';
import { type Ship, newId } from './ship';
import type { World } from './world';
/** Réglages (mètres, secondes). `heart` : plein effet ; `far` : au-delà, plus aucun dégât. */
export const NUKE = { heart: 400, far: 1800, shock: 520, wave: 110, waveW: 95, waveLife: 38, /** hauteur de l'explosion */ burst: 60, /** parachute : vitesse de chute et temps de freinage */ fall: 78, brake: 2.4, /** la bombe se rabat sur la cible désignée si elle tombe à moins de */ pull: 700, /** délai après l'explosion avant un nouveau largage */ rest: 25, /** part du souffle subie par les amis */ mercy: 0.35 };
export interface NukeShot { id: number; side: number; from: number; target: number; pos: THREE.Vector3; vel: THREE.Vector3; o: THREE.Vector3; g: THREE.Vector3; t: number; T: number; /** secondes depuis l'explosion, -1 en chute */ b: number; done: Set<number>; /** ennemis atteints */ foes: Ship[] }
export interface NukeState { on: boolean; used: number }
const P = new THREE.Vector3();
/** Part de l'effet à la distance d. */
export const nukeK = (d: number) => 1 - smooth(NUKE.heart, NUKE.far, d);
/** Un petit bâtiment n'y survit pas ; un cuirassé ou un porte-avions perd environ les deux tiers de sa coque. */
export const nukeDmg = (hp: number, k: number) => k * (5200 + 0.5 * hp);
/** Mètres perdus après t secondes de chute sous parachute. */
const sink = (t: number) => NUKE.fall * (t - NUKE.brake * (1 - Math.exp(-t / NUKE.brake)));
export class Nukes {
  st: NukeState = { on: false, used: 0 }; shot: NukeShot | null = null;
  constructor(private w: World) {}
  /** Bombe en l'air ou explosion trop récente. */
  get busy() { return !!this.shot && this.shot.b < NUKE.rest; }
  step(dt: number) { const s = this.shot; if (s) { if (s.b < 0) this.fly(s, dt); else this.blast(s, dt); } }
  /** Point d'explosion d'une bombe lâchée maintenant, et durée de sa chute. */
  impact(a: { pos: THREE.Vector3; vel: THREE.Vector3 }): { x: number; z: number; T: number } { const h = Math.max(20, a.pos.y - NUKE.burst); let T = h / NUKE.fall + NUKE.brake; for (let i = 0; i < 6; i++) T -= (sink(T) - h) / (NUKE.fall * (1 - Math.exp(-T / NUKE.brake)) + 1); const k = NUKE.brake * (1 - Math.exp(-T / NUKE.brake)); return { x: a.pos.x + a.vel.x * k, z: a.pos.z + a.vel.z * k, T }; }
  /** Navires pris dans le souffle autour d'un point : ennemis détectés, puis amis. */
  around(side: 0 | 1, p: { x: number; z: number }) { let foes = 0, allies = 0; for (const s of this.w.ships) if (s.alive && !s.submerged && nukeK(dist2d(s.pos, p)) > 0.12) { if (s.side === side) allies++; else if (this.w.track(side, s.id)) foes++; } return { foes, allies }; }
  drop(a: Aircraft, target = 0): string {
    const w = this.w; if (!this.st.on) return 'arme nucléaire non autorisée'; if (this.busy) return 'une explosion est en cours'; if (a.pos.y < 250) return 'montez au-dessus de 250 mètres'; const i = this.impact(a), T = w.ent(target), near = T && !T.dead && !T.gone && dist2d(T.pos, i) < NUKE.pull;
    this.st.used++; this.shot = { id: newId(), side: a.side, from: w.player?.alive ? w.playerId : a.home.id, target: near ? target : 0, pos: a.pos.clone(), vel: a.vel.clone(), o: a.pos.clone(), g: new THREE.Vector3(i.x, NUKE.burst, i.z), t: 0, T: i.T, b: -1, done: new Set(), foes: [] }; w.emit({ t: 'nuke-tir', pos: a.pos.clone() }); return '';
  }
  /** Chute freinée : la bombe perd vite sa vitesse, le bombardier a le temps de s'éloigner. */
  private fly(s: NukeShot, dt: number) {
    const T = s.target ? this.w.ent(s.target) : null; if (T && !T.gone) { s.g.x = T.pos.x; s.g.z = T.pos.z; } s.t = Math.min(s.T, s.t + dt); const u = (1 - Math.exp(-s.t / NUKE.brake)) / (1 - Math.exp(-s.T / NUKE.brake)), q = sat(s.t / s.T), m = u * (1 - 0.4 * q) + 0.4 * q * q; P.copy(s.pos);
    s.pos.set(s.o.x + (s.g.x - s.o.x) * m, Math.max(NUKE.burst, s.o.y - sink(s.t)), s.o.z + (s.g.z - s.o.z) * m); if (dt > 0) s.vel.copy(s.pos).sub(P).divideScalar(dt); if (s.t >= s.T) { s.b = 0; s.pos.copy(s.g); this.w.emit({ t: 'nuke', pos: s.g.clone(), from: s.from }); this.clear(s); }
  }
  /** Tout ce qui vole ou file près du point zéro disparaît aussitôt. */
  private clear(s: NukeShot) { const w = this.w, near = (p: { x: number; z: number }) => dist2d(p, s.g) < 1300; for (const m of w.missiles) if (near(m.pos)) m.dead = true; for (const m of w.torps) if (near(m.pos)) m.dead = true; for (const m of w.mines) if (near(m.pos)) m.dead = true; w.siteDamage(s.g, 12000, 700, s.from); }
  private blast(s: NukeShot, dt: number) {
    const w = this.w; s.b += dt; const R = 200 + s.b * NUKE.shock, r = 120 + s.b * NUKE.wave, k = 1 - s.b / NUKE.waveLife; w.ocean.pulse = k > 0 ? { x: s.g.x, z: s.g.z, r, w: NUKE.waveW, a: 15 * sat(s.b * 1.5) * Math.exp(-r / 1700) * Math.sqrt(k) } : null; if (k <= 0) { if (s.b > 100) this.shot = null; return; } if (R > NUKE.far + 800) return;
    for (const q of w.ships) if (q.alive && !s.done.has(q.id)) { const d = dist2d(q.pos, s.g); if (d < R) { s.done.add(q.id); const e = nukeK(d) * (q.submerged ? 0.3 : 1) * (q.side === s.side ? NUKE.mercy : 1); if (e > 0.02) this.strike(s, q, e); } }
    for (const a of w.air) if (!a.dead && !s.done.has(a.id)) { const d = a.pos.distanceTo(s.g); if (d < R) { s.done.add(a.id); if (d < NUKE.far && !a.ctl) a.damage(a.spec.hp * 2.2 * nukeK(d * 0.85), w, a.side === s.side ? 0 : s.from); } }
  }
  private strike(s: NukeShot, q: Ship, k: number) {
    const w = this.w, dmg = nukeDmg(q.spec.hp, k), src = w.ship(s.from), foe = q.side !== s.side; q.hp -= dmg; q.hits++; q.lastHitT = w.time; q.lastHitBy = foe ? s.from : 0; q.flash = 0.6; if (src && foe) src.dealt += dmg; if (foe) s.foes.push(q);
    if (!q.submerged) { for (const m of q.mods) if (m.type === 'radar' || m.type === 'passerelle' || m.type === 'mount') m.hp = Math.max(0, m.hp - k * w.rng.range(0.3, 0.8)); for (const c of q.sections) if (w.rng.chance(k * 0.6)) c.fire = Math.max(c.fire, 0.12 + 0.4 * k); }
    const b = bearing(q.pos.x, q.pos.z, s.g.x, s.g.z) - q.heading; q.wr -= Math.sin(b) * 0.1 * k * Math.min(1, 12000 / q.spec.disp); w.emit({ t: 'nuke-souffle', pos: q.pos.clone(), ship: q.id, k }); if (!foe) w.log(q.side, `${q.name} pris dans l’explosion nucléaire !`, 3, q.id);
  }
}
