import * as THREE from 'three';
import { GLSL_FOG, GLSL_NOISE, GLSL_PANO, U, pick } from './glsl';
import { fsMat } from './fftgpu';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const K = 2.1, TOP = 65536, MAXP = 700;
/** Géométrie et ombrage de la surface : quadtree CDLOD instancié, sans fissure ni « popping ». */
export class OceanMesh {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial; private inst: THREE.InstancedBufferAttribute; private geo: THREE.InstancedBufferGeometry; private leaf: number;
  private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private box = new THREE.Box3(); private list: number[][] = []; foamTex: THREE.WebGLRenderTarget; count = 0;
  constructor(r: THREE.WebGLRenderer, public seg: number, leaf: number, aniso: number) {
    this.leaf = leaf; const g = (this.geo = new THREE.InstancedBufferGeometry()), n = seg + 1, pos = new Float32Array(n * n * 3), idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 3; pos[o] = i; pos[o + 2] = j; }
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); this.inst = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.inst);
    // Motif d'écume tuilable (cellules de Worley multi-échelles)
    this.foamTex = new THREE.WebGLRenderTarget(512, 512, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: aniso });
    const q = new FullScreenQuad(fsMat(GLSL_NOISE + `out vec4 o;float w(vec2 p,float n,float e){p*=n;vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){vec2 g=vec2(x,y);vec2 r=g+h22(mod(i+g,n)+n*3.7)-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}return smoothstep(0.,e,sqrt(b)-sqrt(a));}
float pn(vec2 p,float n){p*=n;vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(mod(i,n)),h12(mod(i+vec2(1,0),n)),f.x),mix(h12(mod(i+vec2(0,1),n)),h12(mod(i+vec2(1,1),n)),f.x),f.y);}
void main(){vec2 p=vUv;vec2 wp=p+vec2(pn(p,5.),pn(p+.5,5.))*.09-.045+vec2(pn(p,16.),pn(p+.3,16.))*.03;wp=fract(wp);
 float a=1.-w(wp,7.,.28),b=1.-w(wp,17.,.30),c=1.-w(wp,38.,.42);float low=pn(p,4.)*.55+pn(p,9.)*.3+pn(p,23.)*.15;float f=max(a*.95,max(b*.8,c*.62));
 o=vec4(f,low,pn(p,64.)*.5+pn(p,120.)*.5,1.-w(wp,60.,.6));}`, {}));
    r.setRenderTarget(this.foamTex); q.render(r); r.setRenderTarget(null);
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
      uniforms: { ...pick('uTime', 'uSunDir', 'uSunCol', 'uPano', 'uAmb', 'uHor', 'uFog', 'uUnder', 'uWater', 'uDisp', 'uDeriv', 'uCasL', 'uChop', 'uMss', 'uWindV', 'uDrift', 'uSeaH', 'uHMap', 'uHSize', 'uRain', 'uNuke', 'uNukeL', 'uStyle'),
        uSeg: { value: seg }, uFoam: { value: this.foamTex.texture }, uW0: { value: null }, uW1: { value: null }, uR0: { value: new THREE.Vector4(0, 0, 1, 0) }, uR1: { value: new THREE.Vector4(0, 0, 1, 0) },
        uRef: { value: null }, uRefM: { value: new THREE.Matrix4() }, uRefOn: { value: 0 }, uCov: { value: 0 }, uShM: { value: new THREE.Matrix4() }, uShT: { value: null }, uShOn: { value: 0 }, uDetail: { value: 1 } },
      vertexShader: `precision highp float;in vec3 aP;out vec3 vW;out vec2 vP;out float vSh;out vec4 vVe;${GLSL_PANO}${GLSL_FOG}uniform float uSeg,uChop,uHSize;uniform sampler2D uDisp[3];uniform vec3 uCasL;uniform sampler2D uHMap,uW0;uniform vec4 uR0,uNuke;
void main(){float s=aP.z,c=s/uSeg;vec2 g=position.xz;vec2 w=aP.xy+g*c;float dist=length(vec3(w.x,0.,w.y)-cameraPosition);
 float m=clamp((dist-(${(K + 1.45).toFixed(2)})*s)/(${(K * 2 - (K + 1.45)).toFixed(2)}*s),0.,1.);vec2 od=fract(g*.5)*2.;w=aP.xy+(g-od*m)*c;c*=1.+m;
 float dep=1e4;vec2 hu=w/uHSize+.5;if(all(greaterThan(hu,vec2(0)))&&all(lessThan(hu,vec2(1))))dep=-textureLod(uHMap,hu,0.).r;vSh=dep;float at=dep>=1e3?1.:pow(clamp(dep/28.,0.,1.),.7);
 vec3 D=textureLod(uDisp[0],w/uCasL.x,max(0.,log2(c*256./uCasL.x))).xyz*at;
 float l1=log2(c*256./uCasL.y);if(l1<6.)D+=textureLod(uDisp[1],w/uCasL.y,max(l1,0.)).xyz*(at*.8+.2);float l2=log2(c*256./uCasL.z);if(l2<5.)D+=textureLod(uDisp[2],w/uCasL.z,max(l2,0.)).xyz;
 vec2 ru=(w-uR0.xy)/uR0.z*vec2(1,-1)+.5;if(all(greaterThan(ru,vec2(.01)))&&all(lessThan(ru,vec2(.99))))D.y+=textureLod(uW0,ru,0.).g;
 if(uNuke.w>0.){float q=(length(w-uNuke.xy)-uNuke.z)/95.;D.y+=uNuke.w*exp(-min(q*q,40.))*at;}
 vP=w;vec3 p=vec3(w.x+D.x*uChop,D.y,w.y+D.z*uChop);if(dep<0.)p.y-=min(-dep*.2,3.);vW=p;vVe=uUnder>.5?vec4(0.):veil(p,cameraPosition); /* brume aux sommets : les mailles grandissent avec la distance, la différence ne se voit pas */ gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `precision highp float;precision highp sampler2DShadow;in vec3 vW;in vec2 vP;in float vSh;in vec4 vVe;layout(location=0) out vec4 o;
