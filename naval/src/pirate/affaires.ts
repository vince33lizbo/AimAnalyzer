// Aventure, à terre : les fiches Commerce, Prison et Îles. Chaque ligne dit ce qu'on a, ce que ça vaut, et ce que fait le bouton.
import './affaires.css';
import { btn, h } from '../ui/dom';
import { view } from '../ui/view';
import { voyage } from './aventure';
import { boat } from './chantier';
import type { CourseId } from './courses';
import { ESTATES, buy, yields } from './domaine';
import { bail, enlist, heads, payBail, ransom, release, trade } from './geole';
import { GOODS, GOOD_IDS, PORTS, PORT_IDS, affairs, best, count, keepAffairs, known, price, regard, rep, room } from './negoce';
import { saga } from './saga';
const nf = (n: number) => n.toLocaleString('fr-FR');
export interface Hands { /** prendre la mer pour une course */ sail(id: CourseId): void; /** refaire la fiche, l'or a pu changer */ redo(ok: boolean): void }
const li = (a: string, b: string, ...x: (Node | false | null | undefined | '')[]) => h('li', {}, h('div', {}, h('b', {}, a), h('span', {}, b)), ...x);
/** Ce que vaut l'entrepôt dans un port, à peu près. */
const worth = (p: (typeof PORT_IDS)[number]) => GOOD_IDS.reduce((s, g) => { let t = 0; for (let i = 0; i < Math.min(12, affairs().stock[g]); i++) t += price(p, g, i); return s + t; }, 0);

