// Arme nucléaire : jauge, vol du missile, explosion, souffle et raz de marée. Arme d'arcade, réservée au joueur.
import * as THREE from 'three';
import { bearing, clamp, dist2d, sat, smooth } from './core';
import { type Ship, newId } from './ship';
import type { World } from './world';
/** Réglages (mètres, secondes). `heart` : plein effet ; `far` : au-delà, plus aucun dégât. */
export const NUKE = { heart: 400, far: 1800, safe: 2000, range: 32000, shock: 520, wave: 110, waveW: 95, waveLife: 38, /** temps de combat pour une charge complète, sans aucun coup au but */ load: 600, /** ralentissement de la charge à chaque emploi */ slow: 1.5 };
export interface NukeShot { id: number; side: number; from: number; target: number; pos: THREE.Vector3; vel: THREE.Vector3; o: THREE.Vector3; g: THREE.Vector3; t: number; T: number; /** secondes depuis l'explosion, -1 en vol */ b: number; done: Set<number>; /** ennemis atteints */ foes: Ship[] }
export interface NukeState { ch: number; used: number; max: number }
/** Groupe visé : navire au centre, ennemis et amis pris dans le souffle. */
export interface NukeAim { id: number; x: number; z: number; n: number; allies: number; score: number }
const P = new THREE.Vector3();
/** Part de l'effet à la distance d. */
export const nukeK = (d: number) => 1 - smooth(NUKE.heart, NUKE.far, d);
/** Un petit bâtiment n'y survit pas ; un cuirassé ou un porte-avions perd environ les deux tiers de sa coque. */
export const nukeDmg = (hp: number, k: number) => k * (5200 + 0.5 * hp);
export class Nukes {
  st: NukeState = { ch: 0, used: 0, max: 0 }; shot: NukeShot | null = null; private lost = -1; private mine = { id: 0, dealt: 0, kills: 0 };
  constructor(private w: World) {}
  get left() { return this.st.max - this.st.used; } get ready() { return this.left > 0 && this.st.ch >= 1 && !(this.shot && this.shot.b < 0); }
  step(dt: number) { if (this.left > 0) this.charge(dt); const s = this.shot; if (s) { if (s.b < 0) this.fly(s, dt); else this.blast(s, dt); } }
  /** La jauge monte avec le temps de combat, les dégâts du joueur et les navires ennemis coulés. Chaque emploi ralentit la suivante. */
  private charge(dt: number) {
    const w = this.w, S = this.st, p = w.player, k = 1 / (1 + NUKE.slow * S.used); if (S.ch >= 1) { this.lost = w.stats.lost[1]; this.mark(p); return; } let a = 0; if (w.stats.shots[0] + w.stats.shots[1] > 0) a += dt / NUKE.load;
    if (this.lost < 0) this.lost = w.stats.lost[1]; a += Math.max(0, w.stats.lost[1] - this.lost) * 0.02; this.lost = w.stats.lost[1]; if (p) { if (this.mine.id === p.id) a += Math.max(0, p.dealt - this.mine.dealt) / 40000 + Math.max(0, p.kills - this.mine.kills) * 0.05; this.mark(p); }
    if (this.shot && this.shot.b < 40) a = 0; // les navires coulés par la bombe ne rechargent pas la suivante
    S.ch = Math.min(1, S.ch + a * k);
  }
  private mark(p?: Ship) { if (p) this.mine = { id: p.id, dealt: p.dealt, kills: p.kills }; }
  /** Zones possibles, la plus rentable d'abord. Seuls comptent les navires que le camp détecte. */
  aims(side: 0 | 1, from: { x: number; z: number }): NukeAim[] {
    const w = this.w, E = w.ships.filter(s => s.side !== side && s.alive && !s.submerged && (w.track(side, s.id)?.q ?? 0) > 0.2), out: NukeAim[] = [];
    for (const s of E) { const d = dist2d(s.pos, from); if (d < NUKE.safe || d > NUKE.range) continue; let v = 0, n = 0; for (const o of E) { const k = nukeK(dist2d(o.pos, s.pos)); if (k > 0.12) { n++; v += o.spec.cost * Math.min(1, nukeDmg(o.spec.hp, k) / Math.max(1, o.hp)); } } const allies = w.ships.filter(o => o.side === side && o.alive && nukeK(dist2d(o.pos, s.pos)) > 0.05).length; out.push({ id: s.id, x: s.pos.x, z: s.pos.z, n, allies, score: v - allies * 1500 }); }
    return out.sort((a, b) => b.score - a.score);
  }
  launch(s: Ship, target: number): string {
    const w = this.w, T = w.ship(target); if (this.left <= 0) return 'plus d’arme nucléaire'; if (!this.ready) return 'charge incomplète'; if (!s.alive) return 'navire perdu'; if (!T?.alive) return 'cible perdue'; const d = dist2d(s.pos, T.pos); if (d < NUKE.safe) return 'trop près de vous'; if (d > NUKE.range) return 'hors de portée';
    const o = s.toWorld(0, s.spec.D + 4, 0); if (o.y < 1) o.y = 1; this.st.ch = 0; this.st.used++; this.shot = { id: newId(), side: s.side, from: s.id, target, pos: o.clone(), vel: new THREE.Vector3(0, 40, 0), o, g: new THREE.Vector3(T.pos.x, 60, T.pos.z), t: 0, T: clamp(8 + d / 1500, 10, 20), b: -1, done: new Set(), foes: [] };
    w.emit({ t: 'nuke-tir', pos: o.clone(), ship: s.id }); return '';
  }
  /** Grande cloche : montée à la verticale, piqué sur la cible, qui est suivie jusqu'au bout. */
  private fly(s: NukeShot, dt: number) {
    const T = this.w.ship(s.target); if (T && !T.gone) { s.g.x = T.pos.x; s.g.z = T.pos.z; } s.t += dt; const u = Math.min(1, s.t / s.T) ** 1.55, v = 1 - u, o = s.o, g = s.g, H = clamp(Math.hypot(g.x - o.x, g.z - o.z) * 0.32, 1500, 3000), bx = g.x + (o.x - g.x) * 0.22, bz = g.z + (o.z - g.z) * 0.22, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u; P.copy(s.pos);
    s.pos.set(a * o.x + b * o.x + c * bx + d * g.x, a * o.y + b * (o.y + H) + c * (H * 1.15) + d * g.y, a * o.z + b * o.z + c * bz + d * g.z); if (dt > 0) s.vel.copy(s.pos).sub(P).divideScalar(dt); if (s.t >= s.T) { s.b = 0; s.pos.copy(g); this.w.emit({ t: 'nuke', pos: g.clone(), from: s.from }); this.clear(s); }
  }
  /** Tout ce qui vole ou file près du point zéro disparaît aussitôt. */
  private clear(s: NukeShot) { const w = this.w, near = (p: { x: number; z: number }) => dist2d(p, s.g) < 1300; for (const m of w.missiles) if (near(m.pos)) m.dead = true; for (const m of w.torps) if (near(m.pos)) m.dead = true; for (const m of w.mines) if (near(m.pos)) m.dead = true; w.siteDamage(s.g, 12000, 700, s.from); }
  private blast(s: NukeShot, dt: number) {
    const w = this.w; s.b += dt; const R = 200 + s.b * NUKE.shock, r = 120 + s.b * NUKE.wave, k = 1 - s.b / NUKE.waveLife; w.ocean.pulse = k > 0 ? { x: s.g.x, z: s.g.z, r, w: NUKE.waveW, a: 15 * sat(s.b * 1.5) * Math.exp(-r / 1700) * Math.sqrt(k) } : null; if (k <= 0) { if (s.b > 100) this.shot = null; return; } if (R > NUKE.far + 800) return;
    for (const q of w.ships) if (q.alive && !s.done.has(q.id)) { const d = dist2d(q.pos, s.g); if (d < R) { s.done.add(q.id); const e = nukeK(d) * (q.submerged ? 0.3 : 1); if (e > 0.02) this.strike(s, q, e); } }
    for (const a of w.air) if (!a.dead && !s.done.has(a.id)) { const d = a.pos.distanceTo(s.g); if (d < R) { s.done.add(a.id); if (d < NUKE.far) a.damage(a.spec.hp * 2.2 * nukeK(d * 0.85), w, a.side === s.side ? 0 : s.from); } }
  }
  private strike(s: NukeShot, q: Ship, k: number) {
    const w = this.w, dmg = nukeDmg(q.spec.hp, k), src = w.ship(s.from), foe = q.side !== s.side; q.hp -= dmg; q.hits++; q.lastHitT = w.time; q.lastHitBy = foe ? s.from : 0; q.flash = 0.6; if (src && foe) src.dealt += dmg; if (foe) s.foes.push(q);
    if (!q.submerged) { for (const m of q.mods) if (m.type === 'radar' || m.type === 'passerelle' || m.type === 'mount') m.hp = Math.max(0, m.hp - k * w.rng.range(0.3, 0.8)); for (const c of q.sections) if (w.rng.chance(k * 0.6)) c.fire = Math.max(c.fire, 0.12 + 0.4 * k); }
    const b = bearing(q.pos.x, q.pos.z, s.g.x, s.g.z) - q.heading; q.wr -= Math.sin(b) * 0.1 * k * Math.min(1, 12000 / q.spec.disp); w.emit({ t: 'nuke-souffle', pos: q.pos.clone(), ship: q.id, k }); if (!foe) w.log(q.side, `${q.name} pris dans l’explosion nucléaire !`, 3, q.id);
  }
}
