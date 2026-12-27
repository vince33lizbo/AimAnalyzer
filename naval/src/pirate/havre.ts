// Mode pirate, îles des deux camps : plan des lieux et ce que chacun montre, tirés de la saga. Aucun affichage ici (village.ts, escale.ts).
// Tout part d'un point d'ancrage (`Haven.at`) : la même île pourra être posée sur un champ de bataille.
import { type Flat, type Isle, Terrain } from '../sim/terrain';
import { type Camp, type Figure, type Grave, type Unit, drill, saga } from './saga';
import { ALL, CORSAIRS, ROYALS, SMALL } from './fleet';
import type { PSpec } from './specs';
import { stash } from './tresor';
import { has } from './travaux';
export type PlaceId = 'port' | 'taverne' | 'maisons' | 'coffres' | 'faits' | 'tombes' | 'travaux' | 'commerce' | 'prison' | 'iles';
/** Un lieu : point regardé (repère du village : s vers l'est, f vers le large, y au-dessus de la terrasse), cap et recul de la caméra. */
export interface Place { id: PlaceId; name: string; s: number; f: number; y: number; yaw: number; dist: number; up: number }
export const PLACES: Record<PlaceId, Place> = {
  port: { id: 'port', name: 'Mon bateau', s: 0, f: 128, y: 6, yaw: 0.85, dist: 118, up: 0.24 }, taverne: { id: 'taverne', name: 'Taverne', s: 34, f: -16, y: 3, yaw: -0.35, dist: 44, up: 0.2 }, maisons: { id: 'maisons', name: 'Équipage', s: 0, f: -26, y: 4, yaw: -0.25, dist: 78, up: 0.36 }, coffres: { id: 'coffres', name: 'Trésor', s: -34, f: -8, y: 2.2, yaw: -0.08, dist: 18, up: 0.14 },
  faits: { id: 'faits', name: 'Palmarès', s: 0, f: 8, y: 3, yaw: 0.42, dist: 34, up: 0.25 }, tombes: { id: 'tombes', name: 'Cimetière', s: 52, f: 24, y: 1, yaw: -0.5, dist: 30, up: 0.33 }, travaux: { id: 'travaux', name: 'Bâtir l’île', s: 0, f: 50, y: 4, yaw: 0.35, dist: 190, up: 0.36 },
  commerce: { id: 'commerce', name: 'Commerce', s: 25, f: 38, y: 2.5, yaw: 0.35, dist: 34, up: 0.24 }, prison: { id: 'prison', name: 'Prison', s: -53, f: 8, y: 2.5, yaw: 0.6, dist: 32, up: 0.24 }, iles: { id: 'iles', name: 'Vos îles', s: 0, f: 60, y: 10, yaw: 0.2, dist: 260, up: 0.5 },
};
/** Terrasse du village : hauteur, rayon plat ; appontement : début, fin, hauteur et demi-largeur. */
export const YARD = { h: 4.2, r: 78 }, PIER = { f0: 72, f1: 190, y: 3.1, w: 3.2 };
/** Deuxième quai, une fois bâti : décalage vers l'est, début et fin. */
export const PIER2 = { s: -46, f0: 68, f1: 165 };
export interface House { s: number; f: number; ry: number; w: number; l: number; owner: { fig: Figure; ship: string } | null }
export interface Mooring { spec: PSpec; name: string; unit: Unit | null; s: number; f: number; /** cap */ h: number }
export interface Haven { side: 0 | 1; camp: Camp; isle: Isle; flats: Flat[]; /** centre du village dans le monde */ at: { x: number; z: number }; houses: House[]; ships: Mooring[]; trophies: { spec: PSpec | null; name: string; n: number }[]; graves: Grave[]; /** tentacules de Kraken gardés avec les coffres */ kraken: number }

