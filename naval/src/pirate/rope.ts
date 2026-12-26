// Mode pirate : harpons à corde. On accroche un navire proche, le treuil le ramène bord à bord ; la corde casse ou se coupe.
import * as THREE from 'three';
import { Geo } from '../render/geo';
import { clamp } from '../sim/core';
import { type PShip, PWorld } from './sim';
import { RAIL, hullX, pdeck } from './specs';
import { W, woodMaterial } from './wood';
/** Portée du lancer, attente entre deux lancers, longueur où le treuil s'arrête, vitesse du treuil, étirement qui casse la corde (mètres, secondes). */
export const REACH = 80, RELOAD = 9, SNUG = 5, WINCH = 3.2, STRETCH = 36; /** secondes à la hache pour chaque corde : équipage accroché, corde reçue par le joueur, corde lancée par lui */ export const AXE = 45, SAW = 6, FREE = 2;
export interface Rope { from: PShip; to: PShip; /** attaches : repère de chaque navire */ a: THREE.Vector3; b: THREE.Vector3; len: number; state: 'vol' | 'prise'; p: THREE.Vector3; v: THREE.Vector3; t: number; hit: boolean; /** solidité restante, 0 à 1 ; l'équipage accroché la scie */ hp: number; pull: number; /** le joueur la fait couper : secondes que cela prend */ saw?: number; dead: boolean }
const A = new THREE.Vector3(), B = new THREE.Vector3();
/** Distance entre les deux bordés en regard, à peu près. */
export const gap = (a: PShip, b: PShip) => { let m = 1e9; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const u = (i / 3) * a.spec.L * 0.45, v = (j / 3) * b.spec.L * 0.45, d = Math.hypot(b.pos.x + b.fx * v - a.pos.x - a.fx * u, b.pos.z + b.fz * v - a.pos.z - a.fz * u) - hullX(a.spec, u, 0.5) - hullX(b.spec, v, 0.5); if (d < m) m = d; } return Math.max(0, m); };
/** Lance jusqu'à trois grappins vers `to`. Rend leur nombre, 0 si le navire est trop loin ou l'équipage pas prêt. */
export function harpoon(w: PWorld, s: PShip, to: PShip): number {
  if (!s.alive || to.lost || s.hookCd > 0) return 0; const g = gap(s, to); if (g > REACH) return 0; s.hookCd = RELOAD * w.rng.range(1, 1.2); const side = s.local(to.pos, A).x >= 0 ? 1 : -1, sd = to.local(s.pos, B).x >= 0 ? 1 : -1, n = s.spec.L < 15 ? 1 : s.spec.L < 26 ? 2 : 3, dir = Math.sign(s.fx * to.fx + s.fz * to.fz) || 1;
  for (let i = 0; i < n; i++) { const f = (n > 1 ? i / (n - 1) - 0.5 : 0) * s.spec.L * 0.5, ft = clamp(f * dir, -to.spec.L * 0.38, to.spec.L * 0.38) * 0.9, rail = (q: PShip, k: number, z: number) => { const y = pdeck(q.spec, z) + RAIL - 0.1; return new THREE.Vector3(k * hullX(q.spec, z, y - 0.05), y, -z); }; const a = rail(s, side, f), b = rail(to, sd, ft), p = s.world(a.x, a.y, f), q = to.world(b.x, b.y, ft), d = p.distanceTo(q), v = 46, t = d / v; q.x += to.fx * to.u * t; q.z += to.fz * to.u * t; w.ropes.push({ from: s, to, a, b, len: d, state: 'vol', p, v: PWorld.solve(p, q, v), t: 0, hit: w.rng.chance(1 - 0.45 * (d / REACH) ** 2), hp: 1, pull: 0, dead: false }); }
  w.emit({ t: 'lance', ship: s, p: s.world(side * s.spec.B * 0.5, s.spec.D + 1, 0) }); return n;
}
const end = (w: PWorld, r: Rope, why: 'casse' | 'coupe') => { r.dead = true; if (r.state === 'prise') w.emit({ t: 'corde', rope: r, why }); };
export const cutRopes = (w: PWorld, a: PShip, b: PShip | null = null) => { let n = 0; for (const r of w.ropes) if (!r.dead && r.state === 'prise' && ((r.from === a && (!b || r.to === b)) || (r.to === a && (!b || r.from === b)))) { end(w, r, 'coupe'); n++; } return n; };
/** Le joueur fait couper ses cordes : cela prend quelques secondes. */
export const sawRopes = (w: PWorld, a: PShip) => { for (const r of w.ropes) if (r.state === 'prise' && !r.saw && (r.from === a || r.to === a)) r.saw = r.from === a ? FREE : SAW; };
export function stepRopes(w: PWorld, dt: number) {
  for (const s of w.ships) if (s.hookCd > 0) s.hookCd -= dt; if (!w.ropes.length) return;
  /* une seule corde attaquée à la fois par équipage */ const busy = new Set<PShip>(); for (const r of w.ropes) {
    const { from: s, to: o } = r; r.t += dt; if (s.gone || o.gone || s.broken || o.broken || s.pos.y < -4 || o.pos.y < -4) { end(w, r, 'casse'); continue; }
    if (r.state === 'vol') { r.v.y -= 9.81 * dt; r.p.addScaledVector(r.v, dt); const q = o.world(r.b.x, r.b.y, -r.b.z, B); if (r.hit && r.p.distanceTo(q) < 3.2) { r.state = 'prise'; r.t = 0; r.len = s.world(r.a.x, r.a.y, -r.a.z, A).distanceTo(q); r.p.copy(q); w.emit({ t: 'grappin', rope: r }); } else if (r.p.y < w.sea.height(r.p.x, r.p.z, 1) || r.t > 4) { w.emit({ t: 'gerbe', p: r.p.clone(), cal: 1 }); r.dead = true; } continue; }
    const p = s.world(r.a.x, r.a.y, -r.a.z, A), q = o.world(r.b.x, r.b.y, -r.b.z, B), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.1; r.p.copy(q); r.len = Math.max(w.snug, Math.min(r.len, d + 1) - WINCH * dt); const ex = d - r.len; r.pull = clamp(ex / STRETCH, 0, 1); if (s.lost || o.lost) r.hp -= dt / 4; if (ex > STRETCH) { end(w, r, 'casse'); continue; }
    // l'équipage accroché attaque la corde à la hache, sauf si le lancer vient d'un ami
    if (o.ai && o.alive && o.side !== s.side && !busy.has(o)) { busy.add(o); r.hp -= (dt * (0.4 + (0.6 * o.crew) / o.spec.crew)) / AXE; } if (r.saw) r.hp -= dt / r.saw; r.hp -= dt * r.pull ** 3 * 0.12; if (r.hp <= 0) { end(w, r, o.alive && (r.saw || r.pull < 0.6) ? 'coupe' : 'casse'); continue; }
    const nx = dx / d, nz = dz / d, m = s.vol + o.vol; /* tenu à distance : des espars repoussent le navire qui se colle */ if (w.snug > 10 && d < w.snug - 4) { const p = Math.min(w.snug - 4 - d, 10) * 0.12 * dt; s.pos.x -= (nx * p * o.vol) / m; s.pos.z -= (nz * p * o.vol) / m; o.pos.x += (nx * p * s.vol) / m; o.pos.z += (nz * p * s.vol) / m; } if (ex <= 0) continue; const ks = o.vol / m, ko = s.vol / m, k = Math.min(ex, 14) * 0.45 * dt; // chacun est tiré selon le poids de l'autre
    s.pos.x += nx * k * ks; s.pos.z += nz * k * ks; o.pos.x -= nx * k * ko; o.pos.z -= nz * k * ko; const c = dt * 0.6 * r.pull ** 0.5, us = s.fx * o.fx + s.fz * o.fz; const du = o.u * us - s.u, dv = s.u * us - o.u; s.u += du * c * ks; o.u += dv * c * ko;
    const turn = (z: PShip, a: THREE.Vector3, x: number, y: number, h: number) => { z.yaw += clamp(((z.fx * y - z.fz * x) * -a.z * ex * h) / z.spec.L, -1, 1) * 0.05 * dt; z.wr += clamp((-z.fz * x + z.fx * y) * ex * 0.004, -0.03, 0.03) * h * dt; }; turn(s, r.a, nx, nz, ks); turn(o, r.b, -nx, -nz, ko);
  }
  w.ropes = w.ropes.filter(r => !r.dead);
}
// ------- Dessin : cordes en segments qui pendent, grappin au bout -------
const SEG = 9, MAX = 40, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), o3 = new THREE.Object3D();
export class RopeView {
  private line: THREE.InstancedMesh; private hook: THREE.InstancedMesh;
  constructor(root: THREE.Object3D, private w: PWorld) {
    const g = new Geo(); g.tube([0, 0, -0.5], [0, 0, 0.5], 1, 1, 6, W.spar, false); this.line = new THREE.InstancedMesh(g.all(), woodMaterial(undefined, true), SEG * MAX); const k = new Geo(); k.tube([0, 0, -0.7], [0, 0, 0.25], 0.06, 0.06, 6, W.iron); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a); k.tube([0, 0, 0.2], [c * 0.34, s * 0.34, 0.1], 0.05, 0.045, 5, W.iron); k.tube([c * 0.34, s * 0.34, 0.1], [c * 0.42, s * 0.42, -0.24], 0.045, 0.015, 5, W.iron); } this.hook = new THREE.InstancedMesh(k.all(), woodMaterial(undefined, true), MAX); for (const m of [this.line, this.hook]) { m.frustumCulled = false; m.count = 0; root.add(m); }
  }
  update(cam: THREE.Vector3) {
    let n = 0, k = 0; for (const r of this.w.ropes) { if (k >= MAX) break; const a = r.from.world(r.a.x, r.a.y, -r.a.z, A), b = r.state === 'vol' ? r.p : r.to.world(r.b.x, r.b.y, -r.b.z, B), d = a.distanceTo(b), sag = r.state === 'vol' ? 0.6 : 0.4 + (1 - r.pull) * d * 0.09, th = 0.045 + Math.min(0.1, cam.distanceTo(a) * 0.0007); X.copy(a);
      for (let i = 1; i <= SEG; i++) { const t = i / SEG; Y.lerpVectors(a, b, t); Y.y -= sag * 4 * t * (1 - t); o3.position.copy(X).add(Y).multiplyScalar(0.5); o3.scale.set(th, th, X.distanceTo(Y) + 0.03); o3.quaternion.setFromUnitVectors(Z, X.sub(Y).normalize().negate()); o3.updateMatrix(); this.line.setMatrixAt(n++, o3.matrix); X.copy(Y); }
      o3.position.copy(b); o3.scale.setScalar(1.2); o3.updateMatrix(); this.hook.setMatrixAt(k++, o3.matrix); }
    this.line.count = n; this.hook.count = k; for (const m of [this.line, this.hook]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
  }
  dispose() { this.line.removeFromParent(); this.hook.removeFromParent(); this.line.dispose(); this.hook.dispose(); }
}
