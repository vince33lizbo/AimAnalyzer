// Mode pirate, image du Kraken : tentacules (un seul ordre de dessin, courbés sur la carte graphique), tête, écume, sons et jauge à l'écran.
import './kraken.css';
import * as THREE from 'three';
import type { GameAudio } from '../audio/audio';
import { K } from '../render/fx';
import { GLSL_FOG, GLSL_NOISE_T, GLSL_PANO, U, pick } from '../render/glsl';
import type { WorldView } from '../render/worldview';
import { TAU, clamp } from '../sim/core';
import { h, txt } from '../ui/dom';
import { type KEvent, type Kraken, NP } from './kraken';
import { ENV, HAZE, SETHAZE, TAIL, finish } from './wood';
const ROWS = 24, rnd = Math.random, V = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const sea = { get value() { return U.uDisp.value[0]; } };
/** Courbe lue dans une texture : une ligne par tentacule, un point (x, y, z, rayon) par colonne. */
const CURVE = `in vec4 iA;in vec3 iN;uniform highp sampler2D uPts;
vec4 pt(int i){return texelFetch(uPts,ivec2(clamp(i,0,${NP - 1}),int(iA.x)),0);}
vec4 curve(float u){float s=clamp(u,0.,1.)*${NP - 1}.,k=min(floor(s),${NP - 2}.),t=s-k;int i=int(k);vec4 a=pt(i-1),b=pt(i),c=pt(i+1),d=pt(i+2);return b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(3.*(b-c)+d-a)));}
void bend(out vec3 P,out vec3 N){float u=position.x;vec4 c=curve(u);vec3 T=normalize(curve(u+.012).xyz-curve(u-.012).xyz+1e-5),B=normalize(cross(T,iN)+1e-5),S=cross(B,T);N=B*position.y+S*position.z;
 /* dessous aplati, là où sont les ventouses */ float in_=max(-position.y,0.);float r=c.w*(1.-.18*in_)*(1.+.035*sin(u*90.))*(u<.004||u>.996?0.:1.);P=c.xyz+N*r;if(u<.004)N=-T;if(u>.996)N=T;}`;
/** Peau : prune dessus, chair pâle dessous, taches et coups de pinceau. Attend `L` (repère de la peau), `pale` 0 à 1, `gHurt`. */
const SKIN = `float n1=fbm3(L*.55),n2=vn3(L*2.7+4.);vec3 base=mix(vec3(.075,.012,.034),vec3(.2,.034,.05),n1);base=mix(base,vec3(.022,.007,.026),smoothstep(.56,.72,n2)*(1.-pale));base=mix(base,vec3(.34,.17,.15)*(.7+.5*n1),pale);
 if(uStyle>.5){float br=vn2(vec2(L.x*1.6+L.z,L.y*.8+n1*2.));base*=mix(vec3(.72,.66,.95),vec3(1.35,1.15,1.),smoothstep(.25,.75,br*.6+n1*.5))*1.25;}`;
