// Passe de cinéma du mode pirate sur ordinateur, posée sur l'image étalonnée : rayons du soleil découpés par les voiles, halos d'objectif,
// gouttes d'eau sur la vitre après une gerbe toute proche, légère dispersion des couleurs quand une explosion secoue la vue.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { fsMat } from '../render/fftgpu';
import { GLSL_NOISE, U } from '../render/glsl';
export interface Mood { t: number; wet: number; shock: number; zoom: number; level: number; exp: number; /** ondes de choc : centre à l'écran, rayon (en hauteurs d'écran), force */ waves: THREE.Vector4[]; /** air chaud : centre à l'écran, rayon, force */ heat: THREE.Vector4[]; /** mise au point (m) et force du flou, 0 sans */ focus: number; blur: number; near: number; far: number }
export class Cine {
  private q = new FullScreenQuad(); private ray: THREE.WebGLRenderTarget | null = null; private out: THREE.WebGLRenderTarget | null = null; private m: Mood = { t: 0, wet: 0, shock: 0, zoom: 0, level: 0, exp: 1, waves: [], heat: [], focus: 100, blur: 0, near: 1, far: 1e5 };
  private dof: THREE.WebGLRenderTarget | null = null;
  /** Flou d'arrière-plan : disque de 36 prises, chacune ne déborde que si elle est elle-même floue. */
  private lens = fsMat(GLSL_NOISE + `out vec4 o;uniform sampler2D i;uniform highp sampler2D d;uniform vec4 k;uniform float a;
float coc(vec2 u){float z=texture(d,u).r;float m=k.x*k.y/(k.y-z*(k.y-k.x));return clamp(abs(1./m-1./k.z)*k.z*1.15-.12,0.,1.)*k.w;}
void main(){float c=coc(vUv),R=max(c,k.w*.45),s=1.;vec3 q=texture(i,vUv).rgb;float j=h12(gl_FragCoord.xy)*6.28;for(int n=0;n<36;n++){float r=sqrt((float(n)+.5)/36.),t=float(n)*2.39996+j;vec2 u=vUv+vec2(cos(t)/a,sin(t))*r*R;float w=step(r*R,max(coc(u),1e-5));vec3 z=texture(i,u).rgb;w*=.25+2.5*pow(max(z.r,max(z.g,z.b)),5.);q+=z*w;s+=w;}
 o=vec4(q/s,1.);}`, { i: { value: null }, d: { value: null }, k: { value: new THREE.Vector4() }, a: { value: 1.7 } });
  /** r : rayons, là où la ligne vers le soleil traverse du ciel dégagé ; g : part visible du disque. */
  private rays = fsMat(GLSL_NOISE + `out vec4 o;uniform highp sampler2D d;uniform sampler2D im;uniform vec3 s;uniform float a,t;uniform int n;
float sky(vec2 u){vec2 k=step(vec2(0.),u)*step(u,vec2(1.));return texture(d,clamp(u,.001,.999)).r>=.99999?1.:(1.-k.x*k.y)*.0;}
void main(){vec2 e=(s.xy-vUv),j=vec2(0);float l=length(e*vec2(a,1.)),r=0.,w=0.,p=1.;float h=h12(gl_FragCoord.xy);e*=min(1.,.62/max(l,1e-3));
 for(int i=0;i<n;i++){float f=(float(i)+h)/float(n);r+=sky(vUv+e*f)*p;w+=p;p*=.965;}r/=w;
 float v=0.;for(int i=0;i<12;i++){float b=float(i)*2.39996,g=sqrt(float(i)+.5)*.0042;v+=sky(s.xy+vec2(cos(b)/a,sin(b))*g);}
 // soleil voilé par un nuage : ni étoile ni reflets, et des rayons plus pâles
 vec3 q=texture(im,clamp(s.xy,.01,.99)).rgb;float br=smoothstep(.72,.96,dot(q,vec3(.33)));o=vec4(r*exp(-l*l*2.1)*(.45+.55*br),v/12.*br,0.,1.);}`, { im: { value: null }, d: { value: null }, s: { value: new THREE.Vector3() }, a: { value: 1.7 }, t: U.uTime, n: { value: 24 } });
  private comp = fsMat(GLSL_NOISE + `out vec4 o;uniform sampler2D i,r;uniform vec3 s,sc;uniform float a,t,wet,ca,on,up;uniform vec4 wv[3],ht[4];
/** Goutte : décalage de l'image vue à travers. */
vec3 drops(vec2 u){vec3 z=vec3(0);for(int k=0;k<2;k++){float g=k==0?5.:11.;vec2 p=u*vec2(a,1.)*g+float(k)*3.7;vec2 c=floor(p);vec2 h=h22(c+7.*float(k));float q=h12(c*1.7+3.);float show=step(q,wet*(k==0?.1:.16));
  vec2 f=fract(p)-.5-(h-.5)*.5;f.y+=.16*fract(t*.05*(.4+h.x)+h.y)-.08;f.x*=1.+.35*sin(h.y*9.);float R=(.1+.16*h.x)*(.75+.5*vn2(f*6.+c));float d=length(f)/R;if(d<1.&&show>.5){float b=sqrt(1.-d*d);z.xy-=f*b*.055;z.z=max(z.z,smoothstep(1.,.75,d)*b);}}return z;}
vec3 ghost(vec2 u,vec2 c,float R,vec3 k){float d=length((u-c)*vec2(a,1.));return k*(smoothstep(R,R*.86,d)*.35+smoothstep(R*.14,0.,abs(d-R*.93))*.5);}
void main(){vec2 u=vUv;vec3 dr=vec3(0);if(wet>.01){dr=drops(u);u+=dr.xy;}
 for(int k=0;k<4;k++){vec4 h=ht[k];if(h.w<.001)continue;vec2 p=(vUv-h.xy)*vec2(a,1.)/h.z;p.y=p.y*.55-.25;float m=smoothstep(1.,.2,length(p))*h.w;if(m>0.){vec2 q=vUv*vec2(a,1.)/h.z*5.-vec2(0.,t*2.6);u+=(vec2(vn2(q),vn2(q+9.3))-.5)*m*.011*vec2(1.,.6);}}
 float sh=0.;for(int k=0;k<3;k++){vec4 h=wv[k];if(h.w<.001)continue;vec2 p=(vUv-h.xy)*vec2(a,1.);float l=length(p),g=.012+h.z*.16,x=(l-h.z)/g;float m=exp(-x*x)*h.w;u-=p/max(l,1e-3)/vec2(a,1.)*m*x*.03;sh+=m*exp(-x*x*3.);}
 vec2 e=(u-.5);vec3 c;if(ca>.0004){vec2 k=e*dot(e,e)*ca*4.;c=vec3(texture(i,u-k).r,texture(i,u).g,texture(i,u+k).b);}else c=texture(i,u).rgb;
 c*=1.+.1*dr.z+.22*sh;
 if(on>0.){vec4 q=texture(r,vUv);vec3 tint=sc/max(max(sc.r,max(sc.g,sc.b)),1e-4);tint=mix(tint,vec3(1.,.86,.62),.45);
  // rayons en écran : ils éclaircissent sans jamais brûler
  vec3 b=tint*q.r*q.r*.34*on*up;c=1.-(1.-clamp(c,0.,1.))*(1.-clamp(b,0.,.8));
  float v=q.g*on*up;if(v>.01){vec2 d=(vUv-s.xy)*vec2(a,1.);float l=length(d);float an=atan(d.y,d.x);
   // étoile du diaphragme, halo, reflets en chapelet de l'autre côté du centre
   float st=pow(abs(cos(an*3.+.35)),46.)*exp(-l*7.)*.55+exp(-l*l*90.)*.35;vec2 x=.5-s.xy;vec3 g=vec3(0);
   g+=ghost(vUv,.5+x*.35,.045,vec3(.30,.55,.75));g+=ghost(vUv,.5+x*.72,.085,vec3(.75,.45,.2));g+=ghost(vUv,.5+x*1.15,.03,vec3(.4,.8,.5));g+=ghost(vUv,.5+x*1.5,.13,vec3(.35,.3,.6));
   float ed=smoothstep(.95,.3,length((s.xy-.5)*1.4));b=(tint*st+g*.075*ed)*v;c=1.-(1.-c)*(1.-clamp(b,0.,.9));}}
 o=vec4(c,dot(c,vec3(.2126,.7152,.0722)));}`, { i: { value: null }, r: { value: null }, s: { value: new THREE.Vector3() }, sc: U.uSunCol, a: { value: 1.7 }, t: { value: 0 }, wet: { value: 0 }, ca: { value: 0 }, on: { value: 0 }, up: { value: 1 }, wv: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, ht: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) } });
  set(m: Mood) { this.m = m; }
  run(r: THREE.WebGLRenderer, img: THREE.WebGLRenderTarget, hdr: THREE.WebGLRenderTarget, sun: THREE.Vector3): THREE.WebGLRenderTarget {
    const w = img.width, h = img.height, m = this.m, day = Math.min(1, Math.max(0, (U.uSunDir.value.y + 0.02) / 0.05)), sc = U.uSunCol.value, lit = Math.min(1, Math.max(sc.r, sc.g, sc.b) / 1.2), on = sun.z > 0.5 && U.uUnder.value < 0.5 ? day * lit : 0, ca = Math.min(0.004, Math.max(0, m.shock - 0.25) * 0.004), wet = m.wet, blur = hdr.depthTexture ? m.blur : 0;
    if (on < 0.01 && ca < 5e-4 && wet < 0.01 && !m.waves.length && !m.heat.length && blur < 0.0005) return img;
    if (this.out?.width !== w || this.out.height !== h) { this.out?.dispose(); this.ray?.dispose(); this.dof?.dispose(); this.dof = null; this.out = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.ray = new THREE.WebGLRenderTarget(Math.max(2, w >> 2), Math.max(2, h >> 2), { type: THREE.HalfFloatType, depthBuffer: false }); }
    const pass = (M: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => { this.q.material = M; r.setRenderTarget(t); this.q.render(r); };
    if (blur >= 0.0005) { this.dof ??= new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); const u = this.lens.uniforms; u.i.value = img.texture; u.d.value = hdr.depthTexture; u.k.value.set(m.near, m.far, m.focus, blur); u.a.value = w / h; pass(this.lens, this.dof); img = this.dof; }
    if (on >= 0.01) { const u = this.rays.uniforms; u.d.value = hdr.depthTexture; u.im.value = img.texture; u.s.value.copy(sun); u.a.value = w / h; u.n.value = m.level > 2 ? 40 : 24; pass(this.rays, this.ray!); }
    const c = this.comp.uniforms; c.i.value = img.texture; c.r.value = this.ray!.texture; c.s.value.copy(sun); c.a.value = w / h; c.t.value = m.t; c.wet.value = wet; c.ca.value = ca; c.on.value = on; c.up.value = m.zoom ? 0.6 : 1; for (let k = 0; k < 4; k++) { const z = m.heat[k]; if (z) c.ht.value[k].copy(z); else c.ht.value[k].w = 0; const v = m.waves[k]; if (k < 3) { if (v) c.wv.value[k].copy(v); else c.wv.value[k].w = 0; } } pass(this.comp, this.out!); return this.out!;
  }
  dispose() { this.dof?.dispose(); this.lens.dispose(); this.out?.dispose(); this.ray?.dispose(); this.rays.dispose(); this.comp.dispose(); this.q.dispose(); }
}
