// Mode pirate : bateaux en bois. Formes de coque, mâtures, batteries. Unités SI.
// Repère du bateau : x tribord, y haut (0 = flottaison), f avant (z = -f).
import { clamp, smooth } from '../sim/core';
/** Voile carrée : hauteur de la vergue haute au-dessus du pont, hauteur et largeur de toile. */
export interface SailDef { y: number; h: number; w: number }
export interface MastDef { name: string; f: number; h: number; r: number; sails: SailDef[]; /** brigantine : voile aurique vers l'arrière */ gaff?: boolean }
export interface Battery { y: number; n: number; f0: number; f1: number; cal: number }
export interface PSpec {
  id: string; name: string; desc: string; L: number; B: number; T: number; /** hauteur du pont au milieu */ D: number; fc: number; fcF: number; qd: number; qdF: number;
  masts: MastDef[]; guns: Battery[]; /** mortiers à bombes sur pivot, au milieu du pont : stations et calibre */ mortars?: { f: number[]; cal: number }; crew: number; v: number; turn: number; reload: number; pump: number; teams: number;
  /** pas un bateau : un bout de terre où l'on se bat à pied (descente.ts) */ sol?: Sol;
  /** vrai bateau : repères d'histoire, force de 0 à 4, pavillon */ real?: string; tier?: number; flag?: Flag; /** dessin de voiles particulier (sails.ts) : le bateau du joueur dans l'aventure */ look?: string;
}
/** Terre-plein : rayon, hauteur, ponton vers -f (bout et demi-largeur), obstacles à contourner avec leur hauteur. */
export interface Sol { r: number; h: number; tip: number; w: number; blocks: { x: number; f: number; r: number; h: number }[] }
export type Flag = 'pirate' | 'roi' | 'france' | 'angleterre' | 'harpon';
const mast = (name: string, f: number, h: number, w: number, n: 2 | 3, gaff = false): MastDef => ({ name, f, h, r: 0.012 * h + 0.1, gaff, sails: (n === 3 ? [[0.42, 0.3, 1], [0.7, 0.26, 0.82], [0.91, 0.18, 0.6]] : [[0.5, 0.36, 1], [0.86, 0.33, 0.78]]).map(([y, s, k]) => ({ y: y * h, h: s * h, w: w * k })) });
export const PIRATES: Record<string, PSpec> = {
  cotre: { id: 'cotre', name: 'Cotre', desc: 'Petit, vif, un seul mât. Mieux vaut ne pas le perdre.', L: 22, B: 6.6, T: 2.1, D: 1.7, fc: 0, fcF: 99, qd: 0.7, qdF: -6, masts: [mast('Grand mât', 1.5, 19, 11, 2, true)], guns: [{ y: 2.35, n: 5, f0: -7.6, f1: 6, cal: 9 }], crew: 45, v: 12, turn: 13, reload: 6, pump: 1, teams: 1 },
  brick: { id: 'brick', name: 'Brick', desc: 'Deux mâts, huit canons par bord. Rapide et équilibré.', L: 31, B: 8.8, T: 2.7, D: 2.1, fc: 0, fcF: 99, qd: 1, qdF: -9, masts: [mast('Mât de misaine', 7.5, 24, 14, 3), mast('Grand mât', -4, 26, 15, 3, true)], guns: [{ y: 2.8, n: 8, f0: -12, f1: 10.5, cal: 12 }], crew: 100, v: 11, turn: 10, reload: 7, pump: 1.25, teams: 2 },
  fregate: { id: 'fregate', name: 'Frégate', desc: 'Trois mâts, treize canons par bord sous le pont. Encaisse et frappe fort.', L: 43, B: 11.4, T: 3.7, D: 3.7, fc: 1.2, fcF: 12.5, qd: 1.5, qdF: -10, masts: [mast('Mât de misaine', 13, 29, 17, 3), mast('Grand mât', 0.5, 33, 19, 3), mast('Mât d’artimon', -13, 25, 13, 3, true)], guns: [{ y: 1.95, n: 13, f0: -16.5, f1: 14.5, cal: 18 }], crew: 220, v: 10, turn: 7.5, reload: 8.5, pump: 1.6, teams: 3 },
  galion: { id: 'galion', name: 'Galion', desc: 'Deux ponts, vingt-deux canons par bord. Lourd, très lent à virer, terrible de près.', L: 50, B: 14, T: 4.5, D: 5.4, fc: 1.8, fcF: 14.5, qd: 2.6, qdF: -10.5, masts: [mast('Mât de misaine', 15.5, 31, 19, 3), mast('Grand mât', 1, 36, 22, 3), mast('Mât d’artimon', -15, 27, 14, 3, true)], guns: [{ y: 1.7, n: 12, f0: -18, f1: 16, cal: 24 }, { y: 4, n: 10, f0: -15, f1: 13, cal: 12 }], crew: 380, v: 8.4, turn: 5.2, reload: 10, pump: 2, teams: 4 },
};
/** Fond de coque à la station f. */
export const keelY = (s: PSpec, f: number) => { const t = (2 * f) / s.L; return -s.T * (1 - 0.8 * smooth(0.72, 1, t)) * (1 - 0.2 * smooth(0.8, 1, -t)); };
/** Pont (gaillards compris). */
export const sheer = (s: PSpec, f: number) => s.D + s.L * 0.02 * ((2 * f) / s.L) ** 2;
export const pdeck = (s: PSpec, f: number) => sheer(s, f) + (f > s.fcF ? s.fc : f < s.qdF ? s.qd : 0);
export const RAIL = 1.05;
/** Demi-largeur de coque à la station f et à la hauteur y ; 0 hors de la coque. */
export function hullX(s: PSpec, f: number, y: number) {
  const t = (2 * f) / s.L; if (t > 1 || t < -1) return 0; const k = keelY(s, f), top = pdeck(s, f) + RAIL; if (y < k || y > top) return 0;
  let w = t > 0.2 ? 1 - Math.pow((t - 0.2) / 0.8, 2.5) : 1; const run = Math.max(0, (-t - 0.35) / 0.65); w *= 1 - 0.26 * run * run;
  if (y < 0) { const u = clamp((y - k) / -k, 0, 1); const full = Math.pow(1 - Math.pow(1 - u, 2.4), 0.62); w *= full * (1 - 0.72 * run * run * (1 - u)) * (1 - 0.35 * Math.max(0, t) ** 3 * (1 - u)); }
  else w *= t > 0.55 ? 1 + 0.12 * smooth(0.55, 1, t) * Math.min(1, y / 4) : 1 - 0.13 * Math.pow(y / (s.D + 3.5), 1.6);
  return (s.B / 2) * w;
}
export const gunF = (b: Battery, i: number) => b.n > 1 ? b.f0 + ((b.f1 - b.f0) * i) / (b.n - 1) : (b.f0 + b.f1) / 2;
