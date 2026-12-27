// Mode pirate, vent et tempête, sans affichage : allure et vitesse, vent qui tourne, coups de vent, avantage du vent.
// `windTo` est partout le cap VERS lequel le vent souffle ; l'écart `off` vaut 0 vent dans le dos, π face au vent.
import { DEG, type Rng, TAU, clamp, lerp, smooth, wrapPi } from '../sim/core';
import type { PSpec } from './specs';
/** Vitesse selon l'allure (degrés, part de la vitesse du bateau). Jamais nulle : on avance toujours, même face au vent. */
const POLAR: [number, number][] = [[0, 1], [45, 1.14], [75, 1.12], [95, 1.04], [115, 0.95], [135, 0.85], [157, 0.66], [180, 0.55]];
/** Avantage du vent, au plus : dispersion et rechargement. Tempête : dispersion, portée de tir de l'ordinateur, vitesse. */
export const GAGE = { err: 0.18, load: 0.08 }, GALE = { err: 0.55, range: 0.32, speed: 0.08 };
/** Vagues de côté : pente que tient un petit bateau (15 m), un grand (50 m) ; montée et retour au calme du risque, par seconde ; risque à partir duquel l'ordinateur se met face à la vague. */
export const SURGE = { small: 0.145, big: 0.31, rise: 0.42, calm: 0.13, dodge: 0.3, warn: 0.2, /** répit au départ, en secondes */ grace: 15 };
/** Pente de vague, prise de flanc, qu'un bateau tient sans se coucher ; l'eau embarquée l'alourdit. */
export const steady = (L: number, flood = 0) => lerp(SURGE.small, SURGE.big, smooth(14, 50, L)) * (1 - 0.6 * Math.min(0.6, flood));
/** Rythme (secondes) : entre deux sautes de vent, préavis, entre deux tempêtes, montée, durée, retombée. */
export const PACE = { shift: [70, 120], warn: 8, first: [140, 220], calm: [230, 340], alert: 18, rise: 32, hold: [100, 140], fall: 38 } as const;
/** Petits bateaux à voiles auriques : ils remontent mieux au vent que les grands. */
export const lithe = (s: PSpec) => s.L < 26 && s.masts.some(m => m.gaff);
export function drive(off: number, light = false) {
  const a = Math.min(180, Math.abs(wrapPi(off)) / DEG); let i = 1; while (POLAR[i][0] < a) i++;
  const [a0, v0] = POLAR[i - 1], [a1, v1] = POLAR[i], v = lerp(v0, v1, (a - a0) / (a1 - a0)); return light ? v + 0.13 * smooth(95, 160, a) : v;
}
/** Élan : secondes que met un bateau de 12 m, ou de 60 m, à perdre les deux tiers de sa vitesse en trop ; ce que freinent en plus, par seconde, des voiles ouvertes face au vent, la barre toute, un mât qui traîne, une cale pleine ; arrêt voulu (mouillage, capitaine qui ralentit). */
export const COAST = { small: 32, big: 70, face: 0.14, helm: 0.06, drag: 0.2, flood: 0.25, stop: 0.24 };
/** Vitesse en trop perdue par seconde (part). `off` : écart au vent ; `cloth` : toile ouverte et entière, 0 à 1. Voiles serrées, le vent de face ne freine plus. */
export const coast = (L: number, off: number, cloth: number) => 1 / lerp(COAST.small, COAST.big, smooth(12, 60, L)) + COAST.face * cloth * smooth(95 * DEG, 160 * DEG, Math.abs(wrapPi(off)));
/** Cap à prendre pour avancer le plus vite vers `course` : droit dessus, ou en louvoyant si le vent vient de là. Le cap actuel est un peu favorisé, pour ne pas virer sans arrêt. */
export function tack(spec: PSpec, heading: number, course: number, windTo: number) {
  if (Math.abs(wrapPi(course - windTo)) < 115 * DEG) return course; const L = lithe(spec); let best = course, top = -9;
  for (const d of [0, 0.35, -0.35, 0.7, -0.7, 0.95, -0.95]) { const h = course + d, v = drive(h - windTo, L) * Math.cos(d) + 0.07 * Math.cos(h - heading); if (v > top) { top = v; best = h; } } return best;
}
/** Avantage du vent de `a` sur `b` : 1 si le vent souffle de a vers b, -1 dans l'autre sens. */
export const gage = (a: { x: number; z: number }, b: { x: number; z: number }, windTo: number) => { const x = b.x - a.x, z = b.z - a.z, d = Math.hypot(x, z) || 1; return (x * Math.sin(windTo) - z * Math.cos(windTo)) / d; };
export const point = (off: number) => { const a = Math.abs(wrapPi(off)) / DEG; return a < 22 ? 'Vent arrière' : a < 80 ? 'Grand largue' : a < 112 ? 'Vent de travers' : a < 148 ? 'Au près' : 'Face au vent'; };
export type Sky = 'calme' | 'annonce' | 'monte' | 'tempête' | 'retombe';
/** Ce que la météo change dans le combat. */
export interface Field { windTo: number; gale: number; rain: number }
/** Mer assez grosse pour gêner la vue ? Deux seuils, pour que la mâture ne clignote pas quand la mer hésite. `hs` : hauteur des vagues (m). */
export const heavySea = (was: boolean, hs: number) => hs > (was ? 4.3 : 4.9);
export class Weather {
  /** direction après la prochaine saute, dès qu'elle est annoncée */ next: number | null = null; sky: Sky = 'calme'; /** messages à montrer */ cues: { msg: string; lvl: 0 | 1 | 2 }[] = [];
  private goal: number; private shift: number; private t: number;
  /** `cycle` : les tempêtes vont et viennent (guerre totale) ; sinon le temps du départ reste. */
  constructor(private w: Field, private r: Rng, private rain: number, private cycle: boolean, stormy: boolean) {
    this.goal = w.windTo; this.shift = r.range(45, 75); this.t = r.range(...PACE.first); if (stormy) { this.sky = 'tempête'; this.t = r.range(...PACE.hold); w.gale = 1; } this.wet();
  }
  private wet() { this.w.rain = lerp(this.rain, 1, smooth(0.15, 0.8, this.w.gale)); }
  step(dt: number) {
    const w = this.w; this.storm(dt); this.wet();
    if ((this.shift -= dt) < PACE.warn && this.next === null) { this.next = (w.windTo + (this.r.chance(0.5) ? 1 : -1) * this.r.range(0.6, 1.35) + TAU) % TAU; this.cues.push({ msg: 'Le vent va tourner', lvl: 0 }); }
    if (this.shift <= 0) { this.goal = this.next ?? w.windTo; this.next = null; this.shift = this.r.range(...PACE.shift) * (1 - 0.4 * w.gale); }
    const d = wrapPi(this.goal - w.windTo); w.windTo = (w.windTo + clamp(d, -0.11 * dt, 0.11 * dt) + TAU) % TAU;
  }
  private storm(dt: number) {
    const w = this.w; if (this.sky === 'monte') w.gale = Math.min(1, w.gale + dt / PACE.rise); else if (this.sky === 'retombe') w.gale = Math.max(0, w.gale - dt / PACE.fall);
    if (!this.cycle) return; this.t -= dt; const to = (s: Sky, t: number, msg?: string, lvl: 0 | 1 | 2 = 1) => { this.sky = s; this.t = t; if (msg) this.cues.push({ msg, lvl }); };
    if (this.sky === 'calme' && this.t < PACE.alert) to('annonce', PACE.alert, 'Le ciel noircit : une tempête approche !', 2); else if (this.t > 0) return;
    else if (this.sky === 'annonce') to('monte', PACE.rise); else if (this.sky === 'monte') to('tempête', this.r.range(...PACE.hold), 'Tempête ! Approchez pour toucher', 2); else if (this.sky === 'tempête') to('retombe', PACE.fall, 'La tempête se calme', 1); else to('calme', this.r.range(...PACE.calm));
  }
}
