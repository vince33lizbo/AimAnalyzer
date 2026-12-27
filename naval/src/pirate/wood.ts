// Matériaux du mode pirate : bois (bordé, pont, espars), cordages, laiton, et toile à voile trouée.
import * as THREE from 'three';
import { GLSL_FOG, GLSL_NOISE_T, GLSL_PANO, U, pick } from '../render/glsl';
import { GLSL_TEX } from '../render/tex';
import { colr, type M } from '../render/geo';
/** Genres : 1 bordé horizontal, 2 pont, 3 uni, 4 lumière, 5 hauban, 6 espar vertical, 7 métal, 8 étai (disparaît dès que le mât casse), 9 vitre */
export const W = {
  tar: colr(0.035, 0.026, 0.02, 0.75, 1), oak: colr(0.2, 0.115, 0.058, 0.78, 1), dark: colr(0.085, 0.048, 0.028, 0.8, 1), red: colr(0.3, 0.032, 0.022, 0.7, 1), ochre: colr(0.52, 0.3, 0.07, 0.7, 1), cream: colr(0.6, 0.53, 0.4, 0.7, 1), navy: colr(0.03, 0.055, 0.13, 0.7, 1), /* camps */ pitch: colr(0.04, 0.024, 0.02, 0.8, 1), blood: colr(0.4, 0.022, 0.018, 0.7, 1), white: colr(0.62, 0.6, 0.54, 0.7, 1), royal: colr(0.03, 0.12, 0.46, 0.65, 1), moss: colr(0.028, 0.105, 0.05, 0.72, 1), bone: colr(0.58, 0.53, 0.4, 0.7, 1), copper: colr(0.15, 0.21, 0.17, 0.55, 1), inner: colr(0.17, 0.1, 0.055, 0.85, 1),
  deck: colr(0.36, 0.25, 0.145, 0.82, 2), hold: colr(0.09, 0.06, 0.038, 0.9, 2), gold: colr(0.75, 0.47, 0.11, 0.38, 3), black: colr(0.012, 0.011, 0.01, 0.8, 3), lamp: colr(1, 0.62, 0.22, 0.5, 4), lampR: colr(1, 0.34, 0.1, 0.5, 4), lampB: colr(0.62, 0.86, 1, 0.5, 4), lampG: colr(0.55, 1, 0.4, 0.5, 4), rope: colr(0.075, 0.058, 0.04, 0.95, 5), stay: colr(0.075, 0.058, 0.04, 0.95, 8), spar: colr(0.32, 0.19, 0.09, 0.7, 6), sparD: colr(0.07, 0.045, 0.03, 0.75, 6), sparK: colr(0.1, 0.045, 0.03, 0.75, 6), sparW: colr(0.52, 0.42, 0.27, 0.7, 6), iron: colr(0.028, 0.03, 0.033, 0.45, 7), glass: colr(0.03, 0.035, 0.04, 0.12, 9),
} satisfies Record<string, M>;
export const MAXH = 32;
export interface WoodU { uDmg: { value: THREE.Vector4[] }; uDmgN: { value: number }; uLo: { value: number }; uHi: { value: number }; uCord: { value: number }; uBreak: { value: number }; uBurn: { value: number }; /** 1 = doublure intérieure, sombre, sans pont */ uLining: { value: number }; /** 1 = visible, 0 = effacé (mâture du joueur par grosse mer) */ uSee: { value: number }; /** 1 = navire du joueur : son rouge devient or */ uMine: { value: number }; uInv: { value: THREE.Matrix4 } }
/** Navire du joueur : tout ce qui est rouge vire à l'or, clair ou sombre comme avant ; le bois ne bouge pas. */
const GILD = 'vec3 gild(vec3 c){float k=smoothstep(.62,.8,(c.r-max(c.g,c.b))/max(c.r,1e-4));return mix(c,c.r*vec3(2.1,1.1,.17),k*uMine);}';
/** uLo, uHi : tranche visible d'un mât (hauteur au-dessus du pont). uCord : 1 = plus de haubans ni d'étais, 0,5 = plus d'étais. */
export const woodU = (o: Partial<WoodU> = {}): WoodU => ({ uDmg: { value: Array.from({ length: MAXH }, () => new THREE.Vector4(0, -999, 0, 0.01)) }, uDmgN: { value: 0 }, uLo: { value: -1e3 }, uHi: { value: 1e3 }, uCord: { value: 0 }, uBreak: { value: 0 }, uBurn: { value: 0 }, uLining: { value: 0 }, uSee: { value: 1 }, uMine: { value: 0 }, uInv: { value: new THREE.Matrix4() }, ...o });
export const ENV = ['uNoi', 'uTime', 'uPano', 'uAmb', 'uFog', 'uUnder', 'uWater', 'uSunDir', 'uSunCol', 'uClip', 'uWet', 'uLamp', 'uFlash', 'uTex', 'uStyle'] as const;
/** Peinture du bois : coups de brosse dans le sens des planches, bois miel, creux prune. Attend `uv`, `n1`, `base`, `gK`. */
export const PAINT_WOOD = ` if(uStyle>.5&&gK!=4.&&gK!=9.){
  float br=vn2(uv*vec2(16.,3.4)+vn2(uv*4.)*2.),l=dot(base,vec3(.3,.6,.1));base=max(mix(vec3(l),base,1.28),0.)*1.42;base*=mix(vec3(.74,.66,.86),vec3(1.2,1.1,.9),smoothstep(.25,.75,br*.6+n1*.55));}`;
