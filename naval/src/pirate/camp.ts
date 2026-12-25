// Mode pirate : le code de couleurs des deux camps, le même partout. Pirates : noir et rouge. Marine du roi : blanc et bleu.
// L'un est sombre et l'autre clair : la différence tient aussi sans distinguer les couleurs, et sous l'orage.
import * as THREE from 'three';
import { DETAIL } from '../render/shipmodel';
import type { PShip } from './sim';
/** Repères, cartes et textes, par camp ; `ME` : le navire du joueur. */
export const CAMP = ['#ff6b4a', '#86c5ff'] as const, NAME = ['#ffc0ab', '#cfe6ff'] as const, ME = '#f0c469';
/** Couleur d'un navire sur les cartes. */
export const tone = (s: PShip, me: PShip) => (s === me ? ME : s.struck ? '#8d8a84' : CAMP[s.side ? 1 : 0]);
const MAX = 48, v = new THREE.Vector3();
/** Fanion discret au-dessus de chaque allié, de taille constante à l'écran : un seul ordre de dessin, caché par ce qui passe devant. */
export class Pennants {
  private at = new Float32Array(MAX * 4); private g = new THREE.BufferGeometry(); private pts: THREE.Points; private u = { uK: { value: 1 }, uS: { value: 20 } };
  constructor(root: THREE.Object3D) {
    this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3)); this.g.setAttribute('aP', new THREE.BufferAttribute(this.at, 4).setUsage(THREE.DynamicDrawUsage)); this.g.setDrawRange(0, 0);
    this.pts = new THREE.Points(this.g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'in vec4 aP;out float a;uniform float uS;void main(){a=aP.w;gl_Position=projectionMatrix*viewMatrix*vec4(aP.xyz,1.);gl_PointSize=uS;}',
      fragmentShader: `precision highp float;in float a;layout(location=0) out vec4 o;uniform float uK;
float tri(vec2 p,float s){return max(abs(p.x)*1.25+p.y*.72-s*.72,-p.y-s*.62);}
void main(){vec2 p=(gl_PointCoord-.5)*2.;p.y=p.y+.05;float d=tri(p,.62);float w=1.5*fwidth(d);float body=smoothstep(w,0.,d),ring=smoothstep(w,0.,d-.17);if(ring<.01)discard;o=vec4(mix(vec3(.012,.004,.003),vec3(1.,.13,.05),body)*uK,ring*a);}` }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 20; this.pts.layers.set(DETAIL); /* pas de fanion dans le reflet */ root.add(this.pts);
  }
  /** `exposure` : exposition de l'image, compensée pour garder la même clarté de jour comme de nuit. `px` : pixels calculés par pixel d'écran. */
  update(ships: PShip[], me: PShip, cam: THREE.Vector3, exposure: number, px: number) {
    let n = 0; for (const s of ships) { if (s.side || s === me || !s.alive || n >= MAX) continue; const d = s.pos.distanceTo(cam); v.set(0, s.masts.reduce((a, m) => Math.max(a, m.top), 0) + s.spec.D + 3.5 + d * 0.012, 0).applyQuaternion(s.quat).add(s.pos); this.at.set([v.x, v.y, v.z, d > 1400 ? 0 : 0.92], n++ * 4); }
    this.g.setDrawRange(0, n); this.pts.visible = n > 0; const A = this.g.getAttribute('aP') as THREE.BufferAttribute; A.clearUpdateRanges(); A.addUpdateRange(0, n * 4); A.needsUpdate = true; this.u.uK.value = 0.62 / Math.max(exposure, 0.01); this.u.uS.value = 15 * px;
  }
  dispose() { this.pts.removeFromParent(); this.g.dispose(); (this.pts.material as THREE.Material).dispose(); }
}
