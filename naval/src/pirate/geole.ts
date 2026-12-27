// Aventure, prison : les hommes pris sur les navires capturés, et les nôtres chez le roi. La même règle des deux côtés :
// on les garde, on les échange contre de l'or, ou quelqu'un vient les chercher. Un groupe par navire, jamais une fiche par marin.
import { type Affairs, type Captives, affairs, keepAffairs, sway } from './negoce';
import { type Fate, SAGA, type Saga, keepSaga, saga } from './saga';

export const GEOLE = {
  /** groupes en cellule, au plus */ cells: 4, /** part de l'équipage d'un navire capturé qui finit en cellule */ part: 0.3, /** rançon : par homme, et pour le chef */ man: 3, chief: 25,
  /** sorties avant que le roi arme une expédition, puis préavis donné au joueur */ calm: 2, notice: 2,
  /** part des nôtres pris vivants quand notre navire est perdu */ taken: 0.5, /** le roi demande plus cher */ dear: 1.6,
};
const CHIEFS = ['le capitaine Harding', 'le lieutenant de Vaubrun', 'le capitaine Fairfax', 'l’enseigne Pemberton', 'le commandant de Lisle', 'le capitaine Ashby', 'le lieutenant Delorme', 'le chevalier d’Estrée'];
export const heads = (L: readonly Captives[]) => L.reduce((a, c) => a + c.men, 0);
export const ransom = (c: Captives, king = false) => Math.round((GEOLE.chief + GEOLE.man * c.men) * (king ? GEOLE.dear : 1) / 5) * 5;

/** Un navire du roi capturé : son équipage passe en cellule. Faux si elles sont pleines. */
export function lock(ship: string, crew: number, luck: number, a = affairs()): boolean {
  if (a.jail.length >= GEOLE.cells) return false; const used = new Set(a.jail.map(c => c.chief)), L = CHIEFS.filter(n => !used.has(n)); a.jail.push({ ship, chief: L[Math.floor(luck * L.length) % L.length], men: Math.max(2, Math.min(60, Math.round(crew * GEOLE.part))), t: 0 }); return true;
}
/** Échange contre de l'or : c'est le roi qui paie, s'il en a les moyens. Rend les pièces reçues, 0 s'il ne peut pas. */
export function trade(i: number, a = affairs(), S = saga()): number { const c = a.jail[i]; if (!c) return 0; const n = ransom(c), k = S.camps[1]; if (k.gold < n) return 0; k.gold -= n; S.camps[0].gold += n; drop(i, a); keepSaga(S); return n; }
/** Les engager : ils savent déjà naviguer, et remplacent des novices à la prochaine sortie. */
export function enlist(i: number, a = affairs(), S = saga()): number { const c = a.jail[i]; if (!c) return 0; const n = Math.max(1, Math.round(c.men * 0.6)), sh = (S.camps[0].shore ??= { men: Array(SAGA.top + 1).fill(0) as number[], fig: [] }); sh.men[2] += n; drop(i, a); keepSaga(S); return n; }
/** Les relâcher : Port-Doré apprécie le geste. */
export function release(i: number, a = affairs()): boolean { if (!a.jail[i]) return false; sway('bourg', 0.7, a); drop(i, a); return true; }
function drop(i: number, a: Affairs) { a.jail.splice(i, 1); if (!a.jail.length) a.raid = null; keepAffairs(a); }
/** Les cellules sont forcées : ils retrouvent tous leur camp. */
export function breakout(a = affairs()) { const n = heads(a.jail); a.jail = []; a.raid = null; keepAffairs(a); return n; }

/** Notre navire est perdu : une partie de ceux qu'on croyait morts est chez le roi. Leurs croix sont retirées. */
export function seized(ship: string, f: Fate, S: Saga = saga(), a = affairs()): Captives | null {
  const men = Math.floor(f.dead * GEOLE.taken); if (men < 1) return null; const c = S.camps[0], fig = f.fallen.filter(q => q.b > 0).slice(0, Math.min(men, 3)); for (const q of fig) { const i = c.graves.findIndex(g => g.n === q.n && g.b === q.b); if (i >= 0) c.graves.splice(i, 1); } c.dead = Math.max(0, c.dead - men); f.u.dead = Math.max(0, f.u.dead - men);
  const o: Captives = { ship, chief: fig[0]?.n ?? 'le maître d’équipage', men, t: 0, b: Math.min(SAGA.top, Math.max(f.before, 0)), fig }; a.lost.push(o); /* au-delà, les plus anciens sont réunis en un groupe */ while (a.lost.length > 3) { const [x, y, ...r] = a.lost; a.lost = [{ ...x, men: x.men + y.men, fig: [...(x.fig ?? []), ...(y.fig ?? [])] }, ...r]; } keepAffairs(a); keepSaga(S); return o;
}
/** Ils rentrent : ils attendent à terre et reprennent leur place à bord à la prochaine sortie (saga.ts, `embark`). */
export function freed(a = affairs(), S = saga()): number {
  const sh = (S.camps[0].shore ??= { men: Array(SAGA.top + 1).fill(0) as number[], fig: [] }), n = heads(a.lost); for (const c of a.lost) { const F = c.fig ?? []; for (const q of F) { sh.men[Math.min(SAGA.top, q.b)]++; sh.fig.push(q); } sh.men[Math.max(1, c.b ?? 1)] += c.men - F.length; } a.lost = []; keepAffairs(a); keepSaga(S); return n;
}
/** Payer le roi pour les revoir tous. Son trésor y gagne. */
export const bail = (a = affairs()) => a.lost.reduce((s, c) => s + ransom(c, true), 0);
export function payBail(a = affairs(), S = saga()): boolean { const n = bail(a), c = S.camps[0]; if (!n || c.gold < n) return false; c.gold -= n; S.camps[1].gold += n; freed(a, S); return true; }

/** Une sortie de plus. Rend vrai si l'expédition du roi, annoncée et laissée sans réponse, a vidé les cellules. */
export function wait(luck: number, a = affairs()): boolean {
  for (const c of [...a.jail, ...a.lost]) c.t++; if (!a.jail.length) { a.raid = null; return false; }
  if (a.raid !== null) { if (--a.raid > 0) return false; const n = breakout(a); a.news.push(`Le roi a débarqué pendant votre absence. Ses ${n} hommes sont repartis avec lui.`); return true; }
  if (a.jail.some(c => c.t >= GEOLE.calm) && luck < 0.55) { a.raid = GEOLE.notice; a.news.push(`Le roi arme des navires pour délivrer ses ${heads(a.jail)} hommes. Il sera là dans ${GEOLE.notice} sorties.`); } return false;
}
