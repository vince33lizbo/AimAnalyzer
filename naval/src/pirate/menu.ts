// Mode pirate : écran de préparation.
import { btn, h } from '../ui/dom';
import { DIFF, WEATHER, type WeatherId } from '../game/session';
import { FIGHTS, type Fight, type PConfig } from './game';
import { CORSAIRS } from './fleet';
import { deskPanel } from './pc';
import { type Purse, shipyard } from './butin';
const st = { ship: 'qar', fight: 'guerre' as Fight, diff: 1, hour: 17.6, weather: 'clair' as WeatherId, isles: true, line: undefined as number | undefined }; const HOURS: [string, number][] = [['Matin', 8.2], ['Midi', 12.5], ['Couchant', 17.6], ['Nuit', 22]]; const SKY: WeatherId[] = ['clair', 'nuageux', 'pluie', 'tempete'];
/** Duel, embuscade, bataille rangée et vagues : retirés de l'écran à la demande du joueur, le code reste dans game.ts. */
const SMALL_FIGHTS = false;
export const LEVELS = DIFF.slice(0, 3);
/** Contenu de l'écran ; `redraw` le reconstruit après un choix. */
export function pirateSetup(back: () => void, play: (c: PConfig) => void, redraw: () => void, extra: HTMLElement | null = null, gold: { purse: Purse; save: () => void } | null = null): HTMLElement {
  const pickOne = <T,>(l: [string, T][], cur: T, f: (v: T) => void) => h('div.chips', {}, ...l.map(([n, v]) => btn(n, () => { f(v); redraw(); }, { className: cur === v ? 'on' : '' }))); const go = () => play({ ...st, seed: 1 + Math.floor(Math.random() * 1e6) });
  const one = (f: Fight) => h('button.mi' + (st.fight === f ? '.sel' : ''), { type: 'button', style: 'grid-template-columns:1fr', onclick: () => { st.fight = f; redraw(); } }, h('span', {}, h('b', {}, FIGHTS[f].name), h('span.dim', {}, FIGHTS[f].desc)));
  return h('div.wrap', {}, h('div.head', {}, btn('Retour', back), h('h2', {}, 'Guerre totale pirate'), gold && btn(`${gold.purse.or} or`, () => document.querySelector('.butin')?.scrollIntoView({ block: 'start' }), { className: 'versor', 'aria-label': 'Voir les améliorations' }), btn('À l’attaque', go, { className: 'go', 'data-f': true })), h('div.cols', {}, h('div', {}, SMALL_FIGHTS && h('div.fld', {}, h('span.lab', {}, 'Combat'), h('div.list', {}, one('guerre')), h('details', { open: st.fight !== 'guerre' }, h('summary', { style: 'padding:12px 7px;cursor:pointer' }, 'Petits combats'), h('div.list', {}, ...(Object.keys(FIGHTS) as Fight[]).filter(f => f !== 'guerre').map(one)))), h('div.fld', {}, h('span.lab', {}, 'Votre bateau'), h('div.list', {}, ...CORSAIRS.map(s => { return h('button.mi' + (st.ship === s.id ? '.sel' : ''), { type: 'button', style: 'grid-template-columns:1fr auto', 'aria-pressed': String(st.ship === s.id), onclick: () => { st.ship = s.id; redraw(); } }, h('span', {}, h('b', {}, s.name), h('span.dim', {}, s.desc.replace(/^[^.]*\. /, '') + ' ' + s.real)), h('span.num.dim', {}, s.desc.match(/^[^.]*/)![0])); })))),
    h('div', {}, gold && shipyard(gold.purse, gold.save, redraw), deskPanel(redraw, st), h('div.fld', {}, h('span.lab', {}, 'Moment'), pickOne(HOURS, st.hour, v => { st.hour = v; })), h('div.fld', {}, h('span.lab', {}, 'Temps'), pickOne(SKY.map(k => [WEATHER[k].name, k]), st.weather, v => { st.weather = v; })), h('div.fld', {}, h('span.lab', {}, 'Lieu'), pickOne([['Près des îles', true], ['Pleine mer', false]], st.isles, v => { st.isles = v; })), h('div.fld', {}, h('span.lab', {}, 'Difficulté'), pickOne(LEVELS.map((d, i) => [d.name, i]), st.diff, v => { st.diff = v; })),
      h('p.dim', { style: 'line-height:1.5' }, 'Visez une partie précise : un boulet dans un mât abat ce mât, un boulet à la flottaison fait entrer l’eau, un boulet dans un canon le détruit. La croix vous dit ce que vous allez toucher. Tous ces navires ont existé, amis comme ennemis. Leurs époques sont mélangées ici.'), extra)));
}
