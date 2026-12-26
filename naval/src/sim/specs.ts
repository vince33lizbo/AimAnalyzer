// Base de données : armes, navires, aéronefs. Source unique pour la simulation ET le rendu.
import { clamp, lerp, sat, smooth } from './core';

export type WeaponKind = 'gun' | 'ssm' | 'sam' | 'torp' | 'ciws' | 'asroc' | 'mine' | 'mg';
export interface WeaponSpec {
  id: string; name: string; kind: WeaponKind; cal?: number; v0?: number; rpm?: number; barrels?: number; range: number; minRange?: number; dmg: number; pen?: number; blast?: number; mrad?: number; train?: number;
  speed?: number; ammo: number; reload?: number; salvo?: number; pk?: number; alt?: number; body: string;
}
const W = (w: WeaponSpec) => w;
export const WEAPONS: Record<string, WeaponSpec> = Object.fromEntries([
  W({ id: 'g406', name: 'Tourelle triple 406 mm', kind: 'gun', cal: 406, v0: 762, rpm: 2, barrels: 3, range: 32000, dmg: 1500, pen: 520, blast: 16, mrad: 3.2, train: 4, ammo: 390, body: 'g406' }),
  W({ id: 'g155', name: 'Canon 155 mm', kind: 'gun', cal: 155, v0: 825, rpm: 10, barrels: 1, range: 24000, dmg: 190, pen: 95, blast: 7, mrad: 1.6, train: 22, ammo: 335, body: 'g155' }),
  W({ id: 'g127', name: 'Canon 127 mm', kind: 'gun', cal: 127, v0: 808, rpm: 20, barrels: 1, range: 19000, dmg: 105, pen: 60, blast: 5.5, mrad: 1.7, train: 30, ammo: 600, body: 'g127' }),
  W({ id: 'g127d', name: 'Tourelle double 127 mm', kind: 'gun', cal: 127, v0: 790, rpm: 28, barrels: 2, range: 15500, dmg: 95, pen: 55, blast: 5.5, mrad: 2.6, train: 25, ammo: 900, body: 'g127d' }),
  W({ id: 'g130d', name: 'Tourelle double 130 mm', kind: 'gun', cal: 130, v0: 850, rpm: 34, barrels: 2, range: 20000, dmg: 105, pen: 62, blast: 5.5, mrad: 2.0, train: 25, ammo: 500, body: 'g130d' }),
  W({ id: 'g76', name: 'Canon 76 mm', kind: 'gun', cal: 76, v0: 915, rpm: 80, barrels: 1, range: 13000, dmg: 50, pen: 25, blast: 3.5, mrad: 2.4, train: 60, ammo: 500, body: 'g76' }),
  W({ id: 'g57', name: 'Canon 57 mm', kind: 'gun', cal: 57, v0: 1035, rpm: 180, barrels: 1, range: 10000, dmg: 30, pen: 15, blast: 2.6, mrad: 2.8, train: 57, ammo: 1000, body: 'g57' }),
  W({ id: 'mg', name: 'Affût 25 mm', kind: 'mg', cal: 25, v0: 1100, rpm: 200, barrels: 1, range: 2600, dmg: 3.5, pen: 8, blast: 0.8, mrad: 3.5, train: 60, ammo: 1500, body: 'mg' }),
  W({ id: 'av20', name: 'Canon d’aéronef 20 mm', kind: 'gun', cal: 20, v0: 1030, rpm: 1800, barrels: 1, range: 2600, dmg: 11, pen: 16, blast: 1, mrad: 2.2, train: 0, ammo: 480, body: '' }),
  W({ id: 'bombe', name: 'Bombe guidée 250 kg', kind: 'gun', cal: 410, v0: 260, rpm: 60, barrels: 1, range: 9000, dmg: 1250, pen: 190, blast: 17, mrad: 0, train: 0, ammo: 6, body: '' }),
  W({ id: 'ciws', name: 'CIWS 20 mm', kind: 'ciws', cal: 20, v0: 1100, rpm: 4500, barrels: 6, range: 1900, dmg: 1.4, pen: 6, mrad: 2.4, train: 115, ammo: 6200, pk: 0.3, body: 'ciws' }),
  W({ id: 'ciws30', name: 'CIWS 30 mm', kind: 'ciws', cal: 30, v0: 1050, rpm: 4200, barrels: 7, range: 2300, dmg: 2.4, pen: 10, mrad: 2.6, train: 100, ammo: 5000, pk: 0.3, body: 'ciws30' }),
  W({ id: 'ram', name: 'SAM courte portée', kind: 'sam', range: 9000, minRange: 400, speed: 780, dmg: 40, blast: 9, ammo: 21, reload: 2.4, salvo: 1, pk: 0.44, body: 'ram' }),
  W({ id: 'sam', name: 'SAM zone', kind: 'sam', range: 34000, minRange: 1500, speed: 1150, dmg: 75, blast: 12, ammo: 32, reload: 3.2, salvo: 1, pk: 0.44, body: 'vls' }),
  W({ id: 'essm', name: 'SAM moyenne portée', kind: 'sam', range: 18000, minRange: 800, speed: 1000, dmg: 50, blast: 10, ammo: 32, reload: 3.0, salvo: 1, pk: 0.42, body: 'vls' }),
  W({ id: 'ssm', name: 'Missile antinavire', kind: 'ssm', range: 38000, minRange: 2500, speed: 285, dmg: 1050, pen: 160, blast: 15, ammo: 8, reload: 3, alt: 7, body: 'can4' }),
  W({ id: 'ssmh', name: 'Missile antinavire lourd supersonique', kind: 'ssm', range: 46000, minRange: 4000, speed: 640, dmg: 1750, pen: 260, blast: 20, ammo: 16, reload: 4, alt: 14, body: 'slant' }),
  W({ id: 'ssmv', name: 'Missile antinavire (VLS)', kind: 'ssm', range: 38000, minRange: 3500, speed: 285, dmg: 1050, pen: 160, blast: 15, ammo: 16, reload: 3, alt: 7, body: 'vls' }),
  W({ id: 'ssms', name: 'Missile antinavire (tube)', kind: 'ssm', range: 32000, minRange: 4000, speed: 285, dmg: 950, pen: 150, blast: 15, ammo: 8, reload: 9, alt: 7, body: 'tube' }),
  W({ id: 'asroc', name: 'Missile-torpille ASM', kind: 'asroc', range: 13000, minRange: 1200, speed: 320, dmg: 700, ammo: 8, reload: 8, body: 'vls' }),
  W({ id: 'tl', name: 'Torpille légère 324 mm', kind: 'torp', range: 9000, minRange: 250, speed: 23, dmg: 700, blast: 9, ammo: 6, reload: 14, body: 'tl' }),
  W({ id: 'th', name: 'Torpille lourde 533 mm', kind: 'torp', range: 24000, minRange: 600, speed: 27, dmg: 3600, blast: 18, ammo: 24, reload: 16, body: 'tube' }),
].map(w => [w.id, w]));

