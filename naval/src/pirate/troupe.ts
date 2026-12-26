// Mode pirate : les hommes. Mailles et gestes tirés du « Pirate Kit » de Quaternius (CC0), préparés par tools/marins.py.
// Une maille est dessinée en un seul ordre pour tous ses exemplaires, quel que soit le navire ; chacun a sa place, son geste et sa tenue.
// Les gestes sont des matrices d'os rangées dans une texture : une rangée par image, lue dans le shader. Les jambes suivent leur propre geste.
import * as THREE from 'three';
import { GLSL_FOG, GLSL_NOISE_T, GLSL_PANO, U, pick } from '../render/glsl';
import { DETAIL } from '../render/shipmodel';
type Clip = 'Idle' | 'Walk' | 'Run' | 'Sword' | 'Death' | 'HitReact' | 'Jump_Idle' | 'Wave' | 'Duck' | 'vise' | 'recul' | 'epaule' | 'garde' | 'rend' | 'joie' | 'joie2' | 'tombe' | 'pare' | 'hisse' | 'hisse2';
type Piece = 'corps0' | 'corps1' | 'corps2' | 'tricorne' | 'perroquet' | 'sabre' | 'pistolet' | 'mousquet';
interface Raw { n: number; i: number; lo: number[]; s: number[]; p: number; nor: number; os: number; idx: number }
interface Pack { os: number; jambes: number; images: number; gestes: Record<Clip, [number, number, number]>; mailles: Record<string, Raw>; tex: THREE.DataTexture; geo: Map<string, THREE.BufferGeometry> }
let pack: Pack | null = null, wait: Promise<void> | null = null;
/** Charge les hommes une fois pour toutes. S'ils manquent, les ponts restent vides et le jeu continue. */
export function loadMen(url = './textures/marins.bin'): Promise<void> {
  return (wait ??= fetch(url).then(async r => {
    if (!r.ok) throw new Error(String(r.status)); const b = await r.arrayBuffer(), h = new Uint32Array(b, 0, 1)[0], o = 4 + h, j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, h))), rows = j.images * 3 * 3;
    const tex = new THREE.DataTexture(new Uint16Array(b.slice(o + j.matrices, o + j.matrices + j.os * rows * 8)), j.os, rows, THREE.RGBAFormat, THREE.HalfFloatType); tex.needsUpdate = true; const geo = new Map<string, THREE.BufferGeometry>();
    for (const [k, m] of Object.entries(j.mailles as Record<string, Raw>)) { const q = new Uint16Array(b, o + m.p, m.n * 4), P = new Float32Array(m.n * 3), nor = new Int8Array(b, o + m.nor, m.n * 4), N = new Float32Array(m.n * 3); for (let i = 0; i < m.n; i++) for (let c = 0; c < 3; c++) { P[i * 3 + c] = m.lo[c] + (q[i * 4 + c] / 65535) * m.s[c]; N[i * 3 + c] = nor[i * 4 + c] / 127; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aJ', new THREE.BufferAttribute(new Uint8Array(b.slice(o + m.os, o + m.os + m.n * 4)), 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b.slice(o + m.idx, o + m.idx + m.i * 2)), 1)); geo.set(k, g); }
    pack = { ...j, tex, geo };
  }).catch(e => { console.warn('marins absents', e); wait = null; }));
}
// ------- Tenues : une rangée de couleurs par tenue, une colonne par zone -------
type C3 = [number, number, number];
const SKIN: C3[] = [[0.56, 0.31, 0.19], [0.44, 0.23, 0.13], [0.26, 0.125, 0.065], [0.13, 0.06, 0.032], [0.62, 0.38, 0.25]], HAIR: C3[] = [[0.3, 0.075, 0.018], [0.05, 0.027, 0.016], [0.36, 0.2, 0.06], [0.12, 0.055, 0.025], [0.5, 0.31, 0.1]];
/** Rouges, noirs et toiles crues pour les pirates : le code de couleurs des camps (camp.ts) vaut aussi pour les hommes. */
const COAT: C3[] = [[0.4, 0.028, 0.022], [0.07, 0.04, 0.032], [0.3, 0.12, 0.035], [0.17, 0.024, 0.03], [0.09, 0.075, 0.06]], SHIRT: C3[] = [[0.6, 0.53, 0.4], [0.46, 0.05, 0.03], [0.5, 0.42, 0.3], [0.1, 0.07, 0.06]], TROU: C3[] = [[0.2, 0.1, 0.045], [0.05, 0.04, 0.045], [0.3, 0.035, 0.028], [0.34, 0.26, 0.16]];
const VAR = 8, ZONES = 16, NAVY: C3 = [0.022, 0.09, 0.4], MOSS: C3 = [0.025, 0.15, 0.06], WHITE: C3 = [0.72, 0.7, 0.63], GOLD: C3 = [0.8, 0.45, 0.07];
/** Rang de la tenue : chef, puis matelots et officiers de chaque camp, en plusieurs teints et couleurs. */
export const outfit = (side: number, role: 'chef' | 'officier' | 'matelot', n: number) => (role === 'chef' && !side ? 0 : 1 + side * 2 * VAR + (role === 'matelot' ? 0 : VAR) + (n % VAR));
function wardrobe() {
  const rows = 1 + 6 * VAR, d = new Float32Array(rows * ZONES * 4), put = (r: number, z: number, c: C3, rough = 0.9) => d.set([...c, rough], (r * ZONES + z) * 4);
  for (let r = 0; r < rows; r++) {
    const k = r - 1, n = k < 0 ? 0 : k % VAR, king = k >= 2 * VAR && k < 4 * VAR, moss = k >= 4 * VAR, off = k >= 0 && Math.floor(k / VAR) % 2 === 1, chef = k < 0, any = <T>(L: T[], a: number) => L[(n * a + 1) % L.length];
    put(r, 0, chef ? SKIN[0] : any(SKIN, 3), 0.75); put(r, 1, chef ? [0.46, 0.018, 0.02] : moss ? (off ? [0.62, 0.55, 0.4] : MOSS) : king ? NAVY : off ? [0.045, 0.028, 0.026] : any(COAT, 2)); put(r, 2, chef ? [0.68, 0.6, 0.46] : moss ? (n % 2 ? [0.6, 0.53, 0.4] : [0.07, 0.24, 0.1]) : king ? (off ? WHITE : [0.05, 0.16, 0.52]) : any(SHIRT, 3)); put(r, 3, chef ? [0.04, 0.03, 0.035] : king ? WHITE : any(TROU, 1));
    put(r, 4, chef ? [0.02, 0.014, 0.016] : moss ? [0.02, 0.11, 0.045] : king ? [0.015, 0.05, 0.24] : off ? [0.03, 0.02, 0.02] : any([[0.45, 0.024, 0.02], [0.035, 0.022, 0.022], [0.45, 0.024, 0.02], [0.3, 0.02, 0.03]] as C3[], 1)); put(r, 5, chef || (king && off) ? GOLD : king ? WHITE : off ? [0.42, 0.03, 0.024] : [0.6, 0.55, 0.45], chef || (king && off) ? 0.4 : 0.9); put(r, 6, king ? [0.045, 0.03, 0.026] : [0.13, 0.055, 0.022], 0.6); put(r, 7, chef ? [0.42, 0.095, 0.015] : any(HAIR, 3));
    put(r, 8, [0.012, 0.01, 0.01], 0.3); put(r, 9, GOLD, 0.35); put(r, 10, [0.46, 0.48, 0.5], 0.3); put(r, 11, [0.22, 0.095, 0.035], 0.7); put(r, 12, [0.1, 0.42, 0.03]); put(r, 13, [0.03, 0.2, 0.5]); put(r, 14, [0.7, 0.24, 0.03]); put(r, 15, [0.75, 0.75, 0.72]);
  }
  const t = new THREE.DataTexture(d, ZONES, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
// ------- Shader -------
const ENV = ['uNoi', 'uTime', 'uPano', 'uAmb', 'uFog', 'uUnder', 'uWater', 'uSunDir', 'uSunCol', 'uWet', 'uFlash', 'uStyle'] as const;
/** aJ : deux os, poids du premier, zone. iU et iL : deux images mêlées pour le buste et pour les jambes ; iU.w : tenue. */
const HEADV = 'in vec4 aJ;in vec4 iU,iL;uniform highp sampler2D uOs;uniform float uLeg;vec4 osRow(float b,int r){vec4 f=b<uLeg?iL:iU;int x=int(b+.5);return mix(texelFetch(uOs,ivec2(x,int(f.x+.5)*3+r),0),texelFetch(uOs,ivec2(x,int(f.y+.5)*3+r),0),f.z);}vec4 skinRow(int r){float w=aJ.z/255.;vec4 a=osRow(aJ.x,r);return w>.996?a:mix(osRow(aJ.y,r),a,w);}';
const NORMAL = 'vec4 k0=skinRow(0),k1=skinRow(1),k2=skinRow(2);vec3 objectNormal=normalize(vec3(dot(k0.xyz,normal),dot(k1.xyz,normal),dot(k2.xyz,normal)));', BEGIN = 'vec4 kp=vec4(position,1.);vec3 transformed=vec3(dot(k0,kp),dot(k1,kp),dot(k2,kp));';
function material(u: Record<string, { value: unknown }>) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, pick(...ENV));
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEADV}\nuniform highp sampler2D uTenue;flat out vec4 vC;flat out float vZ;out vec3 vWp,vB;`).replace('#include <beginnormal_vertex>', NORMAL).replace('#include <begin_vertex>', BEGIN + 'vC=texelFetch(uTenue,ivec2(int(aJ.w+.5),int(iU.w+.5)),0);vZ=aJ.w;vB=position;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nflat in vec4 vC;flat in float vZ;in vec3 vWp,vB;uniform float uTime,uWet,uFlash,uStyle;${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}`)
      .replace('#include <color_fragment>', `vec3 base=vC.rgb;float br=vn3(vB*vec3(9.,3.5,9.)+vZ*3.);base*=uStyle>.5?mix(vec3(.74,.68,.9),vec3(1.3,1.2,1.02),smoothstep(.2,.8,br*.6+vB.y*.16+.1)):vec3(.8+.4*br);base*=1.-.25*uWet;diffuseColor.rgb=base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(vC.a,vC.a*.5,uWet*.6);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vZ>8.5&&vZ<10.5?.65:0.;')
      // liseré de ciel sur les bords : la silhouette se détache du pont
      .replace('#include <emissivemap_fragment>', 'float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);totalEmissiveRadiance+=(uAmb*.5+uSunCol*.02)*(base+.04)*rim*uStyle+base*uFlash*1.5;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb=fogAt(gl_FragColor.rgb,vWp,cameraPosition);').replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '');
  }; m.customProgramCacheKey = () => 'marins'; return m;
}
function shade(u: Record<string, { value: unknown }>) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEADV}`).replace('#include <begin_vertex>', 'vec4 k0=skinRow(0),k1=skinRow(1),k2=skinRow(2);' + BEGIN); }; m.customProgramCacheKey = () => 'marins-ombre'; return m; }
// ------- Groupe -------
/** Un geste à un instant : deux images et leur mélange. */
export type Step = [number, number, number];
export interface Look { /** corps : 0 capitaine à jambe de bois, 1 et 2 gabiers */ who: 0 | 1 | 2; tenue: number; hat: boolean; parrot?: boolean; arm?: 'sabre' | 'pistolet' | 'mousquet' | null }
/** Le gabier d'un matelot de pont : mêmes règles pour les marins au poste et pour ceux qui se battent. */
export function look(side: number, role: 'chef' | 'officier' | 'matelot', n: number): Look { const chef = role === 'chef' && !side; return { who: chef ? 0 : n % 3 === 1 ? 1 : 2, tenue: outfit(side, role, n), hat: !!side || role !== 'matelot', parrot: chef }; }
interface Lot { mesh: THREE.InstancedMesh; u: THREE.InstancedBufferAttribute; l: THREE.InstancedBufferAttribute; n: number }
export class Troupe {
  private lots = new Map<string, Lot>(); private u: Record<string, { value: unknown }>; private mat: THREE.Material; private dep: THREE.Material; private tenues = wardrobe(); /** hommes dessinés */ count = 0; /** place de la caméra */ eye = new THREE.Vector3();
  /** `fine` : distance (m) sous laquelle un homme a sa maille fine. */
  constructor(private root: THREE.Object3D, private max: number, private fine: number, private shadows: boolean) { this.u = { uOs: { value: pack?.tex ?? null }, uTenue: { value: this.tenues }, uLeg: { value: (pack?.jambes ?? 0) - 0.5 } }; this.mat = material(this.u); this.dep = shade(this.u); if (pack) for (const k of ['corps0', 'corps1', 'corps2', 'tricorne', 'perroquet'] as Piece[]) for (const l of [0, 1]) this.lot(k + l); }
  private lot(k: string): Lot {
    let L = this.lots.get(k); if (L) return L; const g = pack!.geo.get(k)!.clone(), cap = /0[01]$|perroquet/.test(k) ? 12 : this.max, at = () => new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage), u = at(), l = at(); g.setAttribute('iU', u); g.setAttribute('iL', l);
    const mesh = new THREE.InstancedMesh(g, this.mat, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.customDepthMaterial = this.dep; mesh.frustumCulled = false; mesh.castShadow = this.shadows; mesh.receiveShadow = true; mesh.count = 0; mesh.layers.set(DETAIL); this.root.add(mesh); this.lots.set(k, (L = { mesh, u, l, n: 0 })); return L;
  }
  /** Image d'un geste. `t` : avancement, 1 = fin ; en boucle, il peut dépasser 1. */
  step(who: number, c: Clip, t = 0, loop = false): Step { if (!pack) return [0, 0, 0]; const [o, n] = pack.gestes[c], b = o + who * pack.images; if (n < 2) return [b, b, 0]; const x = loop ? (((t % 1) + 1) % 1) * n : Math.min(1, Math.max(0, t)) * (n - 1), i = Math.min(n - 1, Math.floor(x)); return [b + i, b + (loop ? (i + 1) % n : Math.min(n - 1, i + 1)), x - i]; }
  /** Entre deux poses. */
  blend(who: number, a: Clip, b: Clip, k: number): Step { return [this.step(who, a)[0], this.step(who, b)[0], k]; }
  begin() { for (const L of this.lots.values()) L.n = 0; this.count = 0; }
  add(M: THREE.Matrix4, L: Look, up: Step, low: Step, d: number) {
    if (!pack || this.count >= this.max) return; this.count++; const f = d < this.fine ? 0 : 1, put = (k: string) => { const q = this.lot(k), i = q.n; if (i >= q.mesh.instanceMatrix.count) return; q.n++; q.mesh.setMatrixAt(i, M); q.u.setXYZW(i, up[0], up[1], up[2], L.tenue); q.l.setXYZW(i, low[0], low[1], low[2], 0); };
    put(`corps${L.who}${f}`); if (L.hat) put('tricorne' + f); if (L.parrot) put('perroquet' + f); if (L.arm) put(L.arm + f);
  }
  end() { for (const L of this.lots.values()) { L.mesh.count = L.n; L.mesh.visible = L.n > 0; if (!L.n) continue; for (const [a, k] of [[L.mesh.instanceMatrix, 16], [L.u, 4], [L.l, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, L.n * k); a.needsUpdate = true; } } }
  meshes() { return [...this.lots.values()].map(l => l.mesh); }
  /** Suit la scène quand le moteur d'image est reconstruit. */ move(root: THREE.Object3D) { this.root = root; }
  dispose() { for (const { mesh } of this.lots.values()) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose(); } this.lots.clear(); this.mat.dispose(); this.dep.dispose(); this.tenues.dispose(); }
}
