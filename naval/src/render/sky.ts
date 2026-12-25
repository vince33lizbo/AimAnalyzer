import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GLSL_FOG, GLSL_NOISE, GLSL_PANO, U, pick } from './glsl';
import { fsMat } from './fftgpu';
import { DEG, lerp, sat, smooth } from '../sim/core';

export interface SkyParams { cover: number; storm: number; vis: number; cirrus: number }
const ATMO = /* glsl */`
const float RE=6371e3;const vec3 BR=vec3(5.8,13.5,33.1)*1e-6;const vec3 BO=vec3(.65,1.881,.085)*1e-6;uniform float uMie;
vec3 dens(float h){return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25e3)/15e3));}
vec3 ext(vec3 o){return BR*o.x+vec3(uMie*1.1)*o.y+BO*o.z;}
float shell(float mu,float h){float b=RE*mu,c=2.*RE*h+h*h;return c/(b+sqrt(b*b+c));}
vec3 trans(float h,float mu){ // transmittance depuis l'altitude h
 float r=RE+h;float disc=mu*mu*r*r-(r*r-RE*RE);if(mu<0.&&disc>0.)return vec3(0);
 float c=2.*RE*(60e3-h);float b=r*mu;float t=c/(b+sqrt(max(b*b+c,0.)));vec3 od=vec3(0);float ds=t/8.;
 for(int i=0;i<8;i++){float s=(float(i)+.5)*ds;float hh=sqrt(r*r+s*s+2.*r*s*mu)-RE;od+=dens(max(hh,0.))*ds;}return exp(-ext(od));}
float hg(float c,float g){return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*c,1.5));}
vec3 atmo(vec3 d,vec3 L,vec3 E,out vec3 T){
 float mu=max(d.y,.0005);float t=shell(mu,60e3);t=min(t,900e3);float c=dot(d,L);float pr=.0597*(1.+c*c),pm=hg(c,.78)*.7+hg(c,.3)*.3;
 vec3 od=vec3(0),S=vec3(0);float pt=0.;
 for(int i=0;i<18;i++){float u=(float(i)+1.)/18.;float nt=t*u*u;float ds=nt-pt;float s=(nt+pt)*.5;pt=nt;
  float h=s*mu+s*s*(1.-mu*mu)/(2.*RE);vec3 dn=dens(h);od+=dn*ds*.5;vec3 Tv=exp(-ext(od));od+=dn*ds*.5;
  float sm=L.y+s*dot(vec2(d.x,d.z),vec2(L.x,L.z))/RE;vec3 Ts=trans(h,sm);
  vec3 ms=mix(vec3(.10,.11,.13),vec3(.13),.3)*smoothstep(-.12,.25,sm)*mix(Ts,vec3(1),.35);
  S+=Tv*((BR*dn.x*pr+uMie*dn.y*pm)*Ts+(BR*dn.x+uMie*dn.y)*ms*.65)*ds;}
 T=exp(-ext(od));return S*E;}
`;
const E0 = 20;
/** Transmittance solaire au niveau de la mer (même modèle que le shader, côté CPU). */
export function sunTransmittance(mu: number, mie = 5e-6): THREE.Color {
  const RE = 6371e3, H = 60e3; if (mu < -0.02) return new THREE.Color(0, 0, 0); const b = RE * mu, c = 2 * RE * H, t = c / (b + Math.sqrt(b * b + c)); let r = 0, m = 0, o = 0; const n = 24;
  for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) ** 2 * t, ds = t * (((i + 1) / n) ** 2 - (i / n) ** 2), h = Math.max(0, s * mu + (s * s * (1 - mu * mu)) / (2 * RE)); r += Math.exp(-h / 8000) * ds; m += Math.exp(-h / 1200) * ds; o += Math.max(0, 1 - Math.abs(h - 25e3) / 15e3) * ds; }
  const f = (br: number, bo: number) => Math.exp(-(br * 1e-6 * r + mie * 1.1 * m + bo * 1e-6 * o)); return new THREE.Color(f(5.8, 0.65), f(13.5, 1.881), f(33.1, 0.085));
}

