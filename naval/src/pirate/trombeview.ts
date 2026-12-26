// Mode pirate, image des trombes marines : colonne d'eau qui tourne, un seul ordre de dessin pour toutes, tordue sur la carte graphique ; gerbes au pied et grondement.
import * as THREE from 'three';
import type { GameAudio } from '../audio/audio';
import { K } from '../render/fx';
import { pick } from '../render/glsl';
import type { WorldView } from '../render/worldview';
import { TAU } from '../sim/core';
import { SPOUT, type Spouts } from './trombe';
const MAX = 4, rnd = Math.random, V = new THREE.Vector3();
/** Trois enveloppes : le cœur, le voile qui l'entoure, la couronne d'écume au pied. position : angle, hauteur 0 à 1, enveloppe. */
function shells(n: number, m: number) { const g = new THREE.InstancedBufferGeometry(), p: number[] = [], ix: number[] = []; for (let l = 0; l < 3; l++) { const b = p.length / 3, h = l === 2 ? 5 : m; for (let j = 0; j <= h; j++) for (let i = 0; i <= n; i++) p.push((i / n) * TAU, j / h, l); for (let j = 0; j < h; j++) for (let i = 0; i < n; i++) { const a = b + j * (n + 1) + i, c = a + n + 1; ix.push(a, a + 1, c, a + 1, c + 1, c); } } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g; }
export class TrombeView {
  private mesh: THREE.Mesh; private A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); private B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); private n = 0; private hum = 0;
  constructor(private v: WorldView, private s: Spouts, private audio: GameAudio, private sea: (x: number, z: number) => number, private light: boolean) {
    const g = shells(light ? 22 : 40, light ? 14 : 26); g.setAttribute('iA', this.A.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iB', this.B.setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...pick('uTime', 'uAmb', 'uSunCol', 'uFog') },
      vertexShader: `in vec4 iA;in vec2 iB;out vec3 q;out float k,rim,fd;uniform float uTime;void main(){float v=position.y,l=position.z,a=position.x,t=uTime,H=l>1.5?17.:250.;k=iA.w;
 float r=l>1.5?mix(1.25,2.3,v)*(1.+.12*sin(a*5.+t*3.)):(l>.5?1.45:.95)*(.55+.55*v+4.2*pow(v,4.)+.6*exp(-v*20.))*(1.+.09*sin(a*2.+v*26.-t*3.2));r*=${SPOUT.R.toFixed(1)}*(.35+.65*k);
 vec2 sway=vec2(sin(v*3.4+t*.55+iB.x),cos(v*2.7+t*.43+iB.x*1.7))*15.*v*(l>1.5?0.:1.);float y=iA.y-2.+v*H;/* elle descend du ciel en naissant */if(l<1.5)y=mix(250.,y,smoothstep(0.,.55,k+v*.25));
 vec3 p=vec3(iA.x+sway.x+cos(a)*r,y,iA.z+sway.y+sin(a)*r);q=vec3(a,v,l);q.x=a*iB.y;vec3 c=cameraPosition-p;fd=length(c);vec2 n=vec2(cos(a),sin(a));rim=abs(dot(normalize(c.xz),n));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `precision highp float;in vec3 q;in float k,rim,fd;layout(location=0) out vec4 o;uniform float uTime,uFog;uniform vec3 uAmb,uSunCol;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float n(vec2 p,float w){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=mod(i.x,w),b=mod(i.x+1.,w);return mix(mix(h(vec2(a,i.y)),h(vec2(b,i.y)),f.x),mix(h(vec2(a,i.y+1.)),h(vec2(b,i.y+1.)),f.x),f.y);}
void main(){float u=q.x/6.28318,v=q.y;bool s=q.z>1.5;vec2 a=vec2(u-uTime*(s?.5:.34)+v*(s?.4:1.9),v);
 float f=s?n(a*vec2(14.,3.)-vec2(0.,uTime*2.),14.):.6*n(a*vec2(9.,13.)-vec2(0.,uTime*1.1),9.)+.4*n(a*vec2(22.,34.)-vec2(0.,uTime*2.3),22.);
 float d=s?smoothstep(.25,.8,f)*(1.-v)*(1.-v)*smoothstep(0.,.12,v)*.9:mix(.45,1.,smoothstep(.15,.75,f))*(q.z>.5?.42:.95)*(1.-smoothstep(.7,1.,v));d*=(s?1.:smoothstep(.0,.6,rim))*smoothstep(0.,.3,k);
 /* eau sombre veinée de clair, sans prendre la teinte du soleil */ float L=dot(uAmb,vec3(.3,.5,.2)),g=smoothstep(.42,.85,f)*(1.-.45*smoothstep(0.,.5,v));vec3 c=mix(vec3(.4,.5,.6)*L*.75,vec3(.86,.96,1.)*L*2.3,s?.9:max(g,.75*(1.-smoothstep(0.,.1,v))));float z=exp(-fd*uFog*.8);o=vec4(c,clamp(d*z,0.,1.)*smoothstep(3.,14.,fd));}` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 27; v.root.add(this.mesh); v.e.noReflect.push(this.mesh);
  }
  update(dt: number) {
    const L = this.s.list.slice(0, MAX), P = this.v.fx.parts; (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = L.length; if (!L.length) return;
    L.forEach((o, i) => { this.A.setXYZW(i, o.x, this.sea(o.x, o.z), o.z, o.k); this.B.setXY(i, o.seed, o.way); }); this.A.needsUpdate = this.B.needsUpdate = true; if (!dt) return;
    this.n = Math.min(8, this.n + dt * (this.light ? 16 : 60)); while (this.n > 1) { this.n--; const o = L[Math.floor(rnd() * L.length)]; if (rnd() > o.k) continue; const a = rnd() * TAU, r = SPOUT.R * (0.7 + rnd() * 0.9), c = Math.cos(a), s = Math.sin(a), q = o.way * (13 + rnd() * 7); P.add({ x: o.x + c * r, y: this.sea(o.x + c * r, o.z + s * r) + 0.4, z: o.z + s * r, vx: -s * q + c * 3, vy: 5 + rnd() * 9, vz: c * q + s * 3, s0: 1.2, s1: 6 + rnd() * 4, life: 1.1 + rnd() * 0.8, kind: K.Spray, c: [0.84, 0.9, 0.94], a: 0.42 * o.k, g: 7, drag: 0.5, wind: 0.2 }); }
    if ((this.hum -= dt) <= 0) { this.hum = 0.9; for (const o of L) if (o.k > 0.2) this.audio.whirl(V.set(o.x, 8, o.z), o.k); }
  }
  move(v: WorldView) { this.v = v; v.e.noReflect.push(this.mesh); }
  dispose() { const e = this.v.e; e.noReflect = e.noReflect.filter(o => o !== this.mesh); this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
