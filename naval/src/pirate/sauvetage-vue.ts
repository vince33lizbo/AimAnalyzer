// Mode pirate sur PC : dessin du repêchage. Des têtes et des bras au ras de l'eau, les canots du sauveteur qui font l'aller, puis le retour chargés.
import * as THREE from 'three';
import { K, type Particles } from '../render/fx';
import { Geo, type V3 } from '../render/geo';
import { clamp, lerp, smooth } from '../sim/core';
import { HELP, type Raft, type Rescue } from './sauvetage';
import type { PShip } from './sim';
import { type Look, type Troupe, look } from './troupe';
import { W, woodMaterial } from './wood';

/** Têtes dessinées par groupe, canots en tout, distances où l'on cesse de les dessiner (m). */
const HEADS = 22, BOATS = 24, FAR = 520;
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), S = new THREE.Vector3(1, 1, 1);
const looks = new Map<number, Look>(), who = (side: number, n: number) => { const k = side * 64 + (n % 64); let l = looks.get(k); if (!l) looks.set(k, (l = { ...look(side, 'matelot', n % 64), hat: false, arm: null })); return l; };
/** Place d'un homme ou d'un canot dans son groupe : réparti, toujours le même. */
const spot = (i: number, id: number, r: number) => { const a = i * 2.4 + id * 1.7, q = r * Math.sqrt((i + 0.6) / HEADS) * 1.5; return [Math.sin(a) * q, Math.cos(a) * q] as const; };

