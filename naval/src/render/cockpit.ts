// Postes de pilotage vus de l'intérieur (chasseur, hélicoptère) : planche de bord, montants de verrière, manche et écrans vivants.
// Repère de l'appareil : x à droite, y en haut, avant = -z (les « f » de Geo sont positifs vers l'avant).
import * as THREE from 'three';
import { Geo, MAT, type M, type V3, colr } from './geo';
import type { Aircraft } from '../sim/air';
import type { World } from '../sim/world';
import { ARMS } from '../sim/flight';
import { DEG, TAU, clamp, wrap360 } from '../sim/core';
type Kind = 'radar' | 'horizon' | 'armes'; interface Slot { p: V3[]; kind: Kind }
const BLK = MAT.black, DK = colr(0.045, 0.05, 0.055, 0.8, 8), GR = colr(0.1, 0.108, 0.112, 0.75, 8), G = '#8dffb0', AMB = '#f0b44a', EN = '#ff6d50', AMI = '#74c7e6';
/** Écran plat : centre, largeur, hauteur, inclinaison vers l'arrière, avec son cadre. */
function mfd(b: Geo, out: Slot[], kind: Kind, x: number, y: number, f: number, w: number, h: number, tilt: number) {
  const c = Math.cos(tilt), s = Math.sin(tilt), P = (u: number, v: number, d: number): V3 => [x + u, y + v * c + d * s, -f - v * s + d * c], e = 0.012;
  b.obox(P(0, 0, 0), [w / 2 + e, 0, 0], [0, (h / 2 + e) * c, -(h / 2 + e) * s], [0, 0.006 * s, 0.006 * c], GR); out.push({ kind, p: [P(-w / 2, -h / 2, 0.008), P(w / 2, -h / 2, 0.008), P(w / 2, h / 2, 0.008), P(-w / 2, h / 2, 0.008)] });
  for (let i = 0; i < 5; i++) for (const q of [-1, 1]) b.obox(P((i / 4 - 0.5) * w * 0.8, q * (h / 2 + 0.006), 0.008), [0.006, 0, 0], [0, 0.0035 * c, -0.0035 * s], [0, 0.003 * s, 0.003 * c], BLK);
}
const arc = (b: Geo, pts: V3[], r: number, m: M) => { for (let i = 0; i + 1 < pts.length; i++) b.tube(pts[i], pts[i + 1], r, r, 6, m); };
function jet(): { b: Geo; s: Slot[] } {
  const b = new Geo(), s: Slot[] = []; b.box(0, 0.845, 5.27, 0.78, 0.022, 0.24, BLK); b.box(0, 0.62, 5.24, 0.86, 0.44, 0.03, DK); b.box(0, 0.44, 5.13, 0.2, 0.32, 0.18, DK);
  mfd(b, s, 'radar', -0.25, 0.7, 5.205, 0.2, 0.2, 0.28); mfd(b, s, 'horizon', 0, 0.7, 5.205, 0.2, 0.2, 0.28); mfd(b, s, 'armes', 0.25, 0.7, 5.205, 0.2, 0.2, 0.28);
  // Glace du viseur : deux montants et un cadre fin
  for (const q of [-1, 1]) { b.tube([q * 0.13, 0.85, -5.2], [q * 0.125, 1.17, -5.32], 0.005, 0.004, 6, BLK); b.box(q * 0.43, 0.7, 4.72, 0.13, 0.05, 0.95, DK); b.box(q * 0.5, 0.79, 4.75, 0.05, 0.07, 1.25, GR); } b.tube([-0.125, 1.17, -5.32], [0.125, 1.17, -5.32], 0.004, 0.004, 6, BLK);
  // Baquet : plancher et flancs
  b.box(0, 0.24, 4.7, 1.1, 0.03, 1.3, BLK); for (const q of [-1, 1]) b.box(q * 0.535, 0.5, 4.72, 0.03, 0.56, 1.3, DK); b.box(0, 0.45, 5.32, 1.06, 0.62, 0.03, BLK);
  // Arceau du pare-brise et rail de verrière
  const bow: V3[] = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; bow.push([Math.cos(a) * 0.53, 0.82 + Math.sin(a) * 0.58, -5.5 + Math.sin(a) * 0.3]); } arc(b, bow, 0.016, DK);
  b.box(-0.43, 0.77, 4.98, 0.05, 0.1, 0.09, BLK); b.tube([0.43, 0.72, -4.95], [0.42, 0.86, -4.93], 0.014, 0.02, 8, BLK); for (let i = 0; i < 6; i++) for (const q of [-1, 1]) b.box(q * (0.4 + (i % 2) * 0.05), 0.73, 4.5 + i * 0.05, 0.016, 0.012, 0.016, i % 3 ? GR : MAT.white);
  b.box(0, 0.75, 4.16, 0.42, 0.9, 0.1, DK); b.box(0, 1.16, 4.2, 0.24, 0.2, 0.1, BLK); return { b, s };
}
function chopper(): { b: Geo; s: Slot[] } {
  const b = new Geo(), s: Slot[] = []; b.box(0, 0.12, 3.95, 1.7, 0.03, 0.3, BLK); b.box(0, -0.12, 3.93, 1.7, 0.46, 0.04, DK); b.box(0, -0.45, 3.45, 0.34, 0.5, 0.9, DK);
  for (const x of [-0.52, 0.52]) { mfd(b, s, 'horizon', x - 0.13, -0.02, 3.89, 0.22, 0.2, 0.22); mfd(b, s, 'radar', x + 0.13, -0.02, 3.89, 0.22, 0.2, 0.22); } mfd(b, s, 'armes', 0, -0.03, 3.89, 0.2, 0.2, 0.22);
  // Montants du pare-brise, traverse haute et panneau de plafond
  for (const x of [-1, 1]) { b.tube([x * 0.95, 0.12, -3.95], [x * 0.88, 1.2, -3.1], 0.035, 0.035, 8, DK); b.tube([x * 1.02, 0.1, -3.95], [x * 1.05, 0.05, -2.3], 0.04, 0.04, 8, DK); b.tube([x * 1.05, 0.05, -2.45], [x * 0.95, 1.2, -2.4], 0.035, 0.035, 8, DK); b.box(x * 0.52, -0.35, 2.75, 0.5, 0.12, 0.5, GR); b.box(x * 0.52, 0.02, 2.5, 0.5, 0.75, 0.1, GR); b.tube([x * 0.52, -0.6, -3.35], [x * 0.52, -0.12, -3.42], 0.015, 0.022, 8, BLK); }
  b.tube([0, 0.12, -3.98], [0, 1.2, -3.15], 0.028, 0.028, 8, DK); b.tube([-0.88, 1.2, -3.12], [0.88, 1.2, -3.12], 0.04, 0.04, 8, DK); b.box(0, 1.2, 2.75, 0.5, 0.06, 0.7, DK); for (let i = 0; i < 18; i++) b.box(-0.18 + (i % 6) * 0.072, 1.162, 2.55 + Math.floor(i / 6) * 0.16, 0.02, 0.02, 0.03, i % 5 ? MAT.white : MAT.yellow); for (let i = 0; i < 24; i++) b.box(-0.11 + (i % 4) * 0.072, -0.195, 3.15 + Math.floor(i / 4) * 0.12, 0.03, 0.012, 0.03, i % 7 ? GR : MAT.yellow); return { b, s };
}
export class Cockpit {
  group = new THREE.Group(); private cv: { k: Kind; c: CanvasRenderingContext2D; t: THREE.CanvasTexture }[] = []; private mats: THREE.ShaderMaterial[] = []; private geos: THREE.BufferGeometry[] = []; private i = 0;
  constructor(public a: Aircraft, mat: THREE.Material) {
    const { b, s } = a.type === 'helico' ? chopper() : jet(), g = b.all(), m = new THREE.Mesh(g, mat); this.geos.push(g); m.frustumCulled = false; m.receiveShadow = true; this.group.add(m);
    for (const k of ['radar', 'horizon', 'armes'] as Kind[]) { const e = document.createElement('canvas'); e.width = e.height = 256; const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; this.cv.push({ k, c: e.getContext('2d')!, t }); }
    for (const o of s) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => o.p[i]), 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2)); this.geos.push(q);
      const M_ = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { t: { value: this.cv.find(c => c.k === o.kind)!.t }, k: { value: 1 } }, vertexShader: 'out vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'precision highp float;in vec2 u;layout(location=0) out vec4 o;uniform sampler2D t;uniform float k;void main(){vec3 c=texture(t,u).rgb;o=vec4((pow(c,vec3(2.))+.004)*k,1.);}' }); this.mats.push(M_); const x = new THREE.Mesh(q, M_); x.frustumCulled = false; this.group.add(x); }
  }
  /** Un écran redessiné par image, à tour de rôle. */
  update(w: World, exposure: number) { for (const m of this.mats) m.uniforms.k.value = 0.62 / Math.max(exposure, 0.01); const s = this.cv[this.i++ % 3]; this[s.k](s.c, w); s.t.needsUpdate = true; }
  dispose() { this.group.removeFromParent(); for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); for (const c of this.cv) c.t.dispose(); }
  private wipe(c: CanvasRenderingContext2D) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#03100c'; c.fillRect(0, 0, 256, 256); c.lineWidth = 2; c.font = '600 20px sans-serif'; c.textAlign = 'center'; }
  /** Situation, cap en haut, avion au tiers inférieur : 30 km. */
  private radar(c: CanvasRenderingContext2D, w: World) {
    const a = this.a, k = 170 / 30000, X = 128, Y = 190, ch = Math.cos(a.heading), sh = Math.sin(a.heading), at = (x: number, z: number) => { const dx = x - a.pos.x, dz = z - a.pos.z; return [X + (dx * ch + dz * sh) * k, Y + (-dx * sh + dz * ch) * k] as const; }; this.wipe(c); c.strokeStyle = 'rgba(141,255,176,.35)'; for (const r of [57, 113, 170]) { c.beginPath(); c.arc(X, Y, r, 0, TAU); c.stroke(); } c.strokeStyle = G; c.beginPath(); c.moveTo(X, Y - 9); c.lineTo(X + 7, Y + 8); c.lineTo(X - 7, Y + 8); c.closePath(); c.stroke();
    for (const s of w.ships) if (s.side === a.side && s.alive) { const [x, y] = at(s.pos.x, s.pos.z); c.fillStyle = AMI; c.fillRect(x - 3, y - 3, 6, 6); } for (const t of w.tracks[a.side].values()) { if (t.kind === 'mine') continue; const [x, y] = at(t.x, t.z), r = t.kind === 'surface' ? 6 : 4; c.fillStyle = EN; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.fill(); if (t.id === a.ctl?.target) { c.strokeStyle = AMB; c.strokeRect(x - 10, y - 10, 20, 20); } } c.fillStyle = G; c.fillText(String(Math.round(wrap360(a.heading)) % 360).padStart(3, '0'), X, 22);
  }
  private horizon(c: CanvasRenderingContext2D) {
    const a = this.a, p = Math.asin(clamp(2 * (a.quat.w * a.quat.x - a.quat.y * a.quat.z), -1, 1)) / DEG; this.wipe(c); c.save(); c.translate(128, 128); c.rotate(-a.bank); c.translate(0, p * 3.4); c.fillStyle = '#2b6f9c'; c.fillRect(-400, -700, 800, 700); c.fillStyle = '#5b4022'; c.fillRect(-400, 0, 800, 700); c.strokeStyle = c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-400, 0); c.lineTo(400, 0); for (let i = -80; i <= 80; i += 10) if (i) { c.moveTo(-28, -i * 3.4); c.lineTo(28, -i * 3.4); } c.stroke(); c.restore();
    c.strokeStyle = AMB; c.lineWidth = 5; c.beginPath(); c.moveTo(70, 128); c.lineTo(108, 128); c.lineTo(114, 138); c.moveTo(186, 128); c.lineTo(148, 128); c.lineTo(142, 138); c.stroke(); c.fillStyle = 'rgba(3,16,12,.75)'; c.fillRect(0, 222, 256, 34); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(`${Math.round(a.vel.length() * 3.6)} km/h`, 8, 246); c.textAlign = 'right'; c.fillText(`${Math.round(Math.max(0, a.pos.y))} m`, 248, 246);
  }
  private armes(c: CanvasRenderingContext2D) {
    const a = this.a, f = a.ctl; this.wipe(c); if (!f) return; let y = 30; for (const k of f.list) { const on = f.arm === k; c.fillStyle = on ? AMB : G; c.textAlign = 'left'; c.fillText((on ? '▸ ' : '   ') + ARMS[k].short, 10, y); c.textAlign = 'right'; c.fillText(String(f.arms[k] ?? 0), 244, y); y += 28; } if (f.flares) { c.fillStyle = G; c.textAlign = 'left'; c.fillText('   Leurres', 10, y); c.textAlign = 'right'; c.fillText(String(f.flares), 244, y); }
    const bar = (n: string, v: number, yy: number, col: string) => { c.fillStyle = G; c.textAlign = 'left'; c.fillText(n, 10, yy); c.strokeStyle = 'rgba(141,255,176,.5)'; c.strokeRect(116, yy - 16, 128, 18); c.fillStyle = col; c.fillRect(118, yy - 14, 124 * clamp(v, 0, 1), 14); }; bar('Carburant', f.fuel, 184, f.fuel > 0.2 ? G : EN); bar('Moteur', f.heli ? 0.8 : f.thr, 212, f.ab ? AMB : G); bar('Cellule', a.hp / 100, 240, a.hp > 40 ? G : EN);
  }
}
