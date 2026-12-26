// Mode pirate : motifs des voiles. Toile noire ou rouge, en lambeaux : pirates. Toile blanche à croix, bandes ou lys bleus : marines des rois.
// Deux textures par dessin, partagées entre tous les bateaux qui le portent : le motif seul, et le motif avec l'emblème.
import * as THREE from 'three';
import type { PSpec } from './specs';
type Pat = 'bas' | 'raies' | 'bandes' | 'chevrons' | 'quartiers' | 'diagonale' | 'croix' | 'galons' | 'lys' | 'soleils';
type Emb = 'crane' | 'coeur' | 'sabres' | 'sablier' | 'deux' | 'os' | 'foulard' | 'croix' | 'lys' | 'soleil' | 'ancre' | 'couronne' | 'harpon';
export interface Design { /** toile */ tint: [number, number, number]; pat: Pat; col: string; emb: Emb; ink: string }
const DARK: Design['tint'] = [0.042, 0.017, 0.018], WINE: Design['tint'] = [0.34, 0.016, 0.018], LIGHT: Design['tint'] = [0.86, 0.85, 0.8], BONE = '#efe6d0', RED = '#d8151b', BLACK = '#140c0c', BLUE = '#1c4fc4', GOLD = '#e0a81f';
// Règle des camps : noir, rouge et os chez les pirates ; blanc, bleu et un peu d'or chez les rois. Le dessin change d'un navire à l'autre, jamais les couleurs.
const CREWS: Record<string, Design> = {
  pirate: { tint: DARK, pat: 'bas', col: RED, emb: 'crane', ink: BONE },
  // chacun son dessin, inspiré du pavillon que la tradition lui prête
  leviathan: { tint: DARK, pat: 'raies', col: RED, emb: 'crane', ink: '#ffffff' }, qar: { tint: DARK, pat: 'bas', col: RED, emb: 'coeur', ink: BONE }, william: { tint: DARK, pat: 'diagonale', col: RED, emb: 'sabres', ink: BONE }, revenge: { tint: DARK, pat: 'chevrons', col: RED, emb: 'os', ink: BONE }, ranger: { tint: DARK, pat: 'raies', col: RED, emb: 'sablier', ink: BONE },
  whydah: { tint: WINE, pat: 'raies', col: BLACK, emb: 'crane', ink: '#ffffff' }, adventure: { tint: WINE, pat: 'bandes', col: BLACK, emb: 'sabres', ink: BONE }, fortune: { tint: DARK, pat: 'quartiers', col: RED, emb: 'deux', ink: BONE }, fancy: { tint: WINE, pat: 'bas', col: BLACK, emb: 'foulard', ink: BONE },
}, NAVY: Record<string, Design> = {
  roi: { tint: LIGHT, pat: 'galons', col: BLUE, emb: 'couronne', ink: BLUE },
  angleterre: { tint: LIGHT, pat: 'croix', col: BLUE, emb: 'couronne', ink: GOLD }, france: { tint: LIGHT, pat: 'lys', col: BLUE, emb: 'lys', ink: GOLD }, swallow: { tint: LIGHT, pat: 'raies', col: BLUE, emb: 'croix', ink: BLUE }, pearl: { tint: LIGHT, pat: 'bandes', col: BLUE, emb: 'croix', ink: BLUE }, rose: { tint: LIGHT, pat: 'chevrons', col: BLUE, emb: 'couronne', ink: GOLD }, lyme: { tint: LIGHT, pat: 'diagonale', col: BLUE, emb: 'ancre', ink: BLUE }, henry: { tint: LIGHT, pat: 'bas', col: BLUE, emb: 'ancre', ink: BLUE },
  soleil: { tint: LIGHT, pat: 'soleils', col: BLUE, emb: 'soleil', ink: GOLD },
};
/** Les Harponneurs, équipage rival de la chasse au Kraken : vert et os. */
const HUNTERS: Design[] = (['bas', 'raies', 'chevrons', 'diagonale'] as const).map(pat => ({ tint: [0.03, 0.2, 0.085], pat, col: '#0b2414', emb: 'harpon', ink: BONE }));
/** Un navire pris par l'autre camp en prend les couleurs. */
export const design = (s: PSpec, side: number): Design => (side === 2 ? HUNTERS[(s.tier ?? 0) % HUNTERS.length] : side ? NAVY[s.id] ?? NAVY[s.flag ?? 'roi'] ?? NAVY.roi : CREWS[s.id] ?? CREWS.pirate);
const W = 256, H = 192, TAU = Math.PI * 2;
function skull(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, ink: string, jaw = true) { x.save(); x.translate(cx, cy); x.fillStyle = ink; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); if (jaw) x.fillRect(-r * 0.55, r * 0.5, r * 1.1, r * 0.85); x.globalCompositeOperation = 'destination-out'; for (const q of [-1, 1]) { x.beginPath(); x.ellipse(q * r * 0.4, r * 0.12, r * 0.27, r * 0.3, 0, 0, TAU); x.fill(); x.fillRect(q * r * 0.2 - r * 0.04, r * 0.95, r * 0.08, r * 0.42); } x.beginPath(); x.moveTo(0, r * 0.38); x.lineTo(-r * 0.14, r * 0.66); x.lineTo(r * 0.14, r * 0.66); x.fill(); x.restore(); }
const line = (x: CanvasRenderingContext2D, w: number, ink: string, ...p: number[]) => { x.strokeStyle = ink; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); };
const lys = (x: CanvasRenderingContext2D, X: number, Y: number, s: number, ink: string) => { x.fillStyle = ink; x.beginPath(); x.ellipse(X, Y - s * 0.1, s * 0.24, s * 0.72, 0, 0, TAU); x.fill(); for (const q of [-1, 1]) { x.beginPath(); x.ellipse(X + q * s * 0.46, Y, s * 0.19, s * 0.5, q * 0.6, 0, TAU); x.fill(); } x.fillRect(X - s * 0.52, Y + s * 0.28, s * 1.04, s * 0.17); };
/** Deux harpons croisés. */
export function harpoons(x: CanvasRenderingContext2D, ink: string) { const cx = W / 2, cy = H * 0.46; for (const q of [-1, 1]) { x.save(); x.translate(cx, cy); x.rotate(q * 0.72); line(x, 11, ink, 0, 84, 0, -58); x.fillStyle = ink; x.beginPath(); x.moveTo(0, -92); x.lineTo(23, -40); x.lineTo(0, -54); x.lineTo(-23, -40); x.fill(); x.restore(); } }
function emblem(x: CanvasRenderingContext2D, e: Emb, ink: string) {
  const cx = W / 2, cy = H * 0.46; if (e === 'harpon') harpoons(x, ink); else if (e === 'crane') { for (const q of [-1, 1]) line(x, 13, ink, cx - q * 66, cy + 22, cx + q * 66, cy + 74); skull(x, cx, cy - 12, 42, ink); }
  else if (e === 'coeur') { skull(x, cx - 38, cy - 14, 36, ink); line(x, 8, ink, cx - 92, cy + 66, cx + 64, cy + 48); x.fillStyle = '#d3131b'; x.beginPath(); x.moveTo(cx + 62, cy + 40); x.bezierCurveTo(cx + 6, cy + 2, cx + 38, cy - 38, cx + 62, cy - 12); x.bezierCurveTo(cx + 86, cy - 38, cx + 118, cy + 2, cx + 62, cy + 40); x.fill(); }
  else if (e === 'sabres') { for (const q of [-1, 1]) { x.strokeStyle = ink; x.lineWidth = 12; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx - q * 64, cy + 74); x.quadraticCurveTo(cx + q * 30, cy + 44, cx + q * 70, cy - 26); x.stroke(); line(x, 9, ink, cx - q * 62, cy + 50, cx - q * 40, cy + 80); } skull(x, cx, cy - 26, 34, ink); }
  else if (e === 'os') { skull(x, cx, cy - 22, 38, ink); line(x, 14, ink, cx - 74, cy + 58, cx + 74, cy + 58); x.fillStyle = ink; for (const q of [-1, 1]) for (const o of [-9, 9]) { x.beginPath(); x.arc(cx + q * 78, cy + 58 + o, 10, 0, TAU); x.fill(); } }
  else if (e === 'sablier') { x.fillStyle = ink; x.fillRect(cx - 46, cy - 66, 92, 12); x.fillRect(cx - 46, cy + 62, 92, 12); x.beginPath(); x.moveTo(cx - 38, cy - 54); x.lineTo(cx + 38, cy - 54); x.lineTo(cx + 5, cy + 4); x.lineTo(cx + 38, cy + 62); x.lineTo(cx - 38, cy + 62); x.lineTo(cx - 5, cy + 4); x.fill(); }
  else if (e === 'deux') { for (const q of [-1, 1]) skull(x, cx + q * 46, cy - 4, 33, ink); line(x, 10, ink, cx - 80, cy + 68, cx + 80, cy + 68); }
  else if (e === 'foulard') { for (const q of [-1, 1]) line(x, 12, ink, cx - q * 62, cy + 26, cx + q * 62, cy + 76); skull(x, cx, cy - 8, 42, ink); x.fillStyle = '#16110f'; x.beginPath(); x.arc(cx, cy - 12, 44, Math.PI * 1.02, Math.PI * 1.98); x.fill(); line(x, 10, '#16110f', cx + 38, cy - 14, cx + 66, cy + 8); }
  else if (e === 'croix') { x.fillStyle = ink; x.fillRect(cx - 16, 14, 32, H - 28); x.fillRect(cx - 88, cy - 16, 176, 32); }
  else if (e === 'lys') lys(x, cx, cy, 78, ink);
  else if (e === 'soleil') { for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 62 : 80; line(x, 9, ink, cx + Math.cos(a) * 44, cy + Math.sin(a) * 44, cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.fillStyle = ink; x.beginPath(); x.arc(cx, cy, 40, 0, TAU); x.fill(); }
  else if (e === 'ancre') { line(x, 13, ink, cx, cy - 44, cx, cy + 62); line(x, 12, ink, cx - 34, cy - 26, cx + 34, cy - 26); x.beginPath(); x.arc(cx, cy + 6, 56, 0.35, Math.PI - 0.35); x.lineWidth = 13; x.stroke(); x.lineWidth = 9; x.beginPath(); x.arc(cx, cy - 58, 13, 0, TAU); x.stroke(); }
  else { x.fillStyle = ink; x.fillRect(cx - 60, cy + 30, 120, 22); x.beginPath(); x.moveTo(cx - 60, cy + 24); x.lineTo(cx - 72, cy - 38); x.lineTo(cx - 32, cy - 4); x.lineTo(cx, cy - 54); x.lineTo(cx + 32, cy - 4); x.lineTo(cx + 72, cy - 38); x.lineTo(cx + 60, cy + 24); x.fill(); for (const [X, Y] of [[-72, -44], [0, -60], [72, -44]]) { x.beginPath(); x.arc(cx + X, cy + Y, 10, 0, TAU); x.fill(); } }
}
function pattern(x: CanvasRenderingContext2D, p: Pat, col: string, clear: boolean) {
  x.fillStyle = col; const c = W / 2; if (p === 'bas') x.fillRect(0, H * 0.68, W, H * 0.32); else if (p === 'raies') for (let i = 0; i < 7; i += 2) { if (clear && i > 1 && i < 6) continue; x.fillRect((i * W) / 7, 0, W / 7, H); } else if (p === 'bandes') { for (const i of clear ? [0, 4] : [0, 2, 4]) x.fillRect(0, (i * H) / 5, W, H / 5); } else if (p === 'galons') for (const q of [0, 0.8]) x.fillRect(W * q, 0, W * 0.2, H);
  else if (p === 'chevrons') { for (const o of clear ? [H * 0.98] : [H * 0.5, H * 0.98]) line(x, 24, col, -10, o - 50, c, o + 6, W + 10, o - 50); } else if (p === 'quartiers') { x.fillRect(0, 0, clear ? c * 0.4 : c, H / 2); x.fillRect(clear ? c * 1.6 : c, H / 2, c, H / 2); } else if (p === 'diagonale') { line(x, clear ? 22 : 42, col, -20, clear ? H * 0.5 : H + 10, clear ? W * 0.32 : W + 20, clear ? -14 : -10); if (clear) line(x, 22, col, W * 0.68, H + 14, W + 20, H * 0.5); }
  else if (p === 'croix') { if (!clear) { x.fillRect(c - 17, 0, 34, H); x.fillRect(0, H * 0.4, W, 34); } else for (const q of [0, W - 26]) x.fillRect(q, 0, 26, H); } else if (p === 'lys') { for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { const X = 34 + i * 62, Y = 34 + j * 62; if (clear && Math.abs(X - c) < 78) continue; lys(x, X, Y, 24, col); } } else { x.fillRect(0, 0, W, 30); x.fillRect(0, H - 34, W, 34); if (!clear) for (const X of [52, c, W - 52]) { x.beginPath(); x.arc(X, H / 2, 20, 0, TAU); x.fill(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; line(x, 5, col, X + Math.cos(a) * 24, H / 2 + Math.sin(a) * 24, X + Math.cos(a) * 34, H / 2 + Math.sin(a) * 34); } } }
}
const cache = new Map<Design, THREE.Texture[]>();
/** Texture du motif ; `main` ajoute l'emblème (grande voile de chaque mât principal). */
export function sailArt(d: Design, main: boolean): THREE.Texture {
  let L = cache.get(d); if (!L) { L = [false, true].map(e => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!; if (e) emblem(x, d.emb, d.ink); /* le motif passe derrière l'emblème */ x.globalCompositeOperation = 'destination-over'; pattern(x, d.pat, d.col, e); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }); cache.set(d, L); } return L[main ? 1 : 0];
}
