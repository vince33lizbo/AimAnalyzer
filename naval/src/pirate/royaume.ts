// Mode pirate, trésor du roi : ce que la marine gagne après chaque bataille, même perdue, et ce qu'elle bâtit avec. Aucun affichage.
import { COFFER, type Camp } from './saga';
import type { PShip } from './sim';
import { WORKS, type WorkId, has, reign } from './travaux';

/** Réglages, en pièces d'or. */
export const CROWN = {
  /** impôts : touchés à chaque bataille, plus élevés à chaque ouvrage déjà bâti */ tax: 150, grow: 20,
  /** par coffre d'un convoi arrivé à bon port, et par coffre repris aux pirates */ freight: 40, seize: 60, /** prime par navire pirate perdu */ bounty: 10,
};
/** Un revenu : d'où il vient, combien. */
export interface Gain { why: string; n: number }
/** Le dernier tour du roi : revenus, ouvrages bâtis. */
export interface Turn { gains: Gain[]; built: WorkId[] }
/** Prochain ouvrage, et avancée des économies de 0 à 1. Nul quand tout est bâti. */
export function plan(c: Camp): { id: WorkId; name: string; cost: number; k: number } | null { const w = WORKS.find(q => !has(c, q.id)); return w ? { id: w.id, name: w.name, cost: w.cost, k: Math.min(1, c.gold / w.cost) } : null; }
/** Chantier visible à partir du quart du prix : ouvrage, avancée, place de l'échafaudage. Rien pour ceux qui se bâtissent dans l'eau. */
export function works(c: Camp) { const p = plan(c), w = p && p.k >= 0.25 && WORKS.find(q => q.id === p.id); if (!w || w.id === 'quai' || w.id === 'colosse') return null; /* les remparts commencent par un coin, pas par la place */ const [s, f] = w.id === 'fort' ? [52, 51] : [w.s, w.f]; return { name: w.name, k: p.k, s, f }; }
/** Après `settle` : ajoute les revenus du roi, puis il bâtit ce qu'il peut. `cargo` : navires chargés d'or au départ, coulés compris (un navire englouti quitte `PWorld.ships`) ; `sunk` : navires pirates perdus ; `chests` : coffres que la bataille lui a déjà rapportés, seulement pour le récit. */
export function reap(c: Camp, cargo: readonly PShip[], sunk: number, chests: number, /** part des impôts et des primes : l'aventure enchaîne de petites sorties */ share = 1): Turn {
  const sum = (f: (s: PShip) => boolean) => cargo.reduce((a, s) => a + (f(s) ? s.gold : 0), 0), gains: Gain[] = [], add = (why: string, n: number) => { if (n > 0) gains.push({ why, n }); };
  const tax = Math.round(share * (CROWN.tax + CROWN.grow * c.built.length)), freight = CROWN.freight * sum(s => s.side === 1 && s.alive), seize = CROWN.seize * sum(s => s.side === 0 && !s.alive), paid = CROWN.bounty * sunk;
  add('Impôts des ports', tax); add('Convois arrivés à bon port', freight); add('Or repris aux pirates', seize); add(`Primes pour ${sunk} navire${sunk > 1 ? 's' : ''} pirate${sunk > 1 ? 's' : ''}`, paid); c.gold += tax + freight + seize + paid; add('Coffres de guerre', chests * COFFER);
  const had = [...c.built]; reign(c); return (c.last = { gains, built: WORKS.map(q => q.id).filter(id => has(c, id) && !had.includes(id)) });
}
