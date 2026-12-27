// Mode pirate : écran de préparation.
import { btn, h } from '../ui/dom';
import { DIFF, WEATHER, type WeatherId } from '../game/session';
import type { Fight, PConfig } from './game';
import { HUNT } from './chasse';
import { ALL, CORSAIRS, GIANTS, LEVIATHAN } from './fleet';
import { deskPanel } from './pc';
import { waiting } from './equipage';
import { QUESTS, type QuestId } from './quest';
import { THEMES, type Theme, type Watch } from './tales';
/** Les combats de la guerre totale : on en touche un, puis on règle le départ. */
type Bout = 'grande' | 'geants' | 'leviathan' | 'kraken' | 'ciel';
const BOUTS: Record<Bout, { name: string; desc: string }> = {
  grande: { name: 'La grande bataille', desc: 'Deux flottes entières, grands navires et petits bateaux mêlés. Le but change à chaque fois.' },
  geants: { name: 'Que des géants', desc: 'Seulement d’énormes navires. Moins nombreux, bien plus durs à couler.' },
  leviathan: { name: 'Le Léviathan', desc: 'Vous tenez la barre du plus gros navire du jeu, à la tête des géants, contre ceux du roi.' },
  kraken: { name: HUNT.name, desc: 'La bête contre tout le monde. Très dur, avec un trophée à la clé.' },
  ciel: { name: 'Regarder du ciel', desc: 'L’ordinateur commande les deux camps. Vous regardez, au ralenti si vous voulez.' },
};
/** Combat choisi ; rien tant qu'on est devant la liste. */
let bout: Bout | null = null;
/** Le chef a le plus gros navire de sa flotte, sauf s'il en choisit un autre. */
const st = { ship: LEVIATHAN.id, giant: [...GIANTS].sort((a, b) => b.L - a.L)[0].id, fight: 'guerre' as Fight, diff: 1, hour: 17.6, weather: 'clair' as WeatherId, isles: true, fort: true, line: undefined as number | undefined, giants: false, watch: 'surprise' as Watch, quest: undefined as QuestId | undefined, open: false };
const HOURS: [string, number][] = [['Matin', 8.2], ['Midi', 12.5], ['Couchant', 17.6], ['Nuit', 22]]; const SKY: WeatherId[] = ['clair', 'nuageux', 'pluie', 'tempete'];
/** Revient à la liste des combats. Faux si on y était déjà : il faut alors quitter l'écran. */
export function unpick(): boolean { const was = !!bout; bout = null; return was; }
/** Ce qu'on peut regarder sans commander. */
const SHOWS: [Watch, string, string][] = [['surprise', 'Surprends-moi', 'L’ordinateur invente une histoire, différente à chaque fois.'], ...(Object.keys(THEMES) as Theme[]).map(k => [k, THEMES[k].name, THEMES[k].desc] as [Watch, string, string]), ['grande', 'La grande bataille', 'Les deux flottes entières, commandées par l’ordinateur.']];
export const LEVELS = DIFF.slice(0, 3);
/** Contenu de l'écran ; `redraw` le reconstruit après un choix. */
export function pirateSetup(back: () => void, play: (c: PConfig) => void, redraw: () => void, extra: HTMLElement | null = null, isle: (() => void) | null = null): HTMLElement {
  if (!bout) return h('div.wrap', {}, h('div.head', {}, btn('Retour', back), h('h2', {}, 'Guerre totale'), isle && btn('Notre île', isle)),
    h('div.combats', {}, ...(Object.keys(BOUTS) as Bout[]).map((k, i) => h('button.combat', { type: 'button', 'data-f': !i, style: `background-image:url(./textures/combat-${k}.webp)`, onclick: () => { bout = k; redraw(); } }, h('span', {}, h('b', {}, BOUTS[k].name), h('span', {}, BOUTS[k].desc))))));
  const pickOne = <T,>(l: [string, T][], cur: T, f: (v: T) => void) => h('div.chips', {}, ...l.map(([n, v]) => btn(n, () => { f(v); redraw(); }, { className: cur === v ? 'on' : '' })));
  const row = (on: boolean, f: () => void, name: string, desc: string, side?: string) => h('button.mi' + (on ? '.sel' : ''), { type: 'button', style: `grid-template-columns:1fr${side ? ' auto' : ''}`, 'aria-pressed': String(on), onclick: () => { f(); redraw(); } }, h('span', {}, h('b', {}, name), h('span.dim', {}, desc)), side ? h('span.num.dim', {}, side) : null);
  const watch = bout === 'ciel' ? st.watch : undefined, tale = !!watch && watch !== 'grande', hunt = bout === 'kraken', giants = bout === 'geants' || bout === 'leviathan' || (watch === 'grande' && st.giants), ship = bout === 'leviathan' ? LEVIATHAN.id : giants ? st.giant : st.ship, quest = hunt || watch ? undefined : st.quest;
  const go = () => play({ ship, fight: st.fight, diff: st.diff, hour: st.hour, weather: st.weather, isles: st.isles, fort: st.fort, line: st.line, watch, quest, giants, hunt, seed: 1 + Math.floor(Math.random() * 1e6) });
  const place = tale ? null : h('details.reglages', { open: st.open, ontoggle: (e: Event) => { st.open = (e.target as HTMLDetailsElement).open; } }, h('summary', {}, watch || hunt ? 'Changer le lieu, l’heure et le temps' : 'Changer le but, le lieu, l’heure et le temps', quest && h('span.dim', {}, ` · ${QUESTS[quest].name}`)),
    !hunt && !watch && h('div.fld', {}, h('span.lab', {}, 'But de la bataille'), pickOne<QuestId | undefined>([['Au hasard', undefined], ...(Object.keys(QUESTS) as QuestId[]).map(k => [QUESTS[k].name, k] as [string, QuestId])], st.quest, v => { st.quest = v; }), st.quest && h('p.dim', { style: 'margin:6px 0 0' }, `${QUESTS[st.quest].goal}.`)),
    h('div.fld', {}, h('span.lab', {}, 'Moment'), pickOne(HOURS, st.hour, v => { st.hour = v; })), h('div.fld', {}, h('span.lab', {}, 'Temps'), pickOne(SKY.map(k => [WEATHER[k].name, k]), st.weather, v => { st.weather = v; })),
    h('div.fld', {}, h('span.lab', {}, 'Lieu'), pickOne([['Près d’un fort', 2], ['Près des îles', 1], ['Pleine mer', 0]], st.isles ? (st.fort ? 2 : 1) : 0, v => { st.isles = v > 0; st.fort = v > 1; })));
  return h('div.wrap', {}, h('div.head', {}, btn('Retour', () => { unpick(); redraw(); }), h('h2', {}, BOUTS[bout].name), btn(watch ? 'Regarder' : 'À l’attaque', go, { className: 'go', 'data-f': true })), h('div.cols', {},
    h('div', {}, h('p.dim', { style: 'margin:0 0 16px;line-height:1.5' }, tale ? 'L’ordinateur choisit les navires, le lieu, l’heure et le temps, puis commande les deux camps. Rien n’est joué d’avance : la même histoire peut finir autrement.' : hunt ? HUNT.desc : BOUTS[bout].desc),
      watch && h('div.fld', {}, h('span.lab', {}, 'À regarder'), h('div.list', {}, ...SHOWS.map(([k, n, d]) => row(watch === k, () => { st.watch = k; }, n, d)))),
      watch === 'grande' && h('div.fld', {}, h('span.lab', {}, 'Flottes'), pickOne([['Toutes les tailles', false], ['Que des géants', true]], st.giants, v => { st.giants = v; })),
      !watch && h('div.fld', {}, h('span.lab', {}, 'Votre bateau'), h('div.list', {}, ...(bout === 'leviathan' ? [LEVIATHAN] : giants ? GIANTS : [LEVIATHAN, ...CORSAIRS]).map(s => row(ship === s.id, () => { if (giants) st.giant = s.id; else if (bout !== 'leviathan') st.ship = s.id; }, s.name, s.desc.replace(/^[^.]*\. /, '') + ' ' + s.real, s.desc.match(/^[^.]*/)![0]))))),
    h('div', {}, !watch && h('div.fld', {}, h('span.lab', {}, 'Difficulté'), pickOne(LEVELS.map((d, i) => [d.name, i]), st.diff, v => { st.diff = v; })), !watch && waiting(ALL.find(s => s.id === ship)!), place, deskPanel(redraw, st, tale ? 'histoire' : st.fight),
      !watch && h('p.dim', { style: 'line-height:1.5' }, 'Visez une partie précise : un boulet dans un mât abat ce mât, un boulet à la flottaison fait entrer l’eau, un boulet dans un canon le détruit. La croix vous dit ce que vous allez toucher. Le vent dans le dos rend plus rapide, et attaquer du côté d’où il vient rend plus précis. Tous ces navires ont existé, sauf Le Léviathan.'), extra)));
}
