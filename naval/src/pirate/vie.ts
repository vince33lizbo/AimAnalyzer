// Mode pirate sur ordinateur : ce qui vit autour de la bataille. Mouettes, dauphins à l'étrave, gabiers dans la mâture, épaves à la dérive, campements sur les îles.
// Rien ici ne change le combat : tout est décor. Chargé avec riche.ts, donc jamais sur téléphone.
import * as THREE from 'three';
import { K } from '../render/fx';
import { Geo, colr, type V3 } from '../render/geo';
import { GLSL_FOG, GLSL_PANO, U, pick } from '../render/glsl';
import { Rng, TAU, clamp, damp, smooth } from '../sim/core';
import type { Pirate } from './game';
import type { PModel } from './model';
import type { PEvent, PShip } from './sim';
import { hullX, pdeck } from './specs';
import { type Troupe, look } from './troupe';
import { W, woodMaterial, woodU } from './wood';
const rnd = Math.random, o3 = new THREE.Object3D(), M0 = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), v1 = new THREE.Vector3();
/** Tirage fixe de 0 à 1 pour un navire, un mât, une place : les mêmes hommes restent aux mêmes endroits. */
const dice = (a: number, b: number, c: number) => { const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return x - Math.floor(x); };

// ------- Bêtes : une maille, un battement par exemplaire -------
/** aB : effet du battement sur ce point. Aile : distance au corps ; nageoire de queue : distance au milieu du corps. */
function beast(wing: boolean) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: pick('uPano', 'uFog', 'uUnder', 'uWater', 'uAmb', 'uSunDir', 'uSunCol', 'uClip', 'uFlash'),
    vertexShader: `in vec3 color;in float aB,iF;out vec3 vW,vN,vC;void main(){vec3 p=position,n=normal;${wing ? 'float b=abs(aB),s=sign(aB),a=iF*(b<.5?b*2.:1.)*.75,o=max(b-.5,0.)*2.;p.y+=sin(a)*b*.9+iF*o*-.18+b*.05;p.x*=mix(1.,cos(a),b);n=normalize(n+vec3(-s*sin(a),0.,0.)*step(.01,b));' : 'p.y+=iF*aB*aB*.34*sign(aB)*-1.;'}
      mat4 M=modelMatrix*instanceMatrix;vec4 w=M*vec4(p,1.);vW=w.xyz;vN=mat3(M)*n;vC=color*color;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `precision highp float;in vec3 vW,vN,vC;layout(location=0) out vec4 o;uniform float uClip,uFlash;${GLSL_PANO}${GLSL_FOG}void main(){if(uClip>.5&&vW.y<0.)discard;vec3 V=normalize(cameraPosition-vW),N=normalize(vN);if(dot(N,V)<0.)N=-N;float d=dot(N,uSunDir);${wing ? 'float l=max(d,0.)*.3+max(-d,0.)*.16;' : 'float l=max(d,0.)*.3+pow(max(dot(reflect(-V,N),uSunDir),0.),24.)*.15;'}vec3 c=vC*(uAmb*(.7+.3*N.y)+uSunCol*l+uFlash);if(uUnder<.5&&vW.y<0.)c=mix(waterGlow(0.),c,exp(vW.y*.7));o=vec4(fogAt(c,vW,cameraPosition),1.);}` });
}
function herd(g: Geo, bend: (p: V3) => number, max: number, wing: boolean) {
  const b = g.all(), p = b.getAttribute('position'), a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = bend([p.getX(i), p.getY(i), p.getZ(i)]); b.setAttribute('aB', new THREE.BufferAttribute(a, 1)); const f = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage); b.setAttribute('iF', f);
  const m = new THREE.InstancedMesh(b, beast(wing), max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; return { m, f: f as THREE.InstancedBufferAttribute };
}
function gullGeo() {
  const g = new Geo(), wh = colr(0.86, 0.87, 0.86), gr = colr(0.5, 0.55, 0.6), bk = colr(0.05, 0.05, 0.06), be = colr(0.85, 0.5, 0.08); const R = [[0.34, 0.02], [0.27, 0.055], [0.12, 0.085], [-0.08, 0.08], [-0.24, 0.035]];
  for (let i = 0; i + 1 < R.length; i++) g.tube([0, 0, -R[i][0]], [0, 0, -R[i + 1][0]], R[i][1], R[i + 1][1], 6, wh, false); g.tube([0, 0, -0.32], [0, -0.015, -0.43], 0.022, 0.006, 4, be); g.quad([-0.03, 0, 0.2], [0.03, 0, 0.2], [0.1, 0, 0.42], [-0.1, 0, 0.42], wh);
  for (const q of [-1, 1]) { const A: V3[] = [[q * 0.05, 0.03, -0.14], [q * 0.05, 0.03, 0.1], [q * 0.42, 0.03, 0.06], [q * 0.42, 0.03, -0.2]]; g.quad(A[0], A[1], A[2], A[3], gr); g.quad(A[3], A[2], [q * 0.76, 0.03, 0.08], [q * 0.76, 0.03, -0.12], gr); g.tri([q * 0.76, 0.03, -0.12], [q * 0.76, 0.03, 0.08], [q * 0.98, 0.03, 0.12], bk); } return g;
}
function dolphinGeo() {
  const g = new Geo(), top = colr(0.17, 0.29, 0.4), low = colr(0.66, 0.74, 0.76), R: [number, number][] = [[1.3, 0.03], [1.12, 0.055], [1.02, 0.13], [0.75, 0.23], [0.3, 0.29], [-0.2, 0.25], [-0.7, 0.14], [-1.05, 0.06], [-1.15, 0.03]], n = 10;
  g.loft(R.map(([f, r]) => Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU; return [Math.cos(a) * r * 0.86, Math.sin(a) * r, -f] as V3; })), (_i, j) => (j >= 6 && j <= 8 ? low : top), true);
  g.tri([0, 0.24, -0.12], [0, 0.24, 0.3], [0, 0.56, 0.42], top); for (const q of [-1, 1]) { g.tri([0, 0, 1.05], [0, 0, 1.2], [q * 0.4, 0, 1.38], top); g.tri([q * 0.2, -0.12, -0.55], [q * 0.2, -0.12, -0.25], [q * 0.5, -0.3, -0.05], top); } return g;
}
interface Flock { c: THREE.Vector3; n: number; r: number; h: number; isle: boolean; scare: number }
interface Leap { x: number; z: number; h: number; t0: number; v: number; up: number; wet: boolean }
interface Drift { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; s: number; t: number; k: number; spin: number }
export interface Lot { gulls: number; wreck: number; men: number }
const GULLS = 90, WRECK = 90;

export class Vie {
  private root = new THREE.Group(); private gulls = herd(gullGeo(), p => (Math.abs(p[0]) > 0.11 || Math.abs(p[2]) < 0.2 && Math.abs(p[0]) > 0.045 ? p[0] : 0), GULLS, true); private pod = herd(dolphinGeo(), p => p[2] * 0.75, 7, false); private flocks: Flock[] = []; private leaps: Leap[] = []; private podT = 25; private calm = 0;
  private wreck: THREE.InstancedMesh[]; private drift: Drift[] = []; private camps: { fire: THREE.Vector3; t: number; mesh: THREE.Mesh }[] = []; private t = 0; lot: Lot = { gulls: 1, wreck: 1, men: 1 };
  constructor(private p: Pirate) {
    this.root.add(this.gulls.m, this.pod.m); const inst = woodMaterial(undefined, true);
    this.wreck = [barrel(), crate(), spar()].map(g => { const m = new THREE.InstancedMesh(g.all(), inst, WRECK); m.frustumCulled = false; m.count = 0; m.castShadow = m.receiveShadow = true; this.root.add(m); return m; });
    this.flocks.push({ c: new THREE.Vector3().copy(p.p.pos), n: 14, r: 20, h: 22, isle: false, scare: 0 }); const land = p.env.terrain; if (!land.empty) land.isles.forEach((s, i) => { const at = shore(p, s.x, s.z, s.r); if (!at) return; this.flocks.push({ c: new THREE.Vector3(at.x, 0, at.z), n: 22, r: 70, h: 26, isle: true, scare: 0 }); this.camp(at, 11 + i * 7); });
  }
  add(to: THREE.Object3D) { to.add(this.root); }
  events(E: PEvent[]) {
    for (const e of E) { if (e.t === 'canon') { this.calm = 0; for (const f of this.flocks) if (e.p.distanceToSquared(f.c) < 130 * 130) f.scare = Math.min(1, f.scare + 0.12); }
      else if (e.t === 'explosion') this.litter(e.p, 26, 16); else if (e.t === 'pièces') this.litter(e.ship.pos, 16, 9); else if (e.t === 'coule') this.litter(e.ship.pos, 6 + Math.round(e.ship.spec.L * 0.28), 4, e.ship.spec.L * 0.4); else if (e.t === 'chute') this.litter(e.p, 3, 3, 3); }
  }
  /** Tonneaux, caisses et bouts d'espars qui remontent et dérivent avec la houle. */
  private litter(p: THREE.Vector3, n: number, v: number, R = 3) { n = Math.round(n * this.lot.wreck); for (let i = 0; i < n; i++) { if (this.drift.length >= WRECK) this.drift.shift(); const a = rnd() * TAU, q = Math.sqrt(rnd()) * R, s = v * (0.3 + rnd()); this.drift.push({ p: new THREE.Vector3(p.x + Math.cos(a) * q, Math.max(p.y, -1.5), p.z + Math.sin(a) * q), v: new THREE.Vector3(Math.cos(a) * s * 0.5, s, Math.sin(a) * s * 0.5), r: new THREE.Euler(rnd() * 6, rnd() * 6, 0), s: 0.8 + rnd() * 0.5, t: 70 + rnd() * 60, k: rnd() < 0.5 ? 0 : rnd() < 0.6 ? 1 : 2, spin: (rnd() - 0.5) * 6 }); } }
  // ------- Gabiers -------
  /** Hommes de la mâture : sur les vergues, dans la hune, dans les haubans. Appelé pour chaque navire vu de près, pendant que la troupe se remplit. */
  aloft(s: PShip, m: PModel, t: number, d: number, T: Troupe) {
    if (this.lot.men <= 0 || d > 230 || s.lost || s.struck) return; const me = s === this.p.p, turned = Math.abs(Math.sin(this.p.yaw - s.heading)); /* le joueur vise par le travers : personne ne lui bouche la vue */ if (me && (this.p.zoom || turned > 0.25 || this.p.lens.helm > 0.3)) return;
    const sp = s.spec, crew = clamp(s.crew / sp.crew, 0, 1) * this.lot.men, gale = this.p.w.gale; M0.compose(s.pos, s.quat, ONE);
    s.masts.forEach((q, i) => {
      if (q.top < q.h * 0.8) return; const y0 = pdeck(sp, q.f), top = q.h * 0.42, c = Math.cos(-m.brace), z = Math.sin(-m.brace);
      const put = (x: number, y: number, zz: number, ry: number, n: number, up: [string, string, number] | null) => { const L = look(s.side, 'matelot', n + s.id * 3), w = L.who, idle = T.step(w, 'Idle', t * 0.8 + n * 0.41, true); o3.position.set(x, y0 + y, -q.f + zz); o3.rotation.set(0, ry, 0); o3.scale.setScalar(1); o3.updateMatrix(); T.add(o3.matrix.premultiply(M0), L, up ? T.blend(w, 'hisse', 'hisse2', up[2]) : idle, idle, d); };
      q.sails.forEach((v, j) => { if (!v.ok || v.gaff || j > 1 || gale > 0.6) return; const N = v.w > 13 ? 4 : v.w > 8 ? 3 : 2; for (let k = 0; k < N; k++) { const h = dice(s.id, i * 7 + j, k); if (h > crew * 0.72) continue; const x = ((k + 0.5) / N - 0.5) * v.w * 0.8 + (h - 0.35) * 0.8, back = -q.r + 0.12, xx = Math.abs(x) < 0.9 ? (x < 0 ? -0.9 : 0.9) : x; put(c * xx + z * back, v.y - 1.02, -z * xx + c * back, -m.brace, k + j * 5 + i * 11, ['', '', 0.5 + 0.5 * Math.sin(t * (1.1 + h) + h * 20)]); } });
      if (sp.L > 26 && dice(s.id, i, 41) < crew) put(q.r * 2.2, top + 0.07, q.r * 1.2, t * 0.12 + s.id * 2 + i, 50 + i, null);
      // un homme monte aux haubans, un autre en redescend
      if (sp.L > 24 && dice(s.id, i, 43) < crew * 0.8) { const sd = (s.id + i) % 2 ? 1 : -1, u = 0.5 - 0.5 * Math.cos((t * 0.09 + dice(s.id, i, 5)) * TAU), f = q.f - 0.3 - 1.4, fx = hullX(sp, f, y0 + 0.4) + 0.12, k = 0.06 + u * 0.8; put(sd * (fx + (q.r * 1.2 - fx) * k + 0.22), 0.3 + (top - 0.8) * k, (1.7 + (0.25 - 1.7) * k), sd > 0 ? Math.PI / 2 : -Math.PI / 2, 60 + i, ['', '', 0.5 + 0.5 * Math.sin(u * 70)]); }
    });
  }
  // ------- Boucle -------
  update(dt: number, cam: THREE.Vector3) {
    const p = this.p, t = (this.t += dt), fx = p.view.v.fx.parts, sea = (x: number, z: number) => p.env.ocean.height(x, z, 1); this.calm += dt; this.birds(dt, t); this.dolphins(dt, t, cam);
    // épaves
    const n = [0, 0, 0]; for (const d of this.drift) { d.t -= dt; const h = sea(d.p.x, d.p.z); if (d.p.y > h + 0.15) { d.v.y -= 9.81 * dt; d.r.x += d.spin * dt; d.r.y += d.spin * 0.6 * dt; } else { if (d.v.y < -4) fx.add({ x: d.p.x, y: h, z: d.p.z, s0: 0.4, s1: 2.4, life: 0.9, kind: K.Column, c: [0.86, 0.9, 0.93], a: 0.7, wind: 0 }); const k = Math.exp(-dt * 2.5); d.v.x = d.v.x * k + U.uWindV.value.x * 0.02 * (1 - k); d.v.z = d.v.z * k + U.uWindV.value.y * 0.02 * (1 - k); d.v.y = damp(d.v.y, (h - 0.12 - d.p.y) * 3, 6, dt); d.spin *= k; const e = 0.8; d.r.x = damp(d.r.x, (d.k ? 0 : Math.PI / 2) + Math.atan2(sea(d.p.x, d.p.z + e) - sea(d.p.x, d.p.z - e), 2 * e), 2, dt); d.r.z = damp(d.r.z, Math.sin(t * 0.7 + d.s * 40) * 0.25, 2, dt); d.r.y += Math.sin(t * 0.1 + d.s * 30) * 0.06 * dt; }
      d.p.addScaledVector(d.v, dt); o3.position.copy(d.p); o3.position.y -= Math.max(0, 5 - d.t) * 0.35; o3.rotation.copy(d.r); o3.scale.setScalar(d.s); o3.updateMatrix(); this.wreck[d.k].setMatrixAt(n[d.k]++, o3.matrix); }
    this.drift = this.drift.filter(d => d.t > 0); this.wreck.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; });
    // feux de camp : braises, lueur et colonne de fumée visible de loin
    for (const c of this.camps) { const D = c.fire.distanceTo(cam); if (!dt || D > 2600 || (c.t -= dt) > 0) continue; c.t = 0.28; const f = c.fire; fx.add({ x: f.x, y: f.y + 1.6, z: f.z, vy: 3.4, s0: 1, s1: 13 + rnd() * 6, life: 15 + rnd() * 6, kind: K.Smoke, c: [0.5, 0.48, 0.46], a: 0.3, drag: 0.15, wind: 0.35 }); if (D < 700) { fx.add({ x: f.x + rnd() - 0.5, y: f.y + 0.5, z: f.z + rnd() - 0.5, vy: 2.4, s0: 0.7, s1: 1.5, life: 0.7, kind: K.Smoke, c: [0.12, 0.08, 0.05], a: 0.8, heat: 1.7, drag: 0.6, wind: 0.3 }); fx.add({ x: f.x, y: f.y + 0.9, z: f.z, s0: 3 + rnd(), s1: 3.4, life: 0.34, kind: K.Glow, c: [3.4, 1.2, 0.28], a: 0.5 + U.uLamp.value, wind: 0, drag: 0 }); } }
  }
  private birds(dt: number, t: number) {
    const p = this.p, s = p.p, G = this.gulls, gale = p.w.gale, night = U.uSunDir.value.y < 0.01, max = Math.round(GULLS * this.lot.gulls); let i = 0; if (gale < 0.7 && !night) for (const f of this.flocks) {
      if (!f.isle) { f.h = s.masts[0].h * 0.55 + 12; f.c.x = damp(f.c.x, s.pos.x - s.fx * 14, 0.25, dt); f.c.z = damp(f.c.z, s.pos.z - s.fz * 14, 0.25, dt); } f.scare *= Math.exp(-dt / 9); const wide = 1 + f.scare * 2.6;
      for (let k = 0; k < f.n && i < max; k++, i++) { const h = dice(k, f.r, 3), g = dice(k, f.r, 9), dir = k % 7 === 0 ? -1 : 1, r = f.r * (0.45 + h * 0.95) * wide, w = (dir * (7.5 + g * 3)) / Math.max(16, r), a = w * t + h * TAU + k, sway = 1 + 0.18 * Math.sin(t * 0.23 + g * 9), x = f.c.x + Math.cos(a) * r * sway, z = f.c.z + Math.sin(a) * r * sway * (0.7 + g * 0.5), y = f.h * (0.55 + g * 0.8) * (1 + f.scare * 0.7) + Math.sin(t * 0.4 + h * 30) * 3 + (f.isle ? 8 : 0);
        const beat = smooth(-0.15, 0.5, Math.sin(t * 0.5 + h * 40)) * (1 - f.scare) + f.scare; o3.position.set(x, y, z); o3.rotation.set(-0.1 * beat * Math.cos(t * 0.4 + h * 30), Math.atan2(Math.sin(a) * dir, -Math.cos(a) * dir * (0.7 + g * 0.5)), dir * (0.28 + 0.2 * g), 'YXZ'); o3.scale.setScalar(1.15 + g * 0.35); o3.updateMatrix(); G.m.setMatrixAt(i, o3.matrix); (G.f.array as Float32Array)[i] = 0.16 + Math.sin(t * (9 + g * 3) + h * 20) * 0.85 * beat; }
    } G.m.count = i; G.m.visible = i > 0; if (i) { G.m.instanceMatrix.needsUpdate = true; G.f.needsUpdate = true; } o3.rotation.order = 'XYZ';
  }
  /** Une bande accompagne l'étrave quand le navire file et que les canons se taisent alentour. */
  private dolphins(dt: number, t: number, cam: THREE.Vector3) {
    const p = this.p, s = p.p, D = this.pod, L = this.leaps, fx = p.view.v.fx; if (!dt) return; this.podT -= dt; const ok = s.alive && s.u > 3.2 && this.calm > 5 && p.w.gale < 0.4 && (p.env.terrain.empty || p.env.terrain.depth(s.pos.x, s.pos.z) > 9); if (this.podT < -34) this.podT = 45 + rnd() * 50; if (ok && this.podT < 0 && L.length < 6 && rnd() < dt * 1.7) { const sd = rnd() < 0.5 ? -1 : 1, x = sd * (s.spec.B * 0.5 + 3 + rnd() * 9), f = s.spec.L * (0.25 + rnd() * 0.55), q = s.world(x, 0, f, v1); L.push({ x: q.x, z: q.z, h: s.heading + sd * rnd() * 0.16, t0: t, v: s.u + 3 + rnd() * 2, up: 4.6 + rnd() * 1.6, wet: false }); }
    let n = 0; for (let i = L.length - 1; i >= 0; i--) { const l = L[i], a = t - l.t0, T = (2 * l.up) / 9.81, sx = Math.sin(l.h), sz = -Math.cos(l.h); /* part de dessous, bondit, replonge */ const y = -1.1 + l.up * a - 4.9 * a * a; if (a > T + 0.35) { L.splice(i, 1); continue; } const x = l.x + sx * l.v * a, z = l.z + sz * l.v * a, h = p.env.ocean.height(x, z, 1), out = y > -0.15; if (out !== l.wet) { l.wet = out; for (let k = 0; k < 9; k++) fx.parts.add({ x: x + (rnd() - 0.5), y: h + 0.1, z: z + (rnd() - 0.5), vx: sx * 3 + (rnd() - 0.5) * 3, vy: 1.5 + rnd() * 3, vz: sz * 3 + (rnd() - 0.5) * 3, s0: 0.14, s1: 0.9, life: 0.8, kind: K.Spray, c: [0.9, 0.95, 1], a: 0.7, g: 8, wind: 0.2 }); fx.discs.push({ x, z, r0: 0.5, r1: 3.4, t: 0, life: 4, st: 0.5, amp: 0.07 }); }
      o3.position.set(x, h + y, z); o3.rotation.set(Math.atan2(l.up - 9.81 * a, l.v), -l.h, 0, 'YXZ'); o3.scale.setScalar(1.15); o3.updateMatrix(); D.m.setMatrixAt(n, o3.matrix); (D.f.array as Float32Array)[n++] = clamp((a / T - 0.45) * 1.5, -0.7, 0.8); } o3.rotation.order = 'XYZ';
    D.m.count = n; D.m.visible = n > 0; if (n) { D.m.instanceMatrix.needsUpdate = true; D.f.needsUpdate = true; } void cam;
  }
  // ------- Campements -------
  private camp(at: { x: number; z: number; a: number }, seed: number) {
    const land = this.p.env.terrain, r = new Rng(seed), g = new Geo(), y0 = land.exact(at.x, at.z), ux = Math.sin(at.a), uz = -Math.cos(at.a), P = (s: number, f: number): V3 => { const x = at.x + ux * f - uz * s, z = at.z + uz * f + ux * s; return [x - at.x, land.exact(x, z) - y0, z - at.z]; };
    const put = (s: number, f: number, ry: number, q: () => void, lift = 0) => { const c = P(s, f); if (c[1] + y0 < 2.2 && !lift) return; g.push(c[0], c[1] + lift, -c[2], -at.a + ry); q(); g.pop(); };
    const thatch = colr(0.5, 0.36, 0.15, 0.95, 1), wall = W.oak;
    const hut = (w: number, l: number, h: number) => { for (const a of [-1, 1]) for (const b of [-1, 1]) g.cyl((a * w) / 2, -2.2, (b * l) / 2, 0.14, 0.12, h + 2.4, 6, W.sparD); g.box(0, 0.35, 0, w + 0.5, 0.18, l + 1.6, W.deck); for (const a of [-1, 1]) g.box((a * w) / 2, 0.4 + h / 2, 0, 0.12, h, l, wall); g.box(0, 0.4 + h / 2, -l / 2, w, h, 0.12, wall); for (const a of [-1, 1]) g.box(a * w * 0.32, 0.4 + h / 2, l / 2, w * 0.36, h, 0.12, wall); g.box(0, h * 0.86 + 0.4, l / 2 + 0.1, 0.3, 0.42, 0.3, W.lamp);
      const e = h + 0.3, k = h + 0.4 + w * 0.42, o = 0.75, z = l / 2 + 0.9; for (const a of [-1, 1]) { for (let i = 0; i < 3; i++) { const t0 = i / 3, t1 = (i + 1) / 3 + 0.05, X = (t: number) => a * (w / 2 + o) * t, Y = (t: number) => k + (e - k) * t + 0.09 * i; g.quad([X(t0), Y(t0) + 0.07, -z], [X(t1), Y(t1), -z], [X(t1), Y(t1), z], [X(t0), Y(t0) + 0.07, z], { ...thatch, c: [thatch.c[0] * (0.85 + 0.12 * i), thatch.c[1] * (0.85 + 0.12 * i), thatch.c[2]] }); } g.tri([-w / 2, h + 0.4, -a * l / 2], [w / 2, h + 0.4, -a * l / 2], [0, k - 0.1, -a * l / 2], wall); } };
    const N = 5 + r.int(0, 3); for (let i = 0; i < N; i++) { const a = (i / N - 0.5) * 2.6 + Math.PI, R = 13 + r.range(0, 7); put(Math.sin(a) * R * 1.3, Math.cos(a) * R * 0.8, -(a - Math.PI) * 0.7 + r.range(-0.2, 0.2), () => hut(r.range(3.6, 5), r.range(4.4, 6), r.range(2.3, 2.9)), 0.4); }
    // tour de guet et pavillon
    put(19, -4, 0.3, () => { for (const a of [-1, 1]) for (const b of [-1, 1]) g.tube([a * 1.9, -2.5, b * 1.9], [a * 1.1, 9, b * 1.1], 0.17, 0.13, 6, W.spar); for (let k = 1; k < 5; k++) for (const a of [-1, 1]) { const y = k * 1.9, q = 1.9 - (y / 9) * 0.75; g.tube([-q, y - 0.9, a * q], [q, y + 0.6, a * q], 0.06, 0.06, 4, W.sparD, false); g.tube([a * q, y + 0.6, -q], [a * q, y - 0.9, q], 0.06, 0.06, 4, W.sparD, false); } g.box(0, 9, 0, 3.4, 0.2, 3.4, W.deck); for (const a of [-1, 1]) { g.box(a * 1.6, 9.7, 0, 0.1, 0.9, 3.3, W.oak); g.box(0, 9.7, a * 1.6, 3.3, 0.9, 0.1, W.oak); g.cyl(a * 1.4, 9, 1.4, 0.08, 0.08, 3, 5, W.sparD); g.cyl(a * 1.4, 9, -1.4, 0.08, 0.08, 3, 5, W.sparD); } g.frus(0, -2.1, 2.1, 4.2, 12, 13.5, 1.9, 1.9, 1.9, thatch); g.box(0, 11.2, 0, 0.35, 0.5, 0.35, W.lampR); g.cyl(0, 13.3, 0, 0.07, 0.05, 4, 5, W.spar); g.box(0.95, 16.2, 0, 1.9, 1.15, 0.03, W.black); g.sphere(0.95, 16.3, 0, 0.25, W.cream, 6); });
    // canots tirés au sec, tonneaux, pavillons de bois mort
    for (const [s, f, a] of [[-9, 11, 0.5], [7, 13, -0.35]] as const) put(s, f, a, () => { const ring = (q: number, w: number, y: number): V3[] => [[-w, y + 0.75, -q], [-w * 0.75, y + 0.2, -q], [0, y, -q], [w * 0.75, y + 0.2, -q], [w, y + 0.75, -q]]; g.loft([ring(-2.6, 0.35, 0.18), ring(-1.4, 0.75, 0.04), ring(0.2, 0.86, 0), ring(1.7, 0.62, 0.08), ring(2.8, 0.04, 0.4)], W.dark); for (const q of [-1.2, 0.2, 1.4]) g.box(0, 0.55, q, 1.3, 0.06, 0.28, W.deck); }, 0.02);
    for (let i = 0; i < 14; i++) { const s = r.range(-15, 16), f = r.range(-6, 9); put(s, f, r.range(0, 6), () => { if (i % 3) keg(g); else g.box(0, 0.4, 0, 0.9, 0.8, 0.9, W.oak); }); }
    // appontement : des pilotis jusqu'à l'eau profonde
    { let f = 8; while (f < 70 && P(-2, f)[1] + y0 > 1.2) f += 1; const deck = 1.9 - y0; for (let k = -2; k < 13; k++) { const q = f + k * 2.2, c = P(-2, q), d = P(-2, q + 2.2); for (const s of [-1.1, 1.1]) { const b = P(-2 + s, q); g.tube([b[0], b[1] - 2, b[2]], [b[0], deck + 0.7, b[2]], 0.15, 0.13, 6, W.sparD); } g.push((c[0] + d[0]) / 2, deck, -(c[2] + d[2]) / 2, -at.a); for (let b = 0; b < 4; b++) g.box(r.range(-0.06, 0.06), 0, (b - 1.5) * 0.55, 2.5, 0.1, 0.48, b % 2 ? W.deck : W.oak); if (k % 4 === 3) { g.cyl(1.15, 0, 0, 0.07, 0.06, 2.6, 5, W.spar); g.box(1.15, 2.6, 0, 0.3, 0.42, 0.3, W.lamp); } g.pop(); } }
    const c = P(1, 2); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; g.tube([c[0] + Math.cos(a) * 0.9, c[1], c[2] + Math.sin(a) * 0.9], [c[0] - Math.cos(a) * 0.1, c[1] + 1.1, c[2] - Math.sin(a) * 0.1], 0.11, 0.08, 5, W.tar); }
    const mesh = new THREE.Mesh(g.all(), woodMaterial(woodU())); mesh.position.set(at.x, y0, at.z); mesh.castShadow = mesh.receiveShadow = true; this.root.add(mesh); this.camps.push({ fire: new THREE.Vector3(at.x + c[0], y0 + c[1], at.z + c[2]), t: rnd(), mesh });
  }
  dispose() { this.root.removeFromParent(); this.root.traverse(o => { const m = o as THREE.InstancedMesh; if (!m.isMesh) return; m.geometry.dispose(); (m.material as THREE.Material).dispose(); if (m.isInstancedMesh) m.dispose(); }); }
}
/** Une plage à peu près plate, tournée vers la bataille. `a` : cap vers le large. */
function shore(p: Pirate, x: number, z: number, r: number) {
  const land = p.env.terrain, to = Math.atan2(-x, z); for (let i = 0; i < 24; i++) { const a = to + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.13, ux = Math.sin(a), uz = -Math.cos(a); for (let d = r * 1.7; d > r * 0.25; d -= 4) { const X = x + ux * d, Z = z + uz * d, h = land.exact(X, Z); if (h < 5) continue; if (h > 10) break; const flat = Math.max(...[[14, 0], [-14, 0], [0, 12], [0, -10]].map(([s, f]) => Math.abs(land.exact(X + ux * f - uz * s, Z + uz * f + ux * s) - h))); if (flat < 4.5) return { x: X, z: Z, a }; break; } } return null;
}
const keg = (g: Geo) => { g.tube([0, 0, 0], [0, 0.45, 0], 0.3, 0.38, 9, W.oak); g.tube([0, 0.45, 0], [0, 0.9, 0], 0.38, 0.3, 9, W.oak); for (const y of [0.12, 0.7]) g.cyl(0, y, 0, 0.36, 0.36, 0.07, 9, W.iron); };
function barrel() { const g = new Geo(); g.push(0, -0.45, 0); keg(g); g.pop(); return g; }
function crate() { const g = new Geo(); g.box(0, 0, 0, 0.95, 0.8, 0.95, W.oak); for (const a of [-1, 1]) for (const b of [-1, 1]) { g.box(a * 0.44, 0, b * 0.44, 0.14, 0.86, 0.14, W.dark); g.box(0, a * 0.36, b * 0.49, 0.95, 0.12, 0.05, W.dark); g.box(b * 0.49, a * 0.36, 0, 0.05, 0.12, 0.95, W.dark); } return g; }
function spar() { const g = new Geo(); g.tube([0, 0, -2.6], [0.1, 0.05, 1.9], 0.16, 0.11, 7, W.spar); g.tube([0.1, 0.05, 1.9], [0.3, 0.2, 2.3], 0.11, 0.02, 5, W.oak); g.tube([0, 0.14, -0.6], [0.9, -0.1, -0.2], 0.03, 0.02, 4, W.rope); g.quad([0.05, 0.1, -1.8], [1.3, 0.02, -1.5], [1.1, 0.02, 0.2], [0.05, 0.1, 0.6], W.cream); return g; }