/** Peinture de la toile : lés contrastés, pièces cousues, grands coups de brosse. Attend `p` (mètres), `vS`, `uSeed`, `base`. */
export const PAINT_CLOTH = ` if(uStyle>.5){
  float br=vn2(vec2(p.x*.9+p.y*.25,p.y*3.2)+uSeed);base*=mix(vec3(.72,.68,.9),vec3(1.4,1.28,1.05),smoothstep(.2,.8,br*.55+vS.y*.35+.1));
  {vec2 c=floor(p/2.6),f=fract(p/2.6)-.5;float h=h12(c+floor(uSeed*7.));if(h<.1){vec2 q=abs(f+(h-.05)*2.);float m=max(q.x,q.y*1.25);base=mix(base,base*1.25+.018,step(m,.27));base*=1.-.5*smoothstep(.025,.01,abs(m-.27));}}}`;
/** Bas de voile en lambeaux chez les pirates (toile sombre) : leur silhouette se distingue même à contre-jour. Attend `vS`, `uTint`. */
export const TATTER = `if(uStyle>.5&&uTint.r+uTint.g+uTint.b<.9){float X=vS.x*5.+uTint.r*9.;if(vS.y>1.-(.05+.15*h11(floor(X)+3.))*(1.-abs(fract(X)*2.-1.))-.03*vn2(vec2(X*5.,1.)))discard;}`;
const sea = { get value() { return U.uDisp.value[0]; } };
export const TAIL = `if(uUnder<.5&&gUnd>0.){vec3 V=normalize(cameraPosition-vWp);float path=gUnd/max(V.y,.22)+gUnd*.5;vec3 T=exp(-vec3(.42,.12,.095)*path);gl_FragColor.rgb=mix(waterGlow(0.),gl_FragColor.rgb*.8,T);}
 gl_FragColor.rgb=uUnder>.5?fogAt(gl_FragColor.rgb,vWp,cameraPosition):gl_FragColor.rgb*vVe.a+vVe.rgb;`;
