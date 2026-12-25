// Mode pirate : les voiliers éloignés d'un même modèle sont dessinés en un seul groupe (coque, mâts et espars ; toiles et pavillon).
// L'état de chacun voyage avec lui : orientation des vergues, voilure, mâts brisés, voiles perdues, trous de coque, feu, pavillon amené.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLSL_FOG, GLSL_NOISE_T, GLSL_PANO, U, pick } from '../render/glsl';
import { clamp, damp } from '../sim/core';
import { DETAIL } from '../render/shipmodel';
import type { PModel } from './model';
import type { PShip } from './sim';
import { pdeck } from './specs';
import { PAINT_CLOTH, PAINT_WOOD, TATTER } from './wood';
/** Navires au plus par modèle, trous de coque peints au plus par navire. */
const CAP = 64, ROWS = 96, HOLES = 16;
const ENV = ['uNoi', 'uTime', 'uPano', 'uAmb', 'uFog', 'uUnder', 'uWater', 'uSunDir', 'uSunCol', 'uClip', 'uWet', 'uLamp', 'uFlash', 'uStyle'] as const;
const sea = { get value() { return U.uDisp.value[0]; } };
/** iA : angle des vergues, voilure établie, gonflement, bord sous le vent. iB : hauteur debout de chaque mât, feu. iC : voiles encore là (bits), toile restante, angle du pavillon, ligne des trous × 32 + nombre ; négatif si le navire s'est rendu. */
const VARY = 'in vec4 iA,iB,iC;uniform vec3 uMast[3];float topOf(float k){return k<.5?iB.x:k<1.5?iB.y:iB.z;}vec3 turn(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);}';
const TAIL = `if(uUnder<.5&&gUnd>0.){vec3 V=normalize(cameraPosition-vWp);float path=gUnd/max(V.y,.22)+gUnd*.5;gl_FragColor.rgb=mix(waterGlow(0.),gl_FragColor.rgb*.8,exp(-vec3(.42,.12,.095)*path));}
 gl_FragColor.rgb=fogAt(gl_FragColor.rgb,vWp,cameraPosition);`;
