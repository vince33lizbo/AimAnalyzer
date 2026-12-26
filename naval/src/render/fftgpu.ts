import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { CASCADES, CHOP, buildH0, slopeSigma, type SeaState } from '../sim/ocean';
import { U } from './glsl';
const VS = `out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
export const fsMat = (fs: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: `precision highp float;precision highp sampler3D;in vec2 vUv;\n${fs}`, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra });

const N = 256;
/** FFT océan sur GPU : 3 cascades 256², Stockham radix-4 (deux fois moins de passes que radix-2 : sur téléphone, chaque passe recopie toute la texture en mémoire), 8 champs réels par cascade. */
export class OceanFFT {
  private quad = new FullScreenQuad(); private init: THREE.ShaderMaterial; private bfly: THREE.ShaderMaterial; private fin: THREE.ShaderMaterial;
  private ping: THREE.WebGLRenderTarget[]; private out: THREE.WebGLRenderTarget[][] = []; private h0: THREE.DataTexture[] = []; private flip = [0, 0, 0]; private last = [0, 0, 0]; private turn = 0;
  private sig = [0.1, 0.1, 0.1]; private wind = 8; private queue: { c: number; s: SeaState }[] = [];
  constructor(sea: SeaState, aniso: number, floatOk: boolean) {
    this.wind = sea.wind; const type = floatOk ? THREE.FloatType : THREE.HalfFloatType;
    const mk = () => new THREE.WebGLRenderTarget(N, N, { count: 2, type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.ping = [mk(), mk()];
    CASCADES.forEach((c, i) => {
      const h = buildH0(i, sea); this.sig[i] = slopeSigma(i, h); const t = new THREE.DataTexture(h, c.N, c.N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; this.h0.push(t);
      this.out.push([0, 1].map(() => { const r = new THREE.WebGLRenderTarget(N, N, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false }); for (const x of r.textures) x.anisotropy = aniso; return r; }));
    });
    this.init = fsMat(`layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;uniform highp sampler2D uH0;uniform float uL,uT;uniform int uM;
vec2 mi(vec2 a){return vec2(-a.y,a.x);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);ivec2 n=ivec2(p.x<128?p.x:p.x-256,p.y<128?p.y:p.y-256);
 if(abs(n.x)>=uM/2||abs(n.y)>=uM/2){o0=o1=vec4(0);return;}
 ivec2 q=ivec2(n.x<0?n.x+uM:n.x,n.y<0?n.y+uM:n.y);vec4 h0=texelFetch(uH0,q,0);
 vec2 k=vec2(n)*6.28318530718/uL;float kl=max(length(k),1e-6);float w=sqrt(9.81*kl)*uT;float c=cos(w),s=sin(w);
 vec2 h=vec2(h0.x*c-h0.y*s+h0.z*c+h0.w*s,h0.x*s+h0.y*c-h0.z*s+h0.w*c);
 vec2 Dx=mi(h)*k.x/kl,Dz=mi(h)*k.y/kl,Sx=mi(h)*k.x,Sz=mi(h)*k.y,xx=-h*k.x*k.x/kl,zz=-h*k.y*k.y/kl,xz=-h*k.x*k.y/kl;
 o0=vec4(Dx+mi(h),Dz+mi(xz));o1=vec4(Sx+mi(Sz),xx+mi(zz));}`, { uH0: { value: null }, uL: { value: 1 }, uT: { value: 0 }, uM: { value: 256 } });
    this.bfly = fsMat(`layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;uniform highp sampler2D uA,uB;uniform int uNs;uniform bool uV;
