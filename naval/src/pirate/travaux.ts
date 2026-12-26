// Mode pirate, travaux : ce que l'or fait pousser sur l'île et au port. Rien ici n'aide au combat. Aucun affichage (village.ts, escale.ts).
import { type Camp, keepSaga, saga } from './saga';
export type WorkId = 'marche' | 'quai' | 'manoir' | 'phare' | 'chantier' | 'fort' | 'colosse';
/** Un ouvrage : prix en pièces d'or, puis d'où on le regarde (repère du village, voir havre.ts). */
export interface Work { id: WorkId; name: string; desc: string; cost: number; s: number; f: number; y: number; yaw: number; dist: number; up: number }
export const WORKS: Work[] = [
  { id: 'marche', name: 'Le marché', desc: 'Six étals sous des toiles rayées', cost: 400, s: -36, f: 30, y: 2, yaw: 0.5, dist: 34, up: 0.34 },
  { id: 'quai', name: 'Le deuxième quai', desc: 'Place pour amarrer un navire de plus', cost: 600, s: -48, f: 112, y: 5, yaw: -0.7, dist: 105, up: 0.3 },
  { id: 'manoir', name: 'La maison du capitaine', desc: 'La plus grande demeure du village', cost: 800, s: 48, f: 2, y: 5, yaw: -0.4, dist: 36, up: 0.24 },
  { id: 'phare', name: 'Le phare', desc: 'Il guide les survivants jusqu’au port', cost: 1000, s: 60, f: 44, y: 12, yaw: 0.5, dist: 62, up: 0.2 },
  { id: 'chantier', name: 'Le chantier naval', desc: 'Un nouveau navire y prend forme', cost: 1500, s: 34, f: 72, y: 4, yaw: 0.95, dist: 46, up: 0.3 },
  { id: 'fort', name: 'Les remparts', desc: 'Des murs et quatre tours face au large', cost: 2200, s: 0, f: 48, y: 4, yaw: 0.3, dist: 135, up: 0.38 },
  { id: 'colosse', name: 'Le colosse du port', desc: 'Une figure de proue géante à l’entrée du port', cost: 3000, s: 0, f: 200, y: 8, yaw: 0.45, dist: 46, up: 0.16 },
];
export const has = (c: Camp, id: WorkId) => c.built.includes(id);
/** Bâtit un ouvrage. Faux, et rien ne change, s'il existe déjà ou si l'or manque. */
export function build(c: Camp, id: WorkId): boolean { const w = WORKS.find(q => q.id === id)!; if (has(c, id) || c.gold < w.cost) return false; c.gold -= w.cost; c.built.push(id); return true; }
/** Le joueur bâtit, et c'est gardé. */
export function raise(id: WorkId): boolean { const s = saga(); if (!build(s.camps[0], id)) return false; keepSaga(s); return true; }
/** Le roi dépense tout seul, du moins cher au plus cher. */
export function reign(c: Camp) { for (const w of WORKS) if (!has(c, w.id) && !build(c, w.id)) return; }