function skin(kind: 'bras' | 'tête', u: Record<string, { value: unknown }>) {
  const arm = kind === 'bras', m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: arm ? THREE.FrontSide : THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, pick(...ENV), { uD0: sea });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nout vec3 vL,vWp;out vec4 vI;${arm ? CURVE : 'in vec3 aE;uniform float uTime,uHurt;'}${HAZE}`)
      .replace('#include <beginnormal_vertex>', arm ? 'vec3 bp,bn;bend(bp,bn);vec3 objectNormal=bn;' : 'vec3 objectNormal=normal;')
      .replace('#include <begin_vertex>', arm ? 'vec3 transformed=bp;vL=vec3(position.x*30.,position.y,position.z);vI=iA;' : 'float bre=aE.z>.5?0.:sin(uTime*1.7)*.18+uHurt*.35*sin(uTime*31.);vec3 transformed=position+normal*bre*smoothstep(-6.,8.,position.y);vL=position;vI=vec4(aE.xy,uHurt,aE.z);')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;${SETHAZE}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nin vec3 vL,vWp;in vec4 vI,vVe;uniform float uTime,uClip,uWet,uFlash,uStyle,uLamp;uniform sampler2D uD0;${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}\nfloat gUnd,gR,gEye;`)
      .replace('#include <color_fragment>', `if(uClip>.5&&vWp.y<-.4)discard;gR=.42;gEye=0.;${arm ? `vec3 L=vec3(vL.x+vI.y*7.,vL.y*1.6,vL.z*1.6);float dn=normalize(vL.yz+1e-5).x,pale=smoothstep(.15,.75,-dn);${SKIN}
 /* deux rangs de ventouses, plus serrées vers la pointe */ {float w=vL.x/30.;float q=w*(17.+15.*w);vec2 c=vec2((fract(q)-.5)*1.5,(abs(vL.z)-.36)*2.6);float d=length(c);if(dn<-.2){float ring=smoothstep(.62,.5,d)*smoothstep(.2,.32,d);base=mix(base,vec3(.8,.52,.42),ring*.85);base*=1.-.75*smoothstep(.3,.15,d);}}
 if(vL.x<.35)base=mix(vec3(.5,.1,.09),vec3(.75,.35,.3),n2)*vI.w+base*(1.-vI.w);` : `vec3 L=vL*.6;float pale=.35*smoothstep(4.,-6.,vL.y);${SKIN}
 if(vI.w>.5){/* œil : doré, pupille en fente couchée */ vec2 e=vI.xy;float q=length(e*vec2(1.,1.15));base=mix(vec3(.95,.62,.1),vec3(.6,.13,.02),smoothstep(.15,.85,q));base*=.75+.5*vn2(vec2(atan(e.y,e.x)*7.,q*2.));gR=.12;gEye=1.;float pu=abs(e.y)-.2*(1.-e.x*e.x*2.4);if(pu<0.)base=vec3(.006),gEye=0.;base*=smoothstep(1.,.8,q)*.9+.1;}
 else{float w=vn2(vec2(atan(vL.x,vL.z)*9.,vL.y*.22)),v=vn3(vL*.9+9.);base*=.6+.7*w;base=mix(base,vec3(.36,.11,.1),smoothstep(.66,.8,v)*.55);}`}
 base+=vec3(.5,.06,.04)*vI.z*.6;float sy=textureLod(uD0,vWp.xz/1024.,0.).y;gUnd=sy-vWp.y;gR=mix(gR,.2,max(smoothstep(4.,.2,vWp.y-sy),uWet));base*=1.-.25*smoothstep(2.,.1,vWp.y-sy);diffuseColor.rgb=base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(uFlash*1.5+gEye*(.12+uLamp*3.));')
      .replace('#include <opaque_fragment>', `outgoingLight=totalDiffuse+totalSpecular+totalEmissiveRadiance;\n#include <opaque_fragment>\n${TAIL}`); finish(s);
  }; m.customProgramCacheKey = () => 'kraken-' + kind; return m;
}
function shade(u: Record<string, { value: unknown }>) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${CURVE}`).replace('#include <begin_vertex>', 'vec3 bp,bn;bend(bp,bn);vec3 transformed=bp;'); }; m.customProgramCacheKey = () => 'kraken-ombre'; return m; }
/** Tube droit de 0 à 1 ; la courbe est faite sur la carte graphique. */
function tube(rings: number, sides: number) {
  const g = new THREE.InstancedBufferGeometry(), p: number[] = [], ix: number[] = []; for (let i = 0; i <= rings; i++) { const u = i <= 1 ? i * 0.008 : i >= rings - 1 ? 1 - (rings - i) * 0.006 : (i - 1) / (rings - 2); for (let j = 0; j <= sides; j++) { const a = (j / sides) * TAU; p.push(u, Math.cos(a), Math.sin(a)); } }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, b = a + sides + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
/** Tête : manteau bosselé rejeté en arrière, arcades froncées, deux yeux enfoncés. Le regard est vers -z. `aE` : place dans l'œil (x, y), et 1 si c'est un œil. */
function headGeo(seg: number) {
  const p: number[] = [], k: number[] = [], ix: number[] = [], EY = 8, eye = (q: number) => new THREE.Vector3(q * 5.4, EY, -6.9), rows = Math.round(seg * 0.75), E2 = [eye(-1), eye(1)];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
    const a = ((i % seg) / seg) * TAU, e = (j / rows) * Math.PI, y = Math.cos(e), r = Math.sin(e), q = new THREE.Vector3(Math.sin(a) * r * 9, y * 18, -Math.cos(a) * r * 9), n = q.clone().setY(q.y * 0.25).normalize(), front = Math.max(0, Math.cos(a)); /* large en haut, serré aux yeux, manteau penché vers l'arrière */
    const w = 0.84 + 0.3 * Math.sin(clamp((q.y + 3) / 21, 0, 1) * Math.PI) ** 1.3; q.x *= w; q.z = q.z * w + Math.max(0, q.y - 7) ** 1.4 * 0.24; /* côtes et verrues */ q.addScaledVector(n, 0.42 * Math.sin(a * 9 + y * 3) * r + 0.45 * Math.sin(a * 5 + 1 + y * 9) * Math.sin(y * 14) * r);
    E2.forEach((E, s) => { const x = (q.x - E.x) * (s ? 1 : -1), h = q.y - E.y; if (front < 0.1) return; /* arcade : plus basse vers le milieu du front, elle lui donne l'air furieux */ const brow = h - 1.7 - x * 0.42; q.addScaledVector(n, 3 * Math.exp(-((brow / 1.15) ** 2) - (x / 3.4) ** 2) - 1.1 * Math.exp(-(h * h + x * x) / 4.5) + 1.1 * Math.exp(-(((h + 2.6) / 1) ** 2) - (x / 2.8) ** 2)); }); p.push(q.x, q.y, q.z); k.push(0, 0, 0);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  for (const E of E2) { const d = E.clone().setY(1).normalize(), side = new THREE.Vector3().crossVectors(up, d).normalize(), top = new THREE.Vector3().crossVectors(d, side), c = E.clone().addScaledVector(d, -0.25), o = p.length / 3, n = 14, m = 7, R = 1.75; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, e = (j / m) * 1.6, x = Math.cos(a) * Math.sin(e), y = Math.sin(a) * Math.sin(e); V.copy(c).addScaledVector(side, x * R).addScaledVector(top, y * R).addScaledVector(d, Math.cos(e) * R); p.push(V.x, V.y, V.z); k.push(x, y, 1); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = o + j * (n + 1) + i, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(k, 3)); g.setIndex(ix); g.computeVertexNormals(); /* couture du tour : mêmes normales des deux côtés */ const N = g.attributes.normal; for (let j = 0; j <= rows; j++) { const a = j * (seg + 1), b = a + seg; V.fromBufferAttribute(N, a).add(new THREE.Vector3().fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, V.x, V.y, V.z); N.setXYZ(b, V.x, V.y, V.z); } return g;
}
export class KrakenView {
  private data = new Float32Array(ROWS * NP * 4); private tex = new THREE.DataTexture(this.data, NP, ROWS, THREE.RGBAFormat, THREE.FloatType); private arms: THREE.Mesh; private head: THREE.Mesh; private A = new THREE.InstancedBufferAttribute(new Float32Array(ROWS * 4), 4); private N = new THREE.InstancedBufferAttribute(new Float32Array(ROWS * 3), 3); private hurt = { value: 0 }; private foam = 0; private roar = 6; private bar: HTMLElement; private fill: HTMLElement; private info: HTMLElement; private tick = 0; /** encre sur la longue-vue du joueur */ private ink = h('div.encre'); private wet = 0;
  constructor(private v: WorldView, private k: Kraken, private audio: GameAudio, private wash: (x: number, z: number) => number, private light: boolean) {
    const u = { uPts: { value: this.tex } }, g = tube(light ? 34 : 56, light ? 9 : 14); g.setAttribute('iA', this.A.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iN', this.N.setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; this.arms = new THREE.Mesh(g, skin('bras', u)); this.arms.customDepthMaterial = shade(u); this.head = new THREE.Mesh(headGeo(light ? 40 : 72), skin('tête', { uHurt: this.hurt })); this.head.scale.setScalar(k.M.size);
    for (const m of [this.arms, this.head]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; v.root.add(m); }
    this.bar = h('div.kjauge', { hidden: true }, h('b', {}, k.level > 2 ? 'Kraken monstrueux' : k.level > 1 ? 'Kraken enragé' : 'Le Kraken'), h('i', {}, (this.fill = h('u'))), (this.info = h('span'))); document.getElementById('pir')?.prepend(this.ink); document.getElementById('pir')?.append(this.bar);
  }
  move(v: WorldView) { this.v = v; }
  update(dt: number, cam: THREE.Vector3) {
    const k = this.k; for (const e of k.fx) this.event(e); k.fx.length = 0; let n = 0; const A = this.A.array as Float32Array, N = this.N.array as Float32Array;
    const put = (pts: Float32Array, r: (i: number) => number, seed: number, hurt: number, cut: number, yaw: number) => { if (n >= ROWS) return; for (let i = 0; i < NP; i++) { const o = (n * NP + i) * 4; this.data[o] = pts[i * 3]; this.data[o + 1] = pts[i * 3 + 1]; this.data[o + 2] = pts[i * 3 + 2]; this.data[o + 3] = r(i); } A[n * 4] = n; A[n * 4 + 1] = seed; A[n * 4 + 2] = hurt; A[n * 4 + 3] = cut; /* perpendiculaire au plan où il se courbe */ N[n * 3] = Math.cos(yaw); N[n * 3 + 1] = 0; N[n * 3 + 2] = Math.sin(yaw); n++; };
    for (const a of k.arms) if (a.h > 0.02) put(a.pts, i => k.radius(i), a.seed, a.hurt, 0, a.yaw); for (const p of k.pieces) put(p.pts, i => k.radius(p.r0 + (i / (NP - 1)) * (NP - 1 - p.r0)), p.seed, 0, 1, p.yaw);
    (this.arms.geometry as THREE.InstancedBufferGeometry).instanceCount = n; this.arms.visible = n > 0; if (n) this.tex.needsUpdate = this.A.needsUpdate = this.N.needsUpdate = true;
    const on = k.up > 0.02, H = this.head; H.visible = on; this.hurt.value = k.hurt; if (on) { const t = k.time; H.position.set(k.x, k.y + this.wash(k.x, k.z) * 0.5 + Math.sin(t * 0.9) * 0.5, k.z); H.rotation.set(-0.06 + Math.sin(t * 0.6) * 0.05, -k.yaw, Math.sin(t * 0.75) * 0.06, 'YXZ'); }
    if (dt) this.swirl(dt, cam); { const s = k.me, t = (s && k.inked.get(s)) || 0, o = Math.min(1, t / 2.5); if (o !== this.wet) { this.wet = o; this.ink.style.opacity = o.toFixed(2); this.ink.classList.toggle('on', o > 0); } } if ((this.tick -= dt || 0.016) <= 0) { this.tick = 0.12; const live = k.mode === 'là' || (k.mode === 'mort' && k.up > 0.5), me = this.mine(); this.bar.hidden = !live || !me.n; /* sa vie se lit déjà dans le but */ if (live) { this.fill.style.width = `${Math.ceil(k.force01 * 100)}%`; txt(this.info, k.mode === 'mort' ? 'Mort !' : me.n ? `${me.n} tentacule${me.n > 1 ? 's' : ''} sur vous` : ''); this.bar.classList.toggle('pris', me.n > 0); this.bar.style.setProperty('--d', String(me.d)); } }
  }
  private mine() { const s = this.k.me; return { n: s ? this.k.held(s) : 0, d: s ? (this.k.doom.get(s) ?? 0) : 0 }; }
  /** Écume et remous : autour de la tête, au pied des tentacules, et avant qu'il n'arrive. */
  private swirl(dt: number, cam: THREE.Vector3) {
    const k = this.k, fx = this.v.fx, P = fx.parts; if (k.mode === 'fini' || k.mode === 'guette') return; const D = Math.hypot(cam.x - k.x, cam.z - k.z); if (D > 900) return; if (k.mode === 'là' && (this.roar -= dt) < 0) { this.roar = 11 + rnd() * 12; this.audio.roar(V.set(k.x, 12, k.z), 0.8); }
    this.foam += dt * (this.light ? 9 : 22); const rise = k.mode === 'monte'; while (this.foam > 1) { this.foam--; const L = k.arms.filter(a => a.h > 0.1 && a.state !== 'caché'), a = !rise && rnd() < 0.6 && L.length ? L[Math.floor(rnd() * L.length)] : null, r = a ? 2.2 : k.R * (rise ? rnd() * 1.4 : 0.9 + rnd() * 0.3), b = rnd() * TAU, x = (a?.x ?? k.x) + Math.sin(b) * r, z = (a?.z ?? k.z) + Math.cos(b) * r, y = this.wash(x, z); P.add({ x, y: y + 0.1, z, vx: Math.sin(b) * 1.5, vy: 1.6 + rnd() * (rise ? 5 : 2.4), vz: Math.cos(b) * 1.5, s0: 0.5, s1: rise ? 4 : 2.4, life: 0.9 + rnd() * 0.6, kind: K.Spray, c: [0.84, 0.9, 0.92], a: 0.6, g: 7, wind: 0.2 }); if (rnd() < (this.light ? 0.16 : 0.1)) fx.discs.push({ x, z, r0: a ? 1.5 : 4, r1: a ? 6 : 15, t: 0, life: 5, st: 0.55, amp: 0.2 }); }
  }
  private event(e: KEvent) {
    const fx = this.v.fx, P = fx.parts, A = this.audio, p = e.p, far = p.distanceTo(fx.cam) > 420; const ink = (n: number, sp: number, s: number, c: [number, number, number]) => { for (let i = 0; i < fx.n(far ? n * 0.4 : n); i++) P.add({ x: p.x, y: p.y, z: p.z, vx: (rnd() - 0.5) * sp, vy: rnd() * sp * 0.8, vz: (rnd() - 0.5) * sp, s0: 0.4 * s, s1: 2 * s, life: 1 + rnd(), kind: K.Smoke, c, a: 0.75, g: 6, drag: 1.2, wind: 0.2 }); };
    switch (e.t) {
      case 'bouillon': A.roar(p, 0.45); fx.jolt(p, 0.5); break;
      case 'surgit': fx.waterburst(p.x, p.z, 0.75 * e.k); fx.jolt(p, 1.2); A.boom(p, 2); A.roar(p, 1.3); this.roar = 9; break;
      case 'plonge': fx.waterburst(p.x, p.z, 0.45 * e.k); A.roar(p, 0.6); break;
      case 'jaillit': fx.splash(p.x, p.z, 150); A.events([{ t: 'splash', pos: p, cal: 160 } as never], this.v.w); break;
      case 'touche': ink(4, 7, 0.9 * e.k, [0.3, 0.04, 0.05]); A.squelch(p, 0.7); break;
      case 'tranche': ink(16, 11, 1.3, [0.34, 0.03, 0.05]); A.squelch(p, 1.5); A.roar(p, 0.75); break;
      case 'frappe': fx.jolt(p, 0.9); A.wood(p, 2.6); A.boom(p, 0.8); fx.splash(p.x + 6, p.z, 120); break;
      case 'serre': A.wood(p, 1.7 * e.k + 0.6); A.squelch(p, 0.6); fx.jolt(p, 0.25); break;
      case 'avale': fx.waterburst(p.x, p.z, clamp(0.4 * e.k, 0.3, 0.7)); A.wood(p, 3); A.roar(p, 1); break;
      case 'rage': A.roar(p, 1.7); fx.jolt(p, 1.1); fx.waterburst(p.x, p.z, 0.4 * e.k); break;
      case 'encre': { /* jet en cloche, puis nappe noire */ const q = e.to!, n = fx.n(this.light ? 26 : 54); A.squelch(p, 1.6); A.roar(p, 0.5); for (let i = 0; i < n; i++) { const u = 0.82 + rnd() * 0.3, T = e.k; P.add({ x: p.x, y: p.y, z: p.z, vx: ((q.x - p.x) / T) * u + (rnd() - 0.5) * 7, vy: ((q.y - p.y) / T + 4.9 * T) * u + (rnd() - 0.5) * 4, vz: ((q.z - p.z) / T) * u + (rnd() - 0.5) * 7, s0: 1.2, s1: 7 + rnd() * 6, life: T + 0.6 + rnd() * 1.6, kind: K.Smoke, c: [0.03, 0.02, 0.05], a: 0.85, g: 9.8 }); } break; }
      case 'mort': ink(34, 18, 2.4, [0.05, 0.02, 0.06]); fx.waterburst(p.x, p.z, 0.6 * e.k); A.roar(p, 1.6); fx.jolt(p, 1); break;
    }
  }
  meshes() { return [this.arms, this.head]; }
  dispose() { this.bar.remove(); this.ink.remove(); for (const m of [this.arms, this.head]) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.arms.customDepthMaterial?.dispose(); this.tex.dispose(); }
}