const strip = (s: string) => s.replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '');
type Mast3 = { value: THREE.Vector3[] };
function hullMat(uMast: Mast3, uHoles: { value: THREE.Texture }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick(...ENV), { uD0: sea, uMast, uHoles });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nin vec3 aM;in vec2 aX;out vec3 vM,vL,vWp;out vec2 vCut;flat out vec2 vHo;flat out float vBu;${VARY}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=aX.y>.5?turn(normal,-iA.x):normal;')
      .replace('#include <begin_vertex>', `vec3 transformed=position;vCut=vec2(0.,1e3);vM=aM;
 if(aX.x>-.5){vec3 M=uMast[int(aX.x+.5)];float top=topOf(aX.x),K=floor(aM.z*255./16.+.5);if(aX.y>.5)transformed=turn(position,-iA.x);vCut=vec2(position.y,top<M.x-.1?top:1e3);
  if((K==5.&&top<M.x*.42)||(K==8.&&top<M.x-.1))transformed=vec3(0.);transformed+=vec3(0.,M.y,M.z);}
 vL=transformed;vBu=iB.w;float ho=abs(iC.w);vHo=vec2(floor(ho/32.),mod(ho,32.));`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = strip(s.fragmentShader.replace('#include <common>', `#include <common>\nin vec3 vM,vL,vWp;in vec2 vCut;flat in vec2 vHo;flat in float vBu;uniform float uTime,uClip,uWet,uLamp,uFlash,uStyle;uniform sampler2D uD0;uniform highp sampler2D uHoles;${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}\nfloat gR,gK,gUnd,gGlow;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
 if(uClip>.5&&vWp.y<-.4)discard;if(vCut.x>vCut.y+(vn2(vec2(vL.x*4.,vL.z*4.))-.5))discard;
 gK=floor(vM.z*255./16.+.5);vec3 base=vColor.rgb*vColor.rgb;gR=vM.x;gGlow=0.;float n1=fbm3(vL*.6);
 if(gK==1.||gK==2.||gK==6.)base*=.7+.62*n1;else if(gK!=4.)base*=.8+.4*n1;vec2 uv=gK==2.?vL.xz*vec2(.6,.2):gK==6.?vL.xy*vec2(.3,.12):vec2(vL.y*.42,vL.z*.15);
${PAINT_WOOD}
 if(!gl_FrontFacing)base*=vec3(.42,.36,.32);
 if(gK<3.5)for(int i=0;i<${HOLES};i++){if(float(i)>=vHo.y)break;vec4 d=texelFetch(uHoles,ivec2(i,int(vHo.x)),0);vec3 v=(vL-d.xyz)*vec3(1.,1.,.62);float r=length(v)/abs(d.w)+(vn3(vL*2.3)-.5)*.6;if(r<1.3){if(d.w>0.){base=mix(vec3(.012,.009,.007),vec3(.46,.29,.14)*(.5+n1),smoothstep(.78,.95,r));gGlow=max(gGlow,(1.3-r)*vBu*.3*smoothstep(1.,2.5,vWp.y));}else base=vec3(.42,.28,.15)*(.65+.5*n1);}}
 base=mix(base,vec3(.012),clamp(vBu*.8*smoothstep(.4,.75,n1),0.,.8)*step(gK,3.5));
 float sy=textureLod(uD0,vWp.xz/1024.,0.).y;gUnd=sy-vWp.y;float wet=max(smoothstep(1.7,.1,vWp.y-sy+(n1-.5)*1.4),uWet*.6);base*=1.-.42*wet;gR=mix(gR,gR*.4+.04,wet*.8);diffuseColor.rgb=base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gR,.05,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gK==7.?.75:gK==3.&&vColor.r>.7&&vColor.r>vColor.b*1.8?.7:0.;')
      .replace('#include <emissivemap_fragment>', 'if(gK==4.)totalEmissiveRadiance+=vColor.rgb*vColor.rgb*(.4+uLamp*14.);if(gK==9.)totalEmissiveRadiance+=vec3(1.,.45,.13)*(.02+uLamp*1.6);totalEmissiveRadiance+=vec3(8.,1.8,.25)*gGlow+diffuseColor.rgb*uFlash*1.5;')
      .replace('#include <opaque_fragment>', `outgoingLight=totalDiffuse+totalSpecular+totalEmissiveRadiance;\n#include <opaque_fragment>\n${TAIL}`));
  };
  m.customProgramCacheKey = () => 'foule-bois'; return m;
}
function clothMat(uMast: Mast3, uTint: { value: THREE.Color }, uMap: { value: THREE.Texture | null }, uMap2: { value: THREE.Texture | null }, uFlagMap: { value: THREE.Texture | null }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick(...ENV), { uD0: sea, uMast, uTint, uMap, uMap2, uFlagMap });
    // aX : mât, genre (0 carrée, 1 aurique, 2 foc, 3 pavillon), numéro de voile, basse voile (1) + 2 × dessin (0 aucun, 1 ou 2)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nin vec3 aB,aO;in vec4 aX;in vec2 aS;out vec3 vWp;out vec2 vS;flat out vec4 vI;uniform float uTime;${VARY}`)
      .replace('#include <beginnormal_vertex>', `float G=aX.y,seed=iA.w*3.+aX.z*1.7+iC.z,lee=iA.w,low=mod(aX.w,2.);bool flag=G>2.5;
 float st=G<.5?clamp(iA.y*(low>.5&&iB.w<0.?.6:1.)*1.02,.03,1.):G<1.5?.25+.75*iA.y:1.,be=(G<.5?iA.z:iA.z*lee)*(.35+.65*iC.y);
 float bx=sin(3.14159*uv.x),by=sin(3.14159*(.12+.78*uv.y)),amp=be*min(aS.x,aS.y)*.24*(.94+.06*sin(uTime*1.3+seed+uv.x*2.))*st;
 if(flag){amp=.16*aS.x*uv.x;bx=sin(uv.x*9.-uTime*7.+seed)+.4*sin(uv.y*4.+uv.x*15.-uTime*9.);by=1.;}
 vec3 T=normalize(aB);float an=G<.5?-iA.x:flag?iC.z:0.;
 vec3 objectNormal=turn(normalize(normal+vec3(0.,.25*amp*cos(3.14159*uv.y)/aS.y*3.,0.)+normalize(cross(vec3(0.,1.,0.),T)+vec3(1e-4))*(flag?1.6:3.14159)*amp*cos((flag?9.:3.14159)*uv.x-(flag?uTime*7.-seed:0.))/aS.x),an);`)
      .replace('#include <begin_vertex>', `vec3 M=uMast[int(aX.x+.5)];float top=topOf(aX.x);vec3 q=position+T*amp*bx*by;if(!flag)q.y=mix(position.y*.09+sin(uv.x*24.)*.12,q.y,st);
 vec3 transformed=(G<.5?turn(q+aO,an):turn(q,an)+aO)+vec3(0.,M.y,M.z);bool ok=flag?low>.5||top>=M.x-.1:G>1.5?top>M.x*.8&&iA.y>.2:mod(floor(iC.x/exp2(aX.z)+.001),2.)>.5;if(!ok)transformed=vec3(0.,M.y,M.z);
 vS=uv;vI=vec4(G,floor(aX.w*.5),G>1.5?1.:iC.y,sign(iC.w));`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = strip(s.fragmentShader.replace('#include <common>', `#include <common>\nin vec3 vWp;in vec2 vS;flat in vec4 vI;uniform vec3 uTint;uniform float uTime,uClip,uWet,uFlash,uStyle;uniform sampler2D uD0,uMap,uMap2,uFlagMap;${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}\nfloat gUnd;`)
      .replace('#include <color_fragment>', `if(uClip>.5&&vWp.y<-.4)discard;vec2 dx=dFdx(vS),dy=dFdy(vS);dx.y*=-1.;dy.y*=-1.;vec2 t2=vec2(vS.x,1.-vS.y);vec3 base;
 if(vI.x>2.5){vec4 t=textureGrad(uFlagMap,t2,dx,dy);base=vI.w<0.?vec3(.88,.86,.8):t.rgb*t.rgb;}
 else{if(vI.z<.75){float f=vS.y+(vn2(vec2(vS.x*7.,vI.z*31.))-.5)*.5;if(f>.62+vI.z*.6)discard;}
  ${TATTER}
  base=uTint*(.78+.4*vn3(vec3(vS*4.,vWp.y*.05)));if(vI.y>.5){vec4 t=vI.y<1.5?textureGrad(uMap,t2,dx,dy):textureGrad(uMap2,t2,dx,dy);base=mix(base,t.rgb*t.rgb,t.a*.92);}
  vec2 p=vS*8.;float uSeed=vI.x*3.;${PAINT_CLOTH}
  float hz=(1.-vI.z)*.55;if(hz>.03&&vn2(vS*vec2(9.,7.)+vI.z*3.)>1.-hz*.6)discard;}
 gUnd=textureLod(uD0,vWp.xz/1024.,0.).y-vWp.y;base*=1.-.35*max(uWet,step(0.,gUnd));diffuseColor.rgb=base;`)
      .replace('#include <emissivemap_fragment>', '{vec3 Nw=normalize((vec4(normal,0.)*viewMatrix).xyz);totalEmissiveRadiance+=base*uSunCol*max(dot(-Nw,uSunDir),0.)*(uStyle>.5?.24:.11)*(uSunDir.y>0.?1.:0.)+base*uFlash*1.5;}')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${TAIL}`));
  };
  m.customProgramCacheKey = () => 'foule-toile'; return m;
}
const fill = (g: THREE.BufferGeometry, name: string, v: number[]) => { const n = g.getAttribute('position').count, a = new Float32Array(n * v.length); for (let i = 0; i < n; i++) a.set(v, i * v.length); g.setAttribute(name, new THREE.BufferAttribute(a, v.length)); return g; };
/** Toile allégée : une maille sur deux dans chaque sens. */
function thin(g: THREE.BufferGeometry, nx = 10, ny = 8) { const o = new THREE.BufferGeometry(), I: number[] = [], at: Record<string, number[]> = {}, K = ['position', 'normal', 'uv', 'aB']; for (const k of K) at[k] = []; for (let j = 0; j <= ny; j += 2) for (let i = 0; i <= nx; i += 2) for (const k of K) { const a = g.getAttribute(k), v = j * (nx + 1) + i; for (let c = 0; c < a.itemSize; c++) at[k].push(a.getComponent(v, c)); } const w = nx / 2 + 1; for (let j = 0; j < ny / 2; j++) for (let i = 0; i < nx / 2; i++) { const a = j * w + i; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } for (const k of K) o.setAttribute(k, new THREE.Float32BufferAttribute(at[k], k === 'uv' ? 2 : 3)); o.setIndex(I); return o; }
/** Un modèle de navire, dans un camp : deux ordres de dessin pour tous ses exemplaires. */
class Batch {
  hull: THREE.InstancedMesh; cloth: THREE.InstancedMesh; n = 0; /** les premiers sont vus groupés, les suivants seulement dans le reflet de la mer */ far = 0; private A: THREE.InstancedBufferAttribute[] = [];
  constructor(s: PShip, m: PModel, holes: THREE.Texture, root: THREE.Object3D) {
    const sp = s.spec, parts = m.parts(), uMast: Mast3 = { value: [0, 1, 2].map(i => { const q = s.masts[i]; return q ? new THREE.Vector3(q.h, pdeck(sp, q.f), -q.f) : new THREE.Vector3(); }) };
    const wood = [fill(parts.hull.clone(), 'aX', [-1, 0])]; parts.poles.forEach((g, i) => wood.push(fill(g.clone(), 'aX', [i, 0]))); parts.yards.forEach((g, i) => { if (g.getAttribute('position')?.count) wood.push(fill(g.clone(), 'aX', [i, 1])); });
    /* au plus deux dessins par navire : le motif, et le motif avec l'emblème */ const maps = [...new Set(parts.sails.flatMap(q => q.map ?? []))].slice(0, 2); const toile = parts.sails.map(q => fill(fill(fill(thin(q.g), 'aO', q.at.toArray()), 'aX', [q.mast, q.kind, q.bit, (q.low ? 1 : 0) + 2 * (maps.indexOf(q.map!) + 1)]), 'aS', [q.w, q.h]));
    const mk = (L: THREE.BufferGeometry[], mat: THREE.Material) => { const g = mergeGeometries(L, false)!; L.forEach(x => x.dispose()); const I = ['iA', 'iB', 'iC'].map(k => { const a = this.A.find(x => x.name === k) ?? Object.assign(new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage), { name: k }); g.setAttribute(k, a); return a; }); this.A = I; const o = new THREE.InstancedMesh(g, mat, CAP); o.frustumCulled = false; o.count = 0; o.onBeforeRender = (_r, _s, cam) => { o.count = cam.layers.isEnabled(DETAIL) ? this.far : this.n; }; root.add(o); return o; };
    this.hull = mk(wood, hullMat(uMast, { value: holes })); const flag = parts.sails.find(q => q.kind === 3)?.flag ?? null; this.cloth = mk(toile, clothMat(uMast, { value: parts.tint }, { value: maps[0] ?? flag }, { value: maps[1] ?? maps[0] ?? flag }, { value: flag })); this.cloth.instanceMatrix = this.hull.instanceMatrix;
  }
  put(s: PShip, mx: THREE.Matrix4, brace: number, belly: number, windTo: number, row: number) {
    const i = this.n; if (i >= CAP) return; this.n++; this.hull.setMatrixAt(i, mx); const [A, B, C] = this.A, M = s.masts, top = (k: number) => (M[k] ? M[k].top : 0); let bits = 0, k = 0, n = 0, b = 0;
    for (const m of M) for (const q of m.sails) { if (q.ok) { bits += 2 ** b; k += q.k; n++; } b++; } const lee = Math.sin(windTo - s.heading) >= 0 ? 1 : -1, burn = clamp(s.fire.reduce((a, b) => a + b, 0) * 0.6, 0, 1);
    A.setXYZW(i, brace, s.set, belly, lee); B.setXYZW(i, top(0), top(1), top(2), burn || (s.sail < 0.9 ? -1e-3 : 0)); C.setXYZW(i, bits, n ? k / n : 1, -(windTo - s.heading) + Math.PI, (row * 32 + Math.min(HOLES, s.holes.length) + 0.01) * (s.struck ? -1 : 1));
  }
  flush() { this.hull.visible = this.cloth.visible = this.n > 0; if (!this.n) return; for (const a of [this.hull.instanceMatrix, ...this.A]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } }
  dispose() { for (const m of [this.hull, this.cloth]) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }
}
interface Slot { row: number; n: number; plugs: number }
const mx = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
export class Crowd {
  private lots = new Map<string, Batch>(); private data = new Float32Array(HOLES * ROWS * 4); private tex = new THREE.DataTexture(this.data, HOLES, ROWS, THREE.RGBAFormat, THREE.FloatType); private slots = new Map<number, Slot>(); private free = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i); private sway = new Map<number, { b: number; y: number }>(); drawn = 0;
  constructor(public root: THREE.Object3D) { this.tex.needsUpdate = true; }
  private key(s: PShip) { return s.spec.id + '/' + s.side; }
  meshes() { return [...this.lots.values()].flatMap(b => [b.hull, b.cloth]); }
  has(s: PShip) { return this.lots.has(this.key(s)); }
  /** Ouvre le groupe d'un modèle à partir d'une maquette déjà construite. */
  open(s: PShip, m: PModel) { if (!this.has(s)) this.lots.set(this.key(s), new Batch(s, m, this.tex, this.root)); }
  begin() { for (const b of this.lots.values()) b.n = b.far = 0; this.drawn = 0; }
  /** Angle des vergues et gonflement, lissés, communs à la maquette et au groupe. */
  trim(s: PShip, dt: number, windTo: number) { let w = this.sway.get(s.id); if (!w) this.sway.set(s.id, (w = { b: 0.5, y: s.brace(windTo) })); w.y = damp(w.y, s.brace(windTo), 0.8, dt); w.b = damp(w.b, s.lost ? 0.15 : 0.35 + 0.65 * s.set, 1, dt); return w; }
  /** Tous les navires vus groupés d'abord (`mirror` faux), puis ceux qu'on ne veut que dans le reflet. */
  put(s: PShip, windTo: number, mirror: boolean) { const w = this.sway.get(s.id)!, b = this.lots.get(this.key(s))!; b.put(s, mx.compose(s.pos, s.quat, one), w.y, w.b, windTo, this.holes(s)); if (!mirror) { b.far = b.n; this.drawn++; } }
  private holes(s: PShip) { let q = this.slots.get(s.id); if (!q) { const row = this.free.pop() ?? 0; this.slots.set(s.id, (q = { row, n: -1, plugs: -1 })); } let p = 0; for (const h of s.holes) if (h.plug >= 1) p++; if (q.n !== s.holes.length || q.plugs !== p) { q.n = s.holes.length; q.plugs = p; /* les brèches d'abord, puis les trous les plus récents */ const L = s.holes.length > HOLES ? [...s.holes].reverse().sort((a, b) => +b.burst - +a.burst).slice(0, HOLES) : s.holes; L.forEach((h, i) => this.data.set([h.x, h.y, -h.f, (h.plug >= 1 ? -1 : 1) * h.r * (h.burst ? 1 : 1.5)], (q!.row * HOLES + i) * 4)); this.tex.needsUpdate = true; } return q.row; }
  drop(id: number) { const q = this.slots.get(id); if (q) { this.free.push(q.row); this.slots.delete(id); } this.sway.delete(id); }
  end() { for (const b of this.lots.values()) b.flush(); }
  dispose() { for (const b of this.lots.values()) b.dispose(); this.tex.dispose(); }
}
