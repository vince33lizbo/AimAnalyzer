// Mode pirate sur ordinateur : l'image enrichie. Chargé seulement là : le téléphone ne télécharge ni n'exécute rien de ce fichier.
// Deux réglages : ce qui se fixe à la construction du moteur (`BUILD`, selon la qualité), et des paliers (`STEPS`) qui montent ou descendent en pleine bataille.
// En qualité automatique, Game.adapt retire ces paliers un par un quand l'image ralentit, avant de toucher à quoi que ce soit d'autre.
import * as THREE from 'three';
import { MEASURE_V } from '../game/profile';
import type { Game } from '../game/game';
import type { QSet, Quality } from '../render/engine';
import { K } from '../render/fx';
import { U } from '../render/glsl';
import { clamp, damp, sat } from '../sim/core';
import { Cine } from './cine';
import type { Pirate } from './game';
import type { PEvent, PShip } from './sim';
import type { PModel } from './model';
import { pdeck } from './specs';
import type { Troupe } from './troupe';
import { Fracas, WAVE, dusk, masonry, waveR } from './fracas';
import { Vie } from './vie';
const rnd = Math.random;

/** Moteur d'image de la bataille, en plus de la qualité choisie. `turns` et un reflet à 0,6 au plus (sans cordages) : 12,5 ms de processeur par image ramenées à 9 en Ultra sur l'ordinateur de Vincent, avec 64 navires. */
export const BUILD: Record<Quality, Partial<QSet>> = {
  bas: {},
  moyen: { trees: 1.3 },
  haut: { parts: 12000, trees: 1.8, turns: true, wake: 2048, panoW: 4096, panoH: 1024, steps: 64 },
  ultra: { parts: 16000, trees: 2.6, leaf: 16, refl: 0.6, turns: true, panoW: 6144, panoH: 1536, steps: 80 },
};
/** models, reach : maquettes complètes, combien et jusqu'où (m). shadow, size : rayon couvert par les ombres (m) et finesse. chips, burst : éclats de bois présents, et fois plus par impact.
 * smoke : fumée qui s'attarde après une bordée. over : image calculée plus fine que l'écran. */
export interface Step { models: number; reach: number; shadow: number; size: number; chips: number; burst: number; smoke: number; over: number }
export const STEPS: Step[] = [
  { models: 16, reach: 240, shadow: 0, size: 0, chips: 340, burst: 1, smoke: 0, over: 1 },
  { models: 18, reach: 280, shadow: 170, size: 4096, chips: 800, burst: 1.5, smoke: 0.5, over: 1 },
  { models: 22, reach: 340, shadow: 230, size: 4096, chips: 1300, burst: 2, smoke: 1, over: 1 },
  { models: 26, reach: 420, shadow: 300, size: 6144, chips: 1800, burst: 2.6, smoke: 1.5, over: 1 },
  { models: 32, reach: 520, shadow: 380, size: 8192, chips: 2400, burst: 3.2, smoke: 2, over: 1.25 },
];
/** Palier au plus, et palier de départ, par qualité. */
export const TOP: Record<Quality, number> = { bas: 0, moyen: 1, haut: 3, ultra: 4 };
/** Puissance mesurée (milliards d'opérations par seconde) à partir de laquelle une qualité est proposée. Repère : RTX 4060 Ti = 21 500, où l'Ultra complète demande 9 à 13 ms par image et la Haute 7 ; les paliers rattrapent le reste. */
export const POWER = { moyen: 1200, haut: 5000, ultra: 12000 };
export const rate = (gflops: number): Quality => (gflops >= POWER.ultra ? 'ultra' : gflops >= POWER.haut ? 'haut' : gflops >= POWER.moyen ? 'moyen' : 'bas');

