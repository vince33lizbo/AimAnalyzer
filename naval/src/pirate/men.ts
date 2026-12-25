// Mode pirate sur PC : dessin des pirates à pied. Chaque pièce du corps est un seul groupe d'instances, articulé par `pose`.
// L'aspect tient dans deux fonctions : `parts` (formes) et `dress` (couleurs).
import * as THREE from 'three';
import { Geo, type M, type V3 } from '../render/geo';
import { clamp } from '../sim/core';
import { DETAIL } from '../render/shipmodel';
import type { Crews, Man } from './crew';
import { colr } from '../render/geo';
import { W, woodMaterial } from './wood';
export const MAX = 170;
type Part = 'torse' | 'manteau' | 'tete' | 'foulard' | 'tricorne' | 'bras' | 'avant' | 'cuisse' | 'jambe' | 'sabre' | 'pistolet' | 'mousquet';
/** Nombre de fois que chaque pièce sert pour un homme. */
const PER: Record<Part, number> = { torse: 1, manteau: 1, tete: 1, foulard: 1, tricorne: 1, bras: 2, avant: 2, cuisse: 2, jambe: 2, sabre: 1, pistolet: 1, mousquet: 1 };
/** Articulations, en mètres : hanche, épaule, cou ; longueurs du bras et de la jambe. */
const J = { hip: 0.86, hx: 0.12, sh: 0.5, sx: 0.27, neck: 0.62, arm: 0.29, fore: 0.27, thigh: 0.42, shin: 0.44 };
/** Formes. Origine de chaque pièce : son articulation ; les membres pendent vers -y ; l'homme regarde vers -z. Blanc = prend la couleur donnée par `dress`. */
function parts(): Record<Part, THREE.BufferGeometry> {
  const w = colr(1, 1, 1, 0.9, 3), boot = colr(0.1, 0.045, 0.02, 0.7, 3), boot2 = colr(0.18, 0.09, 0.04, 0.75, 3), dk = colr(0.12, 0.1, 0.09, 0.8, 3), belt = colr(0.07, 0.035, 0.018, 0.6, 3), brass = W.gold, steel: M = { c: [0.62, 0.64, 0.66], r: 0.28, m: 0, k: 7 }, wood = { ...W.oak, c: [0.2, 0.09, 0.04] as V3, k: 3 }; const g = (f: (g: Geo) => void) => { const o = new Geo(); f(o); return o.all(); };
  return {
    // torse : origine aux hanches
    torse: g(o => { o.tube([0, -0.06, 0], [0, 0.16, 0.01], 0.2, 0.225, 10, w); o.tube([0, 0.16, 0.01], [0, 0.48, 0], 0.225, 0.275, 10, w); o.tube([0, 0.48, 0], [0, 0.62, 0], 0.275, 0.11, 10, w); o.tube([0, 0.0, 0], [0, 0.12, 0.005], 0.23, 0.238, 10, belt); o.box(0, 0.06, 0.232, 0.13, 0.12, 0.04, brass); o.tube([-0.2, 0.53, -0.14], [0.17, 0.08, -0.215], 0.042, 0.035, 5, belt); o.tube([-0.2, 0.53, 0.14], [0.17, 0.08, 0.225], 0.042, 0.035, 5, belt); }),
    // basques du manteau : officiers et chef
    manteau: g(o => { const n = 9, a0 = 0.95, a1 = Math.PI * 2 - 0.95; for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n, P = (t: number, r: number, y: number): V3 => [Math.sin(t) * r, y, -Math.cos(t) * r]; o.quad(P(a, 0.24, 0.16), P(b, 0.24, 0.16), P(b, 0.38, -0.44), P(a, 0.38, -0.44), w, [0, 0, 0]); } for (const q of [-1, 1]) { o.box(q * 0.27, 0.56, 0, 0.2, 0.06, 0.24, brass); o.box(q * 0.29, 0.51, 0, 0.17, 0.06, 0.2, brass); for (let i = 0; i < 4; i++) o.sphere(q * 0.085, 0.17 + i * 0.09, 0.235 + i * 0.01, 0.027, brass, 6); } }),
    // tête : origine au cou
    tete: g(o => { o.tube([0, -0.06, 0], [0, 0.08, 0], 0.09, 0.095, 7, w); o.sphere(0, 0.2, 0, 0.18, w, 12, false, 1.1); o.obox([0, 0.075, -0.07], [0.105, 0, 0], [0, 0.06, 0], [0, 0, 0.11], w); /* gros nez, oreilles, yeux, sourcils */ o.sphere(0, 0.17, 0.2, 0.055, w, 7); for (const q of [-1, 1]) { o.sphere(q * 0.182, 0.18, -0.01, 0.045, w, 6); o.sphere(q * 0.068, 0.225, 0.157, 0.03, colr(0.75, 0.72, 0.66, 0.5, 3), 6); o.sphere(q * 0.066, 0.223, 0.181, 0.015, colr(0.02, 0.015, 0.012, 0.4, 3), 5); o.obox([q * 0.072, 0.272, -0.172], [0.05, -q * 0.016, 0], [0, 0.014, 0], [0, 0, 0.02], dk); } }),
    // foulard noué, avec barbe
    foulard: g(o => { o.sphere(0, 0.25, 0, 0.196, w, 12, true, 0.98); o.tube([0, 0.235, 0], [0, 0.285, 0], 0.199, 0.197, 12, w); o.sphere(0.03, 0.25, -0.195, 0.05, w, 6); o.tube([0.06, 0.24, 0.18], [0.14, 0.05, 0.3], 0.035, 0.06, 5, w); o.tube([-0.01, 0.24, 0.18], [-0.02, 0.02, 0.28], 0.03, 0.052, 5, w); /* moustaches et barbiche */ for (const q of [-1, 1]) o.tube([q * 0.012, 0.115, -0.19], [q * 0.12, 0.085, -0.15], 0.028, 0.008, 5, dk); o.tube([0, 0.05, -0.15], [0, -0.05, -0.18], 0.045, 0.01, 5, dk); }),
    // tricorne : bords relevés, galon, et barbe
    tricorne: g(o => { o.sphere(0, 0.27, 0, 0.195, w, 12, true, 1.12); /* plume, vue de dos aussi */ o.tube([0.17, 0.36, 0.06], [0.31, 0.56, 0.2], 0.03, 0.06, 5, colr(0.75, 0.68, 0.52, 0.9, 3)); o.tube([0.31, 0.56, 0.2], [0.3, 0.52, 0.42], 0.06, 0.012, 5, colr(0.75, 0.68, 0.52, 0.9, 3)); const c: V3 = [0, 0.27, 0], R = (a: number) => 0.34 + 0.12 * Math.cos(a * 3), P = (a: number): V3 => [Math.sin(a) * R(a), 0.28 + 0.17 * (1 - Math.cos(a * 3)) * 0.5, -Math.cos(a) * R(a)]; for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, b = ((i + 1) / 24) * 6.2832; o.tri(c, P(a), P(b), w, [0, 0, 0]); o.tube(P(a), P(b), 0.02, 0.02, 4, brass, false); } o.sphere(0, 0.07, 0.085, 0.135, dk, 8, false, 1.05); o.tube([0, 0.03, -0.11], [0, -0.2, -0.17], 0.1, 0.015, 7, dk); }),
    bras: g(o => { o.sphere(0, 0, 0, 0.115, w, 8); o.tube([0, 0, 0], [0, -J.arm, 0], 0.11, 0.092, 7, w); }),
    avant: g(o => { o.sphere(0, 0, 0, 0.08, w, 7); o.tube([0, 0, 0], [0, -J.fore, 0], 0.08, 0.064, 7, w); o.sphere(0, -J.fore - 0.03, 0, 0.092, w, 8); o.tube([0, -J.fore + 0.07, 0], [0, -J.fore + 0.02, 0], 0.08, 0.076, 7, belt); }),
    cuisse: g(o => { o.sphere(0, 0, 0, 0.135, w, 8); o.tube([0, 0, 0], [0, -J.thigh, 0], 0.135, 0.112, 7, w); }),
    jambe: g(o => { o.sphere(0, 0, 0, 0.105, w, 7); o.tube([0, 0, 0], [0, -0.12, 0], 0.105, 0.1, 7, w); /* bottes à revers */ o.tube([0, -0.06, 0], [0, -0.15, 0], 0.15, 0.135, 8, boot2); o.tube([0, -0.1, 0], [0, -J.shin + 0.04, 0], 0.125, 0.092, 8, boot); o.box(0, -J.shin + 0.045, 0.06, 0.17, 0.11, 0.33, boot); }),
    // armes : origine dans la main
    sabre: g(o => { o.tube([0, 0, 0.07], [0, 0, -0.07], 0.024, 0.024, 6, belt); o.tube([0, 0.05, -0.08], [0, -0.09, -0.08], 0.02, 0.02, 5, brass); o.tube([0, -0.09, -0.08], [0, -0.07, 0.07], 0.013, 0.013, 5, brass); const L = 8; for (let i = 0; i < L; i++) { const a = i / L, b = (i + 1) / L, y = (t: number) => 0.13 * t * t, z = (t: number) => -0.09 - 0.76 * t, hh = (t: number) => 0.032 * (t > 0.8 ? 1 - (t - 0.8) * 4.6 : 1); for (const q of [-1, 1]) { o.tri([0, y(a) - hh(a), z(a)], [0, y(b) - hh(b), z(b)], [q * 0.009, y(a), z(a)], steel, [-q, 0, 0]); o.tri([q * 0.009, y(a), z(a)], [0, y(b) - hh(b), z(b)], [q * 0.009, y(b), z(b)], steel, [-q, 0, 0]); o.tri([q * 0.009, y(a), z(a)], [q * 0.009, y(b), z(b)], [0, y(a) + hh(a) * 0.5, z(a)], steel, [-q, 0, 0]); o.tri([q * 0.009, y(b), z(b)], [0, y(b) + hh(b) * 0.5, z(b)], [0, y(a) + hh(a) * 0.5, z(a)], steel, [-q, 0, 0]); } } }),
    pistolet: g(o => { o.tube([0, -0.05, 0.07], [0, 0.04, -0.03], 0.03, 0.028, 6, wood); o.box(0, 0.045, 0.14, 0.045, 0.045, 0.26, wood); o.tube([0, 0.075, 0], [0, 0.075, -0.33], 0.02, 0.024, 7, W.iron); o.box(0, 0.1, 0.0, 0.02, 0.05, 0.05, brass); }),
    mousquet: g(o => { o.box(0, -0.01, -0.28, 0.05, 0.12, 0.34, wood); o.box(0, 0.035, 0.22, 0.045, 0.05, 0.72, wood); o.tube([0, 0.075, 0.12], [0, 0.075, -0.95], 0.02, 0.018, 7, W.iron); }),
  };
}
type C3 = [number, number, number];
const SKIN: C3[] = [[0.62, 0.37, 0.24], [0.5, 0.28, 0.17], [0.32, 0.17, 0.095], [0.16, 0.08, 0.045], [0.68, 0.43, 0.3]], SHIRT: C3[] = [[0.66, 0.6, 0.48], [0.45, 0.07, 0.04], [0.2, 0.24, 0.3], [0.55, 0.4, 0.16], [0.13, 0.1, 0.085], [0.7, 0.66, 0.58]], TROU: C3[] = [[0.13, 0.09, 0.06], [0.09, 0.11, 0.17], [0.4, 0.33, 0.22], [0.2, 0.05, 0.04]], RAG: C3[] = [[0.55, 0.035, 0.025], [0.62, 0.36, 0.05], [0.08, 0.08, 0.09], [0.09, 0.25, 0.2]];
/** Couleurs d'un homme. Pirates bariolés ; marins du roi en bleu et blanc, pour les distinguer d'un coup d'œil. */
function dress(m: Man): Record<'skin' | 'cloth' | 'sleeve' | 'trousers' | 'hat', C3> {
  const n = Math.floor(m.seed * 9973), skin = SKIN[n % SKIN.length]; if (m.role === 'chef') return { skin: SKIN[0], cloth: [0.3, 0.015, 0.015], sleeve: [0.3, 0.015, 0.015], trousers: [0.05, 0.045, 0.05], hat: [0.035, 0.03, 0.03] };
  if (m.side) return m.role === 'officier' ? { skin, cloth: [0.03, 0.07, 0.3], sleeve: [0.03, 0.07, 0.3], trousers: [0.68, 0.64, 0.55], hat: [0.03, 0.035, 0.07] } : { skin, cloth: [0.05, 0.12, 0.38], sleeve: [0.7, 0.67, 0.6], trousers: [0.66, 0.62, 0.53], hat: [0.04, 0.09, 0.3] };
  if (m.role === 'officier') return { skin, cloth: [0.1, 0.055, 0.03], sleeve: [0.1, 0.055, 0.03], trousers: TROU[n % 3], hat: [0.05, 0.035, 0.025] }; const s = SHIRT[n % SHIRT.length]; return { skin, cloth: s, sleeve: s, trousers: TROU[(n >> 3) % TROU.length], hat: RAG[(n >> 5) % RAG.length] };
}
const E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), S = new THREE.Vector3(), col = new THREE.Color();
const mt = () => new THREE.Matrix4(), T = { root: mt(), torso: mt(), a: mt(), b: mt(), c: mt() }, Tl = mt();
/** Matrice d'une pièce posée sur sa mère : translation puis rotation. */
const joint = (o: THREE.Matrix4, up: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry = 0, rz = 0) => o.multiplyMatrices(up, Tl.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE));
const mix = (a: number, b: number, k: number) => a + (b - a) * k, ease = (t: number) => t * t * (3 - 2 * t);
export class MenView {
  mesh = {} as Record<Part, THREE.InstancedMesh>; private n = {} as Record<Part, number>; /** arme en main du joueur */ pistol = false;
  constructor(public crews: Crews, root: THREE.Object3D) { const G = parts(); for (const k of Object.keys(G) as Part[]) { const m = new THREE.InstancedMesh(G[k], woodMaterial(undefined, true), MAX * PER[k]); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * PER[k] * 3).fill(1), 3); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; m.layers.set(DETAIL); this.mesh[k] = m; root.add(m); } }
  private put(k: Part, M: THREE.Matrix4, c?: C3) { const m = this.mesh[k], i = this.n[k]++; m.setMatrixAt(i, M); if (c) col.setRGB(Math.sqrt(c[0]), Math.sqrt(c[1]), Math.sqrt(c[2])); else col.setRGB(1, 1, 1); m.setColorAt(i, col); }
  /** `near` : la caméra est sur le pont ; un ami collé à l'objectif ne masque pas la vue. */
  update(t: number, cam: THREE.Vector3, near = false, hide: Man | null = null) {
    for (const k of Object.keys(this.mesh) as Part[]) this.n[k] = 0; let c = 0; for (const m of this.crews.men) { if (c >= MAX) break; if (m.ship.broken || (m.down && m.down > 4.9)) continue; if (m === hide || m.ship.pos.distanceTo(cam) > 260) continue; if (near && !m.me && m.side === 0 && !m.leap && this.crews.at(m, P, 1.4).distanceTo(cam) < 1.9) continue; c++; this.pose(m, t); }
    for (const k of Object.keys(this.mesh) as Part[]) { const m = this.mesh[k]; m.count = this.n[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
  }
  private pose(m: Man, t: number) {
    const D = dress(m), big = m.role === 'matelot' ? 0.97 + (m.seed * 7 % 1) * 0.1 : 1.08, ph = m.walk, mv = clamp(m.v / 3, 0, 1), run = clamp((m.v - 3) / 2.5, 0, 1), br = Math.sin(t * 1.7 + m.seed * 9) * 0.02, fight = !!m.foe || m.guard || m.wind > 0 || (m.me && !this.idle(m)); let y = 0, lean = -0.05 - run * 0.2, fall = 0, twist = 0;
    // jambes
    const sw = Math.sin(ph) * (0.5 + run * 0.35) * mv; let lL = sw, lR = -sw, kL = -(0.12 + Math.max(0, -Math.cos(ph)) * (0.7 + run * 0.6)) * mv, kR = -(0.12 + Math.max(0, Math.cos(ph)) * (0.7 + run * 0.6)) * mv; y += Math.abs(Math.cos(ph)) * 0.05 * mv; if (fight && mv < 0.3) { lL = 0.35; lR = -0.25; kL = -0.35; kR = -0.3; y -= 0.05; }
    // bras : [épaule avant, écart, coude]
    let aL = [-sw * 0.8 + 0.05, -0.13, 0.35 + run * 0.7], aR = [sw * 0.8 + 0.05, 0.13, 0.35 + run * 0.7]; const armed = fight || m.role !== 'matelot' || m.ship !== m.home; if (fight) { aR = [0.55, 0.3, 1.05]; aL = [0.35, -0.55, 0.9]; twist = 0.25; }
    if (m.wind > 0) { const k = ease(clamp(1 - m.wind / 0.6, 0, 1)); aR = [mix(aR[0], 2.7, k), mix(0.3, 0.5, k), mix(1.05, 0.9, k)]; twist = mix(0.25, -0.5, k); lean = mix(lean, 0.12, k); }
    if (m.swing > 0) { const k = 1 - m.swing, s = ease(clamp(k * 2.4, 0, 1)), back = ease(clamp((k - 0.5) * 2, 0, 1)); aR = [mix(mix(2.6, 0.75, s), 0.55, back), mix(mix(0.6, -0.55, s), 0.3, back), mix(0.35, 1.05, back)]; twist = mix(mix(-0.5, 0.75, s), 0.25, back); lean = mix(-0.3, -0.05, back); }
    if (m.guard) { aR = [1.35, -0.45, 0.75]; aL = [0.9, -0.2, 1.1]; }
    const gun = m.me ? this.pistol : m.aim > 0 || m.kick > 0; if (gun && m.swing <= 0) { if (m.musket && !m.me) { aR = [1.0, -0.15, 0.95]; aL = [1.35, 0.35, 0.25]; } else { aR = [1.5 + m.kick * 0.55, 0.02, 0.06 + m.kick * 0.4]; aL = [0.2, -0.3, 0.6]; } twist = m.musket && !m.me ? 0.35 : 0.12; }
    if (m.cheer > 0) { const j = Math.abs(Math.sin(t * 7 + m.seed * 6)); y += j * 0.13; aR = [2.8, 0.25, 0.2]; aL = [2.6, -0.35, 0.3 + j * 0.4]; twist = 0; } if (m.yield) { aL = [2.75, -0.3, 0.55]; aR = [2.75, 0.3, 0.55]; lean = 0.03; y -= 0.38; lL = 0.2; kL = -1.7; lR = 0.1; kR = -1.6; }
    if (m.hurt > 0) { lean += m.hurt * 0.35; twist += m.hurt * 0.3; } if (m.leap) { const k = m.leap.t; lL = 0.9; kL = -1.1; lR = -0.5; kR = -0.7; aR = [2.3 - k, 0.5, 0.4]; aL = [1.8, -0.7, 0.3]; lean = -0.25; }
    let sink = 0; if (m.down) { const k = clamp(m.down / 0.55, 0, 1); fall = 1.5 * k * k; y = -0.02 - k * 0.7 + Math.sin(Math.PI * k) * 0.12; aL = [0.3 + k, -1.1 * k, 0.2]; aR = [0.2 + k * 0.7, 1.0 * k, 0.3]; lL = 0.15; kL = -0.35 * k; lR = -0.05; kR = -0.1; sink = clamp((m.down - 3.6) / 1.3, 0, 1); }
    // racine : sur le pont, dans l'inclinaison du navire
    const s = m.ship; if (m.leap) { const a = this.crews.flight(m, P); S.copy(a); const l = m.leap, hd = Math.atan2(l.to.pos.x - l.from.x, -(l.to.pos.z - l.from.z)); T.root.compose(S, Q.setFromEuler(E.set(0, -(m.me ? s.heading + m.h : hd), 0)), new THREE.Vector3(big, big, big)); } else { T.root.compose(s.pos, s.quat, ONE); const k = big * (1 - sink * 0.97); Tl.compose(P.set(m.x, m.y + sink * 0.05, -m.f), Q.setFromEuler(E.set(0, -m.h, 0)), S.set(k, k, k)); T.root.multiply(Tl); }
    const hy = J.hip + y; joint(T.torso, T.root, 0, hy, 0, fall || lean + br, -twist, 0); const pel = joint(T.c.clone(), T.root, 0, hy, 0, fall, -twist * 0.25, 0);
    this.put('torse', T.torso, D.cloth); if (m.role !== 'matelot') this.put('manteau', T.torso, D.cloth); joint(T.a, T.torso, 0, J.neck, 0, fall ? 0.2 : -lean * 0.7, twist * 0.9, 0); this.put('tete', T.a, D.skin); this.put(m.role === 'matelot' ? 'foulard' : 'tricorne', T.a, D.hat);
    for (const q of [-1, 1]) { const l = q < 0 ? lL : lR, k = q < 0 ? kL : kR; joint(T.a, pel, q * J.hx, 0, 0, l, 0, q * 0.05); this.put('cuisse', T.a, D.trousers); joint(T.b, T.a, 0, -J.thigh, 0, k); this.put('jambe', T.b, D.trousers); }
    for (const q of [-1, 1]) { const a = q < 0 ? aL : aR; joint(T.a, T.torso, q * J.sx, J.sh, 0, a[0], 0, a[1]); this.put('bras', T.a, D.sleeve); joint(T.b, T.a, 0, -J.arm, 0, a[2]); this.put('avant', T.b, D.skin); if (q > 0 && !m.yield && !m.down) { if (gun) { const g = m.musket && !m.me ? 'mousquet' : 'pistolet'; joint(T.c, T.b, 0, -J.fore - 0.03, 0, g === 'mousquet' ? -a[0] - a[2] : -Math.PI / 2); this.put(g, T.c); } else if (armed) { joint(T.c, T.b, 0, -J.fore - 0.03, 0, m.swing > 0 ? -0.9 * Math.sin(Math.PI * m.swing) - 0.2 : fight ? 0.1 : -0.35, 0, m.guard ? 1.1 : 0); this.put('sabre', T.c); } } }
  }
  private idle(m: Man) { return m.v < 9 && !this.crews.men.some(o => o.side !== m.side && !o.down && !o.yield && o.ship === m.ship); }
  dispose() { for (const m of Object.values(this.mesh)) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }
}
