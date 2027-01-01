// Mode pirate sur PC : ce qui rend un combat à pied lisible. Traînées de sabre dans l'air, annonces des coups au-dessus des hommes, série de coups.
// Aucune règle ici : elles sont dans crew.ts (hommes) et foot.ts (joueur).
import * as THREE from 'three';
import { h, txt } from '../ui/dom';
import { view } from '../ui/view';
import { clamp } from '../sim/core';
import type { Crews, Man } from './crew';
const N = 14, R0 = 1.05, R1 = 2.05, HALF = 1.35, A = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), S = new THREE.Vector3(), M = new THREE.Matrix4();
interface Arc { m: Man; t: number; d: number; alt: number; tilt: number; k: number; round: boolean; c: [number, number, number] }
interface Mark { el: HTMLElement; ring: HTMLElement }
export class Melee {
  private arcs: Arc[] = []; private mesh: THREE.InstancedMesh; private aT: THREE.InstancedBufferAttribute; private aC: THREE.InstancedBufferAttribute; private marks: Mark[] = []; private box = h('div.annonces'); private serie = h('div.serie'); private pop = h('div.eclat'); private popT = 0; private lean = 0;
  constructor(private crews: Crews, root: THREE.Object3D, el: HTMLElement) {
    const g = new THREE.BufferGeometry(), n = 28, p: number[] = [], u: number[] = [], ix: number[] = []; for (let i = 0; i <= n; i++) { const a = i / n; for (const r of [0, 1]) { p.push(a, r, 0); u.push(a, r); } if (i < n) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); this.aT = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.aC = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); g.setAttribute('aT', this.aT); g.setAttribute('aC', this.aC);
    // aT : avancement, sens, demi-angle, force. La lame est au bout de la traînée, qui s'efface derrière elle.
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 aT;attribute vec3 aC;varying vec2 vU;varying vec4 vT;varying vec3 vC;void main(){vU=uv;vT=aT;vC=aC;float a=(uv.x*2.-1.)*aT.z*aT.y,r=mix(${R0},${R1},uv.y)*aT.w;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(sin(a)*r,0.,-cos(a)*r,1.);}`,
      fragmentShader: 'varying vec2 vU;varying vec4 vT;varying vec3 vC;void main(){float h=min(1.,vT.x*2.2),b=h-vU.x;if(b<0.)discard;float w=pow(clamp(1.-b/.7,0.,1.),2.)*pow(vU.y,2.2)*(1.-smoothstep(.94,1.,vU.y))*smoothstep(0.,.04,b);gl_FragColor=vec4(vC*(.25+2.2*pow(vU.y,8.)),w*(1.-smoothstep(.45,1.,vT.x)));}' });
    this.mesh = new THREE.InstancedMesh(g, m, N); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.renderOrder = 6; root.add(this.mesh); el.append(this.box, this.serie, this.pop); this.pop.hidden = this.serie.hidden = true;
  }
  /** Trace un coup de lame. */
  arc(m: Man, k: number, round: boolean) { if (this.arcs.length >= N) this.arcs.shift(); this.lean = (this.lean + 1) % 3; this.arcs.push({ m, t: 0, d: round ? 0.34 : 0.24, alt: m.alt, tilt: round ? 0.08 : [0.42, -0.36, 0.95][this.lean], k: round ? 1.2 : 0.9 + k * 0.1, round, c: m.side ? [1.1, 0.42, 0.3] : m.me ? [1.7, 1.45, 1] : [0.6, 0.55, 0.45] }); }
  /** Mot bref au milieu de l'écran : parade juste, à la mer. */
  say(s: string, cls = '') { txt(this.pop, s); this.pop.className = `eclat ${cls}`; this.pop.hidden = false; this.popT = 0.8; void this.pop.offsetWidth; this.pop.classList.add('on'); }
  update(dt: number, slow: number, me: Man, on: boolean, chain: number, cam: THREE.PerspectiveCamera) {
    this.arcs = this.arcs.filter(a => (a.t += (dt * slow) / a.d) < 1 && !a.m.leap); let n = 0; for (const a of this.arcs) { this.crews.at(a.m, A, 1.18); Q.copy(a.m.ship.quat).multiply(Q2.setFromEuler(E.set(-0.06, -a.m.h, a.tilt * a.alt))); this.mesh.setMatrixAt(n, M.compose(A, Q, S.set(1, 1, 1))); this.aT.setXYZW(n, a.t, a.alt, a.round ? Math.PI : HALF, a.k); this.aC.setXYZ(n++, ...a.c); }
    this.mesh.count = n; this.mesh.visible = n > 0; if (n) this.mesh.instanceMatrix.needsUpdate = this.aT.needsUpdate = this.aC.needsUpdate = true;
    if ((this.popT -= dt) < 0) this.pop.hidden = true; this.serie.hidden = !on || chain < 2; if (chain > 1) { const t = `${chain} coups`; if (this.serie.textContent !== t) { txt(this.serie, t); this.serie.classList.remove('bat'); void this.serie.offsetWidth; this.serie.classList.add('bat'); } }
    // au-dessus de chaque homme qui arme un coup contre le joueur : un anneau qui se referme, doré si le coup se pare, rouge s'il faut l'esquiver
    const L = on && !me.down ? this.crews.men.filter(m => m.ship === me.ship && m.side !== me.side && !m.down && !m.leap && !m.yield && ((m.foe === me && (m.wind > 0 || m.aim > 0.1)) || m.dizzy > 0.15)) : []; let i = 0; for (const m of L) {
      const p = this.crews.at(m, A, m.kind === 'colosse' ? 2.75 : 2.3).project(cam), back = p.z > 1; if (m.dizzy > 0.15 && (back || Math.abs(p.x) > 1)) continue; let x = p.x, y = -p.y; if (back) { x = -x; y = 1; } if (back || Math.abs(x) > 0.92 || Math.abs(y) > 0.86) { const k = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.8, back ? 1 : 0); x = clamp(x / k, -0.92, 0.92); y = clamp(y / k, -0.8, 0.8); }
      const q = (this.marks[i] ??= this.mark()), aim = m.aim > 0.1 && !m.wind, t = m.dizzy > 0.15 ? 0 : aim ? 1 - m.aim / 1.5 : m.wind / m.tell; q.el.hidden = false; q.el.className = m.dizzy > 0.15 ? 'sonne' : aim ? 'mire' : m.big ? 'lourd' : 'coup'; q.el.style.transform = `translate(${((x + 1) * view.W) / 2}px,${((y + 1) * view.H) / 2}px)`; q.ring.style.transform = `scale(${1 + 1.7 * clamp(t, 0, 1)})`; i++;
    } for (; i < this.marks.length; i++) this.marks[i].el.hidden = true;
  }
  private mark(): Mark { const ring = h('i'), el = h('div', {}, h('b'), ring); this.box.append(el); return { el, ring }; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