/** Essai de la carte graphique : un calcul de plus en plus long, jusqu'à 10 ms, répété jusqu'à 0,7 s et chronométré pour de bon. Une carte au repos tourne au ralenti : la RTX 4060 Ti de Vincent rend 1 700 à 6 000 pendant 0,3 s, puis 21 500 d'un coup. On garde le meilleur essai et on s'arrête dès que la meilleure qualité est acquise. Rend des milliards d'opérations par seconde. */
export function probe(): number {
  const N = 512, LOOP = 128, OPS = 16; try {
    const c = document.createElement('canvas'); c.width = c.height = N; const gl = c.getContext('webgl2', { powerPreference: 'high-performance', antialias: false })!; const P = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}'], [gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;uniform float k;out vec4 o;void main(){vec4 a=gl_FragCoord.xyxy*.001+k,b=a.wzyx;for(int i=0;i<${LOOP};i++){a=a*b.yzwx+.31;b=b*a.zwxy-.27;a=min(a,2.);b=max(b,-2.);}o=a+b;}`]] as const) { const q = gl.createShader(t)!; gl.shaderSource(q, s); gl.compileShader(q); gl.attachShader(P, q); }
    gl.linkProgram(P); gl.useProgram(P); const u = gl.getUniformLocation(P, 'k'), px = new Uint8Array(4), run = (n: number) => { const t = performance.now(); for (let i = 0; i < n; i++) { gl.uniform1f(u, i * 0.01); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    run(1); run(1); let n = 1, ms = 0; for (; n <= 4096; n *= 2) { ms = run(n); if (ms > 10) break; } n = Math.min(n, 4096); { let best = ms / n; for (const t = performance.now(); performance.now() - t < 700 && (N * N * LOOP * OPS) / (best * 1e6) < POWER.ultra * 1.3;) { ms = run(n); best = Math.min(best, ms / n); if (ms < 12 && n < 8192) n *= 2; } ms = best * n; } gl.getExtension('WEBGL_lose_context')?.loseContext(); return (N * N * LOOP * OPS * n) / (ms * 1e6);
  } catch { return 0; }
}
const L = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), F = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Ramène le centre des ombres sur leur grille : sinon leurs bords fourmillent dès que le navire avance. */
export function snap(c: THREE.Vector3, sun: THREE.Vector3, texel: number) { X.crossVectors(UP, sun).normalize(); Y.crossVectors(sun, X); const a = c.dot(X), b = c.dot(Y); return c.addScaledVector(X, Math.round(a / texel) * texel - a).addScaledVector(Y, Math.round(b / texel) * texel - b); }