export interface Mount { w: string; f: number; x?: number; y: number; arc?: [number, number]; ammo?: number; cells?: [number, number]; name?: string }
/** Bloc de superstructure : arrière f0, avant f1, largeur w, y0→y1, fruits (retrait en haut). */
export interface Block { f0: number; f1: number; w: number; y0: number; y1: number; s?: number; sf?: number; sa?: number; x?: number; k?: string }
export interface Hull { rake: number; flare: number; pw: number; pd: number; tr: number; trd: number; sheer: number; sheerA: number; ta: number; tb: number; sub?: boolean; box?: number }
export interface ShipSpec {
  id: string; name: string; type: string; role: string; L: number; B: number; T: number; D: number; disp: number; vmax: number; tau: number; turn: number; hull: Hull; armor: { belt: number; deck: number; turret: number; sup: number }; hp: number; crew: number;
  radar: { range: number; h: number }; sonar: { active: number; passive: number }; noise: number; rcs: number; fuel: number; dcTeams: number; decoys: number; transport: string; mounts: Mount[]; blocks: Block[]; mast: { f: number; y: number; h: number; k: string }[]; funnels: { f: number; y: number; h: number; w: number; l: number; x?: number }[];
  helipad?: { f: number; r: number; y: number }; air?: Partial<Record<AirType, number>>; cost: number; bridge: { f: number; y: number }; depthMax?: number; vsub?: number; battery?: boolean; steps?: { f: number; y: number }; desc: string; magazine: number[];
}
export type AirType = 'chasseur' | 'helico' | 'drone' | 'dronec' | 'bombardier';
export const AIR: Record<AirType, { name: string; v: number; alt: number; hp: number; endu: number; radar: number; sonar: number; rcs: number; ssm: number; aam: number; torp: number }> = {
  chasseur: { name: 'Chasseur embarqué', v: 240, alt: 1800, hp: 45, endu: 2400, radar: 34000, sonar: 0, rcs: 0.35, ssm: 2, aam: 4, torp: 0 },
  helico: { name: 'Hélicoptère ASM', v: 68, alt: 140, hp: 32, endu: 3600, radar: 20000, sonar: 5200, rcs: 0.3, ssm: 0, aam: 0, torp: 2 },
  drone: { name: 'Drone de reconnaissance', v: 55, alt: 900, hp: 8, endu: 7200, radar: 26000, sonar: 0, rcs: 0.05, ssm: 0, aam: 0, torp: 0 },
  dronec: { name: 'Drone de combat', v: 130, alt: 1200, hp: 14, endu: 3600, radar: 16000, sonar: 0, rcs: 0.08, ssm: 1, aam: 0, torp: 0 },
  /** réservé au joueur : aucun navire n'en embarque, donc l'ordinateur ne peut pas en lancer */
  bombardier: { name: 'Bombardier', v: 210, alt: 1100, hp: 160, endu: 7200, radar: 34000, sonar: 0, rcs: 0.3, ssm: 0, aam: 0, torp: 0 },
};
const H = (h: Partial<Hull>): Hull => ({ rake: 9, flare: 1.4, pw: 1.75, pd: 2.5, tr: 0.72, trd: 0.9, sheer: 2.6, sheerA: 0, ta: 0.34, tb: 0.5, ...h });
const FWD: [number, number] = [0, 145], AFT: [number, number] = [180, 145], STB: [number, number] = [90, 95], PRT: [number, number] = [-90, 95];

