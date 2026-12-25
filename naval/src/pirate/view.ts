// Mode pirate, image : relie la simulation aux maquettes, aux fumées, aux éclats de bois, aux sillages et aux sons.
import * as THREE from 'three';
import type { GameAudio } from '../audio/audio';
import type { WorldView } from '../render/worldview';
import { K } from '../render/fx';
import { Geo } from '../render/geo';
import { U } from '../render/glsl';
import { TAU, clamp, sat } from '../sim/core';
import { RopeView } from './rope';
import { PModel } from './model';
import type { Fallen, PEvent, PShip, PWorld } from './sim';
import { hullX, pdeck } from './specs';
import { W, woodMaterial } from './wood';
const rnd = Math.random, v1 = new THREE.Vector3(), o3 = new THREE.Object3D(); const MAXB = 420, MAXC = 340;
interface Chip { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; s: THREE.Vector3; t: number; wet: boolean }
interface Tr { x: number; z: number; px: number; pz: number; u: number; t: number }
export class PView {
  models = new Map<number, PModel>(); private pieces = new Map<Fallen, THREE.Group>(); private balls: THREE.InstancedMesh; private chips: THREE.InstancedMesh; private list: Chip[] = []; private trails = new Map<number, Tr[]>(); private acc = 0; private smoke = 0; ropes: RopeView;
  constructor(public v: WorldView, public w: PWorld, private audio: GameAudio, private wash: (x: number, z: number) => number) {
    const g = new Geo(); g.sphere(0, 0, 0, 1, W.iron, 10); this.balls = new THREE.InstancedMesh(g.all(), woodMaterial(undefined, true), MAXB); const c = new Geo(); c.obox([0, 0, 0], [0.09, 0, 0.02], [0, 0.03, 0], [0.03, 0, 0.5], { ...W.oak, c: [0.36, 0.22, 0.11], k: 1 }); this.chips = new THREE.InstancedMesh(c.all(), woodMaterial(undefined, true), MAXC); for (const m of [this.balls, this.chips]) { m.frustumCulled = false; m.count = 0; v.root.add(m); } this.ropes = new RopeView(v.root, w); for (const s of w.ships) this.add(s);
  }
  add(s: PShip) { const m = new PModel(s); this.models.set(s.id, m); this.v.root.add(m.root); this.trails.set(s.id, []); }
  private burst(p: THREE.Vector3, d: THREE.Vector3, n: number, sp: number, sz = 1) { for (let i = 0; i < n; i++) { if (this.list.length >= MAXC) this.list.shift(); this.list.push({ p: p.clone(), v: new THREE.Vector3((rnd() - 0.5) * sp + d.x * sp * 0.4 * (rnd() - 0.25), rnd() * sp * 0.75, (rnd() - 0.5) * sp + d.z * sp * 0.4 * (rnd() - 0.25)), r: new THREE.Euler(rnd() * 6, rnd() * 6, 0), w: new THREE.Vector3((rnd() - 0.5) * 16, (rnd() - 0.5) * 12, 0), s: new THREE.Vector3(0.5 + rnd() * 1.6, 0.6 + rnd(), 0.35 + rnd() ** 2 * 2).multiplyScalar(sz), t: 7 + rnd() * 10, wet: false }); } }
  events(L: PEvent[]) {
    const fx = this.v.fx, P = fx.parts, A = this.audio; for (const e of L) switch (e.t) {
      case 'canon': { const s = 0.7 + e.cal * 0.02, p = e.p, d = e.d, bx = e.ship.fx * e.ship.u, bz = e.ship.fz * e.ship.u; fx.flash(p, 5200 * s, 0xffa24a); fx.jolt(p, 0.1 * s); P.add({ x: p.x + d.x, y: p.y + d.y, z: p.z + d.z, s0: 1.8 * s, s1: 4.6 * s, life: 0.12, kind: K.Glow, c: [60, 30, 9], a: 1, wind: 0 }); const n = fx.n(7); for (let i = 0; i < n; i++) { const q = i / n, v = 5 + q * 30; P.add({ x: p.x, y: p.y, z: p.z, vx: d.x * v + (rnd() - 0.5) * 4 + bx, vy: d.y * v + rnd() * 1.6, vz: d.z * v + (rnd() - 0.5) * 4 + bz, s0: 0.7 * s, s1: (4 + rnd() * 3.5) * s, life: 3.4 + rnd() * 3.6, kind: K.Smoke, c: [0.62, 0.6, 0.56], a: 0.66, heat: q > 0.4 ? 0.9 : 0.2, drag: 2.3, wind: 0.75 }); } for (let i = 0; i < 4; i++) P.add({ x: p.x, y: p.y, z: p.z, vx: d.x * 40 + (rnd() - 0.5) * 18, vy: rnd() * 9, vz: d.z * 40 + (rnd() - 0.5) * 18, s0: 0.07, s1: 0.02, life: 0.5 + rnd() * 0.4, kind: K.Spark, a: 1, g: 9.8, drag: 1, wind: 0 }); A.cannon(p, e.cal); break; }
      case 'gerbe': if (e.cal < 2) { P.add({ x: e.p.x, y: e.p.y - 0.2, z: e.p.z, s0: 0.3, s1: 1.3, life: 0.6, kind: K.Column, c: [0.86, 0.9, 0.93], a: 0.7, wind: 0 }); } else { fx.splash(e.p.x, e.p.z, 34 + e.cal * 1.6); A.events([{ t: 'splash', pos: e.p, cal: 90 } as any], this.v.w); } break;
      case 'bois': { this.burst(e.p, e.d, Math.round(15 * e.k), 9 + 7 * e.k, 0.6 + e.k * 0.35); for (let i = 0; i < fx.n(4 * e.k); i++) P.add({ x: e.p.x, y: e.p.y, z: e.p.z, vx: (rnd() - 0.5) * 7, vy: rnd() * 4, vz: (rnd() - 0.5) * 7, s0: 0.5, s1: 2.6 + 2 * e.k, life: 0.9 + rnd(), kind: K.Smoke, c: [0.36, 0.28, 0.2], a: 0.55, drag: 2.5, wind: 0.6 }); if (e.k > 0.3) { A.wood(e.p, e.k); fx.jolt(e.p, 0.12 * e.k); } break; }
      case 'mât': A.wood(e.p, 2.4); this.burst(e.p, new THREE.Vector3(0, 1, 0), 34, 13, 1.2); break;
      case 'chute': fx.splash(e.p.x, e.p.z, 170); A.wood(e.p, 1.6); break;
      case 'pièce': fx.explosion(e.p, 0.34); this.burst(e.p, new THREE.Vector3(0, 1, 0), 14, 12); A.boom(e.p, 0.35); break;
      case 'explosion': { fx.explosion(e.p, 2.4); fx.waterburst(e.p.x, e.p.z, 0.9); for (let i = 0; i < fx.n(30); i++) { const a = rnd() * TAU; P.add({ x: e.p.x + (rnd() - 0.5) * 10, y: e.p.y + 2, z: e.p.z + (rnd() - 0.5) * 10, vx: Math.cos(a) * 8 * rnd(), vy: 10 + rnd() * 30, vz: Math.sin(a) * 8 * rnd(), s0: 4, s1: 16 + rnd() * 12, life: 7 + rnd() * 7, kind: K.Smoke, c: [0.09, 0.08, 0.075], a: 0.9, heat: 1.6, drag: 0.6, wind: 0.5 }); } this.burst(e.p.clone().setY(e.p.y + 3), new THREE.Vector3(0, 1, 0), 170, 46, 2.4); A.boom(e.p, 3); break; }
      case 'choc': A.wood(e.p, 2.6); fx.jolt(e.p, clamp(e.k * 0.14, 0.2, 1)); break;
      case 'lance': A.wood(e.p, 0.5); break; case 'grappin': A.wood(e.rope.p, 0.9); this.burst(e.rope.p, new THREE.Vector3(0, 1, 0), 6, 5, 0.6); break; case 'corde': A.wood(e.rope.p, 0.7); break;
      case 'coule': A.wood(e.ship.pos, 2); break;
      case 'terre': for (let i = 0; i < 6; i++) P.add({ x: e.p.x, y: e.p.y, z: e.p.z, vx: (rnd() - 0.5) * 7, vy: 4 + rnd() * 7, vz: (rnd() - 0.5) * 7, s0: 0.6, s1: 3, life: 1.6, kind: K.Smoke, c: [0.4, 0.34, 0.24], a: 0.7, g: 6 }); break;
    }
  }
  /** À appeler avant WorldView.update quand la partie avance : `begin` de la carte des sillages y est fait. */
  update(dt: number, cam: THREE.Vector3) {
    const w = this.w, t = w.time, fx = this.v.fx, P = fx.parts; for (const s of w.ships) if (!this.models.has(s.id)) this.add(s); for (const [id, m] of this.models) if (!w.ships.includes(m.s)) { m.dispose(); this.models.delete(id); this.trails.delete(id); }
    this.acc += dt; const puff = this.acc > 0.1; if (puff) this.acc = 0; this.smoke += dt; for (const m of this.models.values()) this.ship(m, dt, t, cam, puff);
    for (const f of w.fallen) { let g = this.pieces.get(f); if (!g) { const m = this.models.get(f.ship.id); if (!m) continue; g = m.piece(f); this.pieces.set(f, g); this.v.root.add(g); } g.position.copy(f.pos); g.quaternion.copy(f.quat); g.visible = f.t > 0; } for (const [f, g] of this.pieces) if (!w.fallen.includes(f)) { g.removeFromParent(); g.traverse(o => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose()); this.pieces.delete(f); }
    // boulets : trait clair léger pour suivre la trajectoire à l'œil
    let n = 0; for (const b of w.balls) { if (b.in || n >= MAXB) continue; const D = b.p.distanceTo(cam), r = (b.cal < 2 ? 0.06 : 0.1 + b.cal * 0.004) * (1 + D * 0.004); o3.position.copy(b.p); o3.rotation.set(0, 0, 0); o3.scale.setScalar(r); o3.updateMatrix(); this.balls.setMatrixAt(n++, o3.matrix); if (b.ammo === 'ramé') { o3.position.addScaledVector(v1.set(-b.v.z, Math.sin(t * 30) * 40, b.v.x).normalize(), 0.7); o3.updateMatrix(); if (n < MAXB) this.balls.setMatrixAt(n++, o3.matrix); } if (b.cal > 1 && !b.wet) fx.tr.list.push({ x: b.p.x, y: b.p.y, z: b.p.z, vx: b.v.x, vy: b.v.y, vz: b.v.z, t: 0.001, w: 0.07, c: b.from.side ? [0.9, 0.42, 0.2] : [0.75, 0.72, 0.62] }); } this.balls.count = n; this.balls.instanceMatrix.needsUpdate = true; this.balls.visible = n > 0;
    n = 0; for (const c of this.list) { c.t -= dt; const h = this.wash(c.p.x, c.p.z); if (c.p.y > h || c.v.y > 0) { c.v.y -= 9.81 * dt; c.v.multiplyScalar(1 - dt * 0.35); c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; } else { c.wet = true; c.v.multiplyScalar(Math.max(0, 1 - dt * 4)); c.v.y = 0; c.p.y = h + 0.02 - Math.max(0, 2 - c.t) * 0.3; c.r.x *= 1 - dt * 3; } c.p.addScaledVector(c.v, dt); o3.position.copy(c.p); o3.rotation.copy(c.r); o3.scale.copy(c.s); o3.updateMatrix(); if (n < MAXC) this.chips.setMatrixAt(n++, o3.matrix); } this.list = this.list.filter(c => c.t > 0); this.chips.count = n; this.chips.instanceMatrix.needsUpdate = true; this.chips.visible = n > 0; void P;
  }
  /** Sillages : après WorldView.update, qui a remis la carte à zéro. */
  wakes(cam: THREE.Vector3) {
    const t = this.w.time, k = this.v.e.wakes; for (const m of this.models.values()) { const s = m.s, sp = s.spec, tr = this.trails.get(s.id)!, wet = !s.broken && s.pos.y > -2.5, st = { x: s.pos.x - s.fx * sp.L * 0.47, z: s.pos.z - s.fz * sp.L * 0.47 }, l = tr[0]; if (wet && (!l || Math.hypot(l.x - st.x, l.z - st.z) > 4)) tr.unshift({ ...st, px: -s.fz, pz: s.fx, u: Math.abs(s.u), t }); while (tr.length && (tr.length > 46 || t - tr[tr.length - 1].t > 40)) tr.pop(); if (s.pos.distanceTo(cam) > 1500 || tr.length < 2) continue; let d = 0, px = st.x, pz = st.z; const pts = [{ ...st, px: -s.fz, pz: s.fx, d: 0, u: wet ? Math.abs(s.u) : 0, age: 0 }]; for (const p of tr) { d += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; if (d > 0.4) pts.push({ x: p.x, z: p.z, px: p.px, pz: p.pz, d, u: p.u, age: t - p.t }); } if (pts.length > 2) k.trail(pts, sp.B * 0.8, 0.85); if (wet && !s.lost) k.hull(s.pos.x, s.pos.z, s.heading, sp.L, sp.B, Math.abs(s.u), 0.8); }
  }
  private ship(m: PModel, dt: number, t: number, cam: THREE.Vector3, puff: boolean) {
    const s = m.s, sp = s.spec, fx = this.v.fx, P = fx.parts, D = s.pos.distanceTo(cam); m.update(dt, t, this.w.windTo, D); if (!puff || D > 1600) return; const bx = s.fx * s.u, bz = s.fz * s.u;
    for (let i = 0; i < s.fire.length; i++) { const a = s.fire[i]; if (a < 0.03 || s.pos.y < -sp.D - 1) continue; const f = ((i + 0.5) / s.fire.length - 0.5) * sp.L * 0.9, p = s.world((rnd() - 0.5) * sp.B * 0.5, pdeck(sp, f) + 0.2, f + (rnd() - 0.5) * 4, v1); for (let q = 0; q < 1 + a * 2; q++) P.add({ x: p.x + (rnd() - 0.5) * 2, y: p.y + rnd(), z: p.z + (rnd() - 0.5) * 2, vx: bx * 0.7, vy: 3 + 5 * a, vz: bz * 0.7, s0: 0.7 + a, s1: 2 + a * 3, life: 0.6 + rnd() * 0.5, kind: K.Smoke, c: [0.1, 0.07, 0.05], a: 0.8, heat: 1.5, drag: 0.8, wind: 0.5 }); P.add({ x: p.x, y: p.y + 2, z: p.z, vx: bx * 0.4, vy: 5 + 4 * a, vz: bz * 0.4, s0: 1.5, s1: 8 + 12 * a, life: 5 + rnd() * 4, kind: K.Smoke, c: [0.06, 0.055, 0.05], a: 0.45 + 0.3 * a, drag: 0.4, wind: 0.9 }); if (rnd() < 0.3) fx.flash(p.clone().setY(p.y + 2), 900 * a + 200, 0xff7a28); }
    // l'eau s'engouffre par les trous noyés : bouillonnement visible
    for (const h of s.wet) if (h.plug < 1 && rnd() < 0.55) { const p = s.world(h.x * 1.05, h.y, h.f, v1), y = this.wash(p.x, p.z); P.add({ x: p.x, y: y + 0.1, z: p.z, vx: (rnd() - 0.5) * 1.6, vy: 1.4 + rnd() * 2, vz: (rnd() - 0.5) * 1.6, s0: 0.25, s1: h.burst ? 2 : 1.1, life: 0.7, kind: K.Spray, c: [0.86, 0.91, 0.94], a: 0.75, g: 5, wind: 0.1 }); if (rnd() < 0.4 / Math.max(4, s.wet.size)) fx.discs.push({ x: p.x, z: p.z, r0: 0.6, r1: 3.4, t: 0, life: 4, st: 0.4, amp: 0.05 }); }
    if (s.lost && s.pos.y > -sp.L * 0.4) { const f = (rnd() - 0.5) * sp.L, p = s.world((rnd() - 0.5) * sp.B, 0, f, v1); if (rnd() < 0.3) fx.discs.push({ x: p.x, z: p.z, r0: 2, r1: 7 + rnd() * 5, t: 0, life: 6, st: 0.35, amp: 0.15 }); if (rnd() < 0.6) P.add({ x: p.x, y: 0, z: p.z, vy: 3 + rnd() * 4, s0: 0.8, s1: 4, life: 1.4, kind: K.Column, c: [0.82, 0.87, 0.89], a: 0.7, wind: 0.2 }); }
    if (!s.lost && Math.abs(s.u) > 4 && D < 500) for (const q of [-1, 1]) { const f = sp.L * 0.4, p = s.world(q * (hullX(sp, f, 0.3) + 0.3), 0.2, f, v1); P.add({ x: p.x, y: this.wash(p.x, p.z) + 0.2, z: p.z, vx: bx * 0.5 - s.fz * q * 2.6, vy: 1.4 + rnd() * 2, vz: bz * 0.5 + s.fx * q * 2.6, s0: 0.35, s1: 1.9, life: 0.9, kind: K.Spray, c: [0.86, 0.9, 0.93], a: 0.45 * sat(s.u / 9), g: 7, drag: 0.6, wind: 0.4 }); }
    if (U.uLamp.value > 0.03 && !s.lost && sp.L > 28) { const p = s.world(0, pdeck(sp, -sp.L / 2) + 2.1, -sp.L / 2 - 0.3, v1); P.add({ x: p.x, y: p.y, z: p.z, vx: bx, vz: bz, s0: 1.4, s1: 1.4, life: 0.16, kind: K.Glow, c: [2.6, 1.3, 0.4], a: 0.8, wind: 0, drag: 0 }); }
  }
  dispose() { this.ropes.dispose(); for (const m of this.models.values()) m.dispose(); this.balls.dispose(); this.chips.dispose(); }
}
