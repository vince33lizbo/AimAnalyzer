import * as THREE from 'three';
import { GLSL_FOG, GLSL_NOISE_T, GLSL_PANO, U, pick } from './glsl';
import { GLSL_TEX } from './tex';
/** Dégâts visibles : positions locales + rayon (noircissement, perforations, métal incandescent). */
export const MAXDMG = 28;
export interface SteelU { uDmg: { value: THREE.Vector4[] }; uDmgN: { value: number }; uTint: { value: THREE.Color }; uCut: { value: THREE.Vector4 }; uCutS: { value: THREE.Vector3 }; uBreak: { value: number }; uBurn: { value: number }; uInv: { value: THREE.Matrix4 } }
export const steelUniforms = (): SteelU => ({ uDmg: { value: Array.from({ length: MAXDMG }, () => new THREE.Vector4(0, -999, 0, 0)) }, uDmgN: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uCut: { value: new THREE.Vector4(0, 0, 0, 0) }, uCutS: { value: new THREE.Vector3(1, 1, 1) }, uBreak: { value: 0 }, uBurn: { value: 0 }, uInv: { value: new THREE.Matrix4() } });
/** Matériau PBR unique des navires : peinture marine vieillie, tôles, rouille, œuvres vives, mouillage, avaries. */
export function steelMaterial(u: SteelU = steelUniforms(), opt: THREE.MeshStandardMaterialParameters = {}, instanced = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 1, ...opt });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, pick('uNoi', 'uTime', 'uPano', 'uAmb', 'uFog', 'uUnder', 'uWater', 'uSunDir', 'uSunCol', 'uClip', 'uWet', 'uLamp', 'uRain', 'uFlash', 'uTex'), { uD0: { get value() { return U.uDisp.value[0]; } } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nin vec3 aM;out vec3 vM;out vec3 vL;out vec3 vLN;out vec3 vWp;uniform mat4 uInv;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvM=aM;vec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nwq=modelMatrix*wq;vWp=wq.xyz;vL=${instanced ? 'position' : '(uInv*wq).xyz'};vLN=${instanced ? 'normal' : 'mat3(uInv)*(mat3(modelMatrix)*normal)'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nin vec3 vM;in vec3 vL;in vec3 vLN;in vec3 vWp;uniform mat4 uInv;uniform vec4 uDmg[${MAXDMG}];uniform int uDmgN;uniform vec3 uTint,uCutS;uniform vec4 uCut;uniform float uTime,uClip,uWet,uLamp,uBreak,uBurn,uRain,uFlash;uniform sampler2D uD0;${GLSL_NOISE_T}${GLSL_PANO}${GLSL_FOG}${GLSL_TEX}\nfloat gRough,gMetal,gKind,gChar,gGlow,gUnd;vec3 gBump;vec2 gNx,gDx,gDy;\nvec2 face(vec3 v){vec3 a=abs(vLN);return a.y>.55?v.xz:a.x>a.z?v.zy:v.xy;}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
 if(uClip>.5&&vWp.y<-.4)discard;
 if(uCut.w>.5){vec3 q=abs(vL-uCut.xyz)/uCutS;if(max(q.x,max(q.y,q.z))<1.)discard;}
 float jag=(vn3(vL*.9)-.5)*3.+(vn3(vL*3.1)-.5)*1.2;if(uBreak>.5&&-vL.z<jag)discard;if(uBreak<-.5&&-vL.z>jag)discard;
 vec3 base=vColor.rgb*vColor.rgb;gRough=vM.x;gMetal=vM.y;gKind=floor(vM.z*255./16.+.5);gBump=vec3(0);gChar=0.;gGlow=0.;
 float camd=length(cameraPosition-vWp);float near=1.-smoothstep(60.,420.,camd);bool wall=abs(vLN.y)<.55;
 // une lecture de texture par pixel : la couche et l'échelle dépendent du matériau
 vec2 uv=face(vL);gDx=face(dFdx(vL));gDy=face(dFdy(vL));float along=abs(vLN.x)>abs(vLN.z)?vL.z:vL.x;
 float lay=0.,ts=.43,tk=.6,tn=.7;if(gKind==1.){lay=2.;ts=.42;tk=.55;tn=.9;}else if(gKind==6.){lay=3.;ts=.578;tk=.9;tn=1.;}else if(gKind==10.){lay=8.;ts=.16;tk=.9;tn=1.;}else if(gKind==11.||gKind==7.){ts=.45;tk=.35;tn=.35;}else if(gKind==9.){lay=2.;ts=.8;tk=.3;tn=.35;}else if(gKind==2.||gKind==4.||gKind==8.){tk=.25;tn=.2;}
 vec2 st0=gKind==6.?vec2(ts,ts*.4):vec2(ts);vec4 tx=texL(lay,uv*st0,gDx*st0,gDy*st0);float n1=fbm3(vL*.55),n2=clamp(.47+(tx.r-1.)*.45,0.,1.);gNx=tx.gb*tn;base*=mix(1.,tx.r,tk);gRough+=tx.a*.6*step(.1,vM.x);
 if(gKind<.5||gKind==5.){base*=uTint;
  if(wall){float fr=along*1.18;float pl=vL.y*.42;vec2 g=abs(fract(vec2(fr*.5,pl))-.5);float seam=max(smoothstep(.488,.498,g.x),smoothstep(.485,.497,g.y));base*=1.-.13*seam*near;
   float dish=(cos(fr*6.2832)*.5)*.022+(vn2(vec2(along*.35,vL.y*.6))-.5)*.05;gBump=(abs(vLN.x)>abs(vLN.z)?vec3(0,0,1):vec3(1,0,0))*dish*(.35+.65*near);
   float st=vn2(vec2(along*2.3,vL.y*.11))*vn2(vec2(along*7.,vL.y*.23+3.));st=smoothstep(.36,.75,st+(n1-.5)*.35);base=mix(base,base*vec3(.62,.53,.45),st*.42);
   float rs=smoothstep(.71,.86,vn2(vec2(along*.9,vL.y*.07+7.))*.55+vn2(vec2(along*5.,vL.y*.35))*.5);if(rs>.01){vec4 r=texL(1.,uv*.27,gDx*.27,gDy*.27);float k=smoothstep(.12,.62,rs-(r.r-.5)*.4);base=mix(base,mix(vec3(.105,.045,.022),vec3(.185,.088,.042),clamp(r.r*.7,0.,1.)),k*.62);gNx=mix(gNx,r.gb*1.3,k);gRough+=k*.32;gMetal*=1.-k;}}
  else{base*=.9+.2*n1;gRough+=.08;}
  base*=.86+.28*n1;gRough=clamp(gRough,.2,1.);}
 else if(gKind==1.){base*=.72+.55*n1;float w=smoothstep(.6,.8,vn2(vL.xz*.21));base=mix(base,base*1.5+.01,w*.35);gRough=clamp(gRough-.1*w,.3,1.);}
 else if(gKind==6.){float pk=vL.x*5.2;float id=floor(pk);base*=.72+.45*h11(id+floor(vL.z*.16+h11(id)*7.)*13.);float gp=abs(fract(pk)-.5);base*=1.-.65*smoothstep(.43,.49,gp)*near;base*=.85+.3*n1;}
 else if(gKind==9.){vec2 t=vec2(abs(vLN.x)>.5||abs(vLN.y)>.5?vL.z:vL.x,atan(vL.x,vL.y+3.)*5.);vec2 g=abs(fract(t*vec2(.55,.8))-.5);base*=1.-.35*max(smoothstep(.47,.495,g.x),smoothstep(.465,.49,g.y))*near;base*=.8+.4*n1;base+=vec3(.012,.016,.012)*smoothstep(.5,.8,n1);}
 else if(gKind==10.){base*=.7+.6*n1;if(wall)base*=1.-.35*smoothstep(.42,.8,vn2(vec2(along*1.3,vL.y*.09)))*n1*1.4;}
 else if(gKind==11.){vec2 g=abs(fract(vec2(vL.z*.62,(abs(vLN.y)>.55?abs(vL.x):vL.y)*.95)+.23)-.5);float ln=max(smoothstep(.487,.496,g.x),smoothstep(.482,.494,g.y));base*=1.-.42*ln*(1.-smoothstep(40.,160.,camd));float pn=h12(floor(vec2(vL.z*.62,(abs(vLN.y)>.55?abs(vL.x):vL.y)*.95)+.23));base*=.93+.14*pn;base*=.86+.28*n1;gRough=clamp(gRough+(pn-.5)*.12,.2,1.);}
 if(gKind==5.){float wl=vL.y+(n1-.5)*.16;float af=smoothstep(-.02,-.1,wl-.0);float bt=smoothstep(.98,.9,wl);base=mix(base,vec3(.012)+.012*n2,bt);base=mix(base,vec3(.155,.022,.016)*(.7+.6*n1),af);gRough=mix(gRough,.72,bt);gMetal*=1.-bt;float gr=smoothstep(4.2,.9,wl)*(1.-bt);base=mix(base,base*vec3(.72,.68,.58),gr*(.25+.6*n1));}
 // humidité : pluie et vagues
 vec2 wuv=vWp.xz/1024.;float sea=textureLod(uD0,wuv,0.).y;gUnd=sea-vWp.y;float wetl=smoothstep(2.6,.2,vWp.y-sea+(n2-.5)*1.3);float wet=max(wetl*(gKind==4.?0.:1.),uWet*(wall?.55:1.));base*=1.-.38*wet*step(gKind,8.5);gRough=mix(gRough,gRough*.38+.03,wet*.8);
 // avaries localisées
 for(int i=0;i<${MAXDMG};i++){if(i>=uDmgN)break;vec4 d=uDmg[i];vec3 dv=vL-d.xyz;float r=length(dv)/abs(d.w);if(r<2.8){float n=(vn3(vL*1.7+float(i))-.5)*.8+(vn3(vL*5.5)-.5)*.35;float q=r+n*.55;
   gChar=max(gChar,smoothstep(2.3,.75,q)*(d.w<0.?.55:1.));if(d.w>0.&&q<.62)discard;if(d.w>0.)gGlow=max(gGlow,smoothstep(1.02,.62,q)*uBurn);}}
 base=mix(base,vec3(.010,.009,.008)+.02*n2*vec3(1.,.55,.32),gChar*.94);gRough=mix(gRough,.95,gChar);gMetal*=1.-gChar;
 diffuseColor.rgb=base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gRough,.04,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal=normalize(normal+(viewMatrix*vec4(gBump*mat3(uInv),0.)).xyz);normal=bumpN(normal,-vViewPosition,gDx,gDy,gNx*(1.-gChar*.5));`)
      .replace('#include <emissivemap_fragment>', `if(gKind==4.)totalEmissiveRadiance+=vColor.rgb*vColor.rgb*(.15+uLamp*9.);if(gKind==2.){float on=step(.35,h13(floor(vL*vec3(.6,.4,.6))));totalEmissiveRadiance+=vec3(1.,.42,.18)*uLamp*.16*on;}
 totalEmissiveRadiance+=vec3(9.,1.9,.25)*gGlow*(.5+.8*vn3(vL*4.+uTime*.8));totalEmissiveRadiance+=base*uFlash*1.5;`)
      .replace('#include <opaque_fragment>', `float ao=1.;outgoingLight=totalDiffuse*ao+totalSpecular+totalEmissiveRadiance;\n#include <opaque_fragment>
 if(uUnder<.5&&gUnd>0.){vec3 V=normalize(cameraPosition-vWp);float path=gUnd/max(V.y,.22)+gUnd*.5;vec3 T=exp(-vec3(.42,.12,.095)*path);gl_FragColor.rgb=mix(waterGlow(0.),gl_FragColor.rgb*.8,T);}
 gl_FragColor.rgb=fogAt(gl_FragColor.rgb,vWp,cameraPosition);`)
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '');
  };
  m.customProgramCacheKey = () => 'steel' + (instanced ? 'i' : ''); return m;
}
