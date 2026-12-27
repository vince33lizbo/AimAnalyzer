// Mode pirate, travaux : ce que l'or fait pousser sur l'île et au port. Chaque ouvrage du joueur lui sert à quelque chose (`use`). Aucun affichage (village.ts, escale.ts).
import { type Camp, keepSaga, saga } from './saga';
export type WorkId = 'marche' | 'quai' | 'manoir' | 'phare' | 'chantier' | 'fort' | 'colosse';
/** Un ouvrage : prix en pièces d'or, puis d'où on le regarde (repère du village, voir havre.ts). */
export interface Work { id: WorkId; name: string; desc: string; /** prix pour le roi */ cost: number; /** prix pour le joueur, et à quoi l'ouvrage lui sert */ fee: number; use: string; s: number; f: number; y: number; yaw: number; dist: number; up: number }
export const WORKS: Work[] = [
  { id: 'marche', fee: 150, use: 'Chaque sortie rapporte 15 % d’or en plus', name: 'Le marché', desc: 'Six étals sous des toiles rayées', cost: 400, s: -36, f: 30, y: 2, yaw: 0.5, dist: 34, up: 0.34 },
  { id: 'quai', fee: 250, use: 'Les navires capturés se vendent 50 % plus cher', name: 'Le deuxième quai', desc: 'Place pour amarrer un navire de plus', cost: 600, s: -48, f: 112, y: 5, yaw: -0.7, dist: 105, up: 0.3 },
  { id: 'manoir', fee: 300, use: 'La moitié des recrues arrive déjà formée', name: 'La maison du capitaine', desc: 'La plus grande demeure du village', cost: 800, s: 48, f: 2, y: 5, yaw: -0.4, dist: 36, up: 0.24 },
  { id: 'phare', fee: 400, use: 'Deux fois moins de morts quand le bateau coule', name: 'Le phare', desc: 'Il guide les survivants jusqu’au port', cost: 1000, s: 60, f: 44, y: 12, yaw: 0.5, dist: 62, up: 0.2 },
  { id: 'chantier', fee: 500, use: 'Le bateau coûte 20 % moins cher à améliorer et à agrandir', name: 'Le chantier naval', desc: 'Un nouveau navire y prend forme', cost: 1500, s: 34, f: 72, y: 4, yaw: 0.95, dist: 46, up: 0.3 },
  { id: 'fort', fee: 700, use: 'La batterie du port encaisse 60 % de coups en plus', name: 'Les remparts', desc: 'Des murs et quatre tours face au large', cost: 2200, s: 0, f: 48, y: 4, yaw: 0.3, dist: 135, up: 0.38 },
  { id: 'colosse', fee: 900, use: 'Il fait peur : les canonniers du roi tirent moins bien et moins vite', name: 'Le colosse du port', desc: 'Une figure de proue géante à l’entrée du port', cost: 3000, s: 0, f: 200, y: 8, yaw: 0.45, dist: 46, up: 0.16 },
];
export const has = (c: Camp, id: WorkId) => c.built.includes(id);
/** Bâtit un ouvrage. Faux, et rien ne change, s'il existe déjà ou si l'or manque. */
export function build(c: Camp, id: WorkId, us = false): boolean { const w = WORKS.find(q => q.id === id)!, n = us ? w.fee : w.cost; if (has(c, id) || c.gold < n) return false; c.gold -= n; c.built.push(id); return true; }
/** Le joueur bâtit, et c'est gardé. */
export function raise(id: WorkId): boolean { const s = saga(); if (!build(s.camps[0], id, true)) return false; keepSaga(s); return true; }
/** Le roi dépense tout seul, du moins cher au plus cher. */
export function reign(c: Camp) { for (const w of WORKS) if (!has(c, w.id) && !build(c, w.id)) return; }