/** Brume calculée aux sommets : à la distance où ces maquettes se voient, elle varie trop peu pour la refaire à chaque pixel. */
export const HAZE = `out vec4 vVe;${GLSL_PANO}${GLSL_FOG}`, SETHAZE = 'vVe=uUnder>.5?vec4(0.,0.,0.,1.):veil(vWp,cameraPosition);';
export const finish = (s: { fragmentShader: string }) => { s.fragmentShader = s.fragmentShader.replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', ''); };
export function woodMaterial(u: WoodU = woodU(), inst = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, pick(...ENV), { uD0: sea });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nin vec3 aM;out vec3 vM,vL,vLN,vWp;' + HAZE)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvM=aM;vL=position;vLN=normal;vec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nvWp=(modelMatrix*wq).xyz;${SETHAZE}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nin vec3 vM,vL,vLN,vWp;in vec4 vVe;uniform vec4 uDmg[${MAXH}];uniform int uDmgN;uniform float uLo,uHi,uCord,uBreak,uBurn,uLining,uSee,uMine,uTime,uClip,uWet,uLamp,uFlash,uStyle;uniform sampler2D uD0;${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}${GLSL_TEX}\nfloat gR,gK,gUnd,gGlow;vec2 gN,gDx,gDy;${GILD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
 gK=floor(vM.z*255./16.+.5);if(uClip>.5&&vWp.y<-.4)discard;
 if(uHi<900.||uLo>-900.){float j=(vn2(vec2(atan(vL.x,vL.z)*3.,vL.y*.7))-.5)*1.1;if(vL.y>uHi+j||vL.y<uLo+j)discard;}
 if(uSee<1.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=uSee)discard;
 if(uLining>.5&&(gK!=1.||abs(vLN.y)>.8))discard;
 if(gK==5.&&uCord>.75)discard;if(gK==8.&&uCord>.25)discard;
 if(abs(uBreak)>.5){float j=(vn3(vL*.8)-.5)*3.4+(vn3(vL*vec3(4.,4.,.6))-.5)*2.2;if(uBreak*(vL.z-j)>0.)discard;}
 vec3 base=gild(vColor.rgb*vColor.rgb);gR=vM.x;gN=vec2(0);gGlow=0.;vec3 a=abs(vLN);
 vec2 uv=gK==2.?vL.xz*vec2(.6,.2):gK==1.?(a.y>.8?vL.xz*vec2(.45,.18):vec2(vL.y*.42,(a.x>.45?vL.z:vL.x)*.15)):gK==6.?vec2(atan(vL.x,vL.z)*.3,vL.y*.12):vL.zy*.2;gDx=dFdx(uv);gDy=dFdy(uv);if(gK==6.){gDx.x=clamp(gDx.x,-.02,.02);gDy.x=clamp(gDy.x,-.02,.02);}
 float n1=fbm3(vL*.6);
 if(gK==1.||gK==2.||gK==6.){vec4 t=texL(3.,uv,gDx,gDy);base*=mix(1.,t.r,uStyle>.5?.6:gK==6.?.55:1.);gN=t.gb*(gK==6.?.3:1.);gR+=t.a*.5;base*=.7+.62*n1;}
 else if(gK!=4.){base*=.8+.4*n1;}
${PAINT_WOOD}
 if(!gl_FrontFacing){base*=vec3(.42,.36,.32);}
 // boulets : trou déchiqueté dans le sens des bordages, bois neuf sur le bord ; planches clouées une fois réparé
 float rim=0.,patchd=0.;if(gK==1.||gK==2.||gK==3.||gK==9.)for(int i=0;i<${MAXH};i++){if(i>=uDmgN)break;vec4 d=uDmg[i];vec3 v=(vL-d.xyz)*vec3(1.,1.,.62);float r=length(v)/abs(d.w);if(r>2.4)continue;float pl=h11(floor(vL.y*3.75)+float(i)*7.);float q=r+(pl-.5)*.75+(vn3(vL*vec3(6.,9.,1.6)+float(i))-.5)*.5;
  if(d.w>0.){if(q<.78)discard;rim=max(rim,smoothstep(1.3,.85,q));}else if(max(abs(v.y),abs(v.z))<abs(d.w)*1.35)patchd=1.;}
 base=mix(base,vec3(.46,.29,.14)*(.5+n1),rim*.85);if(patchd>.5){float pk=fract(vL.y*2.3+vL.z*.25);base=vec3(.42,.28,.15)*(.65+.5*h11(floor(vL.y*2.3+vL.z*.25)))*(1.-.7*smoothstep(.42,.5,abs(pk-.5)));}
 gGlow=rim*uBurn*.3*smoothstep(1.,2.5,vWp.y);base=mix(base,vec3(.012),clamp(uBurn*.8*smoothstep(.4,.75,n1),0.,.8)*step(gK,3.5));
 vec2 wuv=vWp.xz/1024.;float sy=textureLod(uD0,wuv,0.).y;gUnd=sy-vWp.y;float wet=max(smoothstep(1.7,.1,vWp.y-sy+(n1-.5)*1.4),uWet*.6);base*=1.-.42*wet;gR=mix(gR,gR*.4+.04,wet*.8);
 if(uLining>.5)base=vec3(.016,.011,.008)*(.5+n1);
 diffuseColor.rgb=base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gR,.05,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gK==7.?.75:gK==3.&&vColor.r>.7&&vColor.r>vColor.b*1.8?.7:0.;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal=bumpN(normal,-vViewPosition,gDx,gDy,gN);')
      .replace('#include <emissivemap_fragment>', `if(gK==4.)totalEmissiveRadiance+=vColor.rgb*vColor.rgb*(.4+uLamp*14.);if(gK==9.)totalEmissiveRadiance+=vec3(1.,.45,.13)*(.02+uLamp*1.6);totalEmissiveRadiance+=vec3(8.,1.8,.25)*gGlow*(.4+.8*vn3(vL*4.+uTime));totalEmissiveRadiance+=diffuseColor.rgb*uFlash*1.5;`)
      .replace('#include <opaque_fragment>', `outgoingLight=totalDiffuse+totalSpecular+totalEmissiveRadiance;\n#include <opaque_fragment>\n${TAIL}`); finish(s);
  };
  m.customProgramCacheKey = () => 'bois' + (inst ? 'i' : ''); return m;
}
export const SAILH = 10;
export interface SailU { uH: { value: THREE.Vector4[] }; uHN: { value: number }; uSet: { value: number }; uBelly: { value: number }; uSize: { value: THREE.Vector2 }; uK: { value: number }; uTint: { value: THREE.Color }; uMap: { value: THREE.Texture | null }; uFlag: { value: number }; /** 1 = navire du joueur : toile rouge et pavillon virent à l'or */ uMine: { value: number }; uSeed: { value: number } }
export const sailU = (w: number, h: number, tint: THREE.Color, map: THREE.Texture | null = null, flag = 0): SailU => ({ uH: { value: Array.from({ length: SAILH }, () => new THREE.Vector4()) }, uHN: { value: 0 }, uSet: { value: 1 }, uBelly: { value: 1 }, uSize: { value: new THREE.Vector2(w, h) }, uK: { value: 1 }, uTint: { value: tint }, uMap: { value: map }, uFlag: { value: flag }, uMine: { value: 0 }, uSeed: { value: Math.random() * 20 } });
/** Toile : l'attribut `aB` donne la direction du gonflement, `uv` la place dans la voile (v = 0 à la vergue). */
export function sailMaterial(u: SailU) {
  /* une toile n'a pas de reflet : éclairage mat, deux fois moins cher */ const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, pick(...ENV), { uD0: sea });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nin vec3 aB;out vec3 vWp;out vec2 vS;uniform float uSet,uBelly,uTime,uFlag,uSeed,uStyle;uniform vec2 uSize;' + HAZE)
      .replace('#include <beginnormal_vertex>', `float bx=sin(3.14159*uv.x),by=sin(3.14159*(.12+.78*uv.y));float amp=uBelly*min(uSize.x,uSize.y)*(uStyle>.5?.31:.24)*(.94+.06*sin(uTime*1.3+uSeed+uv.x*2.))*uSet;
 if(uFlag>.5){amp=.16*uSize.x*uv.x;bx=sin(uv.x*9.-uTime*7.+uSeed)+.4*sin(uv.y*4.+uv.x*15.-uTime*9.);by=1.;}
 vec3 T=normalize(aB);vec3 du=vec3(uFlag>.5?9.*amp*cos(uv.x*9.-uTime*7.+uSeed):3.14159*amp*cos(3.14159*uv.x)*by)/uSize.x*T;vec3 dv=vec3(uFlag>.5?0.:3.14159*.78*amp*bx*cos(3.14159*(.12+.78*uv.y)))/uSize.y*T;
 vec3 objectNormal=normalize(normal-dot(du,T)*tangentU(normal,T)-dv.x*0.);`)
      .replace('#include <begin_vertex>', `vec3 transformed=position+T*amp*bx*by;if(uFlag<.5)transformed.y=mix(position.y*.09+sin(uv.x*24.)*.12,transformed.y,uSet);`)
      .replace('void main() {', 'vec3 tangentU(vec3 n,vec3 t){return normalize(cross(vec3(0.,1.,0.),n)+vec3(1e-4));}\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvS=uv;vWp=(modelMatrix*vec4(transformed,1.)).xyz;' + SETHAZE);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nin vec3 vWp;in vec2 vS;in vec4 vVe;uniform vec4 uH[${SAILH}];uniform int uHN;uniform vec2 uSize;uniform vec3 uTint;uniform float uMine,uK,uSet,uFlag,uTime,uClip,uWet,uFlash,uSeed,uStyle;uniform sampler2D uD0,uMap;${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}\nfloat gUnd;${GILD}`)
      .replace('#include <color_fragment>', `if(uClip>.5&&vWp.y<-.4)discard;if(uClip<.5&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>smoothstep(9.,24.,distance(cameraPosition,vWp)))discard; /* une voile collée à l'œil ne masque pas la cible */vec2 p=vS*uSize;float edge=0.;
 for(int i=0;i<${SAILH};i++){if(i>=uHN)break;vec4 h=uH[i];vec2 d=(p-h.xy*uSize)*vec2(1.,h.y>.5?.62:.75);float r=length(d)/h.z;if(r>1.95)continue;float a=atan(d.y,d.x);r+=(vn2(vec2(a*2.2,float(i)*9.))-.5)*.95+(vn2(p*3.)-.5)*.35;if(r<.85)discard;edge=max(edge,smoothstep(1.25,.88,r));}
 if(uFlag<.5&&uK<.75){float f=vS.y+(vn2(vec2(p.x*1.1,uSeed))-.5)*.5+(vn2(vec2(p.x*5.,uSeed))-.5)*.14;if(f>.62+uK*.6)discard;}
 if(uFlag<.5)${TATTER}
 vec3 base=uTint;float seam=abs(fract(p.x/1.1)-.5);base*=1.-.16*smoothstep(.465,.49,seam)*(1.-uFlag);base*=.78+.4*fbm3(vec3(p*.35,uSeed));base*=1.-.22*smoothstep(.03,.0,abs(vS.y-.33))*(1.-uFlag)*step(.2,fract(p.x*.9));
 if(uFlag>.5||uFlag<-.5){vec4 t=texture(uMap,vec2(vS.x,1.-vS.y));base=uFlag>.5?t.rgb*t.rgb:mix(base,t.rgb*t.rgb,t.a*.92);}
 if(uMine>.5)base=uFlag>.5?mix(vec3(.78,.47,.08),vec3(.012,.008,.006),smoothstep(.08,.4,base.g)):gild(base);
${PAINT_CLOTH}
 base*=1.-.6*edge;gUnd=textureLod(uD0,vWp.xz/1024.,0.).y-vWp.y;base*=1.-.35*max(uWet,step(0.,gUnd));diffuseColor.rgb=base;`)
      .replace('#include <emissivemap_fragment>', `{vec3 Nw=normalize((vec4(normal,0.)*viewMatrix).xyz);totalEmissiveRadiance+=base*uSunCol*max(dot(-Nw,uSunDir),0.)*(uStyle>.5?.24:.11)*(uSunDir.y>0.?1.:0.);totalEmissiveRadiance+=base*uFlash*1.5;}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${TAIL}`); finish(s);
  };
  m.customProgramCacheKey = () => 'toile'; return m;
}
