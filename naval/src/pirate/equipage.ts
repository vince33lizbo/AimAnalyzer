// Mode pirate : l'équipage à l'écran, au bilan de fin de bataille et avant de partir. Tout se fait seul, le joueur n'a rien à gérer.
import './equipage.css';
import { h } from '../ui/dom';
import { type Fate, type Figure, type Muster, RANKS, ROLES, SAGA, type Unit, drill, rank, saga } from './saga';
import type { PShip } from './sim';
import type { Kid } from './bilan';
const nf = (n: number) => Math.round(n).toLocaleString('fr-FR'), s = (n: number) => (n > 1 ? 's' : ''), fights = (n: number) => (n ? `${n} bataille${s(n)}` : 'première bataille');
/** Cinq crans : l'expérience d'un équipage, lisible d'un coup d'œil. */
export const stripes = (u: Unit) => { const k = rank(u); return h('span.crans', { role: 'img', 'aria-label': `Expérience ${k} sur ${SAGA.top}` }, ...Array.from({ length: SAGA.top }, (_, i) => h('i' + (i < k ? '.on' : '')))); };
const person = (f: Figure, note: string, cls = '') => h('li' + cls, {}, h('b', {}, f.n), h('span', {}, `${ROLES[f.r]}, ${note}`));
const tile = (v: string, l: string, em = '') => h('div' + (em ? '.rec' : ''), {}, h('b', {}, v), h('span', {}, l), em && h('em', {}, em));

/** Ce qu'il est advenu d'un navire commandé par le joueur. */
function story(q: PShip, f: Fate): HTMLElement {
  const n = q.spec.crew, u = f.u, up = f.after > f.before, out = f.fallen; return h('section.bequip', {}, h('h3', {}, q.name),
    h('div.btuiles', {}, tile(nf(n - f.dead), `survivants sur ${nf(n)}`), tile(nf(f.dead), `mort${s(f.dead)} au combat, autant de recrues`), tile(RANKS[f.after], 'grade de l’équipage', up ? 'Promotion !' : ''), tile(nf(u.b), f.lost ? 'navire neuf, il repart de zéro' : `bataille${s(u.b)} de suite à flot`)),
    f.lost && h('p', {}, `Le navire est perdu. Les ${nf(n - f.dead)} rescapés embarquent sur un neuf, avec toute leur expérience.`), f.after < f.before && h('p', {}, 'Trop de recrues d’un coup : l’équipage doit se refaire la main.'),
    out.length > 0 && h('div', {}, h('h4', {}, 'Tombés au combat'), h('ul.bprises', {}, ...out.map(x => person(x, fights(x.b), '.mort')))),
    h('h4', {}, 'À bord pour la prochaine'), h('ul.bprises', {}, ...u.fig.map(x => person(x, f.fresh.includes(x) ? 'vient d’embarquer' : `${fights(x.b)} de survie`))));
}
/** Onglet « Équipage » du bilan. */
export function crewTab(m: Muster, me: PShip, held: Iterable<PShip>): Kid[] {
  const t = m.tale; if (!t) return []; const mine = [me, ...[...held].filter(q => q !== me)].filter(q => t.fates.has(q)).slice(0, 3), row = (l: string, a: number, b: number) => h('tr', {}, h('td', {}, l), h('td', {}, nf(a)), h('td', {}, nf(b)));
  const best = [...t.fates].sort(([, a], [, b]) => drill(b.u) - drill(a.u) || b.u.sunk - a.u.sunk).slice(0, 6);
  return [...mine.map(q => story(q, t.fates.get(q)!)),
    h('section', {}, h('h3', {}, 'Les deux flottes'), h('table.bpalm.bcamps', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Pirates'), h('th', {}, 'Marine du roi')), row('Marins rentrés', t.live[0], t.live[1]), row('Marins morts', t.dead[0], t.dead[1]), row('Équipages promus', t.up[0], t.up[1]), row('Navires perdus', t.deed.lost[0], t.deed.lost[1]))),
    h('section', {}, h('h3', {}, 'Équipages les plus aguerris'), h('ul.bprises', {}, ...best.map(([q, f]) => h('li', {}, h('b', {}, q.name, stripes(f.u)), h('span', {}, `${m.camp(q) ? 'Marine du roi' : 'Pirates'}, ${RANKS[f.after].toLowerCase()}${f.u.sunk ? `, ${f.u.sunk} navire${s(f.u.sunk)} vaincu${s(f.u.sunk)}` : ''}`)))))];
}
/** Équipage qui attend à bord du navire `name`, avant de partir. */
export function waiting(id: string, name: string): HTMLElement {
  const u = saga().camps[0].u[name]; if (!u || u.id !== id) return h('div.fld.attend', {}, h('span.lab', {}, 'Votre équipage'), h('p.dim', {}, 'Des novices. Les survivants s’aguerrissent à chaque bataille : ils rechargent plus vite, visent mieux et réparent mieux. L’équipage du roi aussi.'));
  const old = [...u.fig].sort((a, b) => b.b - a.b).slice(0, 4); return h('div.fld.attend', {}, h('span.lab', {}, 'Votre équipage'), h('p', {}, h('b', {}, RANKS[rank(u)]), stripes(u), h('span.dim', {}, u.b ? ` ${u.b} bataille${s(u.b)} de suite à flot` : ' Navire neuf')), h('ul', {}, ...old.map(f => person(f, fights(f.b)))));
}
