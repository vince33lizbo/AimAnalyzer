// Aventure, commerce : ce qu'on rapporte dans la cale, ce que chaque port en donne, et ce qu'on y pense de nous.
// Une seule sauvegarde pour tout ce qui touche aux affaires : marchandises, réputation, prisonniers (geole.ts), îles (domaine.ts).
// Le roi suit les mêmes règles : ce qu'il nous prend, il le vend. Aucun affichage ici (affaires.ts à terre, comptoir.ts en mer).
import type { Figure } from './saga';
import { type Camp, keepSaga, saga } from './saga';
import type { LieuId } from './monde';

// ------- Marchandises -------
export type GoodId = 'rhum' | 'epices' | 'soie' | 'bijoux';
export const GOODS: Record<GoodId, { name: string; /** « deux caisses de … » */ de: string; base: number }> = {
  rhum: { name: 'Rhum', de: 'de rhum', base: 20 }, epices: { name: 'Épices', de: 'd’épices', base: 32 }, soie: { name: 'Soie', de: 'de soie', base: 48 }, bijoux: { name: 'Bijoux du roi', de: 'de bijoux', base: 80 },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
export type Stock = Record<GoodId, number>;
export const empty = (): Stock => ({ rhum: 0, epices: 0, soie: 0, bijoux: 0 });
export const count = (s: Stock) => GOOD_IDS.reduce((a, g) => a + s[g], 0);
export const caisses = (n: number, g: GoodId) => `${n} caisse${n > 1 ? 's' : ''} ${GOODS[g].de}`;
export const listing = (s: Stock) => GOOD_IDS.filter(g => s[g] > 0).map(g => caisses(s[g], g)).join(', ');

// ------- Ports -------
export type PortId = 'pecheurs' | 'crique' | 'os' | 'bourg';
export interface Port { id: PortId; place: LieuId; name: string; /** qui y vit, en une phrase */ who: string; /** ce que valent les marchandises ici, par rapport au prix courant */ want: Record<GoodId, number>; /** ce qu'on y achète à bas prix */ sells: GoodId; /** réputation de départ, de -3 à 3 */ rep: number; /** le roi y a ses espions : mal vu, on y est attendu */ watch: boolean; /** chapitre de l'histoire à partir duquel on connaît l'endroit */ from: number }
export const PORTS: Record<PortId, Port> = {
  pecheurs: { id: 'pecheurs', place: 'pecheurs', name: 'L’Anse des Pêcheurs', who: 'Des pêcheurs sans le sou, mais fidèles.', want: { rhum: 1.35, epices: 1.1, soie: 0.5, bijoux: 0.4 }, sells: 'rhum', rep: 1, watch: false, from: 2 },
  crique: { id: 'crique', place: 'crique', name: 'La Crique Noire', who: 'Des contrebandiers. Ils achètent tout, sans poser de questions.', want: { rhum: 0.9, epices: 0.95, soie: 1.05, bijoux: 0.9 }, sells: 'soie', rep: 0, watch: false, from: 3 },
  os: { id: 'os', place: 'os', name: 'L’Île aux Os', who: 'Les Harponneurs. Ils boivent beaucoup et se moquent de la soie.', want: { rhum: 1.8, epices: 1.4, soie: 0.4, bijoux: 0.8 }, sells: 'epices', rep: 0, watch: false, from: 5 },
  bourg: { id: 'bourg', place: 'bourg', name: 'Port-Doré', who: 'De riches marchands. Ils paient le mieux, et ils détestent les pirates.', want: { rhum: 0.7, epices: 1.5, soie: 1.7, bijoux: 1.6 }, sells: 'epices', rep: -2, watch: true, from: 3 },
};
export const PORT_IDS = Object.keys(PORTS) as PortId[];
/** Ce qu'un port pense de nous, du pire au meilleur. */
export const REP: [string, string][] = [['Ennemi juré', 'Ils tirent à vue et paient très mal.'], ['Mal vu', 'Le roi y a des espions : on vous y attend.'], ['On se méfie', 'Ils achètent, en serrant leur bourse.'], ['Connu', 'On vous laisse faire vos affaires.'], ['Bienvenu', 'On vous fait un bon prix.'], ['Ami', 'On vous fait un très bon prix.'], ['Héros du port', 'Les meilleurs prix, et une tournée offerte.']];

// ------- Sauvegarde -------
/** Un groupe d'hommes pris sur un même navire : un nom, un nombre, jamais une fiche par marin. */
export interface Captives { ship: string; chief: string; men: number; /** sorties passées en cellule */ t: number; /** les nôtres seulement : expérience, et les figures parmi eux */ b?: number; fig?: Figure[] }
export interface Holding { by: 0 | 1 | -1; /** sorties avant l'attaque annoncée, nul si tout est calme */ siege: number | null }
export type IsleId = 'mouettes' | 'crique' | 'os';
export interface Affairs {
  v: 1; /** sorties comptées */ n: number; stock: Stock; /** en mer pour une course : ce qui est à bord */ aboard: Stock; /** sur ordinateur : emporter les marchandises à chaque sortie, pour vendre en chemin */ carry: boolean; rep: Partial<Record<PortId, number>>; /** marché saturé, par port et marchandise : 0 frais, 1 ne vaut plus rien */ glut: Partial<Record<PortId, Partial<Stock>>>;
  /** ce qui s'arrache en ce moment, et où */ rush: { port: PortId; good: GoodId; left: number } | null;
  /** prisonniers chez nous, et les nôtres chez le roi */ jail: Captives[]; lost: Captives[]; /** sorties avant que le roi vienne chercher ses hommes */ raid: number | null;
  isles: Record<IsleId, Holding>; /** nouvelles à dire au retour */ news: string[]; /** pièces gagnées dans les ports, en tout */ earned: number;
}
export const KEY = 'merdefer.pirate.aventure.negoce'; let kept: Affairs | null = null;
export const fresh = (): Affairs => ({ v: 1, n: 0, stock: empty(), aboard: empty(), carry: false, rep: {}, glut: {}, rush: null, jail: [], lost: [], raid: null, isles: { mouettes: { by: -1, siege: null }, crique: { by: -1, siege: null }, os: { by: -1, siege: null } }, news: [], earned: 0 });
export function affairs(): Affairs {
  if (kept) return kept; const d = fresh();
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j?.v === 1) return (kept = { ...d, ...j, stock: { ...d.stock, ...j.stock }, aboard: { ...d.aboard, ...j.aboard }, isles: { ...d.isles, ...j.isles } }); } catch { /* illisible ou stockage bloqué : on commence */ }
  return (kept = d);
}
export function keepAffairs(a: Affairs = affairs()) { kept = a; try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* stockage bloqué : gardé le temps de la page */ } }
export const resetAffairs = () => keepAffairs(fresh());