export function tradeCard(H: Hands): Node[] {
  const a = affairs(), at = voyage().at, n = count(a.stock), P = PORT_IDS.filter(p => known(p, at)), cap = room(boat().hull);
  return [h('h2', {}, 'Commerce'), h('p', {}, 'Les navires pris ou coulés laissent des marchandises. Chaque port a ses goûts : portez-les là où on les paie le mieux.'), h('h3', {}, n ? `Votre entrepôt : ${n} caisse${n > 1 ? 's' : ''}` : 'Votre entrepôt est vide'), h('ul.etal', {}, ...GOOD_IDS.map(g => { const b = best(g, at); return h('li', { className: a.stock[g] ? '' : 'vide' }, h('div', {}, h('b', {}, `${a.stock[g]} × ${GOODS[g].name}`), h('span', {}, b ? `Le mieux payé : ${PORTS[b].name}, ${nf(price(b, g))} pièces` : 'Aucun port connu pour l’instant'))); })), a.rush && known(a.rush.port, at) ? h('p.rumeur', {}, h('b', {}, 'Rumeur '), `${PORTS[a.rush.port].name} s’arrache ${{ rhum: 'le rhum', epices: 'les épices', soie: 'la soie', bijoux: 'les bijoux' }[a.rush.good]}.`) : null,
    !view.touch && h('label.emporter', {}, h('input', { type: 'checkbox', checked: a.carry, onchange: (e: Event) => { a.carry = (e.target as HTMLInputElement).checked; keepAffairs(a); } }), h('span', {}, 'Emporter les marchandises à chaque sortie. En mer, arrêtez-vous devant un port pour vendre. Si vous coulez, elles sont au roi.')),
    h('h3', {}, 'Où vendre'), P.length ? h('ul.ports', {}, ...P.map(p => { const r = rep(p), [w, why] = regard(p); return h('li', {}, h('div', {}, h('b', {}, PORTS[p].name), h('span', {}, PORTS[p].who), h('em', { className: r < -0.5 ? 'bas' : r > 0.5 ? 'haut' : '' }, `${w}. ${why}`), n > 0 && h('span', {}, `Vos marchandises y valent environ ${nf(worth(p))} pièces`)), btn('Y aller', () => H.sail(`vente:${p}`), { className: n ? 'go' : '' })); })) : h('p', {}, 'Personne ne vous connaît encore. Vos premières sorties vous ouvriront des ports.'), h('p.peu', {}, `Votre cale porte ${cap} caisses. Un bateau plus grand en porte plus.`)].filter(Boolean) as Node[];
}
export function jailCard(H: Hands): Node[] {
  const a = affairs(), us = saga().camps[0], king = saga().camps[1], nL = heads(a.lost), b = bail();
  return [h('h2', {}, 'Prison'), a.raid !== null && h('p.alerte', {}, h('b', {}, `Le roi arrive dans ${a.raid} sortie${a.raid > 1 ? 's' : ''}. `), 'Allez l’attendre au large, ou il repartira avec ses hommes.'), a.raid !== null && btn('Défendre la prison', () => H.sail('prison'), { className: 'go' }), h('h3', {}, a.jail.length ? `Vos prisonniers : ${heads(a.jail)} hommes` : 'Aucun prisonnier'), !a.jail.length && h('p', {}, 'Capturez un navire du roi au lieu de le couler : ses hommes finiront ici.'),
    h('ul.cellules', {}, ...a.jail.map((c, i) => { const n = ransom(c), poor = king.gold < n; return h('li', {}, h('div', {}, h('b', {}, `${c.men} hommes de ${c.ship}`), h('span', {}, `avec ${c.chief}`)), h('div.deal', {}, btn(poor ? `Rançon : le roi n’a pas ${nf(n)} pièces` : `Rançon : ${nf(n)} pièces`, () => H.redo(!!trade(i)), { className: poor ? '' : 'go', disabled: poor }), btn(`En engager ${Math.max(1, Math.round(c.men * 0.6))}`, () => H.redo(!!enlist(i)), { title: 'Des marins déjà formés, à la place de vos novices' }), btn('Relâcher', () => H.redo(release(i)), { title: 'Port-Doré vous verra d’un meilleur œil' }))); })), a.jail.length > 0 && h('p.peu', {}, 'Rançon : le roi paie. Engager : ils remplacent des novices à bord. Relâcher : Port-Doré vous estime davantage. Si vous les gardez, le roi viendra les chercher.'),
    h('h3', {}, nL ? `Les vôtres, chez le roi : ${nL} hommes` : 'Aucun des vôtres n’est prisonnier'), !nL && h('p', {}, 'Si votre bateau est coulé ou pris, le roi garde une partie de vos hommes.'), nL > 0 && h('ul', {}, ...a.lost.map(c => li(`${c.men} hommes de ${c.ship}`, c.fig?.length ? `dont ${c.fig.map(f => f.n).join(', ')}` : 'enfermés au fort de la Passe'))), nL > 0 && h('div.deal', {}, btn('Aller les délivrer', () => H.sail('evasion'), { className: 'go' }), btn(us.gold < b ? `Payer : il manque ${nf(b - us.gold)}` : `Payer ${nf(b)} pièces`, () => H.redo(payBail()), { disabled: us.gold < b }))].filter(Boolean) as Node[];
}
export function islesCard(H: Hands): Node[] {
  const a = affairs(), at = voyage().at, c = saga().camps[0];
  return [h('h2', {}, 'Vos îles'), h('p.gros', {}, h('b', {}, nf(c.gold)), ' pièces d’or'), h('p', {}, 'Une île achetée vous rapporte à chaque sortie. Le roi en achète aussi, et peut venir prendre les vôtres.'), h('ul.iles', {}, ...ESTATES.map(e => { const o = a.isles[e.id], lack = e.cost - c.gold, shut = at < e.from; const [t, cl] = o.by === 0 ? (o.siege !== null ? [`Attaquée : au roi dans ${o.siege} sortie${o.siege > 1 ? 's' : ''}`, 'bas'] : ['À vous', 'haut']) : o.by === 1 ? ['Au roi. Elle lui rapporte.', 'bas'] : [shut ? 'Pas encore à vendre : avancez dans l’histoire' : 'À vendre', ''];
    return h('li', {}, h('div', {}, h('b', {}, e.name), h('span', {}, e.desc), h('span', {}, `Rapporte ${yields(e)}`), h('em', { className: cl }, t)), o.by === 1 ? btn('La reprendre', () => H.sail(`ile:${e.id}`), { className: 'go' }) : o.by === 0 ? (o.siege !== null ? btn('La défendre', () => H.sail(`ile:${e.id}`), { className: 'go' }) : null) : shut ? null : btn(lack > 0 ? `Il manque ${nf(lack)}` : `${nf(e.cost)} pièces`, () => H.redo(buy(e.id)), { className: lack > 0 ? '' : 'go', disabled: lack > 0 })); }))];
}
/** Quelque chose presse-t-il ? Le bouton du bas s'allume. */
export const urgent = () => { const a = affairs(); return { commerce: count(a.stock) > 0 && voyage().at >= 2, prison: a.raid !== null || a.jail.length > 0 || a.lost.length > 0, iles: Object.values(a.isles).some(o => o.siege !== null) }; };
