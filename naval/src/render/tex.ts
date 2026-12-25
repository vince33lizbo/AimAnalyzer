// Textures CC0 (public/textures, voir LICENCE.txt) : une seule texture en couches, lue une fois par pixel et par matériau.
// Canaux : teinte (racine du rapport à la moyenne), normale x, normale y, rugosité recentrée. S'il manque un fichier, la couche reste neutre.
import * as THREE from 'three';
import { U } from './glsl';
export const LAYERS = ['peinture', 'rouille', 'pont', 'bois', 'roche', 'falaise', 'herbe', 'sable', 'beton', 'tissu', 'sousbois', 'larmee'] as const;
const NEUTRAL = [128, 128, 128, 128];
function make(data: Uint8Array<ArrayBuffer>, size: number, aniso: number) {
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace;
  if (size > 1) { t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; } else t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const neutral = (size: number) => { const d = new Uint8Array(size * size * 4 * LAYERS.length); for (let i = 0; i < d.length; i++) d[i] = NEUTRAL[i & 3]; return d; };
U.uTex.value = make(neutral(1), 1, 1);
/** Range les 4 plans gris d'une image (2 × 2) dans une couche, en moyennant quand la taille visée est plus petite. */
export function unpack(px: Uint8ClampedArray, src: number, out: Uint8Array, size: number, layer: number) {
  const k = src / size, o = layer * size * size * 4; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 4; c++) { let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += px[(((c >> 1) * src + y * k + j) * src * 2 + (c & 1) * src + x * k + i) * 4]; out[o + (y * size + x) * 4 + c] = Math.round(s / (k * k)); }
}
let current = 0, pending: Promise<void> | null = null;
/** Charge les textures en arrière-plan ; `size` 256 suffit aux téléphones (4 Mo de mémoire graphique, contre 17 en 512). */
export function loadTextures(size: 256 | 512, aniso: number, base = './textures/'): Promise<void> {
  if (size === current) { const t = U.uTex.value!; if (t.anisotropy !== aniso && t.image.width > 1) { t.anisotropy = aniso; t.needsUpdate = true; } return pending ?? Promise.resolve(); } current = size;
  const d = neutral(size); return (pending = Promise.all(LAYERS.map(async (n, l) => {
    try { const r = await fetch(`${base}${n}.webp`); if (!r.ok) return; const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(b, 0, 0); b.close(); unpack(x.getImageData(0, 0, c.width, c.height).data, c.width / 2, d, size, l); } catch { /* couche neutre */ }
  })).then(() => { if (current !== size) return; U.uTex.value?.dispose(); U.uTex.value = make(d, size, aniso); }));
}
/** Lecture d'une couche avec dérivées explicites (utilisable dans une branche) et relief par les dérivées d'écran. */
export const GLSL_TEX = /* glsl */`
#ifndef TEX_FN
#define TEX_FN
precision highp sampler2DArray;
uniform sampler2DArray uTex;
vec4 texL(float l,vec2 uv,vec2 dx,vec2 dy){vec4 t=textureGrad(uTex,vec3(uv,l),dx,dy);return vec4(t.r*t.r*4.,(t.gb-.502)*2.,t.a-.502);}
vec3 bumpN(vec3 N,vec3 P,vec2 dx,vec2 dy,vec2 b){vec3 a=dFdx(P),c=dFdy(P),p=cross(c,N),q=cross(N,a),T=p*dx.x+q*dy.x,B=p*dx.y+q*dy.y;float k=max(dot(T,T),dot(B,B));return k<1e-20?N:normalize(N+(T*b.x+B*b.y)*inversesqrt(k));}
#endif
`;
