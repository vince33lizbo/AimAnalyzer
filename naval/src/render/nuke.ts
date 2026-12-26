// Explosion nucléaire : missile, boule de feu, champignon, souffle de vapeur, raz de marée.
// Le nuage est un seul maillage déformé (une couche de pixels), pas des centaines de volutes transparentes : il reste léger sur un téléphone.
import * as THREE from 'three';
import type { Engine } from './engine';
import { type FX, K } from './fx';
import { GLSL_FOG, GLSL_NOISE_T, GLSL_PANO, U, pick } from './glsl';
import { Geo, MAT, colr } from './geo';
import { steelMaterial, steelUniforms } from './steel';
import { NUKE, type NukeShot } from '../sim/nuke';
import type { World } from '../sim/world';
import { TAU, clamp, sat, smooth } from '../sim/core';
/** Durée de vie du nuage (s). */
export const CLOUD = 95;
const FW = new THREE.Vector3(0, 0, -1), V = new THREE.Vector3(), rnd = Math.random;
/** Hauteur du centre du chapeau et rayon, t secondes après l'explosion. */
export const capAt = (t: number) => ({ h: 200 + 2150 * (1 - Math.exp(-t / 9)) + t * 4, r: 140 + 330 * (1 - Math.exp(-t * 2.2)) + 820 * (1 - Math.exp(-t / 11)) });
/** Grilles (angle, abscisse du profil, partie) : 1 pied, 0 chapeau, 3 collier de vapeur. */
function cloudGeo(k: number) {
  const p: number[] = [], ix: number[] = []; for (const [part, nu, nv] of [[1, 52, 40], [0, 104, 58], [3, 72, 10]]) { const a = Math.round(nu * k), b = Math.max(6, Math.round(nv * k)), o = p.length / 3; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) p.push((i / a) * TAU, j / b, part); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const q = o + j * (a + 1) + i; ix.push(q, q + 1, q + a + 1, q + 1, q + a + 2, q + a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
const VERT = /* glsl */`uniform float uB,uR,uH;uniform vec3 uG;uniform vec2 uDrift;out vec3 vW,vN,vQ;out float vH,vK,vV;
${GLSL_NOISE_T}
float ab(float x){x=x*2.-1.;return sqrt(x*x+.012);}float puff(vec3 q){return ab(vn3(q))*.68+ab(vn3(q*2.2+5.))*.32;}
vec3 shape(float th,float v,float k,out vec3 q,out float n,out vec3 d){float c=cos(th),s=sin(th);
 if(k<.5){float f=v*3.14159265,sf=sin(f),cf=cos(f),fl=smoothstep(.8,7.,uB);d=normalize(vec3(c*sf,cf*.8+.001,s*sf));q=vec3(c*sf,f*.75-uB*.055-uB*.25*exp(-uB*.2),s*sf)*3.1;n=puff(q);
  float y=f<1.5707963?uR*cf*mix(1.,.66,fl):mix(uR*cf,-uR*.40*sin(2.*(f-1.5707963)),fl);return vec3(c*sf*uR,uH+y,s*sf*uR)+d*(n-.3)*uR*mix(.16,.40,fl);}
 if(k<1.5){d=vec3(c,.0,s);q=vec3(c*1.5,v*5.-uB*.16,s*1.5)*1.25;n=puff(q);float r=uR*(.15+.34*pow(1.-v,4.)+.16*pow(v,5.))*(.72+n*.95);return vec3(c*r,v*uH,s*r);}
 float a=v*6.2831853,rr=uR*1.22,h=uR*.085;d=normalize(vec3(c*cos(a),sin(a),s*cos(a)));q=vec3(c*4.,a*.5+uB*.1,s*4.);n=vn3(q);h*=.55+n*.9;return vec3(c*(rr+h*1.8*cos(a)),uH*.70+h*.6*sin(a),s*(rr+h*1.8*cos(a)));}
void main(){vec3 q,d,q2,d2;float n,n2;vec3 p=shape(position.x,position.y,position.z,q,n,d);float e=.025,ev=position.y>.97?-e:e;vec3 a=shape(position.x+e,position.y,position.z,q2,n2,d2)-p,b=(shape(position.x,position.y+ev,position.z,q2,n2,d2)-p)*sign(ev);
 vec3 N=cross(b,a);float l=length(N);N=l>1e-3?N/l:d;if(dot(N,d)<0.)N=-N;float f=smoothstep(0.,.12,min(position.y,1.-position.y));if(position.z<.5)N=normalize(mix(d,N,f));
 p.xz+=uDrift*(p.y/1500.);vW=p+uG;vN=N;vQ=q;vH=n;vK=position.z;vV=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`;
const FRAG = /* glsl */`precision highp float;in vec3 vW,vN,vQ;in float vH,vK,vV;layout(location=0) out vec4 o;uniform float uB,uR,uH,uX;
${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}
vec3 bb(float t){return vec3(1.,.36*t+.02,.09*t*t)*t*t*9.;}
void main(){vec3 E=cameraPosition-vW;float D=length(E);vec3 V=E/D;float fp=length(fwidth(vQ)),w1=smoothstep(.10,.03,fp),w2=smoothstep(.04,.012,fp),f1=mix(.5,vn3(vQ*5.+vH*2.),w1),f2=mix(.5,vn3(vQ*13.),w2),fine=f1*.65+f2*.35;
 // relief fin : la dérivée du bruit à l'écran incline la normale
 vec3 N=normalize(vN);if(!gl_FrontFacing&&dot(N,V)<0.)N=-N;vec3 px=dFdx(vW),py=dFdy(vW),r1=cross(py,N),r2=cross(N,px);float det=dot(px,r1),hh=(abs(f1*2.-1.)*.75+f2*.25)*uR*.05*(vK>1.5?.4:1.);vec3 gr=sign(det)*(dFdx(hh)*r1+dFdy(hh)*r2);N=normalize(abs(det)*N-gr*w1);
 float h=clamp(vH*1.25+(fine-.5)*.5,0.,1.);float occ=mix(.34,1.,smoothstep(.02,.55,h));bool wet=vK>1.5;
 vec3 base=wet?vec3(.84,.88,.9):mix(vec3(.34,.25,.20),vec3(.74,.64,.55),smoothstep(.05,.7,h));if(vK<.5)base=mix(base,vec3(.80,.74,.68),smoothstep(.45,.0,vV)*.6);
 float wr=clamp((dot(N,uSunDir)+.35)/1.35,0.,1.);vec3 c=base*(uSunCol*wr*wr*.34+uAmb*(.55+.42*N.y))*occ;
 // braise : partout au début, puis au creux des volutes, sous le chapeau et le long du pied
 float cool=exp(-uB/10.),under=vK<.5?smoothstep(.45,.75,vV):0.;float ht=wet?0.:cool*(vK<.5?1.15+.35*under:1.2-.35*vV);float glow=ht*(1.45-h*1.25*smoothstep(.6,5.,uB))+1.5*exp(-uB*1.6)*(wet?0.:1.);glow=max(glow,0.);
 c=mix(c,c*.35,clamp(glow,0.,1.))+bb(min(glow,2.1))*uX;c+=vec3(1.,.42,.12)*under*cool*3.*uX;
 float a=smoothstep(.02,wet?1.:.5,abs(dot(normalize(vN),V))+(fine-.5)*(wet?.5:.3));float th=smoothstep(${(CLOUD * 0.5).toFixed(1)},${CLOUD.toFixed(1)},uB)*1.25;a*=smoothstep(th-.25,th+.02,h*.7+fine*.3);
 if(vK>2.5)a*=.42*smoothstep(3.,6.,uB)*smoothstep(24.,12.,uB)*(.35+vH);if(vK>.5&&vK<1.5)a*=smoothstep(.15,.7,uB);
 if(a<.03)discard;o=vec4(fogAt(c,vW,cameraPosition)*a,a);}`;
/** Bombe : corps trapu, bande jaune, empennage. Le nez regarde vers -z. */
function bombGeo() { const b = new Geo(), m = colr(0.2, 0.22, 0.2, 0.5, 0), y = colr(0.7, 0.5, 0.03, 0.5, 0); b.sphere(0, 0, 2.2, 0.75, m, 16); b.tube([0, 0, -2.2], [0, 0, 1], 0.75, 0.75, 18, m); b.tube([0, 0, -1.4], [0, 0, -1], 0.77, 0.77, 18, y); b.tube([0, 0, 1], [0, 0, 3], 0.75, 0.32, 18, m); for (let i = 0; i < 4; i++) { const a = (i + 0.5) * 1.5708, c = Math.cos(a), s = Math.sin(a); b.obox([c * 0.75, s * 0.75, 2.6], [c * 0.55, s * 0.55, 0], [-s * 0.05, c * 0.05, 0], [0, 0, 0.6], MAT.paintD); } return b.all(); }
export class NukeView {
  private g = new THREE.Group(); private cloud: THREE.Mesh; private dome: THREE.Mesh; private mis: THREE.Mesh; private light: THREE.PointLight | null = null; private seen = 0; private born = 0; private d = 0; private pos = new THREE.Vector3(); private u; private ud = { uA: { value: 0 } }; /** âge du nuage affiché, -1 si aucun */ t = -1;
  constructor(private e: Engine, private fx: FX, private w: World) {
    this.u = { ...pick('uNoi', 'uSunDir', 'uSunCol', 'uAmb', 'uPano', 'uFog', 'uUnder', 'uWater'), uB: { value: 0 }, uR: { value: 1 }, uH: { value: 1 }, /** atténuation de nuit, quand l'exposition est poussée */ uX: { value: 1 }, uG: { value: new THREE.Vector3() }, uDrift: { value: new THREE.Vector2() } }; const blend = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    this.cloud = new THREE.Mesh(cloudGeo(clamp(e.q.lod, 0.7, 1.3)), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...blend, side: THREE.DoubleSide, uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG })); this.cloud.renderOrder = 18;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 14, 0, TAU, 0, Math.PI / 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...blend, depthWrite: false, side: THREE.DoubleSide, uniforms: this.ud, vertexShader: `out vec3 vN,vW;void main(){vec4 p=modelMatrix*vec4(position,1.);vW=p.xyz;vN=normalize(position);gl_Position=projectionMatrix*viewMatrix*p;}`, fragmentShader: `precision highp float;in vec3 vN,vW;layout(location=0) out vec4 o;uniform float uA;void main(){float f=1.-abs(dot(normalize(vN),normalize(cameraPosition-vW)));o=vec4(vec3(7.,7.2,7.5)*uA*(pow(f,5.)*.55+.018),pow(f,5.)*uA*.2);}` })); this.dome.renderOrder = 21;
    this.mis = new THREE.Mesh(bombGeo(), steelMaterial(steelUniforms(), {}, true)); this.mis.scale.setScalar(2.2); for (const m of [this.cloud, this.dome, this.mis]) { m.frustumCulled = false; m.visible = false; this.g.add(m); } e.scene.add(this.g);
  }
  update(dt: number, cam: THREE.Vector3) {
    const s = this.w.nukes.shot, p = this.w.ocean.pulse, fx = this.fx; U.uNuke.value.set(p?.x ?? 0, p?.z ?? 0, p?.r ?? 0, p?.a ?? 0); this.mis.visible = !!s && s.b < 0; if (s && s.b < 0) this.flight(s, dt, cam);
    if (s && s.b >= 0 && this.seen !== s.id) { this.seen = s.id; this.born = this.w.time - s.b; this.pos.set(s.g.x, 0, s.g.z); this.t = s.b; if (s.b < 1) this.ignite(s); }
    if (this.seen) this.t = this.w.time - this.born; if (!this.seen || this.t > CLOUD) { this.seen = 0; this.t = -1; this.cloud.visible = this.dome.visible = false; U.uNukeL.value.w = 0; this.dark(); return; }
    const t = this.t, c = capAt(t), u = this.u, X = (u.uX.value = this.dim()), wd = U.uWindV.value; u.uB.value = t; u.uR.value = c.r; u.uH.value = c.h; u.uG.value.copy(this.pos); u.uDrift.value.set(wd.x, wd.y).multiplyScalar(t * 0.9); this.cloud.visible = true;
    const R = 200 + t * NUKE.shock, k = 1 - smooth(0.6, 5, t); this.dome.visible = k > 0.01; this.dome.position.copy(this.pos); this.dome.scale.setScalar(R); this.ud.uA.value = X * k * smooth(0, 0.25, t);
    const L = X * 2.2 * Math.exp(-t * 0.9) + X * 0.7 * Math.exp(-t / 7); U.uNukeL.value.set(this.pos.x, c.h * 0.8, this.pos.z, L > 0.01 ? L * 9 : 0); const f = Math.exp(-t * 1.3) * 1.6 + 0.16 * Math.exp(-t / 5); if (f > U.uFlash.value) { U.uFlash.value = f; U.uFlashDir.value.set(this.pos.x - cam.x, 900, this.pos.z - cam.z).normalize(); }
    // lumière de la boule de feu sur les navires proches : une des trois lampes existantes, sans nouveau calcul d'ombrage
    const I = Math.exp(-t / 3.2); if (I > 0.01) { const l = (this.light ??= fx.lights[2]); V.set(this.pos.x - cam.x, 700, this.pos.z - cam.z).normalize(); l.position.copy(cam).addScaledVector(V, 3000); l.distance = 0; l.color.setHex(0xffa860); l.intensity = 9e6 * 14 * I * X; } else this.dark();
  }
  /** L'exposition monte beaucoup la nuit : sans correction, tout l'écran resterait blanc. */
  private dim() { return clamp(Math.pow(0.3 / Math.max(0.01, this.e.post.exposure), 0.85), 0.03, 1); }
  private dark() { if (this.light) { this.light.distance = 600; this.light.intensity = 0; this.light = null; } }
  private ignite(s: NukeShot) {
    const P = this.fx.parts, x = s.g.x, z = s.g.z; for (const [r, l, c] of [[900, 0.5, [60, 52, 42]], [1500, 1.6, [22, 13, 6]], [700, 5, [16, 7, 2.4]]] as [number, number, [number, number, number]][]) P.add({ x, y: 220, z, vy: 40, s0: r, s1: r * 0.8, life: l, kind: K.Glow, c, a: 0.5 * this.dim(), wind: 0, drag: 0 });
    // jupe d'embruns qui s'étale au pied du nuage
    for (let i = 0; i < this.fx.n(44); i++) { const a = rnd() * TAU, q = 160 + rnd() * 160, v = 40 + rnd() * 75; P.add({ x: x + Math.cos(a) * q, y: 12 + rnd() * 30, z: z + Math.sin(a) * q, vx: Math.cos(a) * v, vy: 5 + rnd() * 7, vz: Math.sin(a) * v, s0: 70, s1: 170 + rnd() * 130, life: 9 + rnd() * 9, kind: K.Smoke, c: [0.8, 0.84, 0.87], a: 0.7, heat: i % 3 ? 0 : 0.7, drag: 0.16, wind: 0.4, delay: 0.2 + rnd() * 1.4 }); }
    for (let i = 0; i < this.fx.n(14); i++) { const a = rnd() * TAU, q = 140 + rnd() * 330; P.add({ x: x + Math.cos(a) * q, y: -5, z: z + Math.sin(a) * q, s0: 60, s1: 190 + rnd() * 150, life: 6 + rnd() * 4, kind: K.Column, c: [0.86, 0.9, 0.93], a: 0.85, wind: 0.1 }); }
  }
  /** Bombe en chute : grossie avec la distance pour rester visible, traînée blanche légère et feu de position. */
  private flight(s: NukeShot, dt: number, cam: THREE.Vector3) {
    const D = s.pos.distanceTo(cam), d = V.copy(s.vel).normalize(); this.mis.position.copy(s.pos); this.mis.quaternion.setFromUnitVectors(FW, d); this.mis.scale.setScalar(1.6 + D * 0.0012); this.d += s.vel.length() * dt; const step = 16 + D * 0.007;
    if (this.d > step) { this.d = 0; this.fx.parts.add({ x: s.pos.x, y: s.pos.y + 3, z: s.pos.z, s0: 1.5, s1: 6 + D * 0.0012, life: 7, kind: K.Smoke, c: [0.9, 0.9, 0.9], a: 0.45, drag: 1.4, wind: 0.7 }); } if (s.t % 0.7 < 0.2) this.fx.parts.add({ x: s.pos.x, y: s.pos.y, z: s.pos.z, s0: 2 + D * 0.003, s1: 2 + D * 0.003, life: dt * 1.4 + 0.001, kind: K.Glow, c: [30, 3, 1.5], a: 1, wind: 0 });
  }
  dispose() { this.dark(); U.uNuke.value.set(0, 0, 0, 0); U.uNukeL.value.set(0, 0, 0, 0); for (const m of [this.cloud, this.dome, this.mis]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.g.removeFromParent(); }
}
