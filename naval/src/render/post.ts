import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { fsMat } from './fftgpu';
import { GLSL_NOISE, U } from './glsl';
export class Post {
  hdr!: THREE.WebGLRenderTarget; private bl: THREE.WebGLRenderTarget[] = []; private ao!: THREE.WebGLRenderTarget; private ao2!: THREE.WebGLRenderTarget; private ldr!: THREE.WebGLRenderTarget; private ldr2!: THREE.WebGLRenderTarget; private big: THREE.WebGLRenderTarget | null = null; private q = new FullScreenQuad();
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private aoM: THREE.ShaderMaterial; private aoB: THREE.ShaderMaterial; private comp: THREE.ShaderMaterial; private fxaa: THREE.ShaderMaterial; private easu: THREE.ShaderMaterial; private rcas: THREE.ShaderMaterial; private outW = 2; private outH = 2; /** accentuation, 0 à 1 */ sharp = 0.7;
  /** passe de cinéma, sur l'image étalonnée : ordinateur seulement (pirate/cine.ts) */ cine: ((r: THREE.WebGLRenderer, image: THREE.WebGLRenderTarget, hdr: THREE.WebGLRenderTarget, sun: THREE.Vector3) => THREE.WebGLRenderTarget) | null = null;
  exposure = 0.2; ssao = true; view = 0; hit = 0; fade = 1; shafts = 1; levels = 6;
  constructor(public samples: number) {
    this.down = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px;uniform float th;void main(){vec3 c=texture(t,vUv).rgb*.5;for(int i=0;i<4;i++){vec2 s=vec2(i&1,i>>1)*2.-1.;c+=texture(t,vUv+s*px).rgb*.125;}if(th>0.){c=min(c,vec3(th*60.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(th*.6,th*2.5,l);}o=vec4(c,1);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.up = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture(t,vUv).rgb*.25;for(int i=0;i<8;i++){float a=float(i)*.785398;c+=texture(t,vUv+vec2(cos(a),sin(a))*px*1.4).rgb*.09375;}o=vec4(c,1);}`, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.aoM = fsMat(GLSL_NOISE + `out vec4 o;uniform highp sampler2D uD;uniform mat4 uIP;uniform vec2 px;uniform float uPy,uStyle;
vec3 vp(vec2 u){float d=texture(uD,u).r;vec4 p=uIP*vec4(u*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
void main(){vec3 p=vp(vUv);if(-p.z>1400.){o=vec4(1);return;}vec3 r=vp(vUv+vec2(px.x,0))-p,l=p-vp(vUv-vec2(px.x,0)),u=vp(vUv+vec2(0,px.y))-p,d=p-vp(vUv-vec2(0,px.y));
 vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d));float R=clamp(-p.z*.03,.5,7.);float sr=min(R*uPy/-p.z,.09);float a=h12(gl_FragCoord.xy)*6.283;float s=0.;
 for(int i=0;i<12;i++){float f=(float(i)+.6)/12.;float an=a+float(i)*2.39996;vec2 of=vec2(cos(an),sin(an))*sr*f*vec2(px.x/px.y,1.);vec3 q=vp(vUv+of)-p;float d2=dot(q,q);float c=dot(q,n)/sqrt(d2+1e-5);s+=max(c-.1-uStyle*.18,0.)*clamp(1.-d2/(R*R*2.),0.,1.);}
 o=vec4(mix(clamp(1.-s*.24,0.,1.),1.,smoothstep(700.,1400.,-p.z)));}`, { uStyle: U.uStyle, /* style peint : les facettes de la mer proche ne s'assombrissent pas */ uD: { value: null }, uIP: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, uPy: { value: 1 } });
    this.aoB = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px;void main(){float s=0.;for(int x=-2;x<2;x++)for(int y=-2;y<2;y++)s+=texture(t,vUv+(vec2(x,y)+.5)*px).r;o=vec4(s/16.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.comp = fsMat(GLSL_NOISE + `out vec4 o;uniform sampler2D t,b,a;uniform float uStyle,uE,uT,uFade,uHit,uAO,uSh,uAsp,uRain,uUnder;uniform int uView;uniform vec3 uSP;uniform vec3 uSC;
vec3 agx(vec3 c){const mat3 I=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 c=I*c;c=clamp(log2(max(c,1e-10)),-12.47393,4.026069);c=(c+12.47393)/16.5;vec3 x2=c*c,x4=x2*x2;c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
 float l=dot(c,vec3(.2126,.7152,.0722));c=pow(c,vec3(1.12));c=l*.0+mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.34);
 const mat3 O=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);return clamp(O*c,0.,1.);}
void main(){vec2 u=vUv;if(uUnder>.5)u+=vec2(sin(u.y*18.+uT*1.3),cos(u.x*15.+uT*1.1))*.0012;
 vec3 c=texture(t,u).rgb;if(uAO>.5)c*=mix(1.,texture(a,u).r,.9);vec3 bl=texture(b,u).rgb;c+=bl*.055;
 if(uSh>0.&&uSP.z>0.){vec2 d=(uSP.xy-u);vec3 s=vec3(0);float w=1.;if(uStyle>.5){for(int i=0;i<8;i++){s+=texture(b,u+d*(float(i)+.4)/8.).rgb*w;w*=.834;}s*=.61;}else for(int i=0;i<20;i++){vec2 q=u+d*float(i)/20.;s+=texture(b,q).rgb*w;w*=.93;}float fo=exp(-dot(d*vec2(uAsp,1.),d*vec2(uAsp,1.))*3.);c+=s*.006*uSh*fo;}
 c*=uE;c=agx(c);
 // étalonnage : ombres froides, hautes lumières chaudes
 float l=dot(c,vec3(.2126,.7152,.0722));c+=mix(vec3(-.006,.002,.012),vec3(.012,.004,-.012),smoothstep(.1,.8,l))*.9;
 // Style peint : couleurs franches, ombres bleutées jamais noires, lumière de miel
 if(uStyle>.5){float nt=1.-smoothstep(.1,.35,max(uSC.r,max(uSC.g,uSC.b)));c=pow(c,vec3(1.-.32*nt)); /* clair de lune lisible, sans couleurs criardes */ float m=dot(c,vec3(.2126,.7152,.0722)),st=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(m),c,mix(.72,1.38-.45*st,smoothstep(.02,.22,m)*(1.-nt))-.3*nt);c=mix(c,c*c*(3.-2.*c),.38);c=mix(vec3(.03,.045,.085),vec3(1.,.985,.94),clamp(c,0.,1.));c+=vec3(.03,.012,-.02)*smoothstep(.35,.9,m);}
 vec2 v=(vUv-.5)*vec2(uAsp,1.);float r=length(v);c*=1.-(uStyle>.5?.16:.34)*smoothstep(.45,1.15,r);
 if(uView==1){float e=.47;c*=smoothstep(e+.012,e-.01,r);}
 if(uView==2){c=mix(vec3(l),c,.45)*vec3(.92,1.03,1.);c*=.94+.06*sin(vUv.y*900.);}
 c+=vec3(.55,.03,.0)*uHit*smoothstep(.3,.95,r);c=c*uFade+(h12(gl_FragCoord.xy+fract(uT)*61.)-.5)*.0055;o=vec4(c,l);}`, { uStyle: U.uStyle, t: { value: null }, b: { value: null }, a: { value: null }, uE: { value: 1 }, uT: U.uTime, uFade: { value: 1 }, uHit: { value: 0 }, uAO: { value: 1 }, uSh: { value: 1 }, uAsp: { value: 1 }, uView: { value: 0 }, uSP: { value: new THREE.Vector3() }, uSC: U.uSunCol, uRain: U.uRain, uUnder: U.uUnder });
    this.fxaa = fsMat(`out vec4 o;uniform sampler2D t;uniform vec2 px,uTh;float L(vec2 p){return dot(texture(t,p).rgb,vec3(.299,.587,.114));}
void main(){vec2 p=vUv;float m=L(p),nw=L(p+vec2(-1,1)*px),ne=L(p+px),sw=L(p-px),se=L(p+vec2(1,-1)*px);float mn=min(m,min(min(nw,ne),min(sw,se))),mx=max(m,max(max(nw,ne),max(sw,se)));vec3 c=texture(t,p).rgb;if(mx-mn<max(uTh.x,mx*uTh.y)){o=vec4(c,1);return;}
 vec2 d=vec2(-((nw+ne)-(sw+se)),((nw+sw)-(ne+se)));d.y=-d.y;d=vec2(-((nw+ne)-(sw+se)),(nw+sw)-(ne+se))*vec2(-1,-1)*vec2(1,-1)*-1.;float rd=max((nw+ne+sw+se)*.03125,.0078);float k=1./(min(abs(d.x),abs(d.y))+rd);d=clamp(d*k,-8.,8.)*px;
 vec3 A=.5*(texture(t,p+d*(1./3.-.5)).rgb+texture(t,p+d*(2./3.-.5)).rgb);vec3 B=A*.5+.25*(texture(t,p-d*.5).rgb+texture(t,p+d*.5).rgb);float l=dot(B,vec3(.299,.587,.114));o=vec4(l<mn||l>mx?A:B,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, /* avec MSAA, seuls les contours francs restent à lisser : les détails fins gardent leur piqué */ uTh: { value: samples ? new THREE.Vector2(0.09, 0.2) : new THREE.Vector2(0.035, 0.12) } });
    // Agrandissement à noyau orienté selon les contours : algorithme EASU d'AMD FidelityFX Super Resolution 1 (licence MIT).
    this.easu = fsMat(`precision highp float;out vec4 o;uniform sampler2D t;uniform vec2 uIn,uOut;
vec3 F(ivec2 p){return texelFetch(t,clamp(p,ivec2(0),ivec2(uIn)-1),0).rgb;}float Y(vec3 c){return c.g+.5*(c.r+c.b);}
void tap(inout vec3 C,inout float W,vec2 f,vec2 d,vec2 l,float lob,float clp,vec3 c){vec2 v=vec2(dot(f,d),dot(f,vec2(-d.y,d.x)))*l;float d2=min(dot(v,v),clp);float b=.4*d2-1.,a=lob*d2-1.;b*=b;a*=a;b=1.5625*b-.5625;float w=b*a;C+=c*w;W+=w;}
void dirn(inout vec2 D,inout float L,float w,float a,float b,float c,float d,float e){float dc=d-c,cb=c-b,lx=max(abs(dc),abs(cb)),dx=d-b;D.x+=dx*w;lx=lx>0.?clamp(abs(dx)/lx,0.,1.):0.;L+=lx*lx*w;float ec=e-c,ca=c-a,ly=max(abs(ec),abs(ca)),dy=e-a;D.y+=dy*w;ly=ly>0.?clamp(abs(dy)/ly,0.,1.):0.;L+=ly*ly*w;}
void main(){vec2 pp=vUv*uIn-.5,fp=floor(pp);pp-=fp;ivec2 q=ivec2(fp);
 vec3 f=F(q),g=F(q+ivec2(1,0)),j=F(q+ivec2(0,1)),k=F(q+ivec2(1,1));vec3 mn=min(min(f,g),min(j,k)),mx=max(max(f,g),max(j,k));vec3 df=mx-mn;
 if(max(df.r,max(df.g,df.b))<.02){o=vec4(mix(mix(f,g,pp.x),mix(j,k,pp.x),pp.y),1.);return;}
 vec3 b=F(q+ivec2(0,-1)),c=F(q+ivec2(1,-1)),e=F(q+ivec2(-1,0)),h=F(q+ivec2(2,0)),i=F(q+ivec2(-1,1)),l=F(q+ivec2(2,1)),n=F(q+ivec2(0,2)),r=F(q+ivec2(1,2));
 float bL=Y(b),cL=Y(c),eL=Y(e),fL=Y(f),gL=Y(g),hL=Y(h),iL=Y(i),jL=Y(j),kL=Y(k),lL=Y(l),nL=Y(n),rL=Y(r);vec2 D=vec2(0);float L=0.;
 dirn(D,L,(1.-pp.x)*(1.-pp.y),bL,eL,fL,gL,jL);dirn(D,L,pp.x*(1.-pp.y),cL,fL,gL,hL,kL);dirn(D,L,(1.-pp.x)*pp.y,fL,iL,jL,kL,nL);dirn(D,L,pp.x*pp.y,gL,jL,kL,lL,rL);
 float R=dot(D,D);bool z=R<3.0517578e-5;D=z?vec2(1,0):D*inversesqrt(R);L*=.5;L*=L;float st=dot(D,D)/max(abs(D.x),abs(D.y));vec2 l2=vec2(1.+(st-1.)*L,1.-.5*L);float lob=.5-.29*L,clp=1./lob;
 vec3 C=vec3(0);float W=0.;tap(C,W,vec2(0,-1)-pp,D,l2,lob,clp,b);tap(C,W,vec2(1,-1)-pp,D,l2,lob,clp,c);tap(C,W,vec2(-1,1)-pp,D,l2,lob,clp,i);tap(C,W,vec2(0,1)-pp,D,l2,lob,clp,j);tap(C,W,-pp,D,l2,lob,clp,f);tap(C,W,vec2(-1,0)-pp,D,l2,lob,clp,e);tap(C,W,vec2(1,1)-pp,D,l2,lob,clp,k);tap(C,W,vec2(2,1)-pp,D,l2,lob,clp,l);tap(C,W,vec2(2,0)-pp,D,l2,lob,clp,h);tap(C,W,vec2(1,0)-pp,D,l2,lob,clp,g);tap(C,W,vec2(1,2)-pp,D,l2,lob,clp,r);tap(C,W,vec2(0,2)-pp,D,l2,lob,clp,n);
 o=vec4(min(mx,max(mn,C/W)),1.);}`, { t: { value: null }, uIn: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() } });
    // Accentuation bornée par le contraste local (RCAS, même origine), puis grain à la définition de l'écran.
    this.rcas = fsMat(GLSL_NOISE + `out vec4 o;uniform sampler2D t;uniform vec2 px;uniform float uS,uT;
void main(){vec3 e=texture(t,vUv).rgb,b=texture(t,vUv+vec2(0,-1)*px).rgb,d=texture(t,vUv+vec2(-1,0)*px).rgb,f=texture(t,vUv+vec2(1,0)*px).rgb,h=texture(t,vUv+vec2(0,1)*px).rgb;
 vec3 mn=min(min(b,d),min(f,h)),mx=max(max(b,d),max(f,h));vec3 a=min(mn,e)/max(4.*mx,vec3(1e-4)),c=(1.-max(mx,e))/min(4.*mn-4.,vec3(-1e-4));vec3 q=max(-a,c);float w=max(-.1875,min(max(q.r,max(q.g,q.b)),0.))*uS;
 vec3 r=(w*(b+d+f+h)+e)/(4.*w+1.);r+=(h12(gl_FragCoord.xy+fract(uT)*61.)-.5)*.011;o=vec4(r,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, uS: { value: 0.7 }, uT: U.uTime });
  }
  private sized = '';
  /** w, h : définition de calcul ; ow, oh : définition de l'écran. */
  resize(w: number, h: number, ow = w, oh = h) {
    /* mêmes tailles : rien à refaire, un changement de palier ne coûte alors aucune saccade */ const key = [w, h, ow, oh, this.samples, this.ssao].join(); if (key === this.sized) return; this.sized = key;
    this.outW = ow; this.outH = oh; if (this.samples) this.fxaa.uniforms.uTh.value.set(0.09, 0.2); else this.fxaa.uniforms.uTh.value.set(0.035, 0.12); this.ldr2?.dispose(); this.big?.dispose(); this.big = null; this.hdr?.dispose(); this.hdr?.depthTexture?.dispose(); this.ao?.dispose(); this.ao2?.dispose(); this.ldr?.dispose(); this.bl.forEach(b => b.dispose());
    /* la profondeur n'est recopiée que si l'ombrage de contact la lit */ this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, ...(this.ssao ? { depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) } : { resolveDepthBuffer: false }) });
    const hw = w >> 1, hh = h >> 1; this.ao = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false }); this.ao2 = this.ao.clone(); this.ldr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.ldr2 = this.ldr.clone(); if (w < ow * 0.985) this.big = new THREE.WebGLRenderTarget(ow, oh, { depthBuffer: false });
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
    this.pass(r, this.comp, this.ldr); const img = this.cine ? this.cine(r, this.ldr, this.hdr, c.uSP.value) : this.ldr; this.fxaa.uniforms.t.value = img.texture; this.fxaa.uniforms.px.value.set(1 / w, 1 / h); this.pass(r, this.fxaa, this.ldr2); let last = this.ldr2;
    if (this.big) { const u = this.easu.uniforms; u.t.value = last.texture; u.uIn.value.set(w, h); u.uOut.value.set(this.outW, this.outH); this.pass(r, this.easu, this.big); last = this.big; }
    const u = this.rcas.uniforms; u.t.value = last.texture; u.px.value.set(1 / last.width, 1 / last.height); u.uS.value = this.sharp; this.pass(r, this.rcas, null); r.autoClear = ac;
  }
}
