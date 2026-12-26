// Jeu avec un ami : prix des navires, champ de bataille, placement de départ. Sans affichage.
import { clamp } from '../sim/core';
import type { Isle } from '../sim/terrain';
import type { WeatherId } from '../game/session';
import { ALL } from '../pirate/fleet';
import type { Emb, Pat } from '../pirate/sails';
import type { Goal, Place } from '../pirate/ile';
import type { PSpec } from '../pirate/specs';
export const SHIPS: PSpec[] = [...new Set(ALL)].sort((a, b) => a.L - b.L);
export const spec = (id: string) => SHIPS.find(s => s.id === id);
/** Prix en points, tirés de centaines de batailles d'essai : à budget égal, deux flottes se valent (`node tools/ami-prix.mjs`). */
const PRICE: Record<string, number> = { chaloupe: 3, lougre: 4, william: 5, nymph: 7, goelette: 6, sloop: 8, henry: 8, revenge: 8, ranger: 15, cruelle: 16, granado: 17, rose: 18, lyme: 20, whydah: 24, qar: 30, adventure: 26, fortune: 29, hermione: 31, pearl: 31, fancy: 36, swallow: 41, cabo: 53, ganj: 53, vasa: 59, couronne: 64, soleil: 76, sovereign: 80, victory: 86, trinidad: 104, ocean: 105 };
/** Navire ajouté au jeu depuis : estimation d'après ses canons et sa taille. */
export const cost = (s: PSpec) => PRICE[s.id] ?? Math.max(3, Math.round(0.03 * s.L * s.L + s.guns.reduce((a, b) => a + b.n * b.cal, 0) * 0.1));
export const MAX = 16;
export const SIZES: { name: string; pts: number }[] = [{ name: 'Petite', pts: 120 }, { name: 'Moyenne', pts: 220 }, { name: 'Grande', pts: 340 }];
export type Aim = 'bataille' | Goal;
export const AIMS: Record<Aim, { name: string; desc: string }> = {
  bataille: { name: 'Bataille', desc: 'Coulez toute la flotte adverse.' },
  trésor: { name: 'Île au trésor', desc: 'Cinq coffres sur l’île du milieu. Le premier qui en ramène trois à son mouillage gagne. Couler toute la flotte adverse gagne aussi.' },
  assaut: { name: 'Assaut de l’île', desc: 'L’un défend l’île, l’autre débarque. Les rôles s’inversent à la manche suivante.' },
};
export type FieldId = 'calme' | 'tempête' | 'brume' | 'nuit';
/** `sight` : distance à laquelle une flotte repère l'autre. */
export const FIELDS: Record<FieldId, { name: string; weather: WeatherId; hour: number; sight: number }> = { calme: { name: 'Mer calme', weather: 'clair', hour: 17.2, sight: 1e9 }, tempête: { name: 'Tempête', weather: 'tempete', hour: 14, sight: 600 }, brume: { name: 'Brouillard', weather: 'brume', hour: 9, sight: 420 }, nuit: { name: 'Nuit', weather: 'clair', hour: 22.3, sight: 620 } };
export interface Rules0 { aim: Aim; field: FieldId; pts: number }
export interface Berth { id: string; /** place dans son propre camp : à droite, et vers l'ennemi (m) */ x: number; f: number }
export interface Banner { col: string; emb: Emb; pat: Pat }
export interface Fleet { ships: Berth[]; /** rang du navire amiral */ flag: number }
export const BANNER_COLS = ['#c3161c', '#1f3f94', '#d9a227', '#1f7a4a', '#6d2a8c', '#d8641c', '#1c8f9c', '#e6dcc4'];
export const EMBS: Emb[] = ['crane', 'sabres', 'coeur', 'sablier', 'os', 'foulard', 'deux', 'ancre', 'couronne', 'lys', 'soleil', 'croix'];
export const PATS: Pat[] = ['bas', 'raies', 'bandes', 'chevrons', 'quartiers', 'diagonale'];
// ------- Le champ de bataille : le même vu de chaque côté (demi-tour autour du centre) -------
/** Distance du centre à la ligne de départ, et zone de placement. */
export const LINE0 = 580, ZONE = { x: 640, back: 120, front: 300 };
/** Défenseur de l'île : il part plus près d'elle. */
export const GUARD0 = 400;
export const ISLE: Place = { x: 0, z: 0, r: 135 };
export function lands(aim: Aim, seed: number): Isle[] { const k = 'tropical' as const, a: Isle[] = [{ x: 500, z: 330, r: 105, h: 62, seed: 3 + (seed % 5), kind: k }, { x: -500, z: -330, r: 105, h: 62, seed: 3 + (seed % 5), rot: Math.PI, kind: k }]; return aim === 'bataille' ? a : [{ x: ISLE.x, z: ISLE.z, r: ISLE.r, h: 74, seed: 11 + (seed % 7), kind: k }, ...a]; }
export const homeOf = (side: 0 | 1): Place => ({ x: 0, z: side ? -(LINE0 + 190) : LINE0 + 190, r: 130 });
/** Place dans le camp vers place dans le monde. Camp 0 : au sud, tourné vers le nord. */
export const spot = (side: 0 | 1, b: { x: number; f: number }, line = LINE0) => (side ? { x: -b.x, z: -(line - b.f), h: Math.PI } : { x: b.x, z: line - b.f, h: 0 });
/** Rangement proposé : l'amiral au centre, les grands près de lui, les petits devant et sur les ailes. */
export function arrange(ids: string[]): Berth[] { const o = ids.map((id, i) => ({ i, L: spec(id)?.L ?? 0 })).sort((a, b) => b.L - a.L), out: Berth[] = []; o.forEach(({ i }, k) => { const row = Math.floor(k / 7), q = k % 7, s = q % 2 ? -(q + 1) / 2 : q / 2; out[i] = { id: ids[i], x: s * 92 + (row % 2) * 40, f: row * 85 + (Math.abs(s) % 2) * 22 }; }); return out; }
export const price = (L: { id: string }[]) => L.reduce((a, b) => a + (spec(b.id) ? cost(spec(b.id)!) : 1e6), 0);
/** Flotte reçue de l'autre : acceptée seulement si elle respecte les règles. */
export function fair(f: any, pts: number): Fleet | null {
  if (!f || !Array.isArray(f.ships) || !f.ships.length || f.ships.length > MAX) return null; const L: Berth[] = []; for (const b of f.ships) { if (!spec(b?.id) || !Number.isFinite(b.x) || !Number.isFinite(b.f)) return null; L.push({ id: b.id, x: clamp(b.x, -ZONE.x, ZONE.x), f: clamp(b.f, -ZONE.back, ZONE.front) }); } if (price(L) > pts) return null; return { ships: L, flag: clamp(Math.floor(+f.flag || 0), 0, L.length - 1) };
}
export const fairBanner = (b: any): Banner => ({ col: BANNER_COLS.includes(b?.col) ? b.col : BANNER_COLS[0], emb: EMBS.includes(b?.emb) ? b.emb : 'crane', pat: PATS.includes(b?.pat) ? b.pat : 'bas' });