const LIST: ShipSpec[] = [
  { id: 'patrouilleur', name: 'Classe Vigie', type: 'Patrouilleur', role: 'Patrouille rapide, harcèlement', L: 62, B: 9.8, T: 2.8, D: 3.9, disp: 780, vmax: 30, tau: 18, turn: 0.9, hp: 760, crew: 32,
    hull: H({ rake: 5, sheer: 1.5, flare: 1.1, tr: 0.82 }), armor: { belt: 8, deck: 6, turret: 6, sup: 5 }, radar: { range: 22000, h: 15 }, sonar: { active: 0, passive: 900 }, noise: 128, rcs: 0.35, fuel: 90, dcTeams: 1, decoys: 6, transport: '10 commandos, 1 embarcation rapide', cost: 180, bridge: { f: 8.5, y: 9.4 },
    mounts: [{ w: 'g57', f: 18, y: 4.5, arc: FWD }, { w: 'mg', f: -4, x: 3.1, y: 6.9, arc: STB }, { w: 'mg', f: -4, x: -3.1, y: 6.9, arc: PRT }, { w: 'ssm', f: -13, y: 4, ammo: 4, arc: [0, 180] }],
    blocks: [{ f0: -9, f1: 13, w: 8.2, y0: 3.9, y1: 6.8, s: 0.5, sf: 1.6, k: 'w' }, { f0: 1, f1: 11, w: 6.8, y0: 6.8, y1: 9.8, s: 0.6, sf: 1.2, sa: 0.5, k: 'b' }],
    mast: [{ f: 3, y: 9.8, h: 6.5, k: 'stealth' }], funnels: [{ f: -6, y: 6.8, h: 2.2, w: 2.6, l: 3.4 }], magazine: [16], desc: 'Petit, rapide et difficile à toucher. Vulnérable au moindre impact sérieux : frappez, puis disparaissez.' },
  { id: 'corvette', name: 'Classe Rafale', type: 'Corvette lance-missiles', role: 'Frappe antinavire littorale', L: 91, B: 13.6, T: 3.7, D: 5.0, disp: 2100, vmax: 33, tau: 24, turn: 0.78, hp: 1900, crew: 74,
    hull: H({ rake: 7.5, sheer: 2.0, tr: 0.8 }), armor: { belt: 12, deck: 8, turret: 8, sup: 6 }, radar: { range: 28000, h: 22 }, sonar: { active: 3200, passive: 2200 }, noise: 130, rcs: 0.45, fuel: 240, dcTeams: 2, decoys: 10, transport: '20 commandos', cost: 420, bridge: { f: 14, y: 12.4 },
    mounts: [{ w: 'g76', f: 29, y: 5.8, arc: FWD }, { w: 'essm', f: 21.5, y: 6.4, ammo: 16, cells: [2, 8] }, { w: 'ssm', f: -6, y: 7.6, ammo: 8 }, { w: 'ram', f: -23, y: 8.4, arc: AFT }, { w: 'tl', f: -19, x: 5.3, y: 5.2, arc: STB, ammo: 3 }, { w: 'tl', f: -19, x: -5.3, y: 5.2, arc: PRT, ammo: 3 }, { w: 'mg', f: 4, x: 5.2, y: 9.2, arc: STB }, { w: 'mg', f: 4, x: -5.2, y: 9.2, arc: PRT }],
    blocks: [{ f0: -2, f1: 19, w: 12.2, y0: 5, y1: 9.2, s: 1.0, sf: 2.4, k: 'w' }, { f0: 5, f1: 17, w: 9.6, y0: 9.2, y1: 12.9, s: 0.9, sf: 1.7, sa: 0.8, k: 'b' }, { f0: -26, f1: -11, w: 11, y0: 5, y1: 8.4, s: 0.8, sf: 0.6, k: 'h' }],
    mast: [{ f: 7.5, y: 12.9, h: 9.5, k: 'stealth' }], funnels: [{ f: -14, y: 8.4, h: 3.4, w: 4.2, l: 5 }], helipad: { f: -35, r: 6.4, y: 5.05 }, air: { drone: 2 }, magazine: [27], desc: 'Huit missiles antinavires sur une coque rapide. Redoutable en embuscade derrière une île.' },
  { id: 'fregate', name: 'Classe Armorique', type: 'Frégate', role: 'Lutte anti-sous-marine, escorte', L: 142, B: 19.8, T: 5.4, D: 7.1, disp: 6100, vmax: 29, tau: 34, turn: 0.6, hp: 3900, crew: 145,
    hull: H({ rake: 11, sheer: 2.4 }), armor: { belt: 20, deck: 14, turret: 12, sup: 8 }, radar: { range: 36000, h: 30 }, sonar: { active: 7800, passive: 8200 }, noise: 122, rcs: 0.6, fuel: 900, dcTeams: 3, decoys: 14, transport: '1 hélicoptère, 40 commandos', cost: 900, bridge: { f: 25, y: 16.5 },
    mounts: [{ w: 'g127', f: 48, y: 8.0, arc: FWD }, { w: 'essm', f: 38.5, y: 8.3, ammo: 32, cells: [4, 8] }, { w: 'asroc', f: 35, y: 8.3, ammo: 8, cells: [1, 8] }, { w: 'ssm', f: -2, y: 11.2, ammo: 8 }, { w: 'ciws30', f: -37, y: 15.1, arc: AFT }, { w: 'tl', f: -14, x: 8.4, y: 7.3, arc: STB, ammo: 6 }, { w: 'tl', f: -14, x: -8.4, y: 7.3, arc: PRT, ammo: 6 }, { w: 'mg', f: 12, x: 7.4, y: 13.0, arc: STB }, { w: 'mg', f: 12, x: -7.4, y: 13.0, arc: PRT }],
    blocks: [{ f0: 4, f1: 32, w: 19, y0: 7.1, y1: 13.0, s: 1.5, sf: 3.4, k: 'w' }, { f0: 13, f1: 29, w: 14.6, y0: 13, y1: 17.2, s: 1.1, sf: 2.2, sa: 1, k: 'b' }, { f0: -43, f1: -20, w: 18, y0: 7.1, y1: 13.2, s: 1.5, sf: 1.4, sa: 0.2, k: 'h' }, { f0: -41, f1: -33, w: 8, y0: 13.2, y1: 15.1, s: 0.6, sf: 0.6, sa: 0.4 }],
    mast: [{ f: 17, y: 17.2, h: 14, k: 'stealth' }, { f: -24, y: 13.2, h: 8, k: 'pole' }], funnels: [{ f: -10, y: 7.4, h: 9.6, w: 7, l: 9 }], helipad: { f: -57, r: 8.5, y: 7.15 }, air: { helico: 1 }, magazine: [44, 36], desc: 'Coque silencieuse, sonar remorqué et hélicoptère : la meilleure chasseuse de sous-marins de la flotte.' },
  { id: 'destroyer', name: 'Classe Vauban', type: 'Destroyer', role: 'Polyvalent, défense aérienne', L: 156, B: 20.6, T: 6.4, D: 7.5, disp: 9400, vmax: 31, tau: 36, turn: 0.55, hp: 5200, crew: 310,
    hull: H({ rake: 12, sheer: 3.4, flare: 1.8, pw: 1.7 }), armor: { belt: 26, deck: 18, turret: 14, sup: 12 }, radar: { range: 42000, h: 34 }, sonar: { active: 6500, passive: 5600 }, noise: 128, rcs: 0.8, fuel: 1500, dcTeams: 4, decoys: 16, transport: '1 hélicoptère', cost: 1400, bridge: { f: 27, y: 17.6 }, steps: { f: -46, y: 5.6 },
    mounts: [{ w: 'g127', f: 54, y: 9.4, arc: FWD }, { w: 'sam', f: 42, y: 9.2, ammo: 32, cells: [4, 8] }, { w: 'ciws', f: 33.5, y: 14.2, arc: [0, 130] }, { w: 'sam', f: -31, y: 13.0, ammo: 32, cells: [8, 8] }, { w: 'ssm', f: -20, y: 13.0, ammo: 8 }, { w: 'asroc', f: -37, y: 13.0, ammo: 8, cells: [2, 8] }, { w: 'ciws', f: -25, y: 15.6, arc: [180, 140] }, { w: 'tl', f: -12, x: 8.9, y: 7.6, arc: STB, ammo: 6 }, { w: 'tl', f: -12, x: -8.9, y: 7.6, arc: PRT, ammo: 6 }, { w: 'mg', f: 6, x: 9, y: 13.3, arc: STB }, { w: 'mg', f: 6, x: -9, y: 13.3, arc: PRT }],
    blocks: [{ f0: 2, f1: 36, w: 20.2, y0: 7.5, y1: 13.3, s: 1.6, sf: 2.8, k: 'w' }, { f0: 14, f1: 31.5, w: 17, y0: 13.3, y1: 18.4, s: 1.8, sf: 1.7, sa: 1.4, k: 'bp' }, { f0: -16, f1: 1, w: 14, y0: 7.5, y1: 11.2, s: 0.8, k: 'w' }, { f0: -45, f1: -17, w: 17.6, y0: 7.5, y1: 13.0, s: 1.3, sf: 1, sa: 0.2, k: 'h' }, { f0: -28, f1: -22.5, w: 5.5, y0: 13.0, y1: 15.6, s: 0.4, sf: 0.4, sa: 0.4 }],
    mast: [{ f: 15, y: 18.4, h: 17, k: 'tripod' }], funnels: [{ f: -1, y: 11.2, h: 7.4, w: 7.6, l: 8.6 }, { f: -13.5, y: 11.2, h: 6.6, w: 7.6, l: 8 }], helipad: { f: -62, r: 9, y: 5.65 }, air: { helico: 1 }, magazine: [42, -31], desc: 'Bouclier antiaérien de l’escadre : radars à faces planes, 64 missiles de zone et une artillerie précise.' },
  { id: 'croiseur', name: 'Classe Duquesne', type: 'Croiseur', role: 'Frappe lourde, commandement', L: 188, B: 23.4, T: 7.4, D: 8.7, disp: 16500, vmax: 32, tau: 46, turn: 0.46, hp: 8400, crew: 480,
    hull: H({ rake: 14, sheer: 3.8, flare: 1.8 }), armor: { belt: 70, deck: 35, turret: 40, sup: 20 }, radar: { range: 44000, h: 40 }, sonar: { active: 5600, passive: 4600 }, noise: 133, rcs: 1.1, fuel: 2400, dcTeams: 5, decoys: 18, transport: '2 hélicoptères', cost: 2300, bridge: { f: 33, y: 21.8 },
    mounts: [{ w: 'g130d', f: 66, y: 10.6, arc: FWD }, { w: 'ssmh', f: 40, x: 8.6, y: 9.4, ammo: 8, cells: [4, 2] }, { w: 'ssmh', f: 40, x: -8.6, y: 9.4, ammo: 8, cells: [4, 2] }, { w: 'sam', f: 52, y: 10.4, ammo: 48, cells: [6, 8] }, { w: 'sam', f: -40, y: 14.8, ammo: 48, cells: [6, 8] }, { w: 'g130d', f: -52.5, y: 14.9, arc: AFT }, { w: 'ciws30', f: 21, x: 9.4, y: 15.4, arc: STB }, { w: 'ciws30', f: 21, x: -9.4, y: 15.4, arc: PRT }, { w: 'ciws30', f: -30, x: 8.4, y: 14.8, arc: STB }, { w: 'ciws30', f: -30, x: -8.4, y: 14.8, arc: PRT }, { w: 'tl', f: -20, x: 10.2, y: 9, arc: STB, ammo: 6 }, { w: 'tl', f: -20, x: -10.2, y: 9, arc: PRT, ammo: 6 }],
    blocks: [{ f0: 6, f1: 46, w: 13.6, y0: 8.7, y1: 15.4, s: 0.8, sf: 2.4, k: 'w' }, { f0: 6, f1: 28, w: 22.4, y0: 8.7, y1: 15.4, s: 1.4, sf: 1.4, k: 'w' }, { f0: 18, f1: 38, w: 13, y0: 15.4, y1: 22.6, s: 1.4, sf: 2.4, sa: 1.5, k: 'bp' }, { f0: -24, f1: 5, w: 16, y0: 8.7, y1: 13, s: 0.9, k: 'w' }, { f0: -58, f1: -25, w: 20.4, y0: 8.7, y1: 14.8, s: 1.2, sf: 1, sa: 0.2, k: 'h' }],
    mast: [{ f: 19, y: 22.6, h: 18, k: 'pyramid' }, { f: -20, y: 13, h: 17, k: 'lattice' }], funnels: [{ f: -7, y: 13, h: 9.5, w: 10, l: 12 }], helipad: { f: -74, r: 9.5, y: 8.75 }, air: { helico: 2 }, magazine: [52, 40, -40], desc: 'Seize missiles supersoniques lourds. Une salve complète peut éventrer un porte-avions — s’il ne la voit pas venir.' },
  { id: 'cuirasse', name: 'Classe Jean Bart', type: 'Cuirassé', role: 'Artillerie lourde, choc frontal', L: 270, B: 33.2, T: 11, D: 8.6, disp: 57500, vmax: 31, tau: 85, turn: 0.32, hp: 26000, crew: 1580,
    hull: H({ rake: 13, sheer: 5, flare: 2.6, pw: 1.35, pd: 1.9, tr: 0.3, trd: 0.55, ta: 0.42, tb: 0.5, sheerA: 0.6 }), armor: { belt: 310, deck: 190, turret: 430, sup: 40 }, radar: { range: 38000, h: 45 }, sonar: { active: 0, passive: 1500 }, noise: 142, rcs: 1.8, fuel: 7500, dcTeams: 9, decoys: 16, transport: '2 drones de réglage', cost: 4200, bridge: { f: 27, y: 27.5 },
    mounts: [{ w: 'g406', f: 69, y: 10.3, arc: FWD, name: 'Tourelle A 406 mm' }, { w: 'g406', f: 46, y: 13.8, arc: FWD, name: 'Tourelle B 406 mm' }, { w: 'g406', f: -55, y: 9.4, arc: AFT, name: 'Tourelle Y 406 mm' },
      { w: 'g127d', f: 17, x: 12.2, y: 13.0, arc: STB }, { w: 'g127d', f: 17, x: -12.2, y: 13.0, arc: PRT }, { w: 'g127d', f: -3, x: 13, y: 13.0, arc: STB }, { w: 'g127d', f: -3, x: -13, y: 13.0, arc: PRT }, { w: 'g127d', f: -23, x: 12.2, y: 13.0, arc: STB }, { w: 'g127d', f: -23, x: -12.2, y: 13.0, arc: PRT },
      { w: 'ssm', f: 4, y: 19.2, ammo: 16 }, { w: 'ciws', f: 24, x: 7.6, y: 21, arc: STB }, { w: 'ciws', f: 24, x: -7.6, y: 21, arc: PRT }, { w: 'ciws', f: -29, x: 6.4, y: 18.2, arc: STB }, { w: 'ciws', f: -29, x: -6.4, y: 18.2, arc: PRT }],
    blocks: [{ f0: -34, f1: 31, w: 30, y0: 8.6, y1: 13, s: 0.3, sf: 1, sa: 1, k: 'w' }, { f0: 9, f1: 31, w: 18, y0: 13, y1: 21, s: 0.6, sf: 1.4, sa: 0.6, k: 'w' }, { f0: 13, f1: 29.5, w: 12, y0: 21, y1: 28.6, s: 0.7, sf: 1.0, sa: 0.8, k: 'b' }, { f0: 15, f1: 24, w: 8, y0: 28.6, y1: 36, s: 0.9, sf: 0.9, sa: 0.9, k: 'w' }, { f0: -34, f1: -15, w: 16, y0: 13, y1: 18.2, s: 0.5, sf: 0.6, sa: 1, k: 'w' }, { f0: -30, f1: -22, w: 9, y0: 18.2, y1: 24, s: 0.8, sf: 0.6, sa: 0.6 }, { f0: -5, f1: 10, w: 12, y0: 13, y1: 19, s: 0.4, k: 'w' }],
    mast: [{ f: 18, y: 36, h: 15, k: 'tripod' }, { f: -25, y: 24, h: 15, k: 'tripod' }], funnels: [{ f: 6.5, y: 19, h: 12, w: 8.6, l: 11 }, { f: -12, y: 13, h: 16, w: 8.6, l: 10.5 }], helipad: { f: -112, r: 9, y: 9.0 }, air: { drone: 2 }, magazine: [69, 46, -55], desc: 'Neuf pièces de 406 mm derrière 30 cm d’acier. Lent à réagir, presque impossible à arrêter.' },
  { id: 'porteavions', name: 'Classe Souverain', type: 'Porte-avions', role: 'Projection de puissance aérienne', L: 328, B: 41, T: 11.4, D: 18.6, disp: 98000, vmax: 31, tau: 110, turn: 0.28, hp: 24000, crew: 4600,
    hull: H({ rake: 12, sheer: 0, flare: 3, pw: 1.7, pd: 2.4, tr: 0.7, trd: 0.8, ta: 0.3, tb: 0.55 }), armor: { belt: 90, deck: 75, turret: 20, sup: 20 }, radar: { range: 48000, h: 52 }, sonar: { active: 0, passive: 1200 }, noise: 141, rcs: 2.6, fuel: 9000, dcTeams: 12, decoys: 20, transport: '24 chasseurs, 6 hélicoptères, 8 drones', cost: 6500, bridge: { f: -24, y: 38 },
    mounts: [{ w: 'ram', f: 118, x: 23, y: 15.6, arc: STB }, { w: 'ram', f: -146, x: -23, y: 15.6, arc: PRT }, { w: 'essm', f: -138, x: 24.5, y: 16.2, ammo: 16, cells: [2, 8] }, { w: 'essm', f: 104, x: -24.5, y: 16.2, ammo: 16, cells: [2, 8] }, { w: 'ciws', f: -156, x: 14, y: 15.0, arc: [180, 120] }, { w: 'ciws', f: 126, x: -21, y: 15.6, arc: [-50, 110] }, { w: 'ciws', f: 60, x: 26, y: 15.6, arc: STB }],
    blocks: [{ f0: -46, f1: -17, w: 10.5, x: 31, y0: 19.8, y1: 34, s: 0.7, sf: 0.6, sa: 0.6, k: 'w' }, { f0: -40, f1: -19, w: 11.5, x: 31, y0: 34, y1: 39.6, s: 0.6, sf: 1.0, sa: 0.6, k: 'bp' }],
    mast: [{ f: -31, y: 39.6, h: 19, k: 'pyramid' }], funnels: [], helipad: undefined, air: { chasseur: 24, helico: 6, drone: 4, dronec: 4 }, magazine: [70, -80], desc: 'Vos chasseurs frappent à quarante kilomètres. Le navire lui-même ne survit que par son escorte.' },
  { id: 'sna', name: 'Classe Abysse', type: 'Sous-marin nucléaire d’attaque', role: 'Chasse océanique, embuscade', L: 104, B: 10.2, T: 8.6, D: 1.6, disp: 7600, vmax: 18, vsub: 31, depthMax: 420, tau: 34, turn: 0.55, hp: 2600, crew: 68,
    hull: H({ sub: true, rake: 0, sheer: 0 }), armor: { belt: 45, deck: 45, turret: 10, sup: 20 }, radar: { range: 16000, h: 11 }, sonar: { active: 7000, passive: 11500 }, noise: 108, rcs: 0.12, fuel: 99999, dcTeams: 2, decoys: 14, transport: '12 commandos', cost: 1900, bridge: { f: 22, y: 7.6 },
    mounts: [{ w: 'th', f: 48, x: 1.6, y: -3.5, ammo: 12 }, { w: 'th', f: 48, x: -1.6, y: -3.5, ammo: 12 }, { w: 'ssms', f: 47, y: -2.6, ammo: 8 }],
    blocks: [{ f0: 15, f1: 27, w: 2.6, y0: 1.4, y1: 7.4, s: 0.25, sf: 1.1, sa: 0.9, k: 'sail' }], mast: [], funnels: [], magazine: [42], desc: 'Invisible au-delà de la couche thermique. Ralentissez pour écouter, accélérez seulement pour fuir.' },
  { id: 'ssk', name: 'Classe Murène', type: 'Sous-marin d’attaque conventionnel', role: 'Embuscade littorale', L: 70, B: 8.2, T: 6.8, D: 1.3, disp: 2900, vmax: 12, vsub: 20, depthMax: 300, tau: 26, turn: 0.8, hp: 1600, crew: 40,
    hull: H({ sub: true, rake: 0, sheer: 0 }), armor: { belt: 35, deck: 35, turret: 10, sup: 15 }, radar: { range: 14000, h: 9 }, sonar: { active: 5200, passive: 9500 }, noise: 101, rcs: 0.1, fuel: 300, dcTeams: 1, decoys: 10, transport: '8 commandos', cost: 900, battery: true, bridge: { f: 10, y: 6.2 },
    mounts: [{ w: 'th', f: 32, x: 1.2, y: -2.6, ammo: 8 }, { w: 'th', f: 32, x: -1.2, y: -2.6, ammo: 8 }],
    blocks: [{ f0: 3, f1: 14, w: 2.4, y0: 1.1, y1: 6.0, s: 0.2, sf: 1, sa: 0.8, k: 'sail' }], mast: [], funnels: [], magazine: [28], desc: 'Sur batteries, presque muet. Mais l’énergie s’épuise vite : il faudra remonter au schnorchel.' },
  { id: 'amphibie', name: 'Classe Normandie', type: 'Porte-hélicoptères amphibie', role: 'Débarquement, commandement', L: 199, B: 32, T: 6.4, D: 15.4, disp: 21500, vmax: 20, tau: 60, turn: 0.42, hp: 8800, crew: 177,
    hull: H({ rake: 8, sheer: 0, flare: 1.6, pw: 2.2, pd: 3.2, tr: 0.88, trd: 0.96, tb: 0.6 }), armor: { belt: 30, deck: 25, turret: 10, sup: 10 }, radar: { range: 34000, h: 42 }, sonar: { active: 0, passive: 1400 }, noise: 134, rcs: 1.9, fuel: 1800, dcTeams: 5, decoys: 12, transport: '450 soldats, 60 véhicules, 4 chalands', cost: 1600, bridge: { f: 30, y: 27.6 },
    mounts: [{ w: 'mg', f: 82, x: -13, y: 15.6, arc: [-45, 110] }, { w: 'mg', f: -92, x: 13, y: 15.6, arc: [135, 110] }, { w: 'ram', f: 40, x: 12, y: 24.3, arc: [40, 130] }, { w: 'ciws', f: -34, x: 12, y: 24.3, arc: [120, 130] }],
    blocks: [{ f0: -40, f1: 44, w: 9, x: 11.4, y0: 15.6, y1: 24.3, s: 0.6, sf: 2, sa: 1, k: 'w' }, { f0: 14, f1: 35, w: 9.4, x: 11.2, y0: 24.3, y1: 29, s: 0.6, sf: 1.2, sa: 0.8, k: 'b' }],
    mast: [{ f: 16, y: 29, h: 15, k: 'stealth' }, { f: -26, y: 24.3, h: 12, k: 'pole' }], funnels: [{ f: -8, x: 11.4, y: 24.3, h: 5, w: 5, l: 9 }], air: { helico: 8, drone: 2 }, magazine: [30], desc: 'Un aérodrome à hélicoptères doublé d’un port flottant. Indispensable pour tenir une côte, incapable de se défendre seul.' },
  { id: 'soutien', name: 'Classe Loire', type: 'Bâtiment ravitailleur', role: 'Ravitaillement, réparation', L: 194, B: 27.8, T: 9, D: 9.4, disp: 31000, vmax: 20, tau: 70, turn: 0.38, hp: 7200, crew: 130,
    hull: H({ rake: 8, sheer: 3, pw: 2.4, pd: 3.4, tr: 0.75, trd: 0.92, tb: 0.62 }), armor: { belt: 18, deck: 14, turret: 8, sup: 8 }, radar: { range: 26000, h: 34 }, sonar: { active: 0, passive: 900 }, noise: 137, rcs: 1.7, fuel: 14000, dcTeams: 6, decoys: 8, transport: '14 000 m³ de combustible, munitions, vivres', cost: 900, bridge: { f: 64, y: 25.2 },
    mounts: [{ w: 'ciws', f: 74, y: 21.5, arc: [0, 150] }, { w: 'mg', f: -58, x: 11, y: 16.5, arc: STB }, { w: 'mg', f: -58, x: -11, y: 16.5, arc: PRT }],
    blocks: [{ f0: 46, f1: 77, w: 25.5, y0: 9.4, y1: 21.5, s: 0.4, sf: 1.2, k: 'w' }, { f0: 50, f1: 69, w: 24, y0: 21.5, y1: 26.4, s: 0.5, sf: 1.2, sa: 0.6, k: 'b' }, { f0: -64, f1: -44, w: 24, y0: 9.4, y1: 16.5, s: 0.4, sa: 0.2, k: 'h' }],
    mast: [{ f: 56, y: 26.4, h: 12, k: 'pole' }], funnels: [{ f: -48, y: 16.5, h: 8, w: 8, l: 8 }], helipad: { f: -80, r: 10, y: 9.45 }, air: { helico: 1 }, magazine: [0], desc: 'Il répare et réarme les alliés proches. L’ennemi le sait : protégez-le.' },
  { id: 'transport', name: 'Classe Convoyeur', type: 'Transport militaire', role: 'Transport de troupes et matériel', L: 186, B: 27, T: 8.4, D: 10.4, disp: 26000, vmax: 19, tau: 72, turn: 0.36, hp: 5600, crew: 42,
    hull: H({ rake: 7, sheer: 2.4, pw: 2.6, pd: 3.6, tr: 0.8, trd: 0.94, tb: 0.64 }), armor: { belt: 14, deck: 12, turret: 6, sup: 6 }, radar: { range: 20000, h: 32 }, sonar: { active: 0, passive: 700 }, noise: 139, rcs: 1.8, fuel: 3000, dcTeams: 3, decoys: 4, transport: '900 conteneurs, 60 blindés', cost: 500, bridge: { f: -62, y: 29.6 },
    mounts: [{ w: 'mg', f: 84, y: 13.4, arc: FWD }, { w: 'mg', f: -84, y: 11, arc: AFT }],
    blocks: [{ f0: -76, f1: -57, w: 24, y0: 10.4, y1: 26, s: 0.2, sf: 0.3, k: 'w' }, { f0: -73, f1: -58, w: 25, y0: 26, y1: 30.6, s: 0.3, sf: 0.8, k: 'b' }],
    mast: [{ f: -68, y: 30.6, h: 9, k: 'pole' }], funnels: [{ f: -80, y: 10.4, h: 21, w: 7, l: 6 }], magazine: [0], desc: 'Aucune défense sérieuse, mais toute une division dans ses cales.' },
];
export const SHIPS: Record<string, ShipSpec> = Object.fromEntries(LIST.map(s => [s.id, s]));
export const SHIP_LIST = LIST;

