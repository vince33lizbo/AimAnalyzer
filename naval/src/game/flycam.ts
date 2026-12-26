// Caméras de vol : poursuite souple, cockpit (ou capteur pour les drones) et suivi de la cible.
import * as THREE from 'three';
import type { Aircraft } from '../sim/air';
import type { World } from '../sim/world';
import type { WorldView } from '../render/worldview';
import type { Engine } from '../render/engine';
import type { AirType } from '../sim/specs';
import { U } from '../render/glsl';
import { clamp, damp, sat } from '../sim/core';
export type FlyView = 'poursuite' | 'cockpit' | 'cible';
export const VIEWS: FlyView[] = ['poursuite', 'cockpit', 'cible'];
export const viewName = (v: FlyView, t: AirType) => (v === 'cockpit' ? (t === 'chasseur' || t === 'helico' ? 'Cockpit' : t === 'bombardier' ? 'Caméra de nez' : 'Caméra du drone') : v === 'cible' ? 'Suivi de cible' : 'Poursuite');
const DIST: Record<AirType, number> = { chasseur: 21, dronec: 19, helico: 22, drone: 15, bombardier: 52 };
/** Œil du pilote, repère de l'appareil (x à droite, y en haut, z vers l'arrière). */
export const EYE: Record<AirType, [number, number, number]> = { chasseur: [0, 1.06, -4.55], helico: [0.52, 0.42, -3.1], dronec: [0, -0.62, -5.0], drone: [0, -0.62, -3.5], bombardier: [0, 1.5, -8.5] };
const F = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), ZERO = new THREE.Vector3();
export class FlyCam {
  view: FlyView = 'poursuite'; zoom = 1; /** regard écarté de l'axe (radians), ramené au centre quand on lâche */ lx = 0; ly = 0; held = false; private lt = 0; private f = new THREE.Vector3(0, 0, -1); private u = new THREE.Vector3(0, 1, 0); private fov = 60; private fade = 0; private init = false; private seen = new THREE.Vector3(); noteT = 0; shakeOn = true;
  reset(a: Aircraft) { this.init = false; this.fade = 0; this.lx = this.ly = 0; this.zoom = 1; this.f.set(Math.sin(a.heading), 0, -Math.cos(a.heading)); this.u.set(0, 1, 0); if (this.view === 'cible') this.view = 'poursuite'; this.noteT = 0; }
  set(v: FlyView) { if (v === this.view) return; if (v === 'cockpit' || this.view === 'cockpit') this.fade = 0; this.view = v; this.lx = this.ly = 0; this.noteT = 1.8; }
  drag(dx: number, dy: number, sens: number, inv: boolean) { const k = 0.0046 * sens; this.lx += dx * k; this.ly = clamp(this.ly - dy * k * (inv ? -1 : 1), -1.25, 1.35); this.lt = 1.1; }
  wheel(d: number) { this.zoom = clamp(this.zoom * Math.pow(1.0012, d), 0.6, 4); }
  /** Vue intérieure : le modèle extérieur laisse place au poste de pilotage. */
  get inside() { return this.view === 'cockpit'; }
  update(dt: number, w: World, v: WorldView, a: Aircraft, e: Engine) {
    const c = a.ctl!, cam = e.cam, heli = a.vtol, down = a.dead || a.gone, V = a.speed; this.fade = Math.min(1, this.fade + dt * 3.2); this.noteT -= dt; e.post.fade = this.fade; if (!this.held && (this.lt -= dt) < 0) { this.lx = damp(this.lx, 0, 3.6, dt); this.ly = damp(this.ly, 0, 3.6, dt); }
    const view = down ? 'poursuite' : this.view; e.post.view = 0; const eye = a.type !== 'chasseur' && !heli; let fov = heli ? 58 : 58 + 13 * sat((V - 130) / 210) * (e.cam.aspect > 1.2 ? 1 : 0.5), near = 1.6; const tgt = view === 'cible' && c.target ? w.ent(c.target) : null;
    if (down) { // l'appareil est perdu : la caméra le regarde tomber
      if (!a.gone) this.seen.copy(a.pos); P.copy(cam.position).addScaledVector(this.f, dt * 14); P.y = Math.max(P.y - dt * 4, 12, this.floor(w, P) + 6); T.copy(this.seen).sub(P); if (T.lengthSq() > 1) this.f.lerp(T.normalize(), Math.min(1, dt * 4)).normalize(); this.u.lerp(UP, Math.min(1, dt * 2)).normalize(); this.place(cam, P, this.f, this.u); fov = 52; }
    else if (view === 'cockpit') { const o = EYE[a.type]; P.set(o[0], o[1], o[2]).applyQuaternion(a.quat).add(a.pos); E.set(this.ly - (a.type === 'chasseur' ? 0.02 : 0.05), -this.lx, 0); cam.position.copy(P); cam.quaternion.copy(a.quat).multiply(Q.setFromEuler(E)); near = eye ? 0.4 : 0.05; fov = eye ? 46 : e.cam.aspect > 1.9 ? 58 : 64; this.f.set(0, 0, -1).applyQuaternion(a.quat); this.u.set(0, 1, 0).applyQuaternion(a.quat); }
    else { const D = DIST[a.type] * this.zoom; let h = D * 0.17; if (tgt) { F.copy(tgt.pos).sub(a.pos); if (F.length() < 5) F.copy(this.f); F.normalize(); this.f.lerp(F, this.init ? 1 - Math.exp(-7 * dt) : 1).normalize(); this.u.lerp(UP, 1 - Math.exp(-4 * dt)).normalize(); fov = 46; }
      else if (heli && c.trick?.k !== 'looping') { F.set(Math.sin(a.heading), clamp(a.vel.y / 40, -0.25, 0.2) - 0.07, -Math.cos(a.heading)).normalize(); this.f.lerp(F, this.init ? 1 - Math.exp(-(c.arcade ? 5.5 : 3.6) * dt) : 1).normalize(); this.u.lerp(R.set(0, 1, 0).applyQuaternion(a.quat).multiplyScalar(0.22).addScaledVector(UP, 0.78), 1 - Math.exp(-3 * dt)).normalize(); }
      else { c.course(F); if (a.state !== 'pont' && !heli) F.multiplyScalar(0.5).addScaledVector(c.nose(N), 0.5).normalize(); this.f.lerp(F, this.init ? 1 - Math.exp(-(a.type === 'chasseur' ? 6.2 : 4.6) * dt) : 1).normalize(); if (c.arcade) T.copy(c.up).multiplyScalar(0.8).addScaledVector(UP, 0.2 * sat(c.up.y * 2 - 0.4)); else T.set(0, 1, 0).applyQuaternion(a.quat).multiplyScalar(0.74).addScaledVector(UP, 0.26); this.u.lerp(T, this.init ? 1 - Math.exp(-5.2 * dt) : 1).normalize(); }
      // Regard libre : la caméra tourne autour de l'appareil
      F.copy(this.f); R.crossVectors(F, this.u).normalize(); T.crossVectors(R, F).normalize(); if (Math.abs(this.lx) + Math.abs(this.ly) > 1e-4) { F.applyAxisAngle(T, -this.lx); R.crossVectors(F, T).normalize(); F.applyAxisAngle(R, this.ly); T.crossVectors(R, F).normalize(); h *= 1 - 0.6 * sat(Math.abs(this.lx) + Math.abs(this.ly)); }
      P.copy(a.pos).addScaledVector(F, -D).addScaledVector(T, h); const g = this.floor(w, P); if (P.y < g + 1.8) P.y = g + 1.8; this.place(cam, P, F, T); near = a.state === 'pont' || a.pos.y < 60 ? 0.8 : 1.8; }
    this.init = true; this.fov = damp(this.fov, fov, 5, dt); cam.fov = view === 'cockpit' ? fov : this.fov; cam.near = near;
    if (this.shakeOn) { const t = performance.now() * 0.001, k = v.fx.shake * 0.006 + (c.stall && !heli ? 0.0035 : 0) + (c.ab ? 0.0006 : 0) + (c.trigger && (c.arms.canon ?? 0) > 0 ? 0.0016 : 0) + (heli && view === 'cockpit' ? 0.0005 : 0) + (a.state === 'pont' && !heli && a.t > 1.5 ? 0.0022 : 0) + Math.max(0, Math.abs(c.n) - 5) * 0.0004; if (k > 1e-5) { E.set(Math.sin(t * 47) * k, Math.sin(t * 39 + 1) * k, Math.sin(t * 58 + 2) * k * 0.8); cam.quaternion.multiply(Q.setFromEuler(E)); } }
    U.uUnder.value = 0; // Ombres : l'appareil seul en vol, le pont entier à proximité d'un bâtiment
    let r = view === 'cockpit' ? 9 : 16; e.shadowAt.copy(a.gone ? cam.position : a.pos); for (const s of w.ships) if (!s.gone && s.side === a.side && a.pos.y < 130) { const d = s.pos.distanceTo(a.pos); if (d < s.spec.L * 0.5 + 220) { r = Math.max(r, Math.min(190, s.spec.L * 0.66)); e.shadowAt.lerp(s.pos, 0.6); break; } } e.shadowR = r;
  }
  private floor(w: World, p: THREE.Vector3) { return Math.max(w.ocean.height(p.x, p.z, 1), w.terrain.empty ? -99 : w.terrain.at(p.x, p.z)); }
  private place(cam: THREE.PerspectiveCamera, p: THREE.Vector3, f: THREE.Vector3, u: THREE.Vector3) { M.lookAt(ZERO, f, u); cam.quaternion.setFromRotationMatrix(M); cam.position.copy(p); }
}