uniform float uStyle,uSeaH,uTime,uChop,uMss,uRain,uRefOn,uCov,uShOn,uDetail;uniform vec2 uWindV,uDrift;uniform sampler2D uDisp[3],uDeriv[3];uniform vec3 uCasL,uHor;uniform sampler2D uFoam,uW0,uW1,uRef;uniform vec4 uR0,uR1,uNuke,uNukeL;uniform mat4 uRefM,uShM;uniform sampler2DShadow uShT;
${GLSL_PANO}${GLSL_FOG}${GLSL_NOISE}
float shadow(vec3 p){if(uShOn<.5)return 1.;vec4 q=uShM*vec4(p,1.);vec3 s=q.xyz/q.w;if(any(lessThan(s,vec3(.002)))||any(greaterThan(s,vec3(.998))))return 1.;float a=0.;for(int i=0;i<4;i++){vec2 of=(vec2(i&1,i>>1)-.5)*.0022;a+=texture(uShT,vec3(s.xy+of,s.z-.0006));}return a*.25;}
void main(){vec3 V=cameraPosition-vW;float dist=length(V);V/=dist;vec2 p=vP;
 float at=vSh>=1e3?1.:pow(clamp(vSh/28.,0.,1.),.7);
 vec2 gx=dFdx(p),gy=dFdy(p);vec2 fw=vec2(max(length(gx),length(gy)));vec3 lod=log2(max(fw.xxx*256./uCasL,vec3(1)));
 vec4 d0=texture(uDeriv[0],p/uCasL.x)*at,d1=texture(uDeriv[1],p/uCasL.y)*(at*.8+.2),d2=lod.z<(uStyle>.5?5.5:7.5)?textureGrad(uDeriv[2],p/uCasL.z,gx/uCasL.z,gy/uCasL.z):vec4(0);
 // Rafales : modulation basse fréquence des capillaires (« risées »)
 bool art=uStyle>.5;float gust=texture(uFoam,(p-uDrift*.6)/2300.).g;gust=art?gust:gust*.6+texture(uFoam,(p-uDrift*.45).yx/690.).g*.4;gust=smoothstep(.25,.72,gust);d2*=mix(.35,1.35,gust);d1*=mix(.8,1.12,gust);
 if(art){d2*=.38;d1*=.92;}
 vec2 s=vec2(d0.x+d1.x+d2.x,d0.y+d1.y+d2.y)/max(vec2(1.+uChop*(d0.z+d1.z)*.8,1.+uChop*(d0.w+d1.w)*.8),vec2(.35));
 float foam=texture(uDisp[0],p/uCasL.x).a*at*.9+texture(uDisp[1],p/uCasL.y).a*.75;float wf=0.,oil=0.;
 {vec2 a=(p-uR0.xy)/uR0.z*vec2(1,-1)+.5,b=(p-uR1.xy)/uR1.z*vec2(1,-1)+.5;float ka=1.-smoothstep(.42,.49,max(abs(a.x-.5),abs(a.y-.5))),kb=1.-smoothstep(.42,.49,max(abs(b.x-.5),abs(b.y-.5)));vec4 w=vec4(0);if(kb>0.&&ka<1.)w=texture(uW1,b)*kb;if(ka>0.)w=mix(w,texture(uW0,a),ka);wf=w.r;s+=w.ba;s*=1.-.45*clamp(wf,0.,1.);}
 if(uNuke.w>0.){vec2 e=p-uNuke.xy;float L=max(length(e),1.),q=(L-uNuke.z)/95.,g=exp(-min(q*q,40.))*at;s-=e/L*(2.*q/95.)*uNuke.w*g;wf+=min(uNuke.w*.16,1.1)*(smoothstep(.35,.95,g)+.55*smoothstep(0.,-3.,q)*smoothstep(-9.,-2.,q));}
 if(uRain>.02&&dist<160.){vec2 rs=vec2(0);for(int i=0;i<2;i++){vec2 q=p*(1.6+float(i)*.9)+float(i)*7.;vec2 id=floor(q),f=fract(q)-.5;float h=h12(id);float t=fract(uTime*1.4+h);vec2 c=(h22(id+floor(uTime*1.4+h))-.5)*.5;vec2 e=f-c;float r=length(e);rs+=e/max(r,.01)*sin((r-t*.45)*45.)*exp(-abs(r-t*.45)*22.)*(1.-t);}s+=rs*uRain*.5*(1.-dist/160.);}
 vec3 N=normalize(vec3(-s.x,1.,-s.y));bool under=cameraPosition.y<vW.y&&!gl_FrontFacing||uUnder>.5;
 // variance de pente perdue par le filtrage -> rugosité (l'éclat du soleil s'étale au loin)
 float lost=uMss*(.42*smoothstep(0.,6.,lod.z)+.38*smoothstep(0.,7.,lod.y)+.2*smoothstep(0.,7.,lod.x));float al2=clamp(.0012+lost*2.*mix(.5,1.2,gust),.0012,.3);float al=sqrt(al2);
 if(under){vec3 n=-N;vec3 I=-V;float c=max(dot(n,V),0.);vec3 g=waterGlow(cameraPosition.y);vec3 R=refract(I,n,1.333);float F=R==vec3(0)?1.:pow(1.-max(dot(R,-n),0.),5.)*.98+.02;vec3 sk=R==vec3(0)?vec3(0):skyAt(normalize(vec3(R.x,max(R.y,.02),R.z)),1.);
  float sp=R==vec3(0)?0.:pow(max(dot(normalize(R),uSunDir),0.),260.);vec3 col=mix(sk+uSunCol*sp*6.,g*1.3,F);col=mix(col,vec3(1)*(uAmb+uSunCol*.2)*.6,clamp(foam+wf,0.,1.)*.6);o=vec4(fogAt(col,vW,cameraPosition),1.);return;}
 float nv=dot(N,V);float nf=.02+sqrt(uMss)*.62*smoothstep(20.,700.,dist);if(nv<nf){N=normalize(N+V*(nf-nv));nv=nf;}else nv=mix(nv,sqrt(nv*nv+nf*nf),.5);
 float F=.02+.98*pow(1.-nv,5.*exp(-2.69*al))/(1.+22.7*pow(al,1.5));
 vec3 R=reflect(-V,N);R.y=abs(R.y);R=normalize(R+vec3(0,al*.35+.004,0));float sh=shadow(vW);
 float rl=clamp(log2(1.+al*42.),0.,6.);vec3 refl=skyAt(R,rl);
 if(uRefOn>.5){vec4 q=uRefM*vec4(vW.x,0.,vW.z,1.);if(q.w>0.){vec2 ru=q.xy/q.w*.5+.5;ru+=N.xz*vec2(-.25,.0)*min(1.,60./dist)+vec2(0.,-(abs(s.x)+abs(s.y))*.12*min(1.,80./dist));if(all(greaterThan(ru,vec2(.002)))&&all(lessThan(ru,vec2(.998)))){vec4 t=textureLod(uRef,ru,clamp(al*9.,0.,4.));refl=refl*(1.-t.a)+t.rgb;}}}
 vec3 H=normalize(V+uSunDir);float nh=max(dot(N,H),0.),nl=max(dot(N,uSunDir),0.),vh=max(dot(V,H),0.);float dd=nh*nh*(al2-1.)+1.;float D=al2/(3.14159*dd*dd);float G=.5/max(nl*sqrt(nv*nv*(1.-al2)+al2)+nv*sqrt(nl*nl*(1.-al2)+al2),1e-4);if(art){foam*=1.45;refl/=1.+dot(refl,vec3(.33))/(dot(uAmb,vec3(.33))*3.);}
 float gl=min(D*G*(.02+.98*pow(1.-vh,5.))*nl,260.);if(art)gl=.05*smoothstep(.25,.6,gl)+.12*smoothstep(1.2,2.4,gl)+.5*smoothstep(5.,14.,gl); /* reflet du soleil en touches franches */ vec3 spec=uSunCol*gl*sh;
 // Diffusion volumique : crêtes translucides à contre-jour
 float hgt=vW.y;float crest=clamp(hgt*.22+.35,0.,1.6);vec3 tint=vec3(.35,1.,.86);float back=pow(max(dot(V,-normalize(vec3(uSunDir.x,uSunDir.y*.4,uSunDir.z))),0.),4.);
 vec3 body;if(!art){body=uWater*(uAmb*1.25+uSunCol*(max(uSunDir.y,0.)*.24+.07*nl)*mix(.55,1.,sh))+uWater*tint*uSunCol*crest*(back*2.2+.07)*(1.-.6*max(uSunDir.y,0.))*pow(1.-max(N.y,0.)*.45,1.)*sh;
 float shallow=vSh<1e3?exp(-max(vSh,0.)*.13):0.;body=mix(body,vec3(.05,.21,.2)*(uAmb*1.2+uSunCol*max(uSunDir.y,0.)*.3),shallow*.75);}
 // Style peint : bleu profond vu d'en haut, turquoise lumineux dans les crêtes et la lumière rasante, lagon clair sur les hauts-fonds
 if(art){F*=.52;float sl=max(uSunDir.y,0.);vec3 li=uAmb*1.25+uSunCol*(sl*.26+.07*nl)*mix(.5,1.,sh);
  // grosse mer : le dégradé s'étire du creux à la crête, et les creux s'assombrissent, sinon les grandes vagues paraissent plates
  float big=smoothstep(4.,9.,uSeaH),up=hgt/max(uSeaH,1.);li*=mix(1.,clamp(1.+up*1.5,.45,1.7),big);
  float k=clamp(.2+hgt*mix(.42,1.1/max(uSeaH,1.),big)+big*.12+(1.-nv)*.3+(1.-N.y)*4.5,0.,1.);k*=k*(3.-2.*k);body=mix(vec3(.004,.065,.12),vec3(.02,.42,.42),k)*li;
  body+=vec3(.02,.34,.27)*uSunCol*sh*clamp(hgt*.34+.12,0.,1.)*(1.-N.y*.72)*(.1+1.3*back);
  float lag=vSh<1e3?exp(-max(vSh,0.)*.085):0.;body=mix(body,vec3(.075,.47,.42)*li,lag*.9);}
 // Écume
 // sans écume possible à cet endroit, on s'épargne ses six lectures : c'est le cas de presque toute la mer
 float cv=0.;float wv0=length(uWindV);if(foam+wf>.03||wv0>12.||vSh<9.){
 float t1=textureGrad(uFoam,p/27.,gx/27.,gy/27.).r,t2=textureGrad(uFoam,p/9.3+.37,gx/9.3,gy/9.3).r,t3=textureGrad(uFoam,p/70.,gx/70.,gy/70.).g;float pat=mix(t1*.62+t2*.42,.52,smoothstep(300.,2600.,dist)*.6);
 if(wv0>12.){float wv=length(uWindV);vec2 wd=uWindV/max(wv,.1);mat2 wm=mat2(wd.x,-wd.y,wd.y,wd.x);vec2 q=wm*p,qx=wm*gx,qy=wm*gy,ka=vec2(310.,17.),kb=vec2(120.,6.5);float st=textureGrad(uFoam,q/ka+t3*.12,qx/ka,qy/ka).g*.6+textureGrad(uFoam,q/kb,qx/kb,qy/kb).g*.4;foam+=smoothstep(12.,26.,wv)*smoothstep(.5,.78,st)*.5*at;}
 float shore=vSh<1e3?smoothstep(3.6,0.,vSh+sin(uTime*.55+t3*9.+p.x*.02)*1.1)*.9:0.;
 float fm=clamp(foam*mix(.75,1.2,t3),0.,1.);cv=smoothstep(1.-fm,1.-fm+.42,pat+.06);float wk=clamp(wf*1.15,0.,1.4)+shore;cv=max(cv,smoothstep(1.02-wk,1.55-wk,pat+.3));cv*=clamp(fm*3.+wk*3.,0.,1.);if(art)cv=smoothstep(.2,.7,cv);}
 vec3 foamC=vec3(.86,.9,.92)*(uAmb*1.05+uSunCol*(.31*max(dot(normalize(N+vec3(0,.6,0)),uSunDir),0.)+.05)*mix(.35,1.,sh));
 float aer=clamp(max(wf*.8,foam*.35),0.,.55);body=mix(body,vec3(.10,.30,.31)*(uAmb+uSunCol*max(uSunDir.y,0.)*.25),aer*.55);if(art)body=mix(body,vec3(.09,.5,.46)*(uAmb+uSunCol*max(uSunDir.y,0.)*.25),aer*.8); // bulles sous la surface
 vec3 col=mix(body,refl,F);float a=1.-(1.-F)*.82*mix(1.,0.,clamp(cv+aer,0.,1.))*(1.-smoothstep(90.,600.,dist));
 col=mix(body*(a>0.?(a-F)/max(1.-F,1e-3):0.)*(1.-F)+refl*F,foamC,cv)+spec*(1.-cv);a=mix(a,1.,cv);
 if(uNukeL.w>0.){vec3 Ln=uNukeL.xyz-vW;float ld=length(Ln);Ln/=ld;col+=vec3(1.,.5,.18)*uNukeL.w*(pow(max(dot(R,Ln),0.),14.)*(F*1.6+.05)+.03*max(dot(N,Ln),0.))/(1.+ld*ld*4e-8);}
 // Brouillard appliqué en prémultiplié
 vec4 vl=vVe;vec3 fc=vl.rgb;float tr=vl.a;o=vec4(col*tr+fc*mix(1.,1.,a),1.-(1.-a)*tr);}` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  /** Sélection du quadtree, triée du plus proche au plus lointain. */
  update(cam: THREE.Camera, amp: number) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm); const c = cam.position, L = this.list; L.length = 0; const leaf = this.leaf;
    const rec = (x: number, z: number, s: number) => {
      this.box.min.set(x - amp * 1.5, -amp - 3, z - amp * 1.5); this.box.max.set(x + s + amp * 1.5, amp + 3, z + s + amp * 1.5); if (!this.fr.intersectsBox(this.box)) return;
      const dx = Math.max(x - c.x, 0, c.x - x - s), dz = Math.max(z - c.z, 0, c.z - z - s), d = Math.hypot(dx, dz, c.y);
      if (s > leaf && d < K * s) { const h = s / 2; rec(x, z, h); rec(x + h, z, h); rec(x, z + h, h); rec(x + h, z + h, h); } else L.push([x, z, s, d]);
    };
    const gx = Math.floor(c.x / TOP) * TOP, gz = Math.floor(c.z / TOP) * TOP; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) rec(gx + i * TOP, gz + j * TOP, TOP);
    L.sort((a, b) => a[3] - b[3]); const n = Math.min(L.length, MAXP), a = this.inst.array as Float32Array; for (let i = 0; i < n; i++) { a[i * 3] = L[i][0]; a[i * 3 + 1] = L[i][1]; a[i * 3 + 2] = L[i][2]; }
    this.inst.needsUpdate = true; this.geo.instanceCount = this.count = n;
  }
}

/** Cartes de sillages (vue de dessus) : écume, relief et pentes, recalculées chaque image. */
export class WakeMaps {
  rt: THREE.WebGLRenderTarget[]; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1); private geo = new THREE.BufferGeometry(); private pos: Float32Array; private a: Float32Array; private b: Float32Array; private n = 0; private m = 0; private idx: Uint32Array; private MAX = 24000; private mat: THREE.ShaderMaterial;
  constructor(size: number) {
    this.rt = [0, 1].map(() => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4 }));
    this.pos = new Float32Array(this.MAX * 3); this.a = new Float32Array(this.MAX * 4); this.b = new Float32Array(this.MAX * 4);
    this.idx = new Uint32Array(this.MAX * 4); this.geo.setIndex(new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('aA', new THREE.BufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('aB', new THREE.BufferAttribute(this.b, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uTx: { value: 1 }, uTime: U.uTime },
      vertexShader: `in vec4 aA,aB;out vec4 vA,vB;out vec2 vP;uniform vec4 uD;void main(){vA=aA;vB=aB;vP=position.xz;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      fragmentShader: `precision highp float;in vec4 vA,vB;in vec2 vP;layout(location=0) out vec4 o;uniform float uTx,uTime;${GLSL_NOISE}
void main(){float kind=vB.w;float h=0.,f=0.;
 if(kind<.5){float y=abs(vA.x),d=vA.y,B=vA.z,u=vA.w;float age=vB.x,st=vB.y;float n=vn2(vP*.13)*.5+vn2(vP*.41)*.35+vn2(vP*1.3)*.15;float sp=clamp(u/12.,0.,1.6);
  float cw=B*(.42+.14*pow(max(d,0.),.33))*(.75+.5*n);float core=smoothstep(cw,cw*.45,y)*exp(-age/42.)*sp;float edge=exp(-pow((y-cw*.86)/(B*.16+.02*d),2.))*exp(-age/26.)*sp*.55;
  f=(core*mix(.40,.20,smoothstep(0.,22.,age))+edge*.62)*(.05+1.5*n*n*1.5)*st;
  float k=9.81/max(u*u,6.);float y0=B*.5+d*.31;float env=exp(-pow((y-y0)/(B*.35+d*.075),2.))*exp(-d/420.);float A=.045*u*u*.16*clamp(B/18.,.35,1.4)*st;h=A*env*sin(k*1.25*(d*.6+y*.8)*1.5)*smoothstep(0.,B,d);
  h+=A*.5*exp(-d/160.)*sin(k*d)*smoothstep(y0,y0*.4,y);f+=env*exp(-d/70.)*.75*smoothstep(4.,11.,u)*(.4+n)*st;h-=core*.18;}
 else if(kind<1.5){ // houle d'étrave et clapot le long de la coque : vA=(x/demi-largeur,z/demi-longueur,B,u)
  float x=abs(vA.x),z=vA.y,B=vA.z,u=vA.w,L=vB.x;float w=z<-.05?mix(1.,0.02,pow((-z-.05)/.95,1.9)):1.;float e=(x-w)*B*.5;float n=vn2(vP*.6+uTime*.9)*.6+vn2(vP*1.9-uTime*1.3)*.4;float sp=clamp(u/12.,0.,1.7);float inl=step(abs(z),1.);float bow=exp(-pow((z+.93)/.10,2.)),sho=exp(-pow((z+.55)/.22,2.));
  float wd=1.1+3.4*sp*(bow+.6*sho)+sp*1.3;float ed=smoothstep(-1.6,0.,e)*exp(-max(e,0.)/wd);f=ed*inl*(.10+sp*(.35+1.1*bow+.35*sho))*(.35+1.1*n)*vB.y;
  h=inl*vB.y*sp*sp*(.9*bow+.32*sho-.22*exp(-pow(z/.4,2.)))*exp(-max(e,0.)/(2.5+B*.16))*clamp(B/18.,.4,1.3);}
 else{ // disque d'écume (impact, explosion)
  float r=length(vA.xy);float a=vB.x;float n=vn2(vP*.35)*.55+vn2(vP*1.1)*.45;f=smoothstep(1.,.55,r)*vB.y*(.3+1.1*n);h=vB.z*sin(r*14.-a*5.)*smoothstep(1.,.3,r)*exp(-a*.7);}
 vec2 g=vec2(dFdx(h),-dFdy(h))/uTx;float m=1.;o=vec4(f,h,clamp(g,vec2(-.6),vec2(.6))*m);}` });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m); this.cam.up.set(0, 0, -1);
  }
  private beat = 0; private far = 0;
  begin() { this.n = this.m = 0; }
  private v(x: number, z: number, a0: number, a1: number, a2: number, a3: number, b0: number, b1: number, b2: number, b3: number) { const n = this.n++, k = n * 4, A = this.a, B = this.b; this.pos[n * 3] = x; this.pos[n * 3 + 2] = z; A[k] = a0; A[k + 1] = a1; A[k + 2] = a2; A[k + 3] = a3; B[k] = b0; B[k + 1] = b1; B[k + 2] = b2; B[k + 3] = b3; }
  /** Deux triangles entre quatre sommets déjà posés. */
  private face(a: number, b: number, c: number, d: number) { const I = this.idx; let m = this.m; I[m++] = a; I[m++] = b; I[m++] = c; I[m++] = a; I[m++] = c; I[m++] = d; this.m = m; }
  quad(p: [number, number, number[], number[]][]) { const n = this.n; if (n + 4 > this.MAX) return; for (const [x, z, a, b] of p) this.v(x, z, a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]); this.face(n, n + 1, n + 2, n + 3); }
  /** Sillage : points {x,z,dx,dz (perpendiculaire), d, u, age}. Trois sommets par point (bord, milieu, bord), partagés d'un tronçon à l'autre. */
  trail(pts: { x: number; z: number; px: number; pz: number; d: number; u: number; age: number }[], beam: number, strength: number) {
    const N = pts.length, n = this.n; if (N < 2 || n + N * 3 > this.MAX) return;
    for (let i = 0; i < N; i++) { const p = pts[i], w = beam * 1.4 + p.d * 0.48, st = strength * Math.min(1, (N - 1 - i) / 6), dx = p.px * w, dz = p.pz * w; this.v(p.x - dx, p.z - dz, w, p.d, beam, p.u, p.age, st, 0, 0); this.v(p.x, p.z, 0, p.d, beam, p.u, p.age, st, 0, 0); this.v(p.x + dx, p.z + dz, w, p.d, beam, p.u, p.age, st, 0, 0);
      if (i) { const k = n + i * 3; this.face(k - 2, k - 3, k, k + 1); this.face(k - 2, k - 1, k + 2, k + 1); } }
  }
  hull(x: number, z: number, h: number, L: number, B: number, u: number, st: number) {
    const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h), a = L / 2, m = 14 + B, c = (sx: number, sz: number): [number, number, number[], number[]] => { const lx = sx * (B / 2 + m), lz = sz * (a + m); return [x + rx * lx - fx * lz, z + rz * lx - fz * lz, [lx / (B / 2), lz / a, B, u], [L, st, 0, 1]]; };
    this.quad([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)]);
  }
  disc(x: number, z: number, r: number, st: number, age: number, amp: number) { const c = (a: number, b: number): [number, number, number[], number[]] => [x + a * r, z + b * r, [a, b, 0, 0], [age, st, amp, 2]]; this.quad([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)]); }
  render(r: THREE.WebGLRenderer, cx: number, cz: number, near: number, far: number, ocean: THREE.ShaderMaterial) {
    this.geo.setDrawRange(0, this.m); { const I = this.geo.getIndex()!; I.clearUpdateRanges(); I.addUpdateRange(0, this.m); I.needsUpdate = true; } for (const k of ['position', 'aA', 'aB']) { const at = this.geo.getAttribute(k) as THREE.BufferAttribute; at.clearUpdateRanges(); at.addUpdateRange(0, this.n * at.itemSize); at.needsUpdate = true; }
    const old = r.getRenderTarget(), cc = new THREE.Color(); r.getClearColor(cc); const ca = r.getClearAlpha(); r.setClearColor(0, 0);
    this.beat = (this.beat + 1) % 3; const fresh = far !== this.far; this.far = far; [near, far].forEach((s, i) => { /* carte lointaine : une image sur trois suffit, les sillages y tiennent en quelques points */ if (i && this.beat && !fresh) return; const rt = this.rt[i], tx = s / rt.width, x = Math.round(cx / tx / 8) * tx * 8, z = Math.round(cz / tx / 8) * tx * 8, c = this.cam; c.left = -s / 2; c.right = s / 2; c.top = s / 2; c.bottom = -s / 2; c.near = -10; c.far = 10; c.position.set(x, 1, z); c.lookAt(x, 0, z); c.updateProjectionMatrix(); c.updateMatrixWorld();
      this.mat.uniforms.uTx.value = tx; r.setRenderTarget(rt); r.clear(); r.render(this.scene, c); const u = ocean.uniforms; u[i ? 'uW1' : 'uW0'].value = rt.texture; u[i ? 'uR1' : 'uR0'].value.set(x, z, s, 0); });
    r.setClearColor(cc, ca); r.setRenderTarget(old);
  }
}