export class Sky {
  pano: THREE.WebGLRenderTarget[]; blend: THREE.WebGLRenderTarget; envRT: THREE.WebGLRenderTarget; private probe: THREE.WebGLRenderTarget;
  private quad = new FullScreenQuad(); private mat: THREE.ShaderMaterial; private mixM: THREE.ShaderMaterial; private envM: THREE.ShaderMaterial; private probeM: THREE.ShaderMaterial;
  /** voir Engine.drift */ drift: THREE.Vector2 | null = null; dome: THREE.Mesh; private from = 0; private to = 1; private build = 2; private tile = 0; private fade = 1; private noise: THREE.WebGL3DRenderTarget;
  pmrem: THREE.PMREMGenerator; private pmTarget: THREE.WebGLRenderTarget | null = null; private reading = false;
  sun = new THREE.Vector3(); moon = new THREE.Vector3(); sunIsMoon = false; hour = 10; params: SkyParams = { cover: 0.4, storm: 0, vis: 40000, cirrus: 0.4 }; avgLum = 1; elev = 0;
  /** `tiles` : nombre d'images sur lesquelles étaler le calcul des nuages. */
  constructor(private r: THREE.WebGLRenderer, public W: number, public H: number, private tiles: number, steps: number) {
    const mk = (w: number, h: number, mip: boolean) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, generateMipmaps: mip, depthBuffer: false });
    this.pano = [mk(W, H, false), mk(W, H, false), mk(W, H, false)]; this.blend = mk(1024, 256, true); this.envRT = mk(256, 128, false); this.probe = mk(8, 4, false);
    this.noise = new THREE.WebGL3DRenderTarget(64, 64, 64, { depthBuffer: false }); const nt = this.noise.texture as THREE.Data3DTexture; nt.wrapS = nt.wrapT = nt.wrapR = THREE.RepeatWrapping; nt.minFilter = nt.magFilter = THREE.LinearFilter;
    const nm = fsMat(`out vec4 o;uniform float uZ;
vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float wor(vec3 p,float n){p*=n;vec3 i=floor(p),f=fract(p);float d=1.;for(int a=-1;a<2;a++)for(int b=-1;b<2;b++)for(int c=-1;c<2;c++){vec3 g=vec3(a,b,c);vec3 q=g+h3(mod(i+g,n)+n*7.)-f;d=min(d,dot(q,q));}return 1.-sqrt(d);}
float grd(vec3 p,float n){p*=n;vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);float s=0.;for(int a=0;a<8;a++){vec3 c=vec3(a&1,(a>>1)&1,(a>>2)&1);vec3 g=h3(mod(i+c,n)+n*3.)*2.-1.;vec3 w=mix(1.-u,u,c);s+=dot(g,f-c)*w.x*w.y*w.z;}return s;}
void main(){vec3 p=vec3(vUv,uZ);float pf=0.,a=.5;for(int i=0;i<4;i++){pf+=a*grd(p,4.*exp2(float(i)));a*=.55;}pf=clamp(pf*1.1+.5,0.,1.);
 float w1=wor(p,4.)*.625+wor(p,8.)*.25+wor(p,16.)*.125,w2=wor(p,8.)*.625+wor(p,16.)*.25+wor(p,28.)*.125,w3=wor(p,14.)*.7+wor(p,28.)*.3;
 float pw=clamp((pf-(1.-w1)*-1.*0.)/(1.),0.,1.);pw=clamp(mix(pf,w1,.45)+ (w1-.5)*.35,0.,1.);o=vec4(pw,w2,w3,pf);}`, { uZ: { value: 0 } });
    this.quad.material = nm; for (let i = 0; i < 64; i++) { nm.uniforms.uZ.value = (i + 0.5) / 64; r.setRenderTarget(this.noise, i); this.quad.render(r); }
    this.mat = fsMat(ATMO + GLSL_NOISE + `out vec4 o;uniform sampler3D uN;uniform vec3 uS,uM,uES,uEM;uniform float uStyle,uCover,uStorm,uVis,uCirrus;uniform vec2 uOff;
float cbase(){return mix(1100.,600.,uStorm);}float ctop(){return mix(3000.,5200.,uStorm);}
float cd(vec3 p,float h,bool hi){float a=(h-cbase())/(ctop()-cbase());if(a<0.||a>1.)return 0.;
 vec2 w=p.xz+uOff;float big=texture(uN,vec3(w/42000.,.37)).a;float mid=texture(uN,vec3(w/17000.,.71)).a;float cov=clamp(uCover*1.25-.2-uStyle*.05+(big-.5)*1.5*(1.-uStorm*.8)+(mid-.5)*.9*(1.-uStorm*.6),0.,1.);
 float topv=mix(.35,1.,smoothstep(.35,.95,cov));float prof=smoothstep(0.,.09,a)*smoothstep(topv,topv*.45,a);
 vec4 n=texture(uN,vec3(w.x,h*1.15,w.y)/5200.);float base=mix(n.r,n.g,.25)*prof;float d=clamp((base-(1.-cov)*.82)/(uStyle>.5?.16:.30),0.,1.);if(d<=0.)return 0.;
 if(hi){vec4 e=texture(uN,vec3(w.x,h,w.y)/1150.+.31);float er=mix(1.-(e.g*.6+e.b*.4),e.g*.6+e.b*.4,clamp(a*5.,0.,1.));float ek=uStyle>.5?.24:.42;d=clamp((d-(1.-er)*ek)/(1.-ek),0.,1.);}
 if(uStyle>.5)d=smoothstep(.02,.4,d)*1.25; // masses sculptées à bord franc
 return d*mix(.018,.05,uStorm)*mix(.7,1.4,a);}
float lod(vec3 p,float h,vec3 L){float s=0.,t=0.,ds=90.;for(int i=0;i<5;i++){vec3 q=p+L*(t+ds*.5);s+=cd(q,h+L.y*(t+ds*.5),i<2)*ds;t+=ds;ds*=1.9;}return s;}
void main(){float el=pow(clamp((vUv.y-.002)/.996,0.,1.),2.)*1.5707963;float az=vUv.x*6.2831853;vec3 d=vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el));
 vec3 T,T2;vec3 sky=atmo(d,uS,uES,T)+atmo(d,uM,uEM,T2);sky+=vec3(.0011,.0016,.0030)*(1.+.5*(1.-d.y))*T;
 vec3 zen=atmo(vec3(0,1,0),uS,uES,T2);zen+=atmo(vec3(0,1,0),uM,uEM,T2)+vec3(.0011,.0016,.0030);
 if(uStyle>.5){float l0=dot(sky,vec3(.25,.6,.15));float zl=dot(zen,vec3(.25,.6,.15));sky=max(mix(vec3(l0),sky,1.35),0.)*vec3(.93,1.03,1.04)/(1.+max(l0-zl*2.,0.)/(zl*5.));}
 vec3 L=uS.y>-.06?uS:uM;vec3 EL=uS.y>-.06?uES*trans(2500.,uS.y+.028):uEM*trans(2500.,uM.y);
 float t0=shell(max(d.y,.0),cbase()),t1=min(shell(max(d.y,.0),ctop()),t0+34e3);float Tr=1.;vec3 C=vec3(0);float c=dot(d,L);float ph=mix(hg(c,.72),hg(c,-.18),.42)+.02;float tw=0.,wd=0.;
 // cirrus haute altitude
 float tc=shell(max(d.y,.0),8500.);vec2 cp=(d.xz*tc+uOff*1.6)/vec2(26000.,9000.);float ci=smoothstep(.42,.95,fbm2(cp*1.3+fbm2(cp*3.)*1.2))*uCirrus*smoothstep(.015,.14,d.y);
 vec3 cic=EL*(hg(c,.6)*1.1+.05)+zen*.5;float cia=ci*.55;
 if(uCover>.01&&t0<115e3){const int NS=${steps};float dt=(t1-t0)/float(NS);float t=t0+dt*h12(gl_FragCoord.xy+.5);float od=0.;bool hit=false;
  for(int i=0;i<NS;i++){float h=t*d.y+t*t*(1.-d.y*d.y)/(2.*RE);vec3 p=d*t;float de=cd(p,h,true);
   if(uStyle>.5&&!hit&&de>1e-5){hit=true; // surface du nuage cherchée par dichotomie : bord net et sans grain
    float a0=max(t-dt,t0),b0=t;for(int k=0;k<4;k++){float m=(a0+b0)*.5;if(cd(d*m,m*d.y+m*m*(1.-d.y*d.y)/(2.*RE),true)>1e-5)b0=m;else a0=m;}t=b0+70.;h=t*d.y+t*t*(1.-d.y*d.y)/(2.*RE);p=d*t;de=max(cd(p,h,true),.004);}
   if(de>1e-5){float ls=lod(p,h,L);float a=clamp((h-cbase())/(ctop()-cbase()),0.,1.);
    // diffusion multiple approchée (octaves de Wrenninge)
    float ms=0.,at=1.,bt=1.;for(int k=0;k<3;k++){ms+=at*exp(-ls*bt)*mix(ph,.0796,float(k)*.45);at*=.55;bt*=.28;}
    float pow_=1.-exp(-ls*2.-de*120.);vec3 am=(zen*.85+EL*.018*max(L.y+.1,0.))*mix(.35,1.,a);vec3 S=EL*ms*mix(1.,pow_*1.6,.45)*1.5+am*.9;if(uStyle>.5)S=EL*vec3(1.08,1.,.88)*ms*2.5+am*vec3(.94,.9,1.16); // lumière dorée, ombres lilas
    float dT=exp(-de*dt);C+=Tr*S*(1.-dT);tw+=t*Tr*(1.-dT);wd+=Tr*(1.-dT);Tr*=dT;if(Tr<.01)break;}
   t+=dt;}}
 float dist=wd>0.?tw/wd:1e5;float aer=exp(-dist/52e3);vec3 base=mix(sky,cic,cia*(1.-0.));
 vec3 col=base*Tr+mix(sky*(1.-Tr),C,aer);
 // brume basse : l'horizon converge vers la couleur du brouillard
 float hz=3./uVis*340./max(d.y+.006,.006);vec3 hc=atmo(normalize(vec3(d.x,.09,d.z)),uS,uES,T2)+atmo(normalize(vec3(d.x,.09,d.z)),uM,uEM,T2);
 vec2 up=d.xz*t0+uOff;float und=fbm2(up/5200.+fbm2(up/9000.)*1.6)*.65+fbm2(up/1700.+4.)*.35;col*=mix(1.,.22+1.5*smoothstep(.3,.68,und),clamp(uCover*1.4-.55,0.,1.)*(1.-Tr));
 float g=dot(hc,vec3(.3,.5,.2));hc=mix(hc,vec3(g),.35+.4*uCover)*mix(1.,.36,uStorm)*mix(1.,.72,uCover*uCover);if(uStyle>.5)hc/=1.+max(g-dot(zen,vec3(.3,.5,.2))*2.,0.)/(dot(zen,vec3(.3,.5,.2))*5.);float f=(1.-exp(-hz*.55));
 col=mix(col,hc,f);o=vec4(col,Tr*(1.-cia*.8)*exp(-hz));}`, { uStyle: U.uStyle, uMie: { value: 5e-6 }, uN: { value: nt }, uS: { value: this.sun }, uM: { value: this.moon }, uES: { value: new THREE.Vector3(E0, E0, E0) }, uEM: { value: new THREE.Vector3(0.05, 0.062, 0.085) }, uCover: { value: 0.4 }, uStorm: { value: 0 }, uVis: { value: 40000 }, uCirrus: { value: 0.4 }, uOff: { value: new THREE.Vector2() } });
    this.mixM = fsMat(`out vec4 o;uniform sampler2D uA,uB;uniform float uK;void main(){o=mix(texture(uA,vUv),texture(uB,vUv),uK);o.rgb=min(o.rgb,vec3(60.));}`, { uA: { value: null }, uB: { value: null }, uK: { value: 0 } });
    this.envM = fsMat(GLSL_PANO + `out vec4 o;uniform vec3 uWater,uAmb,uSunCol,uSunDir;void main(){float ph=(vUv.x-.5)*6.2831853,th=(vUv.y-.5)*3.14159265;vec3 d=vec3(cos(ph)*cos(th),sin(th),sin(ph)*cos(th));
 vec3 c;if(d.y>=0.)c=skyAt(d,1.);else{vec3 r=vec3(d.x,-d.y,d.z);float F=.02+.98*pow(1.-r.y,5.);c=skyAt(normalize(r+vec3(0,.1,0)),4.)*F*.8+uWater*(uAmb*2.2+uSunCol*max(uSunDir.y,0.)*.5)*1.4;}o=vec4(c,1.);}`, pick('uPano', 'uWater', 'uAmb', 'uSunCol', 'uSunDir'));
    this.probeM = fsMat(GLSL_PANO + `out vec4 o;void main(){vec3 s=vec3(0);if(vUv.y<.25){float a=vUv.x*6.2831853;o=vec4(skyAt(vec3(sin(a),.04,-cos(a)),4.),1.);return;}
 for(int i=0;i<16;i++)for(int j=0;j<6;j++){float a=(float(i)+.5)*.392699;float y=(float(j)+.5)/6.;float r=sqrt(1.-y);s+=skyAt(vec3(sin(a)*r,sqrt(y),-cos(a)*r),4.);}o=vec4(s/96.,1.);}`, pick('uPano'));
    this.dome = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth,
      uniforms: { ...pick('uSunDir', 'uTime', 'uFlash', 'uFlashDir', 'uUnder', 'uWater', 'uAmb', 'uSunCol', 'uPano', 'uFog'), uA: { value: null }, uB: { value: null }, uK: { value: 0 }, uIP: { value: new THREE.Matrix4() }, uS: { value: this.sun }, uM: { value: this.moon }, uSD: { value: new THREE.Color() }, uSid: { value: 0 } },
      vertexShader: `uniform mat4 uIP;out vec3 vD;void main(){gl_Position=vec4(position.xy,1.,1.);vec4 a=uIP*vec4(position.xy,-1.,1.),b=uIP*vec4(position.xy,1.,1.);vD=b.xyz/b.w-a.xyz/a.w;}`,
      fragmentShader: `precision highp float;in vec3 vD;layout(location=0) out vec4 o;uniform sampler2D uA,uB;uniform float uK,uTime,uFlash,uSid;uniform vec3 uS,uM,uSD,uFlashDir;${GLSL_NOISE}${GLSL_PANO}${GLSL_FOG}
void main(){vec3 d=normalize(vD);vec3 wg=uWater*(uAmb*1.25+uSunCol*max(uSunDir.y,0.)*.25);
 if(uUnder>.5){o=vec4(wg*exp(min(cameraPosition.y,0.)*.016)*(1.+1.2*max(d.y,0.)-.55*max(-d.y,0.)),1.);return;}
 if(d.y<0.){float ds=min(cameraPosition.y/max(-d.y,1e-5),2e5);o=vec4(fogAt(wg,cameraPosition+d*ds,cameraPosition),1.);return;}
 d.y=max(d.y,.005);vec2 uv=panoUV(d);vec4 p=mix(textureLod(uA,uv,0.),textureLod(uB,uv,0.),uK);vec3 c=p.rgb;float tr=p.a*p.a;
 float cs=dot(d,uS);float dd=acos(clamp(cs,-1.,1.));float ld=1.-pow(clamp(dd/.0052,0.,1.),2.);
 c+=uSD*tr*(smoothstep(.0056,.0048,dd)*(.4+.6*sqrt(max(ld,0.)))*900.+exp(-dd*42.)*2.+exp(-dd*9.)*.12);
 float md=acos(clamp(dot(d,uM),-1.,1.));if(md<.0062){vec3 t=normalize(cross(uM,vec3(0,1,0)));vec3 b=cross(t,uM);vec2 q=vec2(dot(d,t),dot(d,b))/.0062;vec3 n=vec3(q,sqrt(max(0.,1.-dot(q,q))));float l=.8+.2*n.z;float cr=.6+.55*fbm2(q*2.6+4.)-.25*smoothstep(.5,.7,vn2(q*3.+9.));c+=vec3(.75,.78,.82)*l*cr*tr*.55*smoothstep(1.,.93,length(q));}
 float night=smoothstep(.02,-.16,uS.y);if(night>0.){float ca=cos(uSid),sa=sin(uSid);vec3 s=vec3(d.x,d.y*.7-d.z*.714,d.y*.714+d.z*.7);s.xz=mat2(ca,-sa,sa,ca)*s.xz;
  vec3 g=s*330.;vec3 id=floor(g);vec3 h=vec3(h13(id),h13(id+7.),h13(id+19.));vec3 ce=id+.25+h*.5;float dl=length(cross(normalize(ce),g));float m=pow(h.x,34.);float tw=.75+.25*sin(uTime*(3.+h.y*5.)+h.z*40.);
  c+=night*tr*m*smoothstep(.36,.0,dl)*mix(vec3(1.,.8,.6),vec3(.7,.82,1.),h.y)*.85*tw;
  float mw=exp(-pow(dot(s,normalize(vec3(.4,.55,-.73)))*3.6,2.));c+=night*tr*mw*vec3(.0065,.0068,.0085)*(.3+1.6*pow(fbm3(s*5.),2.));}
 c+=uFlash*vec3(.75,.85,1.)*(pow(max(dot(d,uFlashDir),0.),14.)*5.+.25)*(1.-p.a);
 o=vec4(min(c,vec3(3000.)),1.);}` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 5;
    this.pmrem = new THREE.PMREMGenerator(r);
  }
  /** Position du soleil et de la lune selon l'heure locale (latitude ~40°N, déclinaison 12°). */
  setTime(hour: number) {
    this.hour = hour; const lat = 40 * DEG, dec = 12 * DEG;
    const at = (h: number, d: number, out: THREE.Vector3) => { const H = (h - 12) * 15 * DEG, y = Math.sin(lat) * Math.sin(d) + Math.cos(lat) * Math.cos(d) * Math.cos(H), e = -Math.cos(d) * Math.sin(H), n = Math.sin(d) * Math.cos(lat) - Math.cos(d) * Math.sin(lat) * Math.cos(H); out.set(e, y, -n).normalize(); };
    at(hour, dec, this.sun); at(hour + 11.2, -4 * DEG, this.moon); this.elev = Math.asin(this.sun.y);
    const mie = this.mat.uniforms.uMie.value as number, day = this.sun.y > -0.05, src = day ? this.sun : this.moon; this.sunIsMoon = !day;
    const T = sunTransmittance(Math.max(src.y, -0.02), mie), shade = lerp(1, 0.08, smooth(0.5, 0.98, this.params.cover)) * lerp(1, 0.5, this.params.storm) * Math.min(1, this.params.vis / 14000);
    const fade = day ? smooth(-0.045, 0.02, src.y) : smooth(0, 0.1, src.y);
    U.uSunDir.value.copy(src); if (U.uSunDir.value.y < 0.012) { U.uSunDir.value.y = 0.012; U.uSunDir.value.normalize(); }
    U.uSunCol.value.copy(T).multiplyScalar((day ? E0 : 0.075) * shade * fade); if (!day) U.uSunCol.value.lerp(new THREE.Color(0.6, 0.75, 1).multiplyScalar(U.uSunCol.value.g), 0.5);
    const du = (this.dome.material as THREE.ShaderMaterial).uniforms; du.uSD.value.copy(sunTransmittance(Math.max(this.sun.y, -0.02), mie)).multiplyScalar(this.sun.y > -0.03 ? 1 : 0); du.uSid.value = (hour / 24) * Math.PI * 2;
  }
  private syncParams(t: number) {
    const u = this.mat.uniforms, p = this.params; u.uCover.value = p.cover; u.uStorm.value = p.storm; u.uVis.value = p.vis; u.uCirrus.value = p.cirrus; u.uMie.value = lerp(4e-6, 2.4e-5, sat(12000 / p.vis));
    if (this.drift) u.uOff.value.copy(this.drift).multiplyScalar(-7.8); else u.uOff.value.set(-U.uWindV.value.x * 1.3 * t * 6, -U.uWindV.value.y * 1.3 * t * 6);
  }
  /** Calcul complet immédiat (chargement, changement brutal de scène). */
  rebuildNow(t: number) { this.syncParams(t); this.renderTiles(this.to, 0, 1); this.renderTiles(this.from, 0, 1); this.fade = 1; this.tile = 0; this.compose(); this.finish(); this.compose(); this.finish(); }
  private renderTiles(i: number, a: number, b: number) {
    const rt = this.pano[i], y0 = Math.floor(a * this.H), y1 = Math.floor(b * this.H); this.quad.material = this.mat; rt.scissorTest = true; rt.scissor.set(0, y0, this.W, y1 - y0);
    this.r.setRenderTarget(rt); const ac = this.r.autoClear; this.r.autoClear = false; this.quad.render(this.r); this.r.autoClear = ac; rt.scissorTest = false;
  }
  private compose() {
    const du = (this.dome.material as THREE.ShaderMaterial).uniforms, m = this.mixM.uniforms; m.uA.value = du.uA.value = this.pano[this.from].texture; m.uB.value = du.uB.value = this.pano[this.to].texture; m.uK.value = du.uK.value = smooth(0, 1, this.fade);
    this.quad.material = this.mixM; this.r.setRenderTarget(this.blend); this.quad.render(this.r); U.uPano.value = this.blend.texture;
  }
  env: THREE.Texture | null = null;
  private finish() { this.envStep(); this.pmStep(); this.probeStep(); }
  private envStep() { this.quad.material = this.envM; this.r.setRenderTarget(this.envRT); this.quad.render(this.r); this.envRT.texture.mapping = THREE.EquirectangularReflectionMapping; }
  private pmStep() { this.pmTarget = this.pmrem.fromEquirectangular(this.envRT.texture, this.pmTarget as any); this.env = this.pmTarget.texture; }
  private probeStep() {
    this.quad.material = this.probeM; this.r.setRenderTarget(this.probe); this.quad.render(this.r);
    if (!this.reading) { this.reading = true; const b = new Uint16Array(8 * 4 * 4); const done = () => { this.reading = false; const h = THREE.DataUtils.fromHalfFloat, a = [0, 0, 0], z = [0, 0, 0]; for (let i = 0; i < 8; i++) for (let k = 0; k < 3; k++) { z[k] += h(b[i * 4 + k]) / 8; a[k] += h(b[(16 + i) * 4 + k]) / 8; } U.uAmb.value.setRGB(a[0], a[1], a[2]); U.uHor.value.setRGB(z[0], z[1], z[2]); };
      if (!this.first) { this.first = true; this.r.readRenderTargetPixels(this.probe, 0, 0, 8, 4, b); done(); } else this.r.readRenderTargetPixelsAsync(this.probe, 0, 0, 8, 4, b).then(done, () => { this.reading = false; }); }
  }
  private first = false;
  update(t: number, dt: number, cam: THREE.Camera) {
    const old = this.r.getRenderTarget(); if (this.tile === 0) this.syncParams(t);
    this.renderTiles(this.build, this.tile / this.tiles, (this.tile + 1) / this.tiles); this.fade = Math.min(1, this.fade + 1 / this.tiles);
    if (++this.tile >= this.tiles) { const f = this.from; this.from = this.to; this.to = this.build; this.build = f; this.fade = 0; this.tile = 0; this.compose(); } else if (this.tile % 3 === 0 || this.tiles < 8) this.compose();
    else { const du = (this.dome.material as THREE.ShaderMaterial).uniforms; du.uK.value = smooth(0, 1, this.fade); }
    // Lumière ambiante : trois étapes à trois images différentes, car tout refaire d'un coup donnait un à-coup régulier.
    if (this.tiles < 16) { if (this.tile === 0) this.finish(); } else if (this.tile === 5) this.envStep(); else if (this.tile === 10) this.pmStep(); else if (this.tile === 15) this.probeStep();
    this.r.setRenderTarget(old); void dt; void cam;
  }
  syncDome(cam: THREE.Camera) { const m = (this.dome.material as THREE.ShaderMaterial).uniforms.uIP.value as THREE.Matrix4; m.copy(cam.projectionMatrixInverse).premultiply(new THREE.Matrix4().extractRotation(cam.matrixWorld)); }
}
