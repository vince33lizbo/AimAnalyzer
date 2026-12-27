// Aventure : LE bateau du joueur, un seul du début à la fin. Il commence minable ; l'or rapporté en mer l'agrandit et l'améliore au port.
// Une amélioration n'est qu'une fiche de navire retouchée (`tuned`) et quelques réglages du navire en mer (`fit`). Aucun affichage (bateau.ts).
import { type Voyage, chapter, keepVoyage, voyage } from './aventure';
import { ALL } from './fleet';
import { type Camp, type Gain0, type Tale0, keepSaga, saga } from './saga';
import type { PShip } from './sim';
import type { PSpec } from './specs';
import type { Out, Tally } from './stats';
export type PartId = 'canons' | 'coque' | 'voiles' | 'harpons' | 'cale' | 'hamacs';
/** Le bateau : nom choisi par le joueur, coque (rang dans HULLS), niveau de chaque amélioration. */
export interface Boat { name: string; hull: number; up: Record<PartId, number> }

// ------- Réglages : tout l'équilibre des améliorations est ici -------
/** Coques, de la plus petite à la plus grande. Chacune se débloque au chapitre qui la conseille (`Chapter.hull`). */
export const HULLS: { id: string; name: string; cost: number; /** d'où vient le bois, dit par Barnabé */ why: string }[] = [
  { id: 'chaloupe', name: 'Chaloupe', cost: 0, why: '' },
  { id: 'lougre', name: 'Lougre', cost: 200, why: 'Je démonte le lougre du percepteur et je le cloue sur le nôtre.' },
  { id: 'sloop', name: 'Sloop', cost: 300, why: 'Avec le bois du marchand, je lui refais une coque de sloop.' },
  { id: 'revenge', name: 'Grand sloop', cost: 400, why: 'Les contrebandiers m’ont vendu douze canons, sans facture.' },
  { id: 'ranger', name: 'Trois-mâts', cost: 500, why: 'La cargaison de Malo donne deux mâts de plus et seize canons.' },
  { id: 'whydah', name: 'Frégate pirate', cost: 650, why: 'J’ai les plans d’une frégate. Il me manque seulement votre or.' },
  { id: 'qar', name: 'Vaisseau pirate', cost: 800, why: 'J’ai relevé les mesures du navire de Barbe-Noire. Je peux faire pareil.' },
  { id: 'fancy', name: 'Grand vaisseau', cost: 950, why: 'Avec les os du Kraken, je renforce la quille. Ne demandez pas comment.' },
  { id: 'cabo', name: 'Géant des mers', cost: 1100, why: 'Grandmorgue a laissé des épaves partout. J’ai tout gardé.' },
];
export const TOP = 5;
/** Prix de chaque niveau. */
export const COST = [60, 120, 200, 320, 480];
/** Effet d'un niveau. */
const STEP = { load: 0.05, cal: 0.06, hull: 0.06, speed: 0.035, turn: 0.04, grip: 1, pump: 0.12, men: 0.07 }; /** niveaux de cale qui donnent chacun une équipe de charpentiers en plus */ const TEAMS = [2, 4];
const pc = (k: number) => `${Math.round(k * 100)} %`;
export interface Part { name: string; /** à quoi ça sert, en une phrase */ what: string; /** effet du niveau `n` */ say(n: number): string }
export const PARTS: Record<PartId, Part> = {
  canons: { name: 'Canons', what: 'Tirer plus vite, avec des boulets plus lourds.', say: n => `tir ${pc(n * STEP.load)} plus rapide, boulets ${pc(n * STEP.cal)} plus lourds` },
  coque: { name: 'Coque', what: 'Encaisser plus de coups avant de couler.', say: n => `${pc(n * STEP.hull)} de dégâts en moins` },
  voiles: { name: 'Voiles', what: 'Aller plus vite et tourner plus court. La toile change d’aspect.', say: n => `${pc(n * STEP.speed)} plus rapide, virage ${pc(n * STEP.turn)} plus court` },
  harpons: { name: 'Harpons', what: 'Capturer plus vite un navire sans mâts ou sans gouvernail.', say: n => `capture en ${9 - n * STEP.grip} secondes au lieu de 9` },
  cale: { name: 'Pompes et charpentiers', what: 'Vider l’eau et boucher les trous plus vite.', say: n => `pompes ${pc(n * STEP.pump)} plus fortes${n >= TEAMS[0] ? `, ${TEAMS.filter(k => n >= k).length} équipe${n >= TEAMS[1] ? 's' : ''} de charpentiers en plus` : ''}` },
  hamacs: { name: 'Hamacs', what: 'Embarquer plus de marins : le bateau tient plus longtemps.', say: n => `${pc(n * STEP.men)} de marins en plus` },
};
export const PART_IDS = Object.keys(PARTS) as PartId[];

