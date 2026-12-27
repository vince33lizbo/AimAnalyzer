// Aventure, retour de sortie : tout ce qui bouge dans les affaires, une seule fois par sortie. Appelé par game.ts après l'équipage et l'or.
import { voyage } from './aventure';
import { courseOf, isCourse, settled } from './courses';
import { harvest } from './domaine';
import { lock, seized, wait } from './geole';
import { type Stock, affairs, count, drift, forfeit, keepAffairs, listing, plunder, store, sway } from './negoce';
import type { Tale0 } from './saga';
import type { PShip } from './sim';
import type { Tally } from './stats';

export interface Return { chapter: string; win: boolean; fled: boolean; me: PShip; tale: Tale0; tally: Tally; /** marchandises à bord d'une course */ hold: Stock | null }
/** Rend ce qui s'est passé, en phrases, pour le retour à terre. */
export function account(o: Return, luck: () => number = Math.random): string[] {
  const a = affairs(), at = voyage().at, news: string[] = [], lostShip = !o.me.alive; a.n++;
  /* la cargaison d'une course : rentrée avec nous, ou vendue par le roi */ if (o.hold && count(o.hold)) { if (lostShip) { const t = listing(o.hold), n = forfeit(o.hold); news.push(`Le roi a repêché votre cargaison (${t}) et l’a revendue ${n} pièces.`); } else store(o.hold, a); }
  /* prises : marchandises et prisonniers, si l'on est rentré avec */ const P = o.tally.mine.sunk.filter(q => q.side === 1);
  if (!lostShip) { const got = plunder(P, luck); if (count(got)) { news.push(`Trouvé dans leurs cales : ${listing(got)}. C’est à l’entrepôt.`); store(got, a); }
    for (const q of P) if (q.how === 'rendu') news.push(lock(q.name, q.ship.spec.crew, luck(), a) ? `${a.jail[a.jail.length - 1].men} hommes de ${q.name} sont dans votre prison.` : `La prison est pleine : les hommes de ${q.name} ont été relâchés.`); }
  /* notre navire perdu près de l'ennemi : une partie des nôtres est prisonnière */ else { const f = o.tale.fates.get(o.me), by = o.tally.outs.find(q => q.ship === o.me); if (f && by?.bySide === 1) { const c = seized(o.me.name, f, undefined, a); if (c) news.push(`${c.men} de vos hommes${c.fig?.length ? `, dont ${c.fig[0].n},` : ''} sont prisonniers du roi. On peut aller les chercher.`); } }
  if (P.length) sway('bourg', -0.12 * P.length, a);
  if (isCourse(o.chapter)) { const t = settled(o.chapter, o.win, o.fled); if (t) news.push(t); } else if (o.win) { sway('pecheurs', 0.25, a); sway('crique', 0.15, a); if (o.chapter === 'harpons') sway('os', 2, a); if (o.chapter === 'filets') sway('pecheurs', 1, a); }
  /* le temps passe : prison, îles, marché. Une réponse à la menace du jour ne la fait pas avancer */ const k = courseOf(o.chapter); if (k[0] !== 'prison') wait(luck(), a); harvest(at, luck, a); drift(at, luck, a); a.news.unshift(...news); a.news = a.news.slice(0, 7); keepAffairs(a); return news;
}
