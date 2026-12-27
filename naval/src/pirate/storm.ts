// Mode pirate, image du temps qu'il fait : ciel, brume, vagues, pluie, éclairs, embruns et traits de vent.
// Sur téléphone (`light`) : moins de gouttes et de traits, presque pas d'embruns, et la mer garde son calcul d'écume le plus simple.
import * as THREE from 'three';
import type { Wx } from '../game/session';
import type { Engine } from '../render/engine';
import { K } from '../render/fx';
import { U, pick } from '../render/glsl';
import type { WorldView } from '../render/worldview';
import type { SeaState } from '../sim/ocean';
import type { World } from '../sim/world';
import { TAU, lerp, sat, smooth } from '../sim/core';
import type { PWorld } from './sim';
/** Pleine tempête. `mist` : portée de la brume (m) ; `wind` : vent montré ; `swell` et `len` : hauteur et longueur des grandes vagues. Plus hautes ou plus courtes, elles cachent trop souvent la cible (mesures dans NEXT_STEP.md). */
const PEAK = { cover: 0.97, storm: 1, cirrus: 0, vis: 6000, mist: 1500, wind: 19, blow: 11, swell: 9, len: 165, /** part de la lumière gardée : un vrai ciel d'orage */ dark: 0.55 };
/** La mer change de motif d'écume, plus coûteux, au-delà de 12 m/s : le téléphone reste dessous. */
const LIGHT_WIND = 11.8;
const rnd = Math.random, v1 = new THREE.Vector3();
export class StormView {
  private lines: THREE.Mesh; private drift = new THREE.Vector2(); private skyT = 0; private seaT = 0; private turn = 0; private shown = [-1, -1, -1]; private boltT = 6; private sprayN = 0; private bias = 1;
  constructor(private e: Engine, private v: WorldView, private env: World, private w: PWorld, private wx: Wx, sea: SeaState, private hour: number, private light: boolean) {
    const wild = { ...sea, wind: Math.max(sea.wind, PEAK.blow), swell: PEAK.swell, swellLen: PEAK.len }; env.ocean.prepare(wild); e.fft.prepare(sea, wild, light ? 14 : PEAK.wind); this.bias = e.exposureBias; e.drift = e.sky.drift = this.drift; v.shower(light ? 0.4 : 1);
    this.lines = streaks(light ? 14 : 30); v.root.add(this.lines); e.noReflect.push(this.lines); for (const c of [0, 1, 2]) this.sea(c); this.sky(); e.sky.rebuildNow(env.time);
  }
  private sky() {
    const g = this.w.gale, x = this.wx, k = smooth(0, 0.85, g), L = (a: number, b: number) => lerp(a, b, k); this.env.storm = L(x.storm, PEAK.storm); this.env.vis = L(x.vis, PEAK.vis);
    this.e.applyWeather({ cover: L(x.cover, PEAK.cover), storm: this.env.storm, vis: this.env.vis, cirrus: L(x.cirrus, PEAK.cirrus) }, this.hour); /* la brume se ferme sur les derniers instants, en densité et non en distance */ this.e.exposureBias = this.bias * L(1, PEAK.dark); U.uFog.value = lerp(3 / x.vis, 3 / PEAK.mist, smooth(0.2, 1, g));
  }
  private sea(c: number) { const g = this.w.gale; if (Math.abs(g - this.shown[c]) < 1e-3) return; this.shown[c] = g; this.e.fft.blend(c, g); if (!c) this.env.ocean.blend(g); }
  /** Portée utile de la vue (m) : au-delà, la brume cache les navires. */
  get sight() { return lerp(4000, 620, smooth(0.2, 1, this.w.gale)); }
  update(dt: number, cam: THREE.Vector3) {
    const w = this.w, g = w.gale, env = this.env, wind = lerp(this.wx.wind, PEAK.wind, g), seen = this.light ? Math.min(wind, LIGHT_WIND) : wind, x = Math.sin(w.windTo), z = -Math.cos(w.windTo); env.rain = w.rain; env.ocean.sea.wind = wind;
    U.uWindV.value.set(x * seen, z * seen); U.uMss.value = 0.004 + 0.0042 * Math.min(wind, 15); this.drift.x += x * seen * dt; this.drift.y += z * seen * dt;
    if ((this.skyT -= dt) <= 0) { this.skyT = 0.2; this.sky(); }
    // la grande houle suit de près, les petites vagues à tour de rôle : jamais deux gros calculs dans la même image
    if ((this.seaT -= dt) <= 0) { this.seaT = 0.17; this.turn = (this.turn + 1) % 12; this.sea(this.turn === 5 ? 1 : this.turn === 11 ? 2 : 0); }
    const m = (this.lines.material as THREE.ShaderMaterial).uniforms; m.uC.value.copy(cam); m.uGo.value.set(this.drift.x * 2, this.drift.y * 2); m.uDir.value.set(x, z); m.uA.value = 0.6 + 0.15 * g;
    if (dt && g > 0.6) this.bolt(dt, cam); if (dt && g > 0.3) this.spray(dt, cam, x, z);
  }
  /** Éclair tout près du combat, en plus de ceux du lointain. */
  private bolt(dt: number, cam: THREE.Vector3) {
    if ((this.boltT -= dt) > 0) return; this.boltT = 9 + rnd() * 13; const a = rnd() * TAU, d = 420 + rnd() * 700, pts: number[] = []; let X = cam.x + Math.sin(a) * d, Z = cam.z - Math.cos(a) * d; for (let y = 620; y > 0; y -= 22 + rnd() * 34) { pts.push(X, y, Z); X += (rnd() - 0.5) * 48; Z += (rnd() - 0.5) * 48; } pts.push(X, 0, Z);
    this.v.bolt = { t: 0.34, pts }; U.uFlashDir.value.set(Math.sin(a), 0.3, -Math.cos(a)).normalize(); U.uFlash.value = 0.8; this.v.onThunder?.(d);
  }
  /** Embruns arrachés aux crêtes, poussés par le vent. */
  private spray(dt: number, cam: THREE.Vector3, x: number, z: number) {
    const P = this.v.fx.parts, o = this.env.ocean, crest = o.hs * 0.24; this.sprayN = Math.min(6, this.sprayN + dt * this.w.gale * (this.light ? 14 : 80)); while (this.sprayN > 1) { this.sprayN--; const a = rnd() * TAU, d = 14 + rnd() * 120, p = v1.set(cam.x + Math.sin(a) * d, 0, cam.z + Math.cos(a) * d), y = o.height(p.x, p.z, 1); if (y < crest) continue; P.add({ x: p.x, y: y + 0.2, z: p.z, vx: x * 11, vy: 1.2 + rnd() * 1.8, vz: z * 11, s0: 0.5, s1: 3.2 + rnd() * 2.5, life: 0.9 + rnd() * 0.8, kind: K.Spray, c: [0.86, 0.91, 0.94], a: 0.34 * sat(this.w.gale * 1.3), g: 3, drag: 0.4, wind: 0.5 }); }
  }
  /** À quai, l'œil se promène à leur hauteur : pas de traits de vent. */ calm() { this.lines.visible = false; }
  dispose() { this.e.exposureBias = this.bias; this.e.drift = this.e.sky.drift = null; this.e.noReflect = this.e.noReflect.filter(o => o !== this.lines); this.lines.removeFromParent(); this.lines.geometry.dispose(); (this.lines.material as THREE.Material).dispose(); }
}
/** Traits blancs qui filent avec le vent : on voit d'où il vient sans quitter la bataille des yeux. Un seul ordre de dessin. */
function streaks(n: number) {
  const N = 14, pos: number[] = [], id: number[] = [], ix: number[] = []; for (let i = 0; i < n; i++) { const r = [rnd(), rnd(), rnd()], b = pos.length / 3; for (let j = 0; j <= N; j++) for (const s of [-1, 1]) { pos.push(j / N, s, i / n); id.push(...r); } for (let j = 0; j < N; j++) { const q = b + j * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('id', new THREE.Float32BufferAttribute(id, 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...pick('uTime', 'uAmb', 'uSunCol'), uC: { value: new THREE.Vector3() }, uGo: { value: new THREE.Vector2() }, uDir: { value: new THREE.Vector2(0, 1) }, uA: { value: 0 } },
    vertexShader: `in vec3 id;out float a;uniform float uTime,uA;uniform vec3 uC;uniform vec2 uGo,uDir;void main(){float u=position.x,L=20.+id.y*16.;vec2 B=vec2(190.);
 vec2 o=id.xz*B+uGo*(.85+.3*id.y);o=mod(o-uC.xz+B*.5,B)-B*.5;float r=length(o);vec2 sd=vec2(-uDir.y,uDir.x);float w=u*L;
 vec3 p=vec3(uC.x+o.x,0.,uC.z+o.y);p.xz+=uDir*w+sd*sin(w*.16+id.x*40.+uTime*.7)*1.1;p.y=5.+id.y*17.+sin(w*.11+id.z*30.)*.9;
 float life=fract(uTime*.16+position.z*7.31);a=uA*sin(u*3.1416)*sin(life*3.1416)*smoothstep(95.,60.,r)*smoothstep(12.,26.,r);
 vec3 c=normalize(p-uC),d=vec3(uDir.x,0.,uDir.y);float wd=clamp(length(p-uC)*.003,.06,.3);p+=normalize(cross(d,c)+vec3(0,1e-3,0))*position.y*wd*sin(u*3.1416);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `precision highp float;in float a;layout(location=0) out vec4 o;uniform vec3 uAmb,uSunCol;void main(){o=vec4(uAmb*1.5+uSunCol*.22,a);}` }));
  m.frustumCulled = false; m.renderOrder = 29; return m;
}
