// Aventure : la carte. Une seule géographie pour toute l'histoire ; chaque lieu y a sa place. Aucun affichage ici (carte.ts la dessine).
// Repère de la carte : x vers l'est, z vers le sud, (0, 0) à l'entrée de notre port. En mer, tout est décalé pour que le lieu de l'action
// soit à l'origine : les capitaines de l'ordinateur s'y tiennent (capitaine.ts).
import { type Flat, type Isle, Terrain } from '../sim/terrain';
import { rock } from './fort';
import { type Haven, haven } from './havre';

export type LieuId = 'port' | 'mouettes' | 'pecheurs' | 'route' | 'crique' | 'banc' | 'passe' | 'os' | 'gouffre' | 'royal' | 'bourg';
export interface Lieu { name: string; /** là où l'on se retrouve en mer */ x: number; z: number }
export const LIEUX: Record<LieuId, Lieu> = {
  port: { name: 'Notre île', x: 0, z: 330 }, mouettes: { name: 'La Roche aux Mouettes', x: 330, z: 470 }, pecheurs: { name: 'L’Anse des Pêcheurs', x: -520, z: 430 },
  route: { name: 'La Route des Marchands', x: 420, z: 1130 }, crique: { name: 'La Crique Noire', x: 830, z: 640 }, banc: { name: 'Le Banc des Noyés', x: -380, z: 960 },
  passe: { name: 'Le fort de la Passe', x: -720, z: 1330 }, os: { name: 'L’Île aux Os', x: 850, z: 60 }, gouffre: { name: 'Le Trou sans Fond', x: 60, z: 860 }, royal: { name: 'Fort-Royal', x: 420, z: 1760 }, bourg: { name: 'Port-Doré', x: 1430, z: 1450 },
};
/** Terres, dans le repère de la carte ; notre île vient de havre.ts. */
const LANDS: (Isle & { of: LieuId })[] = [
  { of: 'mouettes', x: 560, z: 330, r: 105, h: 70, seed: 6, kind: 'roche' }, { of: 'pecheurs', x: -930, z: 330, r: 270, h: 110, seed: 12, kind: 'tropical' }, { of: 'crique', x: 1290, z: 720, r: 330, h: 150, seed: 5, kind: 'tropical' },
  { of: 'passe', x: -1330, z: 1370, r: 350, h: 165, seed: 15, kind: 'tropical' }, { of: 'os', x: 1330, z: -120, r: 230, h: 120, seed: 21, kind: 'roche' }, { of: 'royal', x: 620, z: 2420, r: 420, h: 190, seed: 17, kind: 'tropical' }, { of: 'bourg', x: 1700, z: 1720, r: 220, h: 95, seed: 3, kind: 'tropical' },
];
/** Fort du roi dans la Passe, notre batterie devant le port, et haut-fond où seuls les petits bateaux passent. */
export const KEEP = { x: -900, z: 1290 }, GUARD = { x: 265, z: 20 }, SHOAL = { x: -380, z: 760, r: 62, h: -3.7 };
/** Rayon du port, où l'on est rentré. */
export const HOME_R = 85;
/** Côté du carré de mer calculé autour de l'action (m) : assez pour tout le trajet. */
export const SPAN = 6600;
/** Bord d'une terre, à peu près, pour la carte et les essais. */
export const lands = () => LANDS;

/** Un petit port au bord d'une terre (bourgade.ts le dessine) : terre-plein, direction du large, et là où l'on accoste. */
export interface Town { id: LieuId; x: number; z: number; /** vers le large */ ux: number; uz: number; dock: { x: number; z: number } }
export const TOWN = { r: 30, h: 3.4, in: 24, out: 92 }; let towns: Town[] | null = null;
/** Les ports, dans le repère de la carte. Le rivage est cherché une fois, sur le relief. */
export function harbours(): Town[] { return (towns ??= LANDS.filter(l => l.of !== 'royal' && l.of !== 'passe').map(({ of, ...l }) => { const c = LIEUX[of], dx = c.x - l.x, dz = c.z - l.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d, T = Object.assign(Object.create(Terrain.prototype), { isles: [l], flats: [], floor: -60 }) as Terrain; let s = l.r; for (let q = d; q > 0; q -= 3) if (T.exact(l.x + ux * q, l.z + uz * q) > 2) { s = q; break; } const at = (k: number) => ({ x: l.x + ux * k, z: l.z + uz * k }); return { id: of, ...at(s - TOWN.in), ux, uz, dock: at(s + TOWN.out) }; })); }

export interface Region { /** ports des autres îles, à leur place en mer */ towns: Town[]; isles: Isle[]; flats: Flat[]; /** notre village, à sa place */ hv: Haven; /** entrée du port */ home: { x: number; z: number }; /** passe du repère de la carte à celui de la mer */ to(p: { x: number; z: number }): { x: number; z: number } }
/** La mer autour du lieu `id`. `far` : on ne garde que les terres à cette distance du lieu ou de la route du retour (téléphone). */
export function region(id: LieuId, o: { far?: number; keep?: boolean; guard?: boolean; ships?: number } = {}): Region {
  const c = LIEUX[id], to = (p: { x: number; z: number }) => ({ x: p.x - c.x, z: p.z - c.z }), hv0 = haven(0, o.ships ?? 3), dz = -(hv0.at.z + 232), far = o.far ?? 1e9;
  const move = <T extends { x: number; z: number }>(p: T): T => ({ ...p, ...to({ x: p.x, z: p.z + dz }) }), hv: Haven = { ...hv0, isle: move(hv0.isle), at: move(hv0.at), flats: hv0.flats.map(move) };
  /* distance d'une terre au segment qui va du lieu au port */ const L2 = c.x * c.x + c.z * c.z, near = (i: Isle) => { const t = Math.max(0, Math.min(1, (i.x * c.x + i.z * c.z) / L2)); return Math.hypot(i.x - c.x * t, i.z - c.z * t) - i.r < far; };
  const kept = LANDS.filter(near), towns = harbours().filter(t => kept.some(l => l.of === t.id)).map(t => ({ ...t, ...to(t), dock: to(t.dock) })), isles = [hv.isle, ...kept.map(({ of: _, ...i }) => ({ ...i, ...to(i) }))], S = to(SHOAL), flats: Flat[] = [...hv.flats, { ...SHOAL, ...S }, ...towns.map(t => ({ x: t.x, z: t.z, r: TOWN.r, h: TOWN.h }))]; if (o.keep) { const k = to(KEEP); flats.push(rock(k.x, k.z)); } if (o.guard) { const g = to(GUARD); flats.push(rock(g.x, g.z)); }
  return { towns, isles, flats, hv, home: to({ x: 0, z: 0 }), to };
}