// ------- Réputation et prix -------
export const NEGOCE = {
  /** effet d'un cran de réputation sur les prix */ rep: 0.09, /** chaque caisse vendue fait baisser le prix suivant */ sag: 0.07, /** ce que le marché oublie à chaque sortie */ heal: 0.35, /** marchandise qui s'arrache */ rush: 1.7,
  /** prix d'achat de la spécialité, par rapport au prix courant */ buy: 0.6, /** marchander : gain, perte, chance de base et par cran de réputation */ haggle: 0.25, sulk: 0.15, luck: 0.5, nerve: 0.08,
  /** cadeau au gouverneur pour gagner un cran */ gift: 60, /** place dans la cale d'une chaloupe, et par rang de coque */ hold: 6, more: 4,
};
const clip = (n: number) => Math.max(-3, Math.min(3, n));
export const rep = (p: PortId, a = affairs()) => clip(a.rep[p] ?? PORTS[p].rep);
export const regard = (p: PortId, a = affairs()) => REP[Math.round(rep(p, a)) + 3];
/** Change ce qu'un port pense de nous. */
export function sway(p: PortId, d: number, a = affairs()) { a.rep[p] = clip(rep(p, a) + d); }
export const known = (p: PortId, at: number) => at >= PORTS[p].from;
/** Prix d'une caisse, la `k`-ième qu'on y vend d'affilée. */
export function price(p: PortId, g: GoodId, k = 0, a = affairs()) { const hot = a.rush?.port === p && a.rush.good === g ? NEGOCE.rush : 1, fall = Math.min(0.75, (a.glut[p]?.[g] ?? 0) + k * NEGOCE.sag); return Math.max(1, Math.round(GOODS[g].base * PORTS[p].want[g] * hot * (1 + NEGOCE.rep * rep(p, a)) * (1 - fall))); }
/** Ce que rapportent `n` caisses vendues d'un coup. */
export const offer = (p: PortId, g: GoodId, n: number, k = 1, a = affairs()) => { let s = 0; for (let i = 0; i < n; i++) s += Math.round(price(p, g, i, a) * k); return s; };
/** Le port connu qui paie le mieux cette marchandise. */
export const best = (g: GoodId, at: number, a = affairs()): PortId | null => PORT_IDS.filter(p => known(p, at)).sort((x, y) => price(y, g, 0, a) - price(x, g, 0, a))[0] ?? null;
/** Vend `n` caisses prises dans `hold` ; `k` : effet du marchandage. Rend les pièces reçues. */
export function sell(p: PortId, g: GoodId, n: number, hold: Stock, k = 1, a = affairs()): number {
  n = Math.min(n, hold[g]); if (n < 1) return 0; const got = offer(p, g, n, k, a); hold[g] -= n; const G = (a.glut[p] ??= {}); G[g] = Math.min(0.75, (G[g] ?? 0) + n * NEGOCE.sag); a.earned += got; sway(p, n * 0.04, a); keepAffairs(a); return got;
}
/** La spécialité du port, à bas prix. */
export const cost = (p: PortId, a = affairs()) => Math.max(1, Math.round(GOODS[PORTS[p].sells].base * NEGOCE.buy * (1 - 0.04 * rep(p, a))));
/** Marchander : une fois par visite. Rend l'effet sur les prix du jour. */
export function haggle(p: PortId, luck: number, a = affairs()) { const ok = luck < NEGOCE.luck + NEGOCE.nerve * rep(p, a); return ok ? 1 + NEGOCE.haggle : 1 - NEGOCE.sulk; }
/** Place dans la cale. */ export const room = (hull: number) => NEGOCE.hold + NEGOCE.more * hull;
/** Charge le bateau depuis l'entrepôt, le plus précieux pour ce port d'abord. */
export function load(p: PortId | null, hull: number, a = affairs()): Stock { const on = empty(); let left = room(hull); const L = [...GOOD_IDS].sort((x, y) => (p ? price(p, y, 0, a) - price(p, x, 0, a) : GOODS[y].base - GOODS[x].base)); for (const g of L) { const n = Math.min(left, a.stock[g]); on[g] = n; a.stock[g] -= n; left -= n; } a.aboard = on; keepAffairs(a); return on; }
/** Une course quittée en route, ou la page fermée : ce qui était à bord revient à l'entrepôt. */ export const recover = (a = affairs()) => { if (count(a.aboard)) store(a.aboard, a); };
export function store(s: Stock, a = affairs()) { for (const g of GOOD_IDS) { a.stock[g] += s[g]; s[g] = 0; } keepAffairs(a); }
/** La cargaison tombe aux mains du roi : il la vend, et il s'enrichit. */
export function forfeit(s: Stock): number { let n = 0; for (const g of GOOD_IDS) { n += Math.round(s[g] * GOODS[g].base * 0.5); s[g] = 0; } if (n) { saga().camps[1].gold += n; keepSaga(); } return n; }

