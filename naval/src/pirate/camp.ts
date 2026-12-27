// Mode pirate : le code de couleurs des deux camps, le même partout. Pirates : noir et rouge. Marine du roi : blanc et bleu.
// L'un est sombre et l'autre clair : la différence tient aussi sans distinguer les couleurs, et sous l'orage.
import * as THREE from 'three';
import { DETAIL } from '../render/shipmodel';
import type { PShip } from './sim';
/** Repères, cartes et textes, par camp : pirates, roi, et Harponneurs dans la chasse au Kraken ; `ME` : le navire du joueur. */
export const CAMP = ['#ff6b4a', '#86c5ff', '#7fe08d'] as const, NAME = ['#ffc0ab', '#cfe6ff', '#cdf5d0'] as const, ME = '#f0c469';
/** Couleur d'un navire sur les cartes. */
export const tone = (s: PShip, me: PShip) => (s === me ? ME : s.struck ? '#8d8a84' : CAMP[s.side]);
const MAX = 128, v = new THREE.Vector3();
/** Fanion discret au-dessus de chaque allié, plus grand et doré au-dessus du navire du joueur, de taille constante à l'écran : un seul ordre de dessin, caché par ce qui passe devant. */
export class Pennants {
  private at = new Float32Array(MAX * 4); private g = new THREE.BufferGeometry(); private pts: THREE.Points; private u = { uK: { value: 1 }, uS: { value: 20 } };
  constructor(root: THREE.Object3D) {
    this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3)); this.g.setAttribute('aP', new THREE.BufferAttribute(this.at, 4).setUsage(THREE.DynamicDrawUsage)); this.g.setDrawRange(0, 0);
    this.pts = new THREE.Points(this.g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'in vec4 aP;out float a;flat out float king;flat out float riv;flat out float me;uniform float uS;void main(){me=step(3.5,aP.w);riv=step(1.5,aP.w)-me;a=abs(aP.w)-2.*riv-4.*me;king=step(aP.w,-.01);gl_Position=projectionMatrix*viewMatrix*vec4(aP.xyz,1.);gl_PointSize=uS*(1.+me*.8);}',
      fragmentShader: `precision highp float;in float a;flat in float king;flat in float riv;flat in float me;layout(location=0) out vec4 o;uniform float uK;
float tri(vec2 p,float s){return max(abs(p.x)*1.25+p.y*.72-s*.72,-p.y-s*.62);}
void main(){vec2 p=(gl_PointCoord-.5)*2.;p.y=p.y+.05;float d=tri(p,.62);float w=1.5*fwidth(d);float body=smoothstep(w,0.,d),ring=smoothstep(w,0.,d-.17);if(ring<.01)discard;vec3 col=mix(mix(vec3(.012,.004,.003),vec3(.9),king),mix(mix(vec3(1.,.13,.05),vec3(.05,.26,1.),king),vec3(.06,.7,.16),riv),body);if(me>.5)col=mix(vec3(.012,.008,.003),vec3(1.,.6,.09),body);o=vec4(col*uK,ring*a);}` }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 20; this.pts.layers.set(DETAIL); /* pas de fanion dans le reflet */ root.add(this.pts);
  }
  /** `all` : vue du ciel, les deux camps en ont un. `exposure` : exposition de l'image, compensée pour garder la même clarté de jour comme de nuit. `px` : pixels calculés par pixel d'écran. */
  update(ships: PShip[], me: PShip, cam: THREE.Vector3, exposure: number, px: number, all = false) {
    let n = 0; for (const s of ships) { const own = s === me; if ((!all && s.side && !own) || (!s.alive && !own) || n >= MAX) continue; const d = s.pos.distanceTo(cam); v.set(0, s.masts.reduce((a, m) => Math.max(a, m.top), 0) + s.spec.D + 3.5 + d * 0.012, 0).applyQuaternion(s.quat).add(s.pos); /* le sien le suit jusque sous l'eau */ if (own) v.y = Math.max(v.y, 5 + d * 0.012); this.at.set([v.x, v.y, v.z, (d > (all ? 5000 : 1400) ? 0 : 0.92) * (s.side === 1 && !own ? -1 : 1) + (own ? 4 : s.side === 2 ? 2 : 0)], n++ * 4); }
    this.g.setDrawRange(0, n); this.pts.visible = n > 0; const A = this.g.getAttribute('aP') as THREE.BufferAttribute; A.clearUpdateRanges(); A.addUpdateRange(0, n * 4); A.needsUpdate = true; this.u.uK.value = 0.62 / Math.max(exposure, 0.01); this.u.uS.value = 15 * px;
  }
  dispose() { this.pts.removeFromParent(); this.g.dispose(); (this.pts.material as THREE.Material).dispose(); }
}
/** Points du tour de l'anneau. */
const N = 56;
/** Anneau doré posé sur l'eau autour du navire du joueur, qui suit les vagues : un seul ordre de dessin. Il s'élargit puis se resserre quand le joueur change de navire, et rougit quand il coule. */
export class Halo {
  private p = new Float32Array((N + 1) * 6); private g = new THREE.BufferGeometry(); private m: THREE.Mesh; private u = { uC: { value: new THREE.Color() }, uA: { value: 1 } }; private who: PShip | null = null; private t = 9; /** 0 à 1 : effacé pendant la visée */ hush = 0;
  constructor(root: THREE.Object3D) {
    this.g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); const e = new Float32Array((N + 1) * 2), I: number[] = []; for (let i = 0; i <= N; i++) { e[i * 2 + 1] = 1; if (i < N) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); } this.g.setAttribute('aE', new THREE.BufferAttribute(e, 1)); this.g.setIndex(I);
    this.m = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u, vertexShader: 'in float aE;out float e;void main(){e=aE;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'precision highp float;in float e;layout(location=0) out vec4 o;uniform vec3 uC;uniform float uA;void main(){float d=abs(e-.5)*2.;o=vec4(uC,uA*(smoothstep(1.,.75,d)*.45+.55*smoothstep(.55,.35,d)));}' }));
    this.m.frustumCulled = false; this.m.renderOrder = 19; this.m.layers.set(DETAIL); root.add(this.m);
  }
  /** `sea` : hauteur de l'eau en un point. */
  update(dt: number, s: PShip, cam: THREE.Vector3, sea: (x: number, z: number) => number, exposure: number, all: boolean) {
    if (this.who !== s) { this.who = s; this.t = 0; } this.t += dt; const down = !s.alive, a = (down ? 0.75 * Math.max(0, 1 - s.lostT / 14) : all ? 0.9 : 0.34 + 0.56 * Math.max(0, 1 - Math.max(0, this.t - 2.5) / 2)) * (1 - this.hush); this.m.visible = a > 0.02; if (!this.m.visible) return;
    const d = s.pos.distanceTo(cam), k = 1 + 1.3 * Math.max(0, 1 - this.t / 1.1) ** 2, A = (s.spec.L * 0.56 + 5) * k, B = (s.spec.B * 0.5 + 5.5) * k, w = 0.7 + d * 0.0075, P = this.p;
    for (let i = 0; i <= N; i++) { const q = (i % N) / N * Math.PI * 2, c = Math.cos(q), n = Math.sin(q); /* vers l'avant puis vers tribord */ const mid = (f: number, x: number) => [s.pos.x + s.fx * f - s.fz * x, s.pos.z + s.fz * f + s.fx * x], [x0, z0] = mid(c * (A - w / 2), n * (B - w / 2)), [x1, z1] = mid(c * (A + w / 2), n * (B + w / 2)), y = sea((x0 + x1) / 2, (z0 + z1) / 2) + 0.35 + d * 0.0015; P.set([x0, y, z0, x1, y, z1], i * 6); }
    this.g.getAttribute('position').needsUpdate = true; const e = 0.62 / Math.max(exposure, 0.01); if (down) this.u.uC.value.setRGB(1 * e, 0.09 * e, 0.03 * e); else this.u.uC.value.setRGB(1 * e, 0.6 * e, 0.09 * e); this.u.uA.value = a;
  }
  dispose() { this.m.removeFromParent(); this.g.dispose(); (this.m.material as THREE.Material).dispose(); }
}
