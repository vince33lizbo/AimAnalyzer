// Mode pirate : la forteresse. Une tour de pierre sur son rocher, avec de gros canons qui tirent de tous côtés. Elle ne bouge pas : on l'écrase ou on la contourne.
// Sa place et son camp sont des paramètres, pour pouvoir la poser ailleurs. L'image est dans fortview.ts.
import * as THREE from 'three';
import { DEG, TAU, wrapPi } from '../sim/core';
import type { Flat } from '../sim/terrain';
import { AMMO, type Ball, PShip, PWorld } from './sim';
import { ROYALS } from './fleet';
/** Pans de mur (un canon chacun), rayons (m) du mur et du donjon, hauteurs au-dessus de la mer : pied, haut du mur, haut du mur éboulé, haut du donjon.
 *  Solidité d'un pan et du donjon, en boulets de 18 ; pans à ouvrir pour que tout tombe. Portée, secteur, calibre et rechargement des pièces. */
export const FORT = { n: 16, r: 32, r2: 13, y: 5, top: 16, low: 8, keep: 28, wall: 12, core: 75, open: 7, range: 320, arc: 40 * DEG, cal: 36, reload: 21 };
const SKILL = [4.2, 3.2, 2.2], LAG = [1.6, 1.2, 1];
/** Terrain à prévoir sous la forteresse : un haut-fond et son rocher. */
export const rock = (x: number, z: number): Flat => ({ x, z, r: 50, h: FORT.y });
export interface Bay { a: number; wound: number; open: boolean; gun: boolean; cd: number }
const v = new THREE.Vector3(), q = new THREE.Vector3();
export class Fort {
  bays: Bay[]; core = FORT.core; fallen = false; /** change à chaque dégât visible */ rev = 0; /** auteur du coup de grâce */ by: PShip | null = null; /** tient lieu de tireur pour les boulets et les statistiques ; n'est jamais dans `w.ships` */ readonly crew: PShip; private think = 0; private volley = 0;
  constructor(private w: PWorld, public x: number, public z: number, public side: 0 | 1 = 1, private diff = 1, public name = 'Fort du roi') {
    const r = w.rng; this.crew = new PShip(ROYALS.find(s => s.id === 'rose')!, side, name, x, z, 0); this.crew.u = 0; this.crew.pos.y = FORT.y; this.bays = Array.from({ length: FORT.n }, (_, i) => ({ a: ((i + 0.5) / FORT.n) * TAU, wound: 0, open: false, gun: true, cd: 6 + r.next() * 6 })); w.forts.push(this);
  }
  get breaches() { return this.bays.filter(b => b.open).length; } get guns() { return this.bays.filter(b => b.gun).length; }
  /** Solidité restante, 0 à 1. */ get health() { return this.fallen ? 0 : Math.min(this.core / FORT.core, 1 - (this.breaches - 0.001) / FORT.open); }
  bay(x: number, z: number) { return this.bays[Math.floor((((Math.atan2(x - this.x, -(z - this.z)) + TAU) % TAU) / TAU) * FORT.n) % FORT.n]; }
  muzzle(b: Bay, o = new THREE.Vector3()) { return o.set(this.x + Math.sin(b.a) * (FORT.r + 1.6), FORT.top - 0.7, this.z - Math.cos(b.a) * (FORT.r + 1.6)); }
  /** Partie touchée en ce point, ou nul. */
  part(p: THREE.Vector3): 'mur' | 'donjon' | null { const d = Math.hypot(p.x - this.x, p.z - this.z); if (d > FORT.r || p.y < -2) return null; if (this.fallen) return p.y < FORT.low ? 'mur' : null; if (d < FORT.r2) return p.y < FORT.keep ? 'donjon' : null; const top = this.bay(p.x, p.z).open ? FORT.low : FORT.top; return d > FORT.r - 7 && p.y < top ? 'mur' : p.y < FORT.low ? 'mur' : null; }
  /** Premier point touché par une ligne de visée, en mètres, ou nul. */
  pick(o: THREE.Vector3, d: THREE.Vector3): { t: number; part: string } | null { const mid = q.set(this.x, 12, this.z).sub(o).dot(d), R = FORT.r + 16; if (mid < -R || q.set(this.x, 12, this.z).distanceToSquared(o) - mid * mid > R * R) return null; for (let t = Math.max(0, mid - R); t < mid + R; t += 0.7) { const k = this.part(v.copy(o).addScaledVector(d, t)); if (k) return { t, part: this.fallen ? 'Ruines du fort' : k === 'donjon' ? `${this.name}, donjon` : this.bay(v.x, v.z).open ? `${this.name}, brèche` : `${this.name}, muraille` }; } return null; }
  /** Un boulet a-t-il frappé la pierre entre `a` et sa position ? Il s'y arrête. */
  stop(b: Ball, a: THREE.Vector3, len: number): boolean {
    if (b.from === this.crew || Math.abs(b.p.x - this.x) > FORT.r + len || Math.abs(b.p.z - this.z) > FORT.r + len) return false; const n = Math.max(1, Math.ceil(len)); for (let i = 1; i <= n; i++) { const p = v.lerpVectors(a, b.p, i / n), k = this.part(p); if (!k) continue; b.dead = true; const at = p.clone(); this.w.emit({ t: 'pierre', p: at, k: b.cal < 2 ? 0.15 : 0.5 + b.cal * 0.03 }); if (b.cal < 2 || this.fallen) return true; this.w.tally.begin(b); this.hurt(at, k, b.cal / 18, b.from); this.w.tally.end(); return true; } return false;
  }
  /** Bombe de mortier ou brûlot tombé tout près. */
  shock(p: THREE.Vector3, k: number, from: PShip) { const d = Math.hypot(p.x - this.x, p.z - this.z); if (this.fallen || d > FORT.r + 10) return; this.w.tally.by = from; this.hurt(p, d < FORT.r2 + 4 ? 'donjon' : 'mur', k, from); this.w.tally.end(); }
  private hurt(p: THREE.Vector3, part: 'mur' | 'donjon', k: number, from: PShip) {
    const w = this.w, b = this.bay(p.x, p.z); w.tally.touch(this.crew); if (part === 'donjon' || b.open) this.core -= k; else { b.wound += k; if (b.gun && p.y > FORT.top - 3 && w.rng.chance(0.4)) this.dismount(b); if (b.wound >= FORT.wall) { b.open = true; this.rev++; if (b.gun) this.dismount(b); w.emit({ t: 'brèche', p: this.muzzle(b).setY(FORT.low + 2) }); } }
    if (this.core <= 0 || this.breaches >= FORT.open) { this.fallen = true; this.rev++; this.by = from; for (const o of this.bays) o.gun = false; this.crew.lost = true; if (from.side !== this.side) w.tally.raze(from); w.emit({ t: 'explosion', ship: this.crew, p: new THREE.Vector3(this.x, FORT.top, this.z) }); for (let i = 0; i < 5; i++) w.emit({ t: 'brèche', p: this.muzzle(this.bays[i * 3]).setY(FORT.low + 3) }); }
  }
  private dismount(b: Bay) { b.gun = false; this.rev++; this.w.emit({ t: 'pièce', ship: this.crew, p: this.muzzle(b), gun: this.crew.guns[0] }); }
  step(dt: number) {
    if (this.fallen) return; const w = this.w; for (const b of this.bays) b.cd -= dt; if ((this.think -= dt) > 0) return; this.think = 0.4; const near = w.ships.filter(s => s.alive && !s.out && Math.hypot(s.pos.x - this.x, s.pos.z - this.z) < FORT.range + 40), foes = near.filter(s => s.side !== this.side);
    for (const b of this.bays) if (b.gun && b.cd <= 0 && foes.length) this.shoot(b, foes, near);
    /* les ennemis du fort commandés par l'ordinateur lui répondent, du bord qui n'a pas de proie */ if (++this.volley % 5 === 0) for (const s of foes) { if (!s.ai || s.fuse || s.ai.back) continue; const d = Math.hypot(s.pos.x - this.x, s.pos.z - this.z); if (d > 270) continue; const rel = wrapPi(Math.atan2(this.x - s.pos.x, -(this.z - s.pos.z)) - s.heading), k = rel > 0 ? 1 : 0, T = s.ai.target; /* une proie du même bord passe avant la pierre */ if (T && T.pos.distanceTo(s.pos) < 170 && Math.sin(Math.atan2(T.pos.x - s.pos.x, -(T.pos.z - s.pos.z)) - s.heading) > 0 === rel > 0) continue; if (Math.abs(Math.abs(rel) - Math.PI / 2) > 0.5 || near.some(o => o !== s && o.side === s.side && Math.abs(wrapPi(Math.atan2(o.pos.x - s.pos.x, -(o.pos.z - s.pos.z)) - s.heading - rel)) < 0.3)) continue; w.broadside(s, k, { ship: null, x: this.x + (s.pos.x - this.x) / d * FORT.r, y: 11, f: -(this.z + (s.pos.z - this.z) / d * FORT.r) }, 'boulet', 2); }
  }
  private shoot(b: Bay, foes: PShip[], near: PShip[]) {
    const w = this.w, m = this.muzzle(b), bear = (s: PShip) => Math.abs(wrapPi(Math.atan2(s.pos.x - m.x, -(s.pos.z - m.z)) - b.a)); let T: PShip | null = null, best = 1e9; for (const s of foes) { const d = s.pos.distanceTo(m); if (d > FORT.range || bear(s) > FORT.arc) continue; const val = d * (s.spec.L < 26 ? 1.5 : 1) * (s.fuse ? 0.5 : 1); if (val < best) { best = val; T = s; } } if (!T) return;
    const p = T.world(0, T.spec.D * 0.5, w.rng.range(-0.3, 0.3) * T.spec.L), d = p.distanceTo(m), a = Math.atan2(p.x - m.x, -(p.z - m.z)); if (near.some(o => o.side === this.side && o.pos.distanceTo(m) < d && Math.abs(wrapPi(Math.atan2(o.pos.x - m.x, -(o.pos.z - m.z)) - a)) < (o.spec.L * 0.5 + 4) / Math.max(20, o.pos.distanceTo(m)))) return; const t = d / AMMO.boulet.v; p.x += T.fx * T.u * t; p.z += T.fz * T.u * t; const k = 0.0062 * SKILL[this.diff] * (1 + w.gale * 0.6), V = PWorld.solve(m, p, AMMO.boulet.v), l = V.length(); V.x += w.rng.gauss() * k * l; V.y += w.rng.gauss() * k * l * 0.75; V.z += w.rng.gauss() * k * l;
    b.cd = FORT.reload * LAG[this.diff] * w.rng.range(0.9, 1.2); w.balls.push({ p: m.clone(), v: V, cal: FORT.cal, ammo: 'boulet', from: this.crew, t: 0, in: null, wet: 0, skip: 9, dead: false, done: new Set(), id: 0, lot: w.tally.shot(this.crew, 'boulet', FORT.cal, m.clone(), w.tally.salvo(this.crew, 1)) }); w.emit({ t: 'canon', p: m, d: V.clone().normalize(), cal: FORT.cal, ship: this.crew });
  }
}