export class RescueView {
  private boat: THREE.InstancedMesh; private n = 0; private splash = 0;
  constructor(root: THREE.Object3D, private R: Rescue, private wash: (x: number, z: number) => number) {
    const g = new Geo(), ring = (q: number, w: number, y: number): V3[] => [[-w, y + 0.62, -q], [-w * 0.78, y + 0.12, -q], [0, y - 0.1, -q], [w * 0.78, y + 0.12, -q], [w, y + 0.62, -q]]; g.loft([ring(-3, 0.5, 0.12), ring(-1.6, 0.92, 0), ring(0.2, 1.02, -0.04), ring(1.9, 0.76, 0.04), ring(3.2, 0.05, 0.34)], W.dark); for (const q of [-1.9, -0.6, 0.7, 1.9]) g.box(0, 0.36, q, 1.5, 0.07, 0.3, W.deck); for (const s of [-1, 1]) for (const q of [-1, 0.5]) g.tube([s * 0.7, 0.62, q], [s * 2.7, -0.05, q + 0.5], 0.04, 0.05, 5, W.spar);
    this.boat = new THREE.InstancedMesh(g.all(), woodMaterial(undefined, true), BOATS); this.boat.frustumCulled = false; this.boat.castShadow = true; this.boat.count = 0; root.add(this.boat);
  }
  move(root: THREE.Object3D) { root.add(this.boat); }
  /** Appelé entre `begin` et `end` du groupe d'hommes. */
  draw(T: Troupe, t: number, dt: number, eye: THREE.Vector3, fx: Particles) {
    this.n = 0; this.splash -= dt; const spray = this.splash < 0; if (spray) this.splash = 0.22;
    for (const r of this.R.rafts) { const d = Math.hypot(r.x - eye.x, r.z - eye.z); if (d < FAR) this.group(r, d, T, t, spray, fx); }
    this.boat.count = this.n; this.boat.visible = this.n > 0; if (this.n) this.boat.instanceMatrix.needsUpdate = true;
  }
  private group(r: Raft, d: number, T: Troupe, t: number, spray: boolean, fx: Particles) {
    const left = this.R.left(r), done = r.got / Math.max(1, r.got + left), N = Math.min(HEADS, Math.ceil(r.n0 / 3.5)), s = r.row > 0 ? r.by : null, nb = s ? clamp(Math.ceil(r.n0 / 40), 1, 3) : 0, B: [number, number][] = [];
    for (let k = 0; k < nb; k++) { /* aller, chargement sur place, retour */ const [x, z] = this.ship(s!, r, k, nb), [u, v] = spot(k * 3 + 1, r.id, r.r * 0.8), go = done > 0 ? 1 - smooth(0.5, 1, done) : smooth(0, HELP.ready, r.row), bx = lerp(x, r.x + u, go), bz = lerp(z, r.z + v, go), h = Math.atan2(r.x + u - x, -(r.z + v - z)) + (done > 0.5 ? Math.PI : 0); B.push([bx, bz]); const y = this.hull(bx, bz, h, t, k); for (let i = 0; i < 2 + Math.round(4 * smooth(0, 0.5, done)); i++) this.sit(r, T, bx, bz, y, h, i, k, t, d); }
    /* le canot du naufragé, bondé, qui fait des signes */ if (r.n0 > 45 && done < 0.45 && r.t > 3) { const [u, v] = spot(0, r.id, r.r * 0.5), h = r.id * 2.1, y = this.hull(r.x + u, r.z + v, h, t, 7); for (let i = 0; i < 5; i++) this.sit(r, T, r.x + u, r.z + v, y, h, i, 9, t, d, true); }
    const live = Math.max(0, left / Math.max(1, r.n0 - r.got)) * N; for (let i = 0; i < N; i++) {
      if (i >= live) break; const [u, v] = spot(i + 2, r.id, r.r), swim = B.length ? smooth((i / N) * 0.3, (i / N) * 0.3 + 0.2, done) : 0; if (swim >= 1) continue; /* ils sautent du bord, l'un après l'autre */ if (r.t < 0.5 + i * 0.35) continue; const b = B[i % Math.max(1, B.length)], x = lerp(r.x + u, b?.[0] ?? 0, swim), z = lerp(r.z + v, b?.[1] ?? 0, swim), n = r.id * 7 + i, bob = Math.sin(t * 1.7 + n) * 0.09, tired = smooth(HELP.calm, HELP.calm + 60, r.t) * 0.2, y = this.wash(x, z) - 0.95 + bob - tired, L = who(r.side, n), wave = (n + Math.floor(t / 3)) % 3 > 0;
      M.compose(P.set(x, y, z), Q.setFromEuler(E.set(-0.75, n * 1.9 + Math.sin(t * 0.5 + n) * 0.4, 0)), S); T.add(M, L, wave ? T.step(L.who, 'Wave', t * 0.7 + n * 0.3, true) : T.blend(L.who, 'rend', 'Idle', 0.5 + 0.5 * Math.sin(t * 3 + n)), T.step(L.who, 'Walk', t * 0.8 + n, true), d);
      if (spray && d < 180 && (n + Math.floor(t * 5)) % 5 === 0) fx.add({ x, y: this.wash(x, z) + 0.15, z, vx: Math.sin(n) * 0.8, vy: 0.9, vz: Math.cos(n) * 0.8, s0: 0.12, s1: 0.7, life: 0.7, kind: K.Spray, c: [0.9, 0.95, 1], a: 0.5, g: 5, wind: 0.2 });
    }
  }
  /** Pied de l'échelle : le long du sauveteur, du côté des hommes à l'eau. */
  private ship(s: PShip, r: Raft, k: number, n: number) { const q = (r.x - s.pos.x) * -s.fz + (r.z - s.pos.z) * s.fx > 0 ? 1 : -1, a = q * (s.spec.B * 0.5 + 1.6), f = (k - (n - 1) / 2) * 8; return [s.pos.x - s.fz * a + s.fx * f, s.pos.z + s.fx * a + s.fz * f] as const; }
  private hull(x: number, z: number, h: number, t: number, k: number) { const y = this.wash(x, z) + 0.1; if (this.n < BOATS) { const c = 2, dy = this.wash(x + Math.sin(h) * c, z - Math.cos(h) * c) - this.wash(x - Math.sin(h) * c, z + Math.cos(h) * c); M.compose(P.set(x, y, z), Q.setFromEuler(E.set(Math.atan2(dy, 2 * c), -h, Math.sin(t * 1.3 + k) * 0.06)), S); this.boat.setMatrixAt(this.n++, M); } return y; }
  private sit(r: Raft, T: Troupe, x: number, z: number, y: number, h: number, i: number, k: number, t: number, d: number, wave = false) { const f = [-1.9, 0.7, -0.6, 1.8, -0.6, 0.7][i], q = [0, 0, -0.4, 0, 0.4, 0.5][i], n = r.id * 5 + k * 6 + i, L = who(r.side, n); M.compose(P.set(x + Math.sin(h) * f + Math.cos(h) * q, y - 0.12, z - Math.cos(h) * f + Math.sin(h) * q), Q.setFromEuler(E.set(i < 2 && !wave ? 0.12 * Math.sin(t * 2.4) : 0, -h + (i < 2 && !wave ? Math.PI : i), 0)), S); T.add(M, L, wave && i % 2 ? T.step(L.who, 'Wave', t * 0.8 + n * 0.4, true) : i < 2 && !wave ? T.step(L.who, 'epaule') : T.step(L.who, 'Idle', t + n, true), T.step(L.who, 'Duck', 0.6), d); }
  dispose() { this.boat.removeFromParent(); this.boat.geometry.dispose(); this.boat.dispose(); }
}
