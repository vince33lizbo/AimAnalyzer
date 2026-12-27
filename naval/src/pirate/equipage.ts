// Mode pirate : l'équipage à l'écran, au bilan de fin de bataille et avant de partir. Tout se fait seul, le joueur n'a rien à gérer.
import './equipage.css';
import { h } from '../ui/dom';
import { plan } from './royaume';
import { WORKS } from './travaux';
import { type Camp, type Deed, saga, type Muster, RANKS, SAGA, type Unit, drill, perks, rank, stout } from './saga';
import type { PShip } from './sim';
import type { Kid } from './bilan';
const nf = (n: number) => Math.round(n).toLocaleString('fr-FR'), s = (n: number) => (n > 1 ? 's' : '');
/** Cinq crans : l'expérience d'un équipage, lisible d'un coup d'œil. */
export const stripes = (u: Unit) => { const k = rank(u); return h('span.crans', { role: 'img', 'aria-label': `Expérience ${k} sur ${SAGA.top}` }, ...Array.from({ length: SAGA.top }, (_, i) => h('i' + (i < k ? '.on' : '')))); };
/** Le niveau de l'équipage : ce qu'il est, ce qui manque pour le suivant, ce qu'il apporte. */
export function level(u: Unit): HTMLElement[] {
  const k = rank(u), x = drill(u) * SAGA.top, top = k >= SAGA.top, /* le grade change à mi-chemin entre deux */ part = top ? 1 : Math.max(0, Math.min(1, k ? x - k + 0.5 : x * 2)), all = perks(drill(u)), hard = Math.round(stout(u) * SAGA.hull * 100);
  return [h('p.gros', {}, h('b', {}, `Niveau ${k}`), ` sur ${SAGA.top} : ${RANKS[k].toLowerCase()}`), h('i.barre', { role: 'img', 'aria-label': `${Math.round(part * 100)} % du chemin vers le niveau suivant` }, h('i', { style: `width:${Math.round(part * 100)}%` })), h('p', {}, top ? 'Le plus haut niveau. Ramenez-les vivants pour le garder.' : `Prochain niveau : ${RANKS[k + 1].toLowerCase()}.`),
    h('h3', {}, 'Comment il monte'), h('p', {}, 'Chaque marin qui revient vivant d’une sortie progresse. Chaque mort est remplacé par une recrue qui ne sait rien faire, et le niveau baisse. Donc : gagnez, mais ramenez du monde.'),
    h('h3', {}, 'À quoi ça sert'), k || all.some(([, n]) => n) || hard ? h('ul.gains', {}, ...[...all, ['Coque', hard] as [string, number]].map(([l, n]) => h('li', {}, h('b', {}, `+${n} %`), h('span', {}, l)))) : h('p', {}, 'À rien pour l’instant, ce sont des débutants. En montant, ils tirent plus juste, rechargent plus vite et réparent mieux.')];
}
/** Qui a coulé qui, à la dernière sortie. */
export function felled(d: Deed | undefined): HTMLElement[] { const L = d?.fell ?? []; return L.length ? [h('ul.qui', {}, ...L.map(([n, side, by]) => h('li' + (side ? '.eux' : '.nous'), {}, h('b', {}, n), h('span', {}, `${side ? 'Ennemi' : 'Des nôtres'}, mis hors de combat par ${by}`))))] : [h('p', {}, 'Aucun navire perdu, ni chez eux, ni chez nous.')]; }
/** L'or de la dernière sortie, ligne par ligne. */
export function takings(c: Camp): HTMLElement[] { const G = c.last?.gains ?? [], n = G.reduce((a, g) => a + g.n, 0); return G.length ? [h('ul.revenus', {}, ...G.map(q => h('li', {}, h('span', {}, q.why), h('b', {}, `+${nf(q.n)}`))), h('li', {}, h('span', {}, 'Total'), h('b', {}, `+${nf(n)}`)))] : [h('p', {}, 'Rien cette fois. L’or se ramasse en mer : passez sur les caisses, ou restez le long d’un navire capturé, puis ramenez tout au port.')]; }
/** Le trésor du roi : ce qu'il a gagné à la dernière bataille, ce qu'il a bâti, ce qu'il prépare. */
export function crownCard(c: Camp): HTMLElement[] {
  const t = c.last, p = plan(c), all = t?.gains.reduce((a, q) => a + q.n, 0) ?? 0; return [t && h('h3', {}, `Gagné à la dernière bataille : ${nf(all)} pièces`), t && h('ul.revenus', {}, ...t.gains.map(q => h('li', {}, h('span', {}, q.why), h('b', {}, `+${nf(q.n)}`)))),
    t && t.built.length > 0 && h('p', {}, h('b', {}, `Il vient de bâtir : ${t.built.map(id => WORKS.find(w => w.id === id)!.name.toLowerCase()).join(', ')}.`)), p ? h('div.projet', {}, h('span', {}, `Prochain ouvrage : ${p.name.toLowerCase()}, ${nf(c.gold)} pièces sur ${nf(p.cost)}`), h('i', { role: 'presentation' }, h('i', { style: `width:${Math.round(p.k * 100)}%` }))) : h('p', {}, 'Son île est entièrement bâtie.')].filter(Boolean) as HTMLElement[];
}
const tile = (v: string, l: string, em = '') => h('div' + (em ? '.rec' : ''), {}, h('b', {}, v), h('span', {}, l), em && h('em', {}, em));
/** Onglet « Équipage » du bilan : ce qui est arrivé aux marins du joueur. */
export function crewTab(m: Muster, me: PShip): Kid[] {
  const f = m.tale?.fates.get(me); if (!f) return []; const n = me.spec.crew, up = f.after - f.before, old = f.fallen.filter(q => q.b > 0);
  return [h('div.btuiles', {}, tile(nf(n - f.dead), `revenus vivants sur ${nf(n)}`), tile(nf(f.dead), `mort${s(f.dead)}, remplacé${s(f.dead)} par des recrues`), tile(`Niveau ${f.after}`, RANKS[f.after].toLowerCase(), up > 0 ? 'Il monte !' : '')), f.lost && h('p', {}, `${me.name} a coulé. Votre bateau est repêché, avec toutes ses améliorations. Les marins sauvés gardent leur expérience.`), up < 0 && h('p', {}, 'Trop de recrues d’un coup : le niveau baisse.'), old.length > 0 && h('p', {}, `Des anciens sont tombés : ${old.map(q => q.n).join(', ')}. Ils ont leur croix au cimetière.`), h('section.niv', {}, ...level(f.u))];
}
/** Onglet « Butin » du bilan : l'or gagné, puis qui a coulé qui. */
export function lootTab(m: Muster): Kid[] { return [h('section', {}, h('h3', {}, 'Or gagné'), ...takings(saga().camps[0])), h('section', {}, h('h3', {}, 'Qui a coulé qui'), ...felled(m.tale?.deed))]; }