vec4 cm(vec4 a,vec2 w){return vec4(a.x*w.x-a.y*w.y,a.x*w.y+a.y*w.x,a.z*w.x-a.w*w.y,a.z*w.y+a.w*w.x);}
vec4 b4(highp sampler2D t,ivec2 q[4],vec2 w,vec2 w2,vec2 w3){vec4 a=texelFetch(t,q[0],0),b=cm(texelFetch(t,q[1],0),w),c=cm(texelFetch(t,q[2],0),w2),d=cm(texelFetch(t,q[3],0),w3);return a+b+c+d;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int i=uV?p.y:p.x;int m=i%(4*uNs);int j=(i/(4*uNs))*uNs+(i%uNs);
 float a=6.28318530718*float(m)/float(4*uNs);vec2 w=vec2(cos(a),sin(a)),w2=vec2(w.x*w.x-w.y*w.y,2.*w.x*w.y),w3=vec2(w2.x*w.x-w2.y*w.y,w2.x*w.y+w2.y*w.x);
 ivec2 q[4];for(int k=0;k<4;k++)q[k]=uV?ivec2(p.x,j+64*k):ivec2(j+64*k,p.y);
 o0=b4(uA,q,w,w2,w3);o1=b4(uB,q,w,w2,w3);}`, { uA: { value: null }, uB: { value: null }, uNs: { value: 1 }, uV: { value: false } });
    this.fin = fsMat(`layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;uniform highp sampler2D uA,uB;uniform sampler2D uPrev;uniform float uCh,uDt,uBias,uGain,uDecay;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uA,p,0),b=texelFetch(uB,p,0);
 float J=(1.+uCh*b.z)*(1.+uCh*b.w)-uCh*uCh*a.w*a.w;float f=texelFetch(uPrev,p,0).a*exp(-uDt*uDecay);
 f=max(f,clamp((uBias-J)*uGain,0.,1.));o0=vec4(a.x,a.y,a.z,f);o1=b;}`, { uA: { value: null }, uB: { value: null }, uPrev: { value: null }, uCh: { value: CHOP }, uDt: { value: 0 }, uBias: { value: 0.4 }, uGain: { value: 1.5 }, uDecay: { value: 0.4 } });
  }
  setSea(s: SeaState) { this.queue = [0, 1, 2].map(c => ({ c, s: { ...s } })); }
  private seas: { a: Float32Array; b: Float32Array }[] = []; private winds = [8, 8];
  /** Seconde mer (tempête) et passage de l'une à l'autre, une échelle de vagues à la fois : voir OceanSim.blend. `foam` : vent qui règle l'écume de la seconde. */
  prepare(from: SeaState, to: SeaState, foam = to.wind) { /* une mer encore en attente effacerait celle-ci */ this.queue.length = 0; this.winds = [from.wind, foam]; this.seas = CASCADES.map((_, c) => ({ a: buildH0(c, from), b: buildH0(c, to) })); }
  blend(c: number, k: number) { const S = this.seas[c]; if (!S) return; const h = this.h0[c].image.data as unknown as Float32Array, { a, b } = S; for (let i = 0; i < h.length; i++) h[i] = a[i] + (b[i] - a[i]) * k; this.h0[c].needsUpdate = true; this.sig[c] = slopeSigma(c, h); this.wind = this.winds[0] + (this.winds[1] - this.winds[0]) * k; }
  /** `one` : ne refait qu'une des trois échelles de vagues par image, à tour de rôle (vue de haut, où leur mouvement tient en quelques pixels). */
  update(r: THREE.WebGLRenderer, t: number, one = false, /** seulement ces échelles */ set?: number[]) {
    const job = this.queue.shift(); // une cascade reconstruite par image : pas d'à-coup
    if (job) { buildH0(job.c, job.s, this.h0[job.c].image.data as unknown as Float32Array); this.h0[job.c].needsUpdate = true; this.sig[job.c] = slopeSigma(job.c, this.h0[job.c].image.data as unknown as Float32Array); this.wind = job.s.wind; }
    const old = r.getRenderTarget(), only = one ? (this.turn = (this.turn + 1) % 3) : -1;
    const pass = (m: THREE.ShaderMaterial, rt: THREE.WebGLRenderTarget) => { this.quad.material = m; r.setRenderTarget(rt); this.quad.render(r); };
    CASCADES.forEach((c, i) => {
      if (only >= 0 ? i !== only : set && !set.includes(i)) return; const dt = Math.min(Math.max(t - this.last[i], 0), 0.5); this.last[i] = t; this.flip[i] ^= 1;
      const iu = this.init.uniforms; iu.uH0.value = this.h0[i]; iu.uL.value = c.L; iu.uT.value = t; iu.uM.value = c.N;
      let a = 0; pass(this.init, this.ping[0]);
      for (const v of [false, true]) for (let ns = 1; ns < N; ns *= 4) {
        const b = this.bfly.uniforms; b.uA.value = this.ping[a].textures[0]; b.uB.value = this.ping[a].textures[1]; b.uNs.value = ns; b.uV.value = v; a ^= 1; pass(this.bfly, this.ping[a]);
      }
      const f = this.fin.uniforms, o = this.out[i]; f.uA.value = this.ping[a].textures[0]; f.uB.value = this.ping[a].textures[1]; f.uPrev.value = o[this.flip[i] ^ 1].textures[0]; f.uDt.value = dt;
      const q = 0.72 + 31 / Math.max(this.wind, 2) ** 1.25 + [0, 0.5, 3][i], sg = this.sig[i] * CHOP + 1e-4; f.uBias.value = 1 - q * sg; f.uGain.value = 0.9 / sg; f.uDecay.value = [0.16, 0.45, 1.4][i];
      pass(this.fin, o[this.flip[i]]); U.uDisp.value[i] = o[this.flip[i]].textures[0]; U.uDeriv.value[i] = o[this.flip[i]].textures[1];
    });
    r.setRenderTarget(old);
  }
}
