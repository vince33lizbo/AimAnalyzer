import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { fsMat } from './fftgpu';
import { GLSL_NOISE, U } from './glsl';
export class Post {
  hdr!: THREE.WebGLRenderTarget; private bl: THREE.WebGLRenderTarget[] = []; private ao!: THREE.WebGLRenderTarget; private ao2!: THREE.WebGLRenderTarget; private ldr!: THREE.WebGLRenderTarget; private q = new FullScreenQuad();
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private aoM: THREE.ShaderMaterial; private aoB: THREE.ShaderMaterial; private comp: THREE.ShaderMaterial; private fxaa: THREE.ShaderMaterial;
  exposure = 0.2; ssao = true; view = 0; hit = 0; fade = 1; shafts = 1; levels = 6;
  constructor(private samples: number) {
    this.down = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px;uniform float th;void main(){vec3 c=texture(t,vUv).rgb*.5;for(int i=0;i<4;i++){vec2 s=vec2(i&1,i>>1)*2.-1.;c+=texture(t,vUv+s*px).rgb*.125;}if(th>0.){c=min(c,vec3(th*60.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(th*.6,th*2.5,l);}o=vec4(c,1);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.up = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture(t,vUv).rgb*.25;for(int i=0;i<8;i++){float a=float(i)*.785398;c+=texture(t,vUv+vec2(cos(a),sin(a))*px*1.4).rgb*.09375;}o=vec4(c,1);}`, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.aoM = fsMat(GLSL_NOISE + `out vec4 o;uniform highp sampler2D uD;uniform mat4 uIP;uniform vec2 px;uniform float uPy;
vec3 vp(vec2 u){float d=texture(uD,u).r;vec4 p=uIP*vec4(u*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
void main(){vec3 p=vp(vUv);if(-p.z>1400.){o=vec4(1);return;}vec3 r=vp(vUv+vec2(px.x,0))-p,l=p-vp(vUv-vec2(px.x,0)),u=vp(vUv+vec2(0,px.y))-p,d=p-vp(vUv-vec2(0,px.y));
 vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d));float R=clamp(-p.z*.03,.5,7.);float sr=min(R*uPy/-p.z,.09);float a=h12(gl_FragCoord.xy)*6.283;float s=0.;
 for(int i=0;i<12;i++){float f=(float(i)+.6)/12.;float an=a+float(i)*2.39996;vec2 of=vec2(cos(an),sin(an))*sr*f*vec2(px.x/px.y,1.);vec3 q=vp(vUv+of)-p;float d2=dot(q,q);float c=dot(q,n)/sqrt(d2+1e-5);s+=max(c-.1,0.)*clamp(1.-d2/(R*R*2.),0.,1.);}
 o=vec4(mix(clamp(1.-s*.24,0.,1.),1.,smoothstep(700.,1400.,-p.z)));}`, { uD: { value: null }, uIP: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, uPy: { value: 1 } });
    this.aoB = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px;void main(){float s=0.;for(int x=-2;x<2;x++)for(int y=-2;y<2;y++)s+=texture(t,vUv+(vec2(x,y)+.5)*px).r;o=vec4(s/16.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.comp = fsMat(GLSL_NOISE + `out vec4 o;uniform sampler2D t,b,a;uniform float uE,uT,uFade,uHit,uAO,uSh,uAsp,uRain,uUnder;uniform int uView;uniform vec3 uSP;uniform vec3 uSC;
vec3 agx(vec3 c){const mat3 I=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 c=I*c;c=clamp(log2(max(c,1e-10)),-12.47393,4.026069);c=(c+12.47393)/16.5;vec3 x2=c*c,x4=x2*x2;c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
 float l=dot(c,vec3(.2126,.7152,.0722));c=pow(c,vec3(1.12));c=l*.0+mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.34);
 const mat3 O=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);return clamp(O*c,0.,1.);}
void main(){vec2 u=vUv;if(uUnder>.5)u+=vec2(sin(u.y*18.+uT*1.3),cos(u.x*15.+uT*1.1))*.0012;
 vec3 c=texture(t,u).rgb;if(uAO>.5)c*=mix(1.,texture(a,u).r,.9);vec3 bl=texture(b,u).rgb;c+=bl*.055;
 if(uSh>0.&&uSP.z>0.){vec2 d=(uSP.xy-u);vec3 s=vec3(0);float w=1.;for(int i=0;i<20;i++){vec2 q=u+d*float(i)/20.;s+=texture(b,q).rgb*w;w*=.93;}float fo=exp(-dot(d*vec2(uAsp,1.),d*vec2(uAsp,1.))*3.);c+=s*.006*uSh*fo;}
 c*=uE;c=agx(c);
 // étalonnage : ombres froides, hautes lumières chaudes
 float l=dot(c,vec3(.2126,.7152,.0722));c+=mix(vec3(-.006,.002,.012),vec3(.012,.004,-.012),smoothstep(.1,.8,l))*.9;
 vec2 v=(vUv-.5)*vec2(uAsp,1.);float r=length(v);c*=1.-.34*smoothstep(.45,1.15,r);
 if(uView==1){float e=.47;c*=smoothstep(e+.012,e-.01,r);}
 if(uView==2){c=mix(vec3(l),c,.45)*vec3(.92,1.03,1.);c*=.94+.06*sin(vUv.y*900.);}
 c+=vec3(.55,.03,.0)*uHit*smoothstep(.3,.95,r);c+=(h12(gl_FragCoord.xy+fract(uT)*61.)-.5)*.018;o=vec4(c*uFade,l);}`, { t: { value: null }, b: { value: null }, a: { value: null }, uE: { value: 1 }, uT: U.uTime, uFade: { value: 1 }, uHit: { value: 0 }, uAO: { value: 1 }, uSh: { value: 1 }, uAsp: { value: 1 }, uView: { value: 0 }, uSP: { value: new THREE.Vector3() }, uSC: U.uSunCol, uRain: U.uRain, uUnder: U.uUnder });
    this.fxaa = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px;float L(vec2 p){return dot(texture(t,p).rgb,vec3(.299,.587,.114));}
void main(){vec2 p=vUv;float m=L(p),nw=L(p+vec2(-1,1)*px),ne=L(p+px),sw=L(p-px),se=L(p+vec2(1,-1)*px);float mn=min(m,min(min(nw,ne),min(sw,se))),mx=max(m,max(max(nw,ne),max(sw,se)));vec3 c=texture(t,p).rgb;if(mx-mn<max(.03,mx*.1)){o=vec4(c,1);return;}
 vec2 d=vec2(-((nw+ne)-(sw+se)),((nw+sw)-(ne+se)));d.y=-d.y;d=vec2(-((nw+ne)-(sw+se)),(nw+sw)-(ne+se))*vec2(-1,-1)*vec2(1,-1)*-1.;float rd=max((nw+ne+sw+se)*.03125,.0078);float k=1./(min(abs(d.x),abs(d.y))+rd);d=clamp(d*k,-8.,8.)*px;
 vec3 A=.5*(texture(t,p+d*(1./3.-.5)).rgb+texture(t,p+d*(2./3.-.5)).rgb);vec3 B=A*.5+.25*(texture(t,p-d*.5).rgb+texture(t,p+d*.5).rgb);float l=dot(B,vec3(.299,.587,.114));o=vec4(l<mn||l>mx?A:B,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
  }
  resize(w: number, h: number) {
    this.hdr?.dispose(); this.hdr?.depthTexture?.dispose(); this.ao?.dispose(); this.ao2?.dispose(); this.ldr?.dispose(); this.bl.forEach(b => b.dispose());
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthTexture: dt });
    const hw = w >> 1, hh = h >> 1; this.ao = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false }); this.ao2 = this.ao.clone(); this.ldr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    this.bl = []; for (let i = 0, a = hw, b = hh; i < this.levels && a > 4 && b > 4; i++, a >>= 1, b >>= 1) this.bl.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false }));
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, rt: THREE.WebGLRenderTarget | null) { this.q.material = m; r.setRenderTarget(rt); this.q.render(r); }
  render(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, sun: THREE.Vector3, sunVis: number) {
    const w = this.hdr.width, h = this.hdr.height, ac = r.autoClear; r.autoClear = false;
    if (this.ssao) { const u = this.aoM.uniforms; u.uD.value = this.hdr.depthTexture; u.uIP.value.copy(cam.projectionMatrixInverse); u.px.value.set(1 / w, 1 / h); u.uPy.value = 0.5 / Math.tan((cam.fov * Math.PI) / 360); this.pass(r, this.aoM, this.ao); this.aoB.uniforms.t.value = this.ao.texture; this.aoB.uniforms.px.value.set(2 / w, 2 / h); this.pass(r, this.aoB, this.ao2); }
    let src: THREE.WebGLRenderTarget = this.hdr; this.bl.forEach((b, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.th.value = i ? 0 : 0.75 / this.exposure; this.pass(r, this.down, b); src = b; });
    for (let i = this.bl.length - 1; i > 0; i--) { this.up.uniforms.t.value = this.bl[i].texture; this.up.uniforms.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.pass(r, this.up, this.bl[i - 1]); }
    const c = this.comp.uniforms; c.t.value = this.hdr.texture; c.b.value = this.bl[0].texture; c.a.value = this.ao2.texture; c.uAO.value = this.ssao ? 1 : 0; c.uE.value = this.exposure; c.uFade.value = this.fade; c.uHit.value = this.hit; c.uAsp.value = w / h; c.uView.value = this.view;
    const s = sun.clone().multiplyScalar(1e4).add(cam.position).project(cam), f = sun.dot(cam.getWorldDirection(new THREE.Vector3())); c.uSP.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, f > 0.1 && Math.abs(s.x) < 1.4 && Math.abs(s.y) < 1.4 ? 1 : 0); c.uSh.value = this.shafts * sunVis;
    this.pass(r, this.comp, this.ldr); this.fxaa.uniforms.t.value = this.ldr.texture; this.fxaa.uniforms.px.value.set(1 / w, 1 / h); this.pass(r, this.fxaa, null); r.autoClear = ac;
  }
}