/** Marchandises trouvées sur les navires pris ou coulés par le joueur. Un navire pris livre toute sa cale. */
export function plunder(P: readonly { guns: number; how: string }[], luck: () => number): Stock {
  const s = empty(); for (const o of P) { let n = 1 + (o.how === 'rendu' ? 1 : 0) + Math.floor(o.guns / 24); while (n-- > 0) { const k = luck(), rich = Math.min(0.22, o.guns * 0.005); s[k < rich ? 'bijoux' : k < 0.25 + rich ? 'soie' : k < 0.58 ? 'epices' : 'rhum']++; } } return s;
}
/** Le marché bouge à chaque sortie : les prix remontent, une nouvelle rumeur court. */
export function drift(at: number, luck: () => number, a = affairs()) {
  for (const p of PORT_IDS) for (const g of GOOD_IDS) { const G = a.glut[p]; if (G?.[g]) G[g] = Math.max(0, G[g]! - NEGOCE.heal); }
  if (a.rush && --a.rush.left <= 0) a.rush = null; const L = PORT_IDS.filter(p => known(p, at)); if (!a.rush && L.length && luck() < 0.6) { const port = L[Math.floor(luck() * L.length) % L.length], good = GOOD_IDS[Math.floor(luck() * 4) % 4]; a.rush = { port, good, left: 3 }; a.news.push(`À ${PORTS[port].name.replace(/^L’/, 'l’').replace(/^La /, 'la ')}, tout le monde cherche ${{ rhum: 'du rhum', epices: 'des épices', soie: 'de la soie', bijoux: 'des bijoux' }[good]}. Les prix s’envolent.`); }
}
export const purse = (c: Camp = saga().camps[0]) => c.gold;