const none = (): Boat['up'] => ({ canons: 0, coque: 0, voiles: 0, harpons: 0, cale: 0, hamacs: 0 });
/** Rang de la coque conseillée par l'histoire, la plus grande qu'on puisse avoir. */ export const wanted = () => Math.max(0, HULLS.findIndex(q => q.id === chapter().hull));
/** Le bateau du joueur. Une partie commencée avant le chantier reçoit la coque de son chapitre. */
export function boat(v: Voyage = voyage()): Boat { const b = v.boat; if (b && b.hull >= 0 && b.hull < HULLS.length) { b.up = { ...none(), ...b.up }; return b; } return (v.boat = { name: 'La Puce', hull: v.at ? wanted() : 0, up: none() }); }
export const hullSpec = (k: number): PSpec => ALL.find(s => s.id === HULLS[k].id)!;
/** Nombre de canons, compté sur les deux bords. */ export const guns = (s: PSpec) => +(s.desc.match(/^\d+/)?.[0] ?? 2 * s.guns.reduce((a, b) => a + b.n, 0));
/** Fiche du bateau amélioré. Même identifiant : les maquettes en cache restent valables. */
export function tuned(b: Boat = boat(), hull = b.hull): PSpec { const s = hullSpec(hull), u = b.up; return { ...s, reload: s.reload * (1 - STEP.load * u.canons), v: s.v * (1 + STEP.speed * u.voiles), turn: s.turn * (1 + STEP.turn * u.voiles), pump: s.pump * (1 + STEP.pump * u.cale), teams: s.teams + TEAMS.filter(k => u.cale >= k).length, crew: Math.round(s.crew * (1 + STEP.men * u.hamacs)), look: `puce${[0, 1, 1, 2, 2, 3][u.voiles]}` }; }
/** Le navire du joueur, à la mise à l'eau. À appeler une fois, avant que son équipage soit compté. */
export function fit(s: PShip, b: Boat = boat()) { s.spec = tuned(b); s.crew = s.spec.crew; for (const g of s.guns) g.cal *= 1 + STEP.cal * b.up.canons; s.guard *= 1 - STEP.hull * b.up.coque; }
/** Secondes gagnées pour prendre un navire au harpon. */ export const grip = (b: Boat = boat()) => STEP.grip * b.up.harpons;
/** Retard sur la coque conseillée : chaque rang adoucit les ennemis comme un échec, l'histoire reste gagnable. */ export const behind = (b: Boat = boat()) => Math.max(0, wanted() - b.hull);

