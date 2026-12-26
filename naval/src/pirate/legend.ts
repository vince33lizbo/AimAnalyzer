// Mode pirate : le ralenti de légende. Quand la bordée du joueur achève un géant à bout de forces, la caméra suit les boulets, puis montre l'explosion.
// Rare, court, et passé d'un toucher ou d'une touche : le coup de grâce a lieu de la même façon.
import './legend.css';
import * as THREE from 'three';
import { h } from '../ui/dom';
import { view } from '../ui/view';
import { clamp, smooth } from '../sim/core';
import { pdeck } from './specs';
import type { Ball, PShip, PWorld } from './sim';
/** Longueur d'un géant (m), état sous lequel il peut être achevé, pièces au moins, distances (m), secondes entre deux ralentis, nombre par bataille, coups au but nécessaires (part de la bordée, plafonnée).
 *  Durée à l'écran du vol des boulets et de l'explosion (s). */
export const LEGEND = { L: 45, weak: 0.4, guns: 6, near: 35, far: 340, rest: 75, max: 3, share: 0.25, need: 5, fly: 2.3, boom: 2.4 };
/** Le coup de grâce, sans image. */
export class Finish {
  T: PShip | null = null; private from: PShip | null = null; private h0 = 0; private need = 0; private until = 0; private next = 0; done = 0;
  constructor(private w: PWorld) {}
  /** Bordée de `n` pièces partie de `p` vers `T` : va-t-elle entrer dans la légende ? `star` : navire digne d'un ralenti sans être un géant. */
  arm(p: PShip, T: PShip | null, n: number, star = false) { const w = this.w; if (!T || this.T || T.side === p.side || !T.alive || T.fuse || (T.spec.L < LEGEND.L && !star) || T.health > LEGEND.weak || n < LEGEND.guns || w.time < this.next || this.done >= LEGEND.max) return false; const d = T.pos.distanceTo(p.pos); if (d < LEGEND.near || d > LEGEND.far) return false; this.T = T; this.from = p; this.h0 = T.hits; this.need = Math.max(2, Math.min(LEGEND.need, Math.round(n * LEGEND.share))); this.until = w.time + 5; return true; }
  /** 'coup' à l'instant où la soute saute, 'raté' si la bordée n'a pas suffi. */
  step(): 'coup' | 'raté' | null { const T = this.T, w = this.w; if (!T) return null; if (T.hits - this.h0 >= this.need && !T.broken && T.pos.y > -T.spec.D) { this.T = null; this.done++; this.next = w.time + LEGEND.rest; w.tally.by = this.from; T.explode(w); w.tally.end(); return 'coup'; } if (w.time > this.until || T.broken) { this.T = null; this.next = w.time + 12; return 'raté'; } return null; }
}
const P = new THREE.Vector3(), L = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion();
export class Legend {
  on = false; /** vitesse du temps */ scale = 1; fin: Finish; private t = 0; private after = 0; private T: PShip | null = null; private from: PShip | null = null; private ball: Ball | null = null; private pos = new THREE.Vector3(); private at = new THREE.Vector3(); private bars = h('div.bandes', { hidden: true }, h('i'), h('i'), h('span', {}, view.touch ? 'Touchez pour passer' : 'Une touche pour passer')); private slow = 0.4;
  private skip = (e: Event) => { if (!this.on) return; e.preventDefault(); e.stopImmediatePropagation(); this.pass(); };
  /** Le joueur passe le ralenti ; son geste ne doit pas tirer en même temps. */ pass() { if (this.on && this.t > 0.25) { this.stop(); this.calm = performance.now() + 350; } } private calm = 0; /** canons muets */ get mute() { return this.on || performance.now() < this.calm; }
  constructor(private w: PWorld, private root: HTMLElement) { this.fin = new Finish(w); root.append(this.bars); for (const k of ['pointerdown', 'keydown'] as const) addEventListener(k, this.skip, true); }
  dispose() { this.stop(); this.bars.remove(); for (const k of ['pointerdown', 'keydown'] as const) removeEventListener(k, this.skip, true); }
  /** Après une bordée du joueur. `eye` : caméra du moment. */
  arm(p: PShip, T: PShip | null, n: number, star: boolean, eye: THREE.Camera) { if (!this.fin.arm(p, T, n, star) || matchMedia('(prefers-reduced-motion:reduce)').matches) return; this.on = true; this.t = this.after = 0; this.T = T; this.from = p; this.ball = null; this.slow = clamp(T!.pos.distanceTo(p.pos) / 135 / LEGEND.fly, 0.2, 0.6); this.scale = 1; this.pos.copy(eye.position); this.at.copy(T!.pos); this.bars.hidden = false; this.root.classList.add('legende'); }
  stop() { if (!this.on) return; this.on = false; this.scale = 1; this.T = this.from = this.ball = null; this.bars.hidden = true; this.root.classList.remove('legende'); }
  /** Après chaque pas de simulation ; `real` : temps vécu. Rend ce qui vient d'arriver. */
  step(real: number) { const r = this.fin.step(); if (!this.on) return r; this.t += real; if (r === 'coup') this.after = 0.001; else if (r === 'raté') this.stop(); if (this.after) { this.after += real; this.scale = 0.4 + 0.6 * smooth(LEGEND.boom * 0.6, LEGEND.boom, this.after); if (this.after > LEGEND.boom) this.stop(); } else this.scale = this.slow; return r; }
  /** Place la caméra : derrière le boulet de tête, puis de côté, à distance de l'explosion. */
  camera(cam: THREE.PerspectiveCamera, dt: number, floor: (x: number, z: number) => number) {
    const T = this.T!, p = this.from!, w = this.w; if (!this.after && (!this.ball || this.ball.dead || this.ball.wet > 0 || this.ball.in)) { let b: Ball | null = null, m = -1; for (const q of w.balls) if (q.from === p && !q.dead && !q.in && !q.wet && q.t < 3) { const f = q.p.distanceTo(p.pos); if (f > m) { m = f; b = q; } } if (b && !this.ball) this.ball = b; else if (b && b.p.distanceTo(T.pos) > T.spec.L * 0.5 + 10) this.ball = b; }
    D.copy(T.pos).sub(p.pos).setY(0).normalize(); const b = this.ball, far = T.spec.L * 0.95 + 14;
    if (!this.after && b && !b.dead && !b.in && b.p.distanceTo(T.pos) > far) { D.copy(b.v).normalize(); P.copy(b.p).addScaledVector(D, -8); P.y += 1.7; P.x += -D.z * 1.6; P.z += D.x * 1.6; L.copy(b.p).addScaledVector(D, 40); } else { /* tout près : on s'arrête, un peu de côté, pour tout voir */ P.copy(T.pos).addScaledVector(D, -far); P.x += -D.z * far * 0.35; P.z += D.x * far * 0.35; P.y = pdeck(T.spec, 0) + 5 + this.after * 1.5; L.copy(T.pos).setY(T.spec.D + 5); }
    const k = 1 - Math.exp(-dt * (this.t < 0.3 ? 9 : this.after ? 4 : 13)); this.pos.lerp(P, k); this.at.lerp(L, 1 - Math.exp(-dt * 7)); this.pos.y = Math.max(this.pos.y, floor(this.pos.x, this.pos.z) + 1.5); cam.position.copy(this.pos); M.lookAt(this.pos, this.at, UP); cam.quaternion.copy(Q.setFromRotationMatrix(M)); cam.fov = 50; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return this.at;
  }
}
