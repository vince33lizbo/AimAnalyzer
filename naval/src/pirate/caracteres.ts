// Mode pirate : le caractère de chaque capitaine. Il change ce que le navire cherche, pas la précision de ses canons.
import type { PShip } from './sim';

export type Temper = 'fonceur' | 'ruse' | 'prudent' | 'demateur' | 'loyal' | 'pillard';
export interface Trait {
  /** mot montré au joueur */ name: string;
  /** distance de combat voulue, en part de la normale */ range: number;
  /** état du navire sous lequel il se replie */ nerve: number;
  /** envie de lancer les harpons de près */ grab: number;
  /** poids des coups qu'il craint, et des tirs en enfilade qu'il cherche */ fear: number; rake: number;
  /** goût des coffres, et de la défense des amis */ greed: number; care: number;
  /** goût des chaînes dans les mâts */ chain: number;
}
export const TRAITS: Record<Temper, Trait> = {
  fonceur: { name: 'fonceur', range: 0.62, nerve: 0.5, grab: 0.65, fear: 0.45, rake: 0.8, greed: 1, care: 0.7, chain: 0.1 },
  ruse: { name: 'rusé', range: 0.95, nerve: 0.67, grab: 0.3, fear: 1.1, rake: 1.7, greed: 1, care: 0.8, chain: 0.25 },
  prudent: { name: 'prudent', range: 1.3, nerve: 0.75, grab: 0.1, fear: 1.35, rake: 1, greed: 0.8, care: 1, chain: 0.3 },
  demateur: { name: 'briseur de mâts', range: 1.05, nerve: 0.65, grab: 0.25, fear: 0.9, rake: 1.2, greed: 0.9, care: 0.8, chain: 0.75 },
  loyal: { name: 'protecteur', range: 0.95, nerve: 0.6, grab: 0.3, fear: 0.8, rake: 1, greed: 0.8, care: 1.8, chain: 0.15 },
  pillard: { name: 'pillard', range: 0.8, nerve: 0.63, grab: 0.55, fear: 0.85, rake: 1, greed: 1.7, care: 0.5, chain: 0.3 },
};
/** Capitaines connus, d'après leur réputation. */
const KNOWN: Record<string, Temper> = { qar: 'fonceur', whydah: 'pillard', william: 'ruse', revenge: 'prudent', ranger: 'fonceur', adventure: 'pillard', fortune: 'ruse', fancy: 'pillard', henry: 'loyal', nymph: 'prudent', lyme: 'loyal', pearl: 'fonceur', hermione: 'demateur', swallow: 'ruse', soleil: 'loyal', rose: 'prudent', cabo: 'demateur' };
const ALL_T = Object.keys(TRAITS) as Temper[];
export const temper = (s: PShip): Temper => KNOWN[s.spec.id] ?? ALL_T[(s.id * 7 + s.spec.id.length) % ALL_T.length];