// ------- Achats -------
const cut = (n: number) => (saga().camps[0].built.includes('chantier') ? Math.round((n * 0.8) / 5) * 5 : n);
/** Niveau le plus haut qu'accepte une coque de ce rang. */ export const most = (hull: number) => Math.min(TOP, 2 + Math.floor(hull / 2));
/** Prix du niveau suivant, nul au maximum. */ export const price = (id: PartId, b: Boat = boat()) => (b.up[id] < TOP ? cut(COST[b.up[id]]) : null);
/** Agrandissement suivant : nul si la coque est la plus grande ; `open` faux tant que l'histoire n'y est pas. */
export function growth(b: Boat = boat()) { const n = HULLS[b.hull + 1]; return n ? { ...n, cost: cut(n.cost), open: b.hull < wanted() } : null; }
function spend(n: number) { const c = saga().camps[0]; if (c.gold < n) return false; c.gold -= n; keepSaga(); return true; }
export function improve(id: PartId): boolean { const b = boat(), c = price(id, b); if (c === null || b.up[id] >= most(b.hull) || !spend(c)) return false; b.up[id]++; keepVoyage(); return true; }
export function enlarge(): boolean { const b = boat(), g = growth(b); if (!g?.open || !spend(g.cost)) return false; b.hull++; keepVoyage(); return true; }
/** Rebaptise le bateau ; son équipage et ses souvenirs le suivent. */
export function christen(t: string): boolean { const n = t.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24), b = boat(), c = saga().camps[0]; if (!n || n === b.name || c.u[n]) return false; const u = c.u[b.name]; if (u) { delete c.u[b.name]; u.name = n; c.u[n] = u; } if (c.aboard === b.name) c.aboard = n; b.name = n; keepSaga(); keepVoyage(); return true; }
/** Y a-t-il quelque chose à acheter tout de suite ? */
export function affordable(): boolean { const b = boat(), or = saga().camps[0].gold, g = growth(b); return (!!g?.open && g.cost <= or) || PART_IDS.some(id => { const c = price(id, b); return c !== null && b.up[id] < most(b.hull) && c <= or; }); }

// ------- L'or d'une sortie -------
export const SPOILS = { base: 15, /** par canon */ gun: 4, /** un navire pris se vend mieux qu'une épave */ taken: 1.5, /** effets du marché et du deuxième quai */ market: 0.15, quay: 0.5 };
/** Ce que vaut un navire mis hors de combat par le joueur. */
export const worth = (o: Pick<Out, 'guns' | 'how'>, c: Camp = saga().camps[0]) => Math.round((SPOILS.base + SPOILS.gun * o.guns) * (o.how === 'rendu' ? SPOILS.taken * (c.built.includes('quai') ? 1 + SPOILS.quay : 1) : 1));
/** Après `Muster.settle` : ajoute l'or des prises, et garde le détail de la sortie pour le raconter. L'or des prises est gagné même en cas de défaite. */
export function payday(t: Tale0, T: Tally, coffer: number, /** butin ramassé en mer ; absent : estimé d'après les prises */ haul?: number): Gain0[] {
  const s = saga(), c = s.camps[0], P = T.mine.sunk.filter(o => o.side === 1), taken = P.filter(o => o.how === 'rendu'), sunk = P.filter(o => o.how !== 'rendu'), sum = (L: Out[]) => L.reduce((a, o) => a + worth(o, c), 0), G: Gain0[] = [], add = (why: string, n: number) => { if (n > 0) G.push({ why, n }); }, pl = (n: number) => (n > 1 ? 's' : '');
  add(`${t.deed.chests} coffre${pl(t.deed.chests)} ramené${pl(t.deed.chests)}`, t.deed.chests * coffer); if (haul !== undefined) add('Butin ramassé en mer', haul); else { add(`${taken.length} navire${pl(taken.length)} capturé${pl(taken.length)}, vendu${pl(taken.length)}`, sum(taken)); add(`${sunk.length} navire${pl(sunk.length)} coulé${pl(sunk.length)}, bois récupéré`, sum(sunk)); }
  if (c.built.includes('marche')) add('Bonus du marché', Math.round(G.reduce((a, g) => a + g.n, 0) * SPOILS.market)); c.gold += G.reduce((a, g) => a + g.n, 0) - t.deed.chests * coffer; c.last = { gains: G, built: [] }; keepSaga(); return G;
}