/** Rivage de l'île plein sud, d'où l'on regarde le large. */
function shore(i: Isle) { const T = Object.assign(Object.create(Terrain.prototype), { isles: [i], flats: [], floor: -60 }) as Terrain; for (let z = i.r * 1.9; z > 0; z -= 3) if (T.exact(i.x, i.z + z) > 2.5) return i.z + z; return i.z + i.r; }
const isle = (side: 0 | 1): Isle => (side ? { x: 0, z: -260, r: 300, h: 125, seed: 23, kind: 'tropical' } : { x: 0, z: -260, r: 290, h: 150, seed: 8, kind: 'tropical' });
/** Emplacements des maisons : deux rues en arc, au fond et sur les côtés ; la vue vers la mer reste libre. */
const LOTS: [number, number][] = [...[-0.42, 0.42, -0.14, 0.14, -0.7, 0.7, -1.02, 1.02].map(a => [a, 66] as [number, number]), ...[-0.2, 0.2, -0.58, 0.58].map(a => [a, 48] as [number, number]), ...[-1.36, 1.36, -1.66, 1.66].map(a => [a, 65] as [number, number])];
const HOMES = 5;
/** Les plus aguerris du camp, un par navire au plus tant qu'il y a le choix. */
export function elders(c: Camp, n: number) { const L = [...Object.values(c.u), ...(c.shore ? [{ name: 'à terre', fig: c.shore.fig }] : [])].flatMap(u => [...u.fig].sort((a, b) => b.b - a.b).map((fig, i) => ({ fig, ship: u.name, i }))).filter(o => o.fig.b > 0); return L.sort((a, b) => b.fig.b - b.i * 1.5 - (a.fig.b - a.i * 1.5) || a.ship.localeCompare(b.ship)).slice(0, n); }
/** `on` : centre de l'île, pour la poser sur un champ de bataille ; le village regarde toujours vers +z. `fleet` : navires à montrer au port (modèle, nom), celui du joueur d'abord ; sinon ceux de la saga, complétés. */
export function haven(side: 0 | 1, room: number, S = saga(), on?: { x: number; z: number }, fleet: [string, string][] | null = null): Haven {
  const camp = S.camps[side], two = has(camp, 'quai'), most = room + (two ? 1 : 0), i = { ...isle(side), ...on }, at = { x: i.x, z: shore(i) - 36 }, own = elders(camp, LOTS.length);
  const houses = LOTS.slice(0, Math.max(HOMES, own.length)).map(([a, r], k) => { const s = Math.sin(a) * r, f = -Math.cos(a) * r; return { s, f, ry: a * -0.9, w: 6 + ((k * 7) % 4) * 0.6, l: 7.5 + ((k * 5) % 3), owner: own[k] ?? null }; });
  /* au quai : le navire de la dernière bataille, puis le plus grand ; au mouillage : les plus aguerris */ const last = S.log[S.log.length - 1]?.ship, spec = (id: string) => ALL.find(q => q.id === id)!, units = Object.values(camp.u).filter(u => spec(u.id)); const val = (u: Unit) => (spec(u.id).tier ?? 0) * 2 + drill(u) * 5 + (u.name === last && !side ? 100 : 0) + (SMALL.some(q => q.id === u.id) ? -4 : 0); units.sort((a, b) => val(b) - val(a));
  const docks: { spec: PSpec; name: string; unit: Unit | null }[] = fleet ? fleet.slice(0, most).map(([id, name]) => ({ spec: spec(id), name, unit: camp.u[name] ?? null })) : units.slice(0, most).map(u => ({ spec: spec(u.id), name: u.name, unit: u })); const spare = fleet ? [] : side ? [...ROYALS].reverse() : [CORSAIRS.find(q => q.id === 'qar')!, ...[...CORSAIRS].reverse()]; for (const q of spare) if (docks.length < Math.min(4, most) && !docks.some(d => d.spec === q)) docks.push({ spec: q, name: q.name, unit: null });
  const bay = [[-78, 150, 0.5], [84, 160, -0.6], [-128, 96, 1.1], [140, 108, -1.2], [-60, 235, 1.9], [72, 240, -1.7]]; const ships = docks.slice(0, 2 + bay.length).map((d, k) => (k < 2 ? { ...d, s: (k ? 1 : -1) * (PIER.w + d.spec.B / 2 + 1.3), f: 108 + d.spec.L / 2, h: Math.PI } : { ...d, ...(two && k === 2 ? { s: PIER2.s - PIER.w - d.spec.B / 2 - 1.3, f: 92 + d.spec.L / 2, h: Math.PI } : { s: bay[k - 2][0], f: bay[k - 2][1], h: bay[k - 2][2] }) }));
  const trophies = Object.entries(camp.prizes).map(([name, n]) => ({ name, n, spec: ALL.find(q => name.startsWith(q.name)) ?? null })).sort((a, b) => b.n * (1 + (b.spec?.tier ?? 0)) - a.n * (1 + (a.spec?.tier ?? 0))).slice(0, 12);
  return { side, camp, isle: i, flats: [{ x: at.x, z: at.z, r: YARD.r, h: YARD.h }], at, houses, ships, trophies, graves: [...camp.graves].reverse(), kraken: side ? 0 : stash().tentacule };
}