// ---- Géométrie de coque partagée (rendu, impacts, équipage, flottabilité) ----
export function deckY(s: ShipSpec, f: number) { const t = f / s.L + 0.5; let y = s.D + s.hull.sheer * Math.pow(sat((t - 0.52) / 0.48), 1.8) + s.hull.sheerA * Math.pow(sat((0.3 - t) / 0.3), 2); if (s.steps && f < s.steps.f) y = s.steps.y; return y; }
export function keelY(s: ShipSpec, f: number) { const t = f / s.L + 0.5; if (s.hull.sub) return -s.T; return -s.T * (lerp(0.32, 1, smooth(0.0, 0.2, t)) * (1 - 0.12 * smooth(0.93, 1, t))); }
/** Demi-largeur de coque à la position longitudinale f (m) et à la hauteur y. */
export function halfBeam(s: ShipSpec, f: number, y: number): number {
  const h = s.hull, t = clamp(f / s.L + 0.5, 0, 1), R = s.B / 2;
  if (h.sub) { const r = R * subR(t), cy = -s.T + R, d = y - cy; return d * d < r * r ? Math.sqrt(r * r - d * d) : 0; }
  const e = (a: number, p: number, tb: number) => (t < h.ta ? a + (1 - a) * Math.sin((t / h.ta) * Math.PI / 2) ** 0.9 : t > tb ? Math.max(0, 1 - Math.pow((t - tb) / (1 - tb), p)) : 1);
  const w0 = e(h.tr, h.pw, h.tb), D = deckY(s, f);
  if (y >= 0) { const wd = e(h.trd, h.pd * 1.15, h.tb + 0.08); return R * lerp(w0, Math.max(w0, wd), Math.pow(sat(y / D), h.flare)); }
  const k = -keelY(s, f), q = sat(-y / k), mid = Math.min(smooth(0, 0.3, t), smooth(1, 0.62, t)), n = lerp(1.7, 6, mid); return R * w0 * Math.pow(Math.max(0, 1 - Math.pow(q, n)), 1 / lerp(1.5, 3.4, mid));
}
export const subR = (t: number) => (t > 0.86 ? Math.pow(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2.1), 0.5) : t < 0.32 ? Math.pow(Math.sin((t / 0.32) * Math.PI / 2), 0.85) * 0.97 + 0.03 : 1);
/** Décalage longitudinal dû à l'élancement de l'étrave. */
export const stemShift = (s: ShipSpec, t: number, y: number) => (s.hull.sub ? 0 : s.hull.rake * Math.pow(sat((t - 0.72) / 0.28), 2) * (y >= 0 ? y / deckY(s, s.L / 2) - 0.5 : -0.5 + (y / s.T) * 0.35));
/** Un point local (x tribord, y, f avant) est-il dans la coque ou une superstructure ? */
export function hitPart(s: ShipSpec, x: number, y: number, f: number): 'hull' | 'sup' | null {
  if (Math.abs(f) <= s.L / 2 && y <= deckY(s, f) && y >= keelY(s, f) && Math.abs(x) <= halfBeam(s, f, y)) return 'hull';
  for (const b of s.blocks) if (f >= b.f0 && f <= b.f1 && y >= b.y0 && y <= b.y1 && Math.abs(x - (b.x ?? 0)) <= b.w / 2) return 'sup';
  for (const b of s.funnels) if (Math.abs(f - b.f) < b.l / 2 && y >= b.y && y <= b.y + b.h && Math.abs(x - (b.x ?? 0)) <= b.w / 2) return 'sup';
  if (s.id === 'porteavions' && y > 15 && y < 20 && Math.abs(f) < 160 && x > -40 && x < 37) return 'hull';
  return null;
}