/** Mer lumineuse la nuit : le plancton s'allume dans les sillages et sous les remous. Ajouté au programme de la mer sur ordinateur seulement. */
function glowSea(m: THREE.ShaderMaterial) { if (m.uniforms.uBio) return; const at = ' if(uNukeL.w>0.){vec3 Ln', s = m.fragmentShader; if (!s.includes(at)) return; m.uniforms.uBio = { value: 0 }; m.fragmentShader = s.replace('void main(){', 'uniform float uBio;void main(){').replace(at, ` if(uBio>0.){float gl=smoothstep(.03,.9,wf)*(.12+.88*vn2(p*.9+uTime*.35)*vn2(p*2.7-uTime*.5)*2.2);col+=vec3(.03,.62,.85)*uBio*gl*smoothstep(700.,60.,dist);}\n` + at); m.needsUpdate = true; }
export class Riche {
  /** palier courant et palier au plus */ n = 0; max = 0; private cine: Cine | null = null; private vie: Vie | null = null; private seat: unknown = null; private lights: THREE.PointLight[] = []; private kick = new THREE.Vector3(); private roll = 0; private wet = 0; private t = 0; private r = 0;
  static power = 0;
  private fracas: Fracas; private hot: { p: THREE.Vector3; r: number }[] = []; private blur = 0;
  constructor(public g: Game, private p: Pirate) { this.fracas = new Fracas(p, k => this.splash(k)); }
  /** Avant la mise en scène : choisit la qualité si le joueur l'a laissée automatique, et la construction du moteur. */
  ready() {
    const g = this.g, S = g.profile.settings; if (S.quality === 'auto' && !(S.measured && S.measuredV === MEASURE_V)) { Riche.power ||= probe(); const q = rate(Riche.power), o = ['bas', 'moyen', 'haut', 'ultra'] as Quality[], base = g.quality(); g.best = o.indexOf(q) > o.indexOf(base) ? q : base; }
    g.extra = q => BUILD[q]; g.audio.ample = true;
  }
  /** Une fois la scène montée, et de nouveau après chaque changement de qualité. Avant la préparation des programmes : les lumières en plus en changent le nombre. */
  attach() {
    const { g, p } = this, e = g.engine, v = p.view, q = g.quality(); if (this.seat === v.v) return; this.seat = v.v; v.rich = this; this.max = TOP[q]; this.cine?.dispose(); this.cine = this.max > 0 ? new Cine() : null; e.post.cine = this.cine ? (r, a, h, s) => this.cine!.run(r, a, h, s) : null;
    for (const l of this.lights) l.removeFromParent(); this.lights = []; if (this.max > 2) for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffb066, 0, 600, 2); this.lights.push(l); v.v.root.add(l); v.v.fx.lights.push(l); }
    if (this.max) glowSea(e.ocean.mat);
    if (this.max && !this.vie) { this.vie = new Vie(p); this.vie.add(v.v.root); } else if (!this.max) { this.vie?.dispose(); this.vie = null; }
    this.set(this.max); g.bonus = this.max ? this : null;
  }
  /** Fin du remplissage de la troupe : la garnison des forteresses. */
  crowd(T: Troupe, t: number, eye: THREE.Vector3) { if (this.n) this.fracas.garrison(T, t, eye); }
  aloft(s: PShip, m: PModel, t: number, d: number, T: Troupe) { this.vie?.aloft(s, m, t, d, T); }
  set(n: number) {
    this.n = clamp(n, 0, this.max); const s = STEPS[this.n], e = this.g.engine, v = this.p.view; v.reach = { r: s.reach, max: s.models }; v.chipMax = s.chips; v.chipK = s.burst; e.setShadow(s.size || e.q.shadow); if (this.vie) this.vie.lot = { gulls: this.n > 1 ? 1 : 0.5, wreck: this.n > 1 ? 1 : 0.5, men: this.n > 1 ? 1 : this.n ? 0.6 : 0 };
    /* image plus fine que l'écran : jamais au-delà de 9 millions de points */ const css = Math.max(1, innerWidth * innerHeight), d = e.density(0) / e.over, over = Math.min(s.over, Math.sqrt(9e6 / (css * d * d))); const o = Math.max(1, over); if (o !== e.over) { e.over = o; e.resize(); }
  }
  events(E: PEvent[]) {
    this.vie?.events(E); this.fracas.events(E, this.n); const s = STEPS[this.n], fx = this.p.view.v.fx, P = fx.parts, cam = this.g.engine.cam.position, room = P.count < this.g.engine.q.parts * 0.72;
    for (const e of E) switch (e.t) {
      case 'canon': { const D = e.p.distanceTo(cam), k = 0.7 + e.cal * 0.02; if (e.ship === this.p.p) this.recoil(e.d, 0.012 * k);
        if (this.n > 1 && D < 220) for (let i = 0; i < 4 * s.burst; i++) P.add({ x: e.p.x, y: e.p.y, z: e.p.z, vx: e.d.x * (15 + rnd() * 45) + (rnd() - 0.5) * 14, vy: 1 + rnd() * 9, vz: e.d.z * (15 + rnd() * 45) + (rnd() - 0.5) * 14, s0: 0.032, s1: 0.01, life: 0.4 + rnd() * 0.7, kind: K.Spark, a: 0.9, g: 8, drag: 1.4, wind: 0.2 }); break; }
      case 'gerbe': if (e.cal >= 2) { const D = e.p.distanceTo(cam); if (D < 32) this.splash(1 - D / 32); if (this.n > 1 && room && D < 260) for (let i = 0; i < 5; i++) P.add({ x: e.p.x, y: 0.4, z: e.p.z, vx: (rnd() - 0.5) * 7, vy: 6 + rnd() * 9, vz: (rnd() - 0.5) * 7, s0: 0.12, s1: 0.5, life: 1.2 + rnd(), kind: K.Spray, c: [0.92, 0.96, 1], a: 0.8, g: 9.8, drag: 0.3, wind: 0.3 }); } break;
      case 'bois': if (e.ship === this.p.p) this.jar(0.02 * e.k); break;
      case 'choc': if (e.p.distanceTo(cam) < 90) this.jar(clamp(e.k * 0.02, 0.01, 0.06)); break;
      case 'bombe': case 'explosion': { const D = e.p.distanceTo(cam), big = e.t === 'explosion' ? 1.6 : 1; this.jar((0.08 * big) / (1 + D / 90)); if (D < 90) this.splash(0.7 * (1 - D / 90)); if (!s.smoke) break;
        for (let i = 0; i < 26 * s.burst * big; i++) { /* tisons qui retombent en arc */ const a = rnd() * 6.283, v = 8 + rnd() * 26; P.add({ x: e.p.x, y: e.p.y + 1, z: e.p.z, vx: Math.cos(a) * v, vy: 14 + rnd() * 30, vz: Math.sin(a) * v, s0: 0.16, s1: 0.05, life: 1.8 + rnd() * 2.6, kind: K.Spark, a: 1, g: 9.8, drag: 0.35, wind: 0.2 }); } break; }
    }
  }
  /** Recul de sa propre bordée : la vue est repoussée du côté opposé au tir, puis revient. */
  private recoil(d: THREE.Vector3, k: number) { if (this.kick.length() < 0.5) this.kick.addScaledVector(d, -k * 9); this.roll += (rnd() - 0.5) * k; }
  private jar(k: number) { this.roll += (rnd() < 0.5 ? -1 : 1) * k; this.kick.y += k * 3; }
  /** De l'eau sur l'objectif. */ private splash(k: number) { this.wet = Math.min(1, this.wet + sat(k)); }
  /** Après la caméra et les maquettes, juste avant l'image. */
  frame(dt: number) {
    const { g, p } = this, e = g.engine, s = STEPS[this.n], cam = e.cam, legend = !!p.legend?.on, focus = legend ? e.shadowAt.distanceTo(cam.position) : (p.view.focus?.pos.distanceTo(cam.position) ?? 0), foot = !!p.foot?.on, v = p.view, fx = v.v.fx; this.t += dt; if (g.profile.settings.shake && !foot) { cam.position.add(this.kick); cam.position.y = Math.max(cam.position.y, p.env.ocean.height(cam.position.x, cam.position.z, 1) + 1.2); cam.rotateZ(clamp(this.roll, -0.09, 0.09)); cam.updateMatrixWorld(); } this.kick.multiplyScalar(Math.exp(-dt * 5)); this.roll = damp(this.roll, 0, 6, dt); this.wet = Math.max(0, this.wet - dt * 0.28);
    // Ombres : tout le voisinage du regard, et non le seul navire du joueur.
    const R = Math.max(e.shadowR, s.shadow), sh = e.sun.shadow; if (R > e.shadowR) { e.shadowR = R; cam.getWorldDirection(F).setY(0).normalize(); e.shadowAt.addScaledVector(F, Math.max(0, R - p.p.spec.L * 0.8 - 30) * 0.8); } const tx = (2 * e.shadowR) / sh.mapSize.x; L.copy(U.uSunDir.value); if (Math.abs(L.y) < 0.999) snap(e.shadowAt, L, tx); /* le décalage suit la lumière et non la normale : celle d'une voile regarde parfois du mauvais côté, et la toile se couvrirait de points noirs */ sh.normalBias = 0.06; sh.bias = -(0.14 + tx * 2.4) / (e.shadowR * 6);
    /* de nuit l'exposition monte : sans cela une bordée blanchirait tout l'écran */ fx.parts.glare = clamp(0.45 / e.post.exposure, 0.01, 1);
    // Navires en feu : tisons emportés par le vent.
    if (this.n > 0 && dt && (this.r += dt) > 0.05) { this.r = 0; for (const q of p.w.ships) { if (q.pos.y < -3 || q.pos.distanceTo(cam.position) > 420) continue; for (let i = 0; i < q.fire.length; i++) { const a = q.fire[i]; if (a < 0.08 || rnd() > a * 0.8 * s.burst * 0.5) continue; const f = ((i + 0.5) / q.fire.length - 0.5) * q.spec.L * 0.9, w = q.world((rnd() - 0.5) * q.spec.B * 0.6, pdeck(q.spec, f) + 1, f, F); fx.parts.add({ x: w.x, y: w.y, z: w.z, vx: (rnd() - 0.5) * 3, vy: 5 + rnd() * 6, vz: (rnd() - 0.5) * 3, s0: 0.1, s1: 0.04, life: 2 + rnd() * 2.4, kind: K.Spark, a: 0.9, g: -0.6, drag: 0.7, wind: 0.9 }); } } }
    { const K = p.keep; if (K && K !== this.stoned) { this.stoned = K; masonry(K.mesh.material as THREE.Material); } } this.vie?.update(dt, cam.position); this.fracas.update(dt, this.n, cam.position); /* la fumée ne colle pas à l'œil : on se bat dans le banc sans devenir aveugle */ fx.parts.veil = 1;
    this.blur = damp(this.blur, this.n > 1 ? (legend ? 0.011 : p.zoom && !foot && focus ? 0.005 : 0) : 0, 5, dt || 0.016); if (focus) this.focus = damp(this.focus, focus, legend ? 12 : 6, dt || 0.016); const bio = e.ocean.mat.uniforms.uBio; if (bio) bio.value = this.n ? (1.6 * dusk(e.sky.sun.y)) / Math.max(1, e.post.exposure) : 0;
    if (this.cine) this.cine.set({ t: this.t, wet: this.wet, shock: fx.shake, zoom: p.zoom && !foot ? 1 : 0, level: this.n, exp: e.post.exposure, waves: this.n > 1 && g.profile.settings.shake ? this.fracas.waves.flatMap(w => this.mark(w.p, waveR(w.t), w.k * (1 - w.t / WAVE.life) ** 1.5)) : [], heat: this.n > 1 && dt ? this.fracas.hot(cam.position, this.hot).flatMap(h => this.mark(h.p, h.r, 1)) : [], focus: Math.max(2, this.focus), blur: this.blur, near: cam.near, far: cam.far });
  }
  private stoned: unknown = null; private focus = 100;
  /** Un point et un rayon du monde, vus à l'écran ; rien s'il est derrière la caméra. */
  private mark(p: THREE.Vector3, r: number, k: number): THREE.Vector4[] { const c = this.g.engine.cam, z = F.copy(p).applyMatrix4(c.matrixWorldInverse).z; if (z > -3) return []; F.copy(p).project(c); return [new THREE.Vector4(F.x * 0.5 + 0.5, F.y * 0.5 + 0.5, r / (-z * 2 * Math.tan((c.fov * Math.PI) / 360)), k)]; }
  close() { const { g } = this; this.fracas.clear(); const bio = g.engine.ocean.mat.uniforms.uBio; if (bio) bio.value = 0; g.audio.ample = false; g.best = null; g.extra = null; g.bonus = null; g.engine.over = 1; g.engine.post.cine = null; this.cine?.dispose(); this.cine = null; this.vie?.dispose(); this.vie = null; const s = g.engine.sun.shadow; s.bias = -0.0004; s.normalBias = 0.12; g.engine.setShadow(g.engine.q.shadow); }
}
