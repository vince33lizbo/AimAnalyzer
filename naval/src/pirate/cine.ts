// Passe de cinéma du mode pirate sur ordinateur, posée sur l'image étalonnée : rayons du soleil découpés par les voiles, halos d'objectif,
// gouttes d'eau sur la vitre après une gerbe toute proche, légère dispersion des couleurs quand une explosion secoue la vue.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { fsMat } from '../render/fftgpu';
import { GLSL_NOISE, U } from '../render/glsl';
export interface Mood { t: number; wet: number; shock: number; zoom: number; level: number; exp: number }
export class Cine {
  private q = new FullScreenQuad(); private ray: THREE.WebGLRenderTarget | null = null; private out: THREE.WebGLRenderTarget | null = null; private m: Mood = { t: 0, wet: 0, shock: 0, zoom: 0, level: 0, exp: 1 };
  /** r : rayons, là où la ligne vers le soleil traverse du ciel dégagé ; g : part visible du disque. */
  private rays = fsMat(GLSL_NOISE + `out vec4 o;uniform highp sampler2D d;uniform sampler2D im;uniform vec3 s;uniform float a,t;uniform int n;
float sky(vec2 u){vec2 k=step(vec2(0.),u)*step(u,vec2(1.));return texture(d,clamp(u,.001,.999)).r>=.99999?1.:(1.-k.x*k.y)*.0;}
void main(){vec2 e=(s.xy-vUv),j=vec2(0);float l=length(e*vec2(a,1.)),r=0.,w=0.,p=1.;float h=h12(gl_FragCoord.xy);e*=min(1.,.62/max(l,1e-3));
 for(int i=0;i<n;i++){float f=(float(i)+h)/float(n);r+=sky(vUv+e*f)*p;w+=p;p*=.965;}r/=w;
 float v=0.;for(int i=0;i<12;i++){float b=float(i)*2.39996,g=sqrt(float(i)+.5)*.0042;v+=sky(s.xy+vec2(cos(b)/a,sin(b))*g);}
 // soleil voilé par un nuage : ni étoile ni reflets, et des rayons plus pâles
 vec3 q=texture(im,clamp(s.xy,.01,.99)).rgb;float br=smoothstep(.72,.96,dot(q,vec3(.33)));o=vec4(r*exp(-l*l*2.1)*(.45+.55*br),v/12.*br,0.,1.);}`, { im: { value: null }, d: { value: null }, s: { value: new THREE.Vector3() }, a: { value: 1.7 }, t: U.uTime, n: { value: 24 } });
  private comp = fsMat(GLSL_NOISE + `out vec4 o;uniform sampler2D i,r;uniform vec3 s,sc;uniform float a,t,wet,ca,on,up;
/** Goutte : décalage de l'image vue à travers. */
vec3 drops(vec2 u){vec3 z=vec3(0);for(int k=0;k<2;k++){float g=k==0?5.:11.;vec2 p=u*vec2(a,1.)*g+float(k)*3.7;vec2 c=floor(p);vec2 h=h22(c+7.*float(k));float q=h12(c*1.7+3.);float show=step(q,wet*(k==0?.1:.16));
  vec2 f=fract(p)-.5-(h-.5)*.5;f.y+=.16*fract(t*.05*(.4+h.x)+h.y)-.08;f.x*=1.+.35*sin(h.y*9.);float R=(.1+.16*h.x)*(.75+.5*vn2(f*6.+c));float d=length(f)/R;if(d<1.&&show>.5){float b=sqrt(1.-d*d);z.xy-=f*b*.055;z.z=max(z.z,smoothstep(1.,.75,d)*b);}}return z;}
vec3 ghost(vec2 u,vec2 c,float R,vec3 k){float d=length((u-c)*vec2(a,1.));return k*(smoothstep(R,R*.86,d)*.35+smoothstep(R*.14,0.,abs(d-R*.93))*.5);}
void main(){vec2 u=vUv;vec3 dr=vec3(0);if(wet>.01){dr=drops(u);u+=dr.xy;}
 vec2 e=(u-.5);vec3 c;if(ca>.0004){vec2 k=e*dot(e,e)*ca*4.;c=vec3(texture(i,u-k).r,texture(i,u).g,texture(i,u+k).b);}else c=texture(i,u).rgb;
 c*=1.+.1*dr.z;
 if(on>0.){vec4 q=texture(r,vUv);vec3 tint=sc/max(max(sc.r,max(sc.g,sc.b)),1e-4);tint=mix(tint,vec3(1.,.86,.62),.45);
  // rayons en écran : ils éclaircissent sans jamais brûler
  vec3 b=tint*q.r*q.r*.34*on*up;c=1.-(1.-clamp(c,0.,1.))*(1.-clamp(b,0.,.8));
  float v=q.g*on*up;if(v>.01){vec2 d=(vUv-s.xy)*vec2(a,1.);float l=length(d);float an=atan(d.y,d.x);
   // étoile du diaphragme, halo, reflets en chapelet de l'autre côté du centre
   float st=pow(abs(cos(an*3.+.35)),46.)*exp(-l*7.)*.55+exp(-l*l*90.)*.35;vec2 x=.5-s.xy;vec3 g=vec3(0);
   g+=ghost(vUv,.5+x*.35,.045,vec3(.30,.55,.75));g+=ghost(vUv,.5+x*.72,.085,vec3(.75,.45,.2));g+=ghost(vUv,.5+x*1.15,.03,vec3(.4,.8,.5));g+=ghost(vUv,.5+x*1.5,.13,vec3(.35,.3,.6));
   float ed=smoothstep(.95,.3,length((s.xy-.5)*1.4));b=(tint*st+g*.075*ed)*v;c=1.-(1.-c)*(1.-clamp(b,0.,.9));}}
 o=vec4(c,dot(c,vec3(.2126,.7152,.0722)));}`, { i: { value: null }, r: { value: null }, s: { value: new THREE.Vector3() }, sc: U.uSunCol, a: { value: 1.7 }, t: { value: 0 }, wet: { value: 0 }, ca: { value: 0 }, on: { value: 0 }, up: { value: 1 } });
  set(m: Mood) { this.m = m; }
  run(r: THREE.WebGLRenderer, img: THREE.WebGLRenderTarget, hdr: THREE.WebGLRenderTarget, sun: THREE.Vector3): THREE.WebGLRenderTarget {
    const w = img.width, h = img.height, m = this.m, day = Math.min(1, Math.max(0, (U.uSunDir.value.y + 0.02) / 0.05)), sc = U.uSunCol.value, lit = Math.min(1, Math.max(sc.r, sc.g, sc.b) / 1.2), on = sun.z > 0.5 && U.uUnder.value < 0.5 ? day * lit : 0, ca = Math.min(0.004, Math.max(0, m.shock - 0.25) * 0.004), wet = m.wet;
    if (on < 0.01 && ca < 5e-4 && wet < 0.01) return img;
    if (this.out?.width !== w || this.out.height !== h) { this.out?.dispose(); this.ray?.dispose(); this.out = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.ray = new THREE.WebGLRenderTarget(Math.max(2, w >> 2), Math.max(2, h >> 2), { type: THREE.HalfFloatType, depthBuffer: false }); }
    const pass = (M: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => { this.q.material = M; r.setRenderTarget(t); this.q.render(r); };
    if (on >= 0.01) { const u = this.rays.uniforms; u.d.value = hdr.depthTexture; u.im.value = img.texture; u.s.value.copy(sun); u.a.value = w / h; u.n.value = m.level > 2 ? 40 : 24; pass(this.rays, this.ray!); }
    const c = this.comp.uniforms; c.i.value = img.texture; c.r.value = this.ray!.texture; c.s.value.copy(sun); c.a.value = w / h; c.t.value = m.t; c.wet.value = wet; c.ca.value = ca; c.on.value = on; c.up.value = m.zoom ? 0.6 : 1; pass(this.comp, this.out!); return this.out!;
  }
  dispose() { this.out?.dispose(); this.ray?.dispose(); this.rays.dispose(); this.comp.dispose(); this.q.dispose(); }
}
