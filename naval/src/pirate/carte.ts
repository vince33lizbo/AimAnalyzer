// Aventure : la carte marine, dessinée. La même à la taverne et en mer. Les lieux se découvrent avec l'histoire.
import { Terrain } from '../sim/terrain';
import { app } from '../ui/view';
import { CHAPTERS, type Chapter } from './chapitres';
import { KEEP, LIEUX, type Lieu, type LieuId, region } from './monde';
import { PORTS, PORT_IDS, affairs, known } from './negoce';
import type { Home } from './quest';
/** Carré de mer dessiné : centre et demi-côté (m). */
const MID = { x: 0, z: 1050 }, HALF = 1980, INK = '#3b2414', RED = '#b3261a';
let paper: HTMLCanvasElement | null = null;
/** Parchemin et côtes, faits une seule fois. */
function sheet() {
  if (paper) return paper; const G = 360, c = document.createElement('canvas'); c.width = c.height = G; const q = c.getContext('2d')!, I = q.createImageData(G, G), o = LIEUX.port, R = region('port', { keep: true, guard: true }), T = Object.assign(Object.create(Terrain.prototype), { isles: R.isles, flats: R.flats, floor: -60 }) as Terrain, H = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) H[j * G + i] = T.exact(MID.x - o.x + ((i + 0.5) / G - 0.5) * 2 * HALF, MID.z - o.z + ((j + 0.5) / G - 0.5) * 2 * HALF);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const n = j * G + i, a = H[n], up = H[Math.max(0, n - G - 1)], dry = a > 0, edge = dry !== (H[Math.min(G * G - 1, n + 1)] > 0) || dry !== (H[Math.min(G * G - 1, n + G)] > 0), grain = ((i * 7919 + j * 104729) % 13) - 6, d = Math.hypot(i / G - 0.5, j / G - 0.5);
    const C = edge ? [70, 44, 24] : dry ? (a - up > 7 ? [150, 118, 70] : a > 45 ? [176, 150, 98] : [198, 174, 118]) : a > -12 ? [186, 180, 142] : [222, 203, 158], k = 1 - Math.max(0, d - 0.42) * 0.9; for (let b = 0; b < 3; b++) I.data[n * 4 + b] = C[b] * k + grain; I.data[n * 4 + 3] = 255;
  }
  q.putImageData(I, 0, 0); return (paper = c);
}
export interface Dot { x: number; z: number; h: number; col: string; me?: boolean }
export interface View { /** chapitre en cours : indice, et le chapitre joué */ at: number; ch: Chapter | null; /** en mer, repère de la mer : navires, destination, port */ dots?: Dot[]; spot?: Home | null }
/** Dessine la carte dans un canevas carré. */
export function drawMap(c: HTMLCanvasElement, v: View) {
  const x = c.getContext('2d')!, N = c.width, k = N / 2 / HALF, u = N / 620, X = (a: number) => N / 2 + (a - MID.x) * k, Y = (b: number) => N / 2 + (b - MID.z) * k, font = getComputedStyle(app).fontFamily; x.imageSmoothingEnabled = true; x.drawImage(sheet(), 0, 0, N, N); x.lineCap = 'round'; x.textAlign = 'center';
  const seen = new Set<LieuId>(['port', 'royal', ...CHAPTERS.slice(0, v.at + 1).map(q => q.place), ...PORT_IDS.filter(p => known(p, v.at)).map(p => PORTS[p].place)]), isles = affairs().isles as Partial<Record<LieuId, { by: number }>>, done = new Set(CHAPTERS.slice(0, v.at).map(q => q.place)), here = v.ch?.place, L = Object.entries(LIEUX) as [LieuId, Lieu][];
  const cross = (a: number, b: number, r: number, col: string, w: number) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(a - r, b - r); x.lineTo(a + r, b + r); x.moveTo(a + r, b - r); x.lineTo(a - r, b + r); x.stroke(); };
  const word = (t: string, a: number, b: number, s: number, col: string) => { x.font = `600 ${Math.round(s * u)}px ${font}`; const w = x.measureText(t).width / 2 + 8 * u, p = Math.max(w, Math.min(N - w, a)); x.lineWidth = 4 * u; x.strokeStyle = 'rgba(232,214,170,.9)'; x.strokeText(t, p, b); x.fillStyle = col; x.fillText(t, p, b); };
  if (here && here !== 'port') { const q = LIEUX[here]; x.strokeStyle = RED; x.lineWidth = 3 * u; x.setLineDash([9 * u, 8 * u]); x.beginPath(); x.moveTo(X(0), Y(0)); x.quadraticCurveTo(X(q.x / 2 + q.z * 0.1), Y(q.z / 2 - q.x * 0.1), X(q.x), Y(q.z)); x.stroke(); x.setLineDash([]); }
  { /* le fort de la Passe */ if (seen.has('passe')) { x.fillStyle = INK; x.fillRect(X(KEEP.x) - 5 * u, Y(KEEP.z) - 6 * u, 10 * u, 12 * u); } }
  for (const [id, q] of L) { if (id === 'port') continue; const a = X(q.x), b = Y(q.z); if (id === here) cross(a, b, 11 * u, RED, 6 * u); else if (done.has(id)) cross(a, b, 5 * u, INK, 3 * u); else if (id === 'royal' || (seen.has(id) && id === 'bourg')) { x.fillStyle = INK; x.beginPath(); x.arc(a, b, 4 * u, 0, 7); x.fill(); } if (seen.has(id)) word(q.name, a, b + 28 * u, id === here ? 18 : 15, id === here ? RED : INK); }
  /* îles à nous, ou au roi : un pavillon */ for (const [id, q] of L) { const by = isles[id]?.by ?? -1; if (by < 0) continue; const a = X(q.x) + 15 * u, b = Y(q.z) - 8 * u; x.strokeStyle = INK; x.lineWidth = 2 * u; x.beginPath(); x.moveTo(a, b + 12 * u); x.lineTo(a, b - 12 * u); x.stroke(); x.fillStyle = by ? '#2c5fa8' : '#1a1210'; x.fillRect(a, b - 12 * u, 17 * u, 11 * u); }
  /* notre port : une ancre */ { const a = X(0), b = Y(-30), r = 9 * u; x.strokeStyle = '#2f6b2f'; x.lineWidth = 3 * u; x.beginPath(); x.moveTo(a, b - r); x.lineTo(a, b + r); x.moveTo(a - r * 0.6, b - r * 0.5); x.lineTo(a + r * 0.6, b - r * 0.5); x.moveTo(a - r, b + r * 0.2); x.quadraticCurveTo(a, b + r * 1.7, a + r, b + r * 0.2); x.stroke(); word('Notre île', a, b - 16 * u, 16, '#2f5a2a'); }
  /* rose des vents */ { const a = N - 44 * u, b = 50 * u, r = 26 * u; x.fillStyle = INK; for (let i = 0; i < 4; i++) { x.save(); x.translate(a, b); x.rotate((i * Math.PI) / 2); x.beginPath(); x.moveTo(0, -r); x.lineTo(r * 0.2, 0); x.lineTo(-r * 0.2, 0); x.fill(); x.restore(); } word('N', a, b - r - 4 * u, 13, INK); }
  const o = v.ch ? LIEUX[v.ch.place] : LIEUX.port; if (v.spot) { x.strokeStyle = RED; x.lineWidth = 3 * u; x.beginPath(); x.arc(X(v.spot.x + o.x), Y(v.spot.z + o.z), 13 * u, 0, 7); x.stroke(); }
  for (const s of v.dots ?? []) { const l = (s.me ? 12 : 7) * u; x.save(); x.translate(X(s.x + o.x), Y(s.z + o.z)); x.rotate(s.h); x.beginPath(); x.moveTo(0, -l); x.lineTo(l * 0.5, l * 0.8); x.lineTo(-l * 0.5, l * 0.8); x.closePath(); x.fillStyle = s.col; x.fill(); x.strokeStyle = s.me ? '#fff' : INK; x.lineWidth = (s.me ? 3 : 1.5) * u; x.stroke(); x.restore(); }
}
/** Canevas prêt à poser, de `px` pixels de côté à l'écran. */
export function mapCanvas(px: number, v: View) { const c = document.createElement('canvas'), D = Math.min(2, devicePixelRatio || 1); c.width = c.height = Math.round(px * D); c.style.width = c.style.height = `${px}px`; c.className = 'parchemin'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', v.ch ? `Carte : ${LIEUX[v.ch.place].name}` : 'Carte'); drawMap(c, v); return c; }
