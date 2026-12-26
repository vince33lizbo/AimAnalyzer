import * as THREE from 'three';
/** Uniformes globaux partagés par référence entre tous les matériaux. */
/** Hasards du bruit de valeur, rangés une fois pour toutes : une lecture filtrée remplace quatre tirages (huit en volume). Second canal décalé de (37, 113) : deux tranches de profondeur en une lecture. */
const noise = (() => { const N = 256, r = new Float32Array(N * N), d = new Uint16Array(N * N * 2); let s = 9871; for (let i = 0; i < r.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; r[i] = ((s ^ (s >>> 15)) & 65535) / 65535; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { d[(y * N + x) * 2] = THREE.DataUtils.toHalfFloat(r[y * N + x]); d[(y * N + x) * 2 + 1] = THREE.DataUtils.toHalfFloat(r[((y + 113) & 255) * N + ((x + 37) & 255)]); }
  const t = new THREE.DataTexture(d, N, N, THREE.RGFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
export const U = {
  uNoi: { value: noise as THREE.Texture },
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uPano: { value: null as THREE.Texture | null }, uAmb: { value: new THREE.Color(0.5, 0.6, 0.8) }, uHor: { value: new THREE.Color(0.6, 0.7, 0.8) },
  uFog: { value: 3 / 40000 }, uUnder: { value: 0 }, uWater: { value: new THREE.Color(0.0045, 0.029, 0.052) },
  uDisp: { value: [null, null, null] as (THREE.Texture | null)[] }, uDeriv: { value: [null, null, null] as (THREE.Texture | null)[] },
  uCasL: { value: new THREE.Vector3(1024, 167, 19) }, uChop: { value: 1.05 }, uMss: { value: 0.03 }, uWindV: { value: new THREE.Vector2(0, 0) },
  /** chemin parcouru par le vent (m) : vent × temps, ou cumulé quand il tourne (`Engine.drift`) */ uDrift: { value: new THREE.Vector2(0, 0) }, /** hauteur des vagues (m) */ uSeaH: { value: 1 },
  uHMap: { value: null as THREE.Texture | null }, uHSize: { value: 1 }, uRain: { value: 0 }, uFlash: { value: 0 }, uFlashDir: { value: new THREE.Vector3(1, 0.2, 0) },
  /** raz de marée : x, z, rayon, hauteur */ uNuke: { value: new THREE.Vector4() }, /** boule de feu : position, éclat */ uNukeL: { value: new THREE.Vector4() },
  /** style peint du mode pirate : 0 dans le mode moderne, 1 ailleurs (voir pirate/style.ts) */ uStyle: { value: 0 },
  uLamp: { value: 0 }, uWet: { value: 0 }, uClip: { value: 0 }, uTex: { value: null as THREE.DataArrayTexture | null },
};
export const pick = <K extends keyof typeof U>(...k: K[]) => Object.fromEntries(k.map(n => [n, U[n]])) as Pick<typeof U, K>;

export const GLSL_NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
#ifdef NOI
uniform highp sampler2D uNoi;
float vn2(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNoi,(i+f+.5)/256.,0.).r;}
float vn3(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);vec2 r=textureLod(uNoi,(mod(i.xy+vec2(37,113)*i.z,256.)+f.xy+.5)/256.,0.).rg;return mix(r.x,r.y,f.z);}
#else
float vn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
#endif
float fbm2(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn3(p);p=p*2.03+1.7;a*=.5;}return s;}
`;
/** Même bruit, lu dans la texture `uNoi` (à fournir en uniforme) : pour tout ce qui couvre beaucoup de pixels. */
export const GLSL_NOISE_T = '\n#define NOI\n' + GLSL_NOISE;
/** Panorama céleste : azimut × racine de l'élévation (résolution concentrée à l'horizon). */
export const GLSL_PANO = /* glsl */`
#ifndef PANO_FN
#define PANO_FN
uniform sampler2D uPano;
vec2 panoUV(vec3 d){return vec2(atan(d.x,-d.z)*.15915494,sqrt(clamp(asin(clamp(d.y,0.,1.))*.63661977,0.,1.))*.996+.002);}
vec3 skyAt(vec3 d,float lod){return textureLod(uPano,panoUV(d),lod).rgb;}
#endif
`;
/** Brouillard/perspective aérienne cohérents avec l'horizon + milieu sous-marin. */
export const GLSL_FOG = /* glsl */`
#ifndef FOG_FN
#define FOG_FN
uniform float uFog,uUnder;uniform vec3 uWater,uAmb,uSunDir,uSunCol;
vec3 waterGlow(float y){return uWater*(uAmb*1.25+uSunCol*max(uSunDir.y,0.)*.25)*exp(min(y,0.)*.016);}
/** Voile (rgb) et part de lumière qui passe (a), hors de l'eau. */
vec4 veil(vec3 wp,vec3 cam){vec3 v=wp-cam;float d=length(v);v/=max(d,1e-3);float hz=max(abs(v.y),1e-4)*d/420.;float t=exp(-uFog*d*(1.-exp(-hz))/hz*exp(-max(min(cam.y,wp.y),0.)/420.));
 return vec4(skyAt(normalize(vec3(v.x,max(v.y*.6,0.)+.005,v.z)),3.)*(1.-t),t);}
vec3 fogAt(vec3 col,vec3 wp,vec3 cam){
 vec3 v=wp-cam;float d=length(v);v/=max(d,1e-3);
 if(uUnder>.5){vec3 ext=vec3(.055,.021,.016);vec3 g=waterGlow(mix(cam.y,wp.y,.5*exp(-d*.012)))*(1.+1.2*max(v.y,0.)-.55*max(-v.y,0.));return mix(g,col*exp(-ext*max(-wp.y,0.)*.35),exp(-ext*d));}
 float hz=max(abs(v.y),1e-4)*d/420.;float od=uFog*d*(1.-exp(-hz))/hz*exp(-max(min(cam.y,wp.y),0.)/420.);
 vec3 f=skyAt(normalize(vec3(v.x,max(v.y*.6,0.)+.005,v.z)),3.);
 return mix(f,col,exp(-od));}
#endif
`;
