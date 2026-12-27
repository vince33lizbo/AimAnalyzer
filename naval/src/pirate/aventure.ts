// Aventure : où en est le joueur dans l'histoire, gardé sur cet appareil, et ce qu'il faut pour partir en mer.
import { CHAPTERS, type Chapter } from './chapitres';
import type { PConfig } from './game';
import { freshSaga, keepSaga } from './saga';
import { stow } from './tresor';
import { type CourseId, course } from './courses';
import { resetAffairs } from './negoce';
import { type Boat, HULLS, boat } from './chantier';
export type Word = '' | 'gagné' | 'perdu' | 'rentré';
/** `at` : chapitre à jouer ; `fails` : échecs de suite dessus ; `last` : dernière issue, à raconter au retour ; `twist` : dernière variante jouée. */
export interface Voyage { v: 1; at: number; fails: number; last: Word; twist: number; outings: number; /** dernier chapitre dont la nouvelle a été racontée */ told: number; /** le bateau du joueur (chantier.ts) */ boat?: Boat }
const KEY = 'merdefer.pirate.aventure', fresh = (): Voyage => ({ v: 1, at: 0, fails: 0, last: '', twist: -1, outings: 0, told: -1 }); let kept: Voyage | null = null;
export function voyage(): Voyage { if (kept) return kept; try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j?.v === 1 && j.at >= 0 && j.at <= CHAPTERS.length) return (kept = { ...fresh(), ...j }); } catch { /* illisible ou stockage bloqué : on commence */ } return (kept = fresh()); }
export function keepVoyage(v: Voyage = voyage()) { kept = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* stockage bloqué : gardé le temps de la page */ } }
/** L'histoire est-elle finie ? */ export const over = (v = voyage()) => v.at >= CHAPTERS.length;
/** Chapitre à jouer ; à la fin de l'histoire, le dernier. */ export const chapter = (v = voyage()): Chapter => CHAPTERS[Math.min(v.at, CHAPTERS.length - 1)];
export const byId = (id: string) => CHAPTERS.find(c => c.id === id) ?? course(id)!;
/** Navires de la bande au port, celui du joueur d'abord. */ export const band = (): [string, string][] => { const c = chapter(); const b = boat(); return [[HULLS[b.hull].id, b.name], ...(c.band ?? [])]; };
/** Réglages de la prochaine sortie : tout vient du chapitre. */
export function outing(seed = 1 + Math.floor(Math.random() * 1e6)): PConfig {
  const c = chapter(), v = voyage(), n = c.twists; /* la surprise change d'un essai à l'autre */ let t = seed % n; if (n > 1 && v.fails && t === v.twist) t = (t + 1) % n; return { ship: HULLS[boat().hull].id, fight: 'guerre', diff: c.diff, hour: c.hour, weather: c.weather, isles: true, seed, chapter: c.id, twist: t };
}
/** Réglages d'une course hors de l'histoire (courses.ts) : commerce, prison, îles. */
export function errand(id: CourseId, seed = 1 + Math.floor(Math.random() * 1e6)): PConfig { const c = course(id)!; return { ship: HULLS[boat().hull].id, fight: 'guerre', diff: c.diff, hour: c.hour, weather: c.weather, isles: true, seed, chapter: id, twist: seed % c.twists }; }
/** Une sortie est finie : on avance dans l'histoire, ou on recommence le même chapitre, un peu adouci. */
export function close(id: string, twist: number, win: boolean, fled: boolean) { const v = voyage(); if (over(v) || chapter(v).id !== id) return; v.outings++; v.last = win ? 'gagné' : fled ? 'rentré' : 'perdu'; if (win) { if (id === 'kraken') stow('tentacule', 1); v.at++; v.fails = 0; v.twist = -1; } else { v.twist = twist; if (!fled) v.fails++; } keepVoyage(v); }
/** Tout recommencer : l'histoire, l'île et l'équipage. */
export function restart() { keepVoyage(fresh()); keepSaga(freshSaga()); resetAffairs(); }
