// Mode pirate sur PC : dessin des pirates à pied. `pose` choisit les gestes d'un homme d'après son état ; les formes, tenues et animations sont dans troupe.ts.
import * as THREE from 'three';
import { clamp } from '../sim/core';
import type { Crews, Man } from './crew';
import { type Look, type Step, Troupe, look } from './troupe';
export const MAX = 170;
const E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), S = new THREE.Vector3(), M = new THREE.Matrix4(), Tl = new THREE.Matrix4();
const ease = (t: number) => t * t * (3 - 2 * t);
/** Durée du fondu entre deux gestes, en secondes. */
const FADE = 0.13;
interface Mem { look: Look; key: string; up: Step; low: Step; from: number; fromL: number; t: number }
export class MenView {
  private troupe: Troupe; private mem = new WeakMap<Man, Mem>(); /** arme en main du joueur */ pistol = false;
  constructor(public crews: Crews, root: THREE.Object3D) { this.troupe = new Troupe(root, MAX, 24, true); }
  get count() { return this.troupe.count; }
  /** `near` : la caméra est sur le pont ; un ami collé à l'objectif ne masque pas la vue. */
  update(t: number, cam: THREE.Vector3, near = false, hide: Man | null = null) {
    this.troupe.begin(); for (const m of this.crews.men) { if (m.ship.broken || (m.down && m.down > 4.9)) continue; const d = m.ship.pos.distanceTo(cam); if (m === hide || d > 260) continue; if (near && !m.me && m.side === 0 && !m.leap && this.crews.at(m, P, 1.4).distanceTo(cam) < 1.9) continue; this.pose(m, t, d < 60 ? this.crews.at(m, P, 1.4).distanceTo(cam) : d); } this.troupe.end();
  }
  private pose(m: Man, t: number, d: number) {
    const T = this.troupe, n = Math.floor(m.seed * 9973); let o = this.mem.get(m); if (!o) this.mem.set(m, (o = { look: look(m.side, m.role, n), key: '', up: [0, 0, 0], low: [0, 0, 0], from: 0, fromL: 0, t: -9 })); const w = o.look.who, big = m.kind === 'colosse' ? 1.3 : m.role === 'matelot' ? 0.97 + ((m.seed * 7) % 1) * 0.1 : 1.1;
    const fight = !!m.foe || m.guard || m.wind > 0 || (m.me && !this.idle(m)), gun = m.me ? this.pistol : m.aim > 0 || m.kick > 0, musket = gun && m.musket && !m.me, idle = (t * 0.9 + m.seed * 7) as number; let y = 0, key = 'repos', low = T.step(w, 'Idle', idle, true), up = low;
    // jambes, puis buste ; le dernier geste choisi l'emporte
    if (m.v > 0.25) { const run = m.v > 3; key = run ? 'court' : 'marche'; low = up = T.step(w, run ? 'Run' : 'Walk', m.walk / (2 * Math.PI), true); }
    if (m.cheer > 0) { const j = Math.abs(Math.sin(t * 7 + m.seed * 6)); y = j * 0.13; key = 'joie'; up = T.blend(w, 'joie', 'joie2', j); }
    if (m.hurt > 0.05) { key = 'touché'; up = T.step(w, 'HitReact', 1 - m.hurt); }
    if (gun) { key = musket ? 'mousquet' : 'pistolet'; up = musket ? T.step(w, 'epaule') : T.blend(w, 'vise', 'recul', clamp(m.kick, 0, 1)); }
    if (m.guard) { key = 'garde'; up = T.blend(w, 'garde', 'pare', clamp(m.hurt * 2, 0, 1)); }
    // le coup : l'élan suit la préparation, la taille suit le coup porté
    if (m.wind > 0) { key = 'coup'; up = T.step(w, 'Sword', 0.36 * ease(clamp((1 - m.wind / m.tell) * 1.8, 0, 1))); if (m.v < 0.6) low = up; } if (m.swing > 0) { key = 'coup'; up = T.step(w, 'Sword', 0.36 + 0.64 * (1 - m.swing)); if (m.v < 0.6) low = up; }
    if (m.boot > 0.15) { key = 'botte'; low = T.step(w, 'Jump_Idle', 0.3); } if (m.dizzy > 0.1 && !m.down) { key = 'sonné'; up = T.step(w, 'HitReact', 0.32 + Math.sin(t * 6 + m.seed * 9) * 0.14); }
    if (m.yield) { key = 'rend'; up = low = T.step(w, 'rend'); } if (m.leap) { key = 'saut'; up = low = T.step(w, 'Jump_Idle', t * 2, true); } let sink = 0; if (m.down) { key = 'mort'; up = low = T.step(w, 'Death', m.down / 0.75); y = 0; sink = clamp((m.down - 3.6) / 1.3, 0, 1); }
    if (key !== o.key) { o.key = key; o.from = o.up[o.up[2] > 0.5 ? 1 : 0]; o.fromL = o.low[o.low[2] > 0.5 ? 1 : 0]; o.t = o.t < 0 ? 0 : t; } o.up = up; o.low = low; const k = (t - o.t) / FADE; if (k < 1 && k >= 0 && o.t > 0) { up = [o.from, up[up[2] > 0.5 ? 1 : 0], k]; low = [o.fromL, low[low[2] > 0.5 ? 1 : 0], k]; }
    o.look.arm = m.yield || m.down ? null : gun ? (musket ? 'mousquet' : 'pistolet') : fight || m.role !== 'matelot' || m.ship !== m.home ? 'sabre' : null;
    // racine : sur le pont, dans l'inclinaison du navire
    const s = m.ship; /* buste engagé : le coup part d'un côté et finit de l'autre ; tour complet ; appui du coup de pied ; chancelant */ const turn = (m.spin > 0 ? (1 - ease(m.spin)) * 2 * Math.PI * m.alt : m.swing > 0 ? m.alt * (0.75 - 1.5 * ease(1 - m.swing)) : m.wind > 0 ? -0.55 * m.alt * (1 - m.wind / m.tell) : 0), pitch = m.boot > 0 ? 0.4 * Math.sin(m.boot * Math.PI) : m.swing > 0.4 ? -0.16 : m.wind > 0 ? 0.12 : 0, roll = m.dizzy > 0 && !m.down ? Math.sin(t * 5 + m.seed * 9) * 0.14 : 0;
    if (m.over) { if (m.over.wet) return; M.compose(m.over.p, Q.setFromEuler(E.set(m.down * 5, -m.h, m.down * 3)), P.set(big, big, big)); } else if (m.leap) { this.crews.flight(m, S); const l = m.leap, hd = Math.atan2(l.to.pos.x - l.from.x, -(l.to.pos.z - l.from.z)); M.compose(S, Q.setFromEuler(E.set(0, -(m.me ? s.heading + m.h : hd), 0)), P.set(big, big, big)); } else { M.compose(s.pos, s.quat, ONE); const k = big * (1 - sink * 0.97); M.multiply(Tl.compose(P.set(m.x, m.y + y + sink * 0.05, -m.f), Q.setFromEuler(E.set(pitch, -m.h - turn, roll)), S.set(k, k, k))); }
    T.add(M, o.look, up, low, d);
  }
  private idle(m: Man) { return m.v < 9 && !this.crews.men.some(o => o.side !== m.side && !o.down && !o.yield && o.ship === m.ship); }
  dispose() { this.troupe.dispose(); }
}
