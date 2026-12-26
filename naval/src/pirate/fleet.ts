// Mode pirate : bateaux ayant vraiment existé. Dimensions et nombre de canons connus repris de l'histoire ;
// ce que les archives ne disent pas (calibres des pirates, mâture, tailles marquées « ~ ») est estimé.
import type { Battery, Flag, MastDef, PSpec } from './specs';
type Real = { id: string; name: string; desc: string; real: string; tier: number; L: number; B: number; T?: number; /** canons d'un bord : ponts couverts de bas en haut */ low?: [number, number][]; /** canons d'un bord sur le pont */ top?: [number, number]; crew: number; v: number; /** un ou deux mâts au lieu de trois */ one?: boolean; two?: boolean; four?: boolean; /** virage (degrés par seconde) et rechargement (s), si le calcul habituel ne convient pas */ turn?: number; reload?: number; /** ketch à bombes : place libre à l'avant pour les mortiers (stations en part de la longueur) */ mortars?: number[]; flag?: Flag };
const mast = (name: string, f: number, h: number, w: number, two: boolean, gaff = false): MastDef => ({ name, f, h, r: 0.012 * h + 0.1, gaff, sails: (two ? [[0.5, 0.36, 1], [0.86, 0.33, 0.78]] : [[0.42, 0.3, 1], [0.7, 0.26, 0.82], [0.91, 0.18, 0.6]]).map(([y, s, k]) => ({ y: y * h, h: s * h, w: w * k })) });
function real(r: Real): PSpec {
  const { L, B } = r, n = r.low?.length ?? 0, T = r.T ?? B * 0.33, D = n ? 3.1 + (n - 1) * 2.15 + L * 0.012 : Math.min(1.65, 0.45 + L * 0.075), qdF = n ? -L * 0.23 : -L * 0.28, fcF = n ? L * 0.29 : 99, guns: Battery[] = [];
  r.low?.forEach(([k, cal], i) => guns.push({ y: 1.8 + i * 2.15, n: k, f0: -L * (0.38 - i * 0.02), f1: L * (0.34 - i * 0.02), cal })); if (r.top) { const w = n ? [qdF + 1, fcF - 1] : [-L * 0.33, L * 0.27]; guns.push({ y: D + 0.68, n: r.top[0], f0: w[0], f1: w[1], cal: r.top[1] }); }
  const all = guns.reduce((a, b) => a + b.n, 0), Hm = r.one ? L * 0.84 : r.two ? L * 0.8 : 11 + L * 0.5; const masts = r.mortars ? [mast('Grand mât', -L * 0.06, L * 0.84, L * 0.42, true), mast('Mât d’artimon', -L * 0.33, L * 0.56, L * 0.27, true, true)] : r.one ? [mast('Grand mât', L * 0.07, Hm, L * 0.5, true, true)] : r.two ? [mast('Mât de misaine', L * 0.21, Hm * 0.92, L * 0.4, true), mast('Grand mât', -L * 0.13, Hm, L * 0.42, true, true)] : r.four ? [mast('Mât de misaine', L * 0.33, Hm * 0.88, L * 0.29, false), mast('Grand mât', L * 0.11, Hm, L * 0.33, false), mast('Second grand mât', -L * 0.12, Hm * 0.96, L * 0.31, false), mast('Mât d’artimon', -L * 0.34, Hm * 0.72, L * 0.21, false, true)] : [mast('Mât de misaine', L * 0.3, Hm * 0.88, L * 0.385, false), mast('Grand mât', L * 0.012, Hm, L * 0.43, false), mast('Mât d’artimon', -L * 0.3, Hm * 0.76, L * 0.29, false, true)];
  return { id: r.id, name: r.name, desc: r.desc, real: r.real, tier: r.tier, L, B, T, D, fc: n ? 0.9 + n * 0.25 : 0, fcF, qd: n ? 1.2 + n * 0.45 : 0.6, qdF, masts, guns, mortars: r.mortars && { f: r.mortars.map(k => k * L), cal: 80 }, crew: r.crew, v: r.v + Math.max(0, 9.5 - r.v) * 0.3, turn: r.turn ?? Math.max(7.4, 17.5 - L * 0.19), reload: r.reload ?? 5 + L * 0.085 + all * 0.02, pump: 0.6 + L * 0.026, teams: L < 26 ? 1 : L < 33 ? 2 : L < 45 ? 3 : 5, flag: r.flag };
}
const P: Real[] = [
  { id: 'william', name: 'William', desc: '6 pièces. Le petit sloop de Jack Rackham. Minuscule et très vif.', real: 'Pris à Nassau en août 1720 ; Anne Bonny et Mary Read étaient à bord.', tier: 0, L: 17, B: 5.4, top: [3, 6], crew: 30, v: 13.2, one: true },
  { id: 'revenge', name: 'Revenge', desc: '12 canons. Le sloop de Stede Bonnet, le « gentilhomme pirate ».', real: 'Construit exprès pour la piraterie à la Barbade, en 1717.', tier: 0, L: 21, B: 6.4, top: [6, 9], crew: 70, v: 12.4, one: true },
  { id: 'ranger', name: 'Ranger', desc: '16 canons. L’éclaireur de Bartholomew Roberts.', real: 'Ancien navire français Comte de Toulouse, pris au large de l’Afrique en 1721.', tier: 1, L: 28, B: 7.8, low: [[8, 9]], crew: 100, v: 11.6 },
  { id: 'whydah', name: 'Whydah Gally', desc: '28 canons. Le trois-mâts rapide de Samuel Bellamy.', real: 'Lancé à Londres en 1716, pris par Bellamy en 1717. Son épave a été retrouvée au cap Cod.', tier: 1, L: 34, B: 8.6, low: [[9, 9]], top: [5, 9], crew: 150, v: 11.4 },
  { id: 'qar', name: 'Queen Anne’s Revenge', desc: '40 canons. Le navire de Barbe-Noire.', real: 'Ancien négrier français La Concorde, pris en 1717 et échoué en 1718 en Caroline du Nord.', tier: 2, L: 31.4, B: 7.5, low: [[12, 12]], top: [8, 9], crew: 300, v: 10.6 },
  { id: 'adventure', name: 'Adventure Galley', desc: '34 canons. La galère à voiles du capitaine Kidd.', real: 'Lancée en 1695 pour chasser les pirates ; Kidd le devint lui-même.', tier: 2, L: 38, B: 8.5, T: 2.8, low: [[12, 12]], top: [5, 9], crew: 160, v: 11.6 },
  { id: 'fortune', name: 'Royal Fortune', desc: '40 canons. Le dernier navire de Bartholomew Roberts.', real: 'Ancien Onslow, vaincu par le HMS Swallow au cap Lopez en février 1722.', tier: 2, L: 37, B: 9.6, low: [[13, 12]], top: [7, 9], crew: 250, v: 10.6 },
  { id: 'fancy', name: 'Fancy', desc: '46 canons. Le navire d’Henry Every, allégé pour aller plus vite.', real: 'Ancien Charles II, pris par mutinerie en 1694 à La Corogne.', tier: 3, L: 39, B: 10.2, low: [[11, 18], [9, 9]], top: [3, 9], crew: 150, v: 10.8 },
  { id: 'cruelle', name: 'La Cruelle', desc: '2 mortiers énormes. Leurs bombes passent par-dessus tout, mais elle est lente et presque sans défense de près.', real: 'Une des premières galiotes à bombes, au bombardement d’Alger en 1682. Ses dimensions sont estimées, et la voir chez les pirates est une liberté du jeu.', tier: 2, L: 26, B: 8, T: 2.7, top: [2, 6], mortars: [0.29, 0.13], crew: 60, v: 8.2 },
];
const R: Real[] = [
  { id: 'henry', name: 'Henry', desc: '8 canons.', real: 'Sloop du colonel Rhett, vainqueur de Stede Bonnet en 1718.', tier: 0, L: 20, B: 6.2, top: [4, 9], crew: 65, v: 12, one: true, flag: 'angleterre' },
  { id: 'nymph', name: 'Sea Nymph', desc: '8 canons.', real: 'Second sloop du colonel Rhett en 1718.', tier: 0, L: 19, B: 6, top: [4, 9], crew: 65, v: 12.2, one: true, flag: 'angleterre' },
  { id: 'rose', name: 'HMS Rose', desc: '20 canons.', real: 'Lancé en 1757.', tier: 1, L: 33.2, B: 9.3, T: 2.9, low: [[10, 9]], crew: 160, v: 11, flag: 'angleterre' },
  { id: 'lyme', name: 'HMS Lyme', desc: '32 canons.', real: 'Lancé en 1695, a pourchassé les pirates aux Antilles.', tier: 1, L: 33.2, B: 8.7, low: [[11, 9]], top: [5, 6], crew: 145, v: 10.8, flag: 'angleterre' },
  { id: 'pearl', name: 'HMS Pearl', desc: '42 canons.', real: 'Lancé en 1708. Son équipage a traqué Barbe-Noire en 1718.', tier: 2, L: 35.7, B: 10.1, low: [[9, 9], [10, 6]], top: [2, 6], crew: 190, v: 9.8, flag: 'angleterre' },
  { id: 'hermione', name: 'L’Hermione', desc: '32 canons.', real: 'Frégate lancée à Rochefort en 1779, celle de La Fayette.', tier: 2, L: 44.2, B: 11.24, T: 4.6, low: [[13, 12]], top: [3, 6], crew: 300, v: 11.2, flag: 'france' },
  { id: 'granado', name: 'HMS Granado', desc: '2 mortiers énormes et 8 petits canons.', real: 'Galiote à bombes lancée à Harwich en 1742, armée d’un mortier de 13 pouces et d’un de 10.', tier: 2, L: 27.8, B: 8, T: 2.8, top: [4, 4], mortars: [0.29, 0.13], crew: 60, v: 8, flag: 'angleterre' },
  { id: 'swallow', name: 'HMS Swallow', desc: '50 canons.', real: 'Lancé en 1703, vainqueur de Bartholomew Roberts en 1722.', tier: 3, L: 39.6, B: 10.6, low: [[11, 18], [11, 9]], top: [3, 6], crew: 280, v: 9.6, flag: 'angleterre' },
  { id: 'soleil', name: 'Soleil Royal', desc: '104 canons sur trois ponts.', real: 'Vaisseau amiral de Louis XIV, lancé à Brest en 1669.', tier: 4, L: 61, B: 15.64, T: 6.6, low: [[15, 24], [15, 18], [14, 12]], top: [8, 6], crew: 836, v: 7.4, flag: 'france' },
];
/** Les géants : la guerre totale où ne combattent que de très grands navires. Côté pirate, les deux premiers ont vraiment été pris par des pirates. */
const GP: Real[] = [
  { id: 'cabo', name: 'Nossa Senhora do Cabo', desc: '72 canons. Le géant pris par La Buse.', real: 'Vaisseau portugais capturé avec son trésor en 1721. Ses dimensions sont estimées.', tier: 4, L: 46, B: 12.6, T: 5, low: [[13, 24], [13, 12]], top: [10, 9], crew: 420, v: 8.6 },
  { id: 'ganj', name: 'Ganj-i-Sawai', desc: '62 canons. Le navire au trésor du Grand Moghol.', real: 'Pris par Henry Every en 1695, l’une des plus grosses prises de l’histoire. Ses dimensions sont estimées.', tier: 4, L: 49, B: 13.6, T: 5.2, low: [[12, 18], [12, 12]], top: [7, 9], crew: 600, v: 8.2 },
  { id: 'vasa', name: 'Vasa', desc: '64 canons. Lourd de deux ponts de grosses pièces.', real: 'Vaisseau suédois, coulé en 1628 dès sa première sortie, renfloué en 1961. Ici, les pirates l’ont pris.', tier: 4, L: 47.5, B: 11.7, T: 4.8, low: [[12, 24], [12, 24]], top: [8, 6], crew: 445, v: 8.4 },
  { id: 'couronne', name: 'La Couronne', desc: '58 canons, dont d’énormes pièces de 36.', real: 'Grand vaisseau de Richelieu, en service en 1635. Ici, les pirates l’ont pris.', tier: 4, L: 53.5, B: 14.3, T: 5.4, low: [[8, 36], [13, 18]], top: [8, 6], crew: 640, v: 8 },
];
/** Demande de Vincent : un navire énorme, 100 canons de chaque côté. Le seul navire imaginaire du jeu ; réservé au joueur, dans les deux flottes. Il vire et recharge plus vite que sa taille ne le voudrait, pour rester amusant. */
const GX: Real = { id: 'leviathan', name: 'Le Léviathan', desc: '200 canons. Cent de chaque côté, sur six étages : le monstre des pirates.', real: 'Navire imaginaire : aucun vrai vaisseau n’a porté autant de canons.', tier: 4, L: 92, B: 25, T: 9, low: [[18, 36], [18, 32], [17, 24], [17, 18], [16, 12]], top: [14, 9], crew: 1600, v: 9, four: true, turn: 8.6, reload: 11 };
const GR: Real[] = [
  { id: 'sovereign', name: 'HMS Sovereign of the Seas', desc: '102 canons.', real: 'Lancé en 1637, couvert de dorures.', tier: 4, L: 51.1, B: 14.2, T: 5.8, low: [[10, 42], [11, 18], [11, 9]], top: [9, 9], crew: 600, v: 7.8, flag: 'angleterre' },
  { id: 'victory', name: 'HMS Victory', desc: '104 canons.', real: 'Lancé en 1765, navire de Nelson à Trafalgar. On le visite encore à Portsmouth.', tier: 4, L: 56.7, B: 15.8, T: 6.4, low: [[15, 32], [14, 24], [15, 12]], top: [7, 12], crew: 850, v: 7.8, flag: 'angleterre' },
  { id: 'trinidad', name: 'Santísima Trinidad', desc: '112 canons.', real: 'Géant espagnol lancé à La Havane en 1769.', tier: 4, L: 60.1, B: 17, T: 7, low: [[15, 36], [16, 24], [16, 12]], top: [9, 8], crew: 950, v: 7, flag: 'roi' },
  { id: 'ocean', name: 'Océan', desc: '118 canons.', real: 'Trois-ponts français lancé à Brest en 1790.', tier: 4, L: 65.2, B: 16.2, T: 7, low: [[16, 36], [17, 24], [17, 12]], top: [9, 8], crew: 1079, v: 7.6, flag: 'france' },
];
/** Petits bateaux armés de l'époque, pour les batailles en grand nombre. Des types courants, pas des navires nommés. */
const S: Real[] = [
  { id: 'chaloupe', name: 'Chaloupe', desc: '2 canons.', real: 'Embarcation pontée armée d’une pièce par bord.', tier: 0, L: 12, B: 3.8, top: [1, 9], crew: 18, v: 12.6, one: true },
  { id: 'lougre', name: 'Lougre', desc: '6 canons.', real: 'Petit deux-mâts des corsaires et des contrebandiers.', tier: 0, L: 16.5, B: 4.8, top: [3, 6], crew: 34, v: 13, two: true },
  { id: 'goelette', name: 'Goélette', desc: '8 canons.', real: 'Deux-mâts fin et rapide, très courant aux Antilles.', tier: 0, L: 22, B: 6, top: [4, 9], crew: 50, v: 12.8, two: true },
  { id: 'sloop', name: 'Sloop', desc: '10 canons.', real: 'Un seul grand mât : le bateau préféré des pirates.', tier: 0, L: 19.5, B: 6, top: [5, 6], crew: 55, v: 12.2, one: true },
];
export const SMALL = S.map(real);
export const CORSAIRS = P.map(real), ROYALS = R.map(real);
export const GIANTS = GP.map(real), GIANTS_ROYAL = [ROYALS.find(s => s.id === 'soleil')!, ...GR.map(real)];
export const LEVIATHAN = real(GX);
/** Tous les navires, par identifiant. */
export const ALL = [...CORSAIRS, ...ROYALS, ...SMALL, ...GIANTS, ...GIANTS_ROYAL, LEVIATHAN];
