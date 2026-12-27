// Mode pirate : l'équipage à l'écran, au bilan de fin de bataille et avant de partir. Tout se fait seul, le joueur n'a rien à gérer.
import './equipage.css';
import { h } from '../ui/dom';
import { plan } from './royaume';
import { WORKS } from './travaux';
import { type Camp, saga, boarding, type Fate, type Figure, type Muster, RANKS, ROLES, SAGA, type Unit, drill, perks, rank, stout } from './saga';
import type { PShip } from './sim';
import type { PSpec } from './specs';
import type { Kid } from './bilan';
const nf = (n: number) => Math.round(n).toLocaleString('fr-FR'), s = (n: number) => (n > 1 ? 's' : ''), fights = (n: number) => (n ? `${n} bataille${s(n)}` : 'première bataille');
/** Cinq crans : l'expérience d'un équipage, lisible d'un coup d'œil. */
export const stripes = (u: Unit) => { const k = rank(u); return h('span.crans', { role: 'img', 'aria-label': `Expérience ${k} sur ${SAGA.top}` }, ...Array.from({ length: SAGA.top }, (_, i) => h('i' + (i < k ? '.on' : '')))); };
/** Ce que l'expérience de cet équipage lui fait gagner. */
export const gains = (u: Unit) => h('ul.gains', {}, ...[...perks(drill(u)), ['Coque', Math.round(stout(u) * SAGA.hull * 100)] as [string, number]].map(([l, n]) => h('li', {}, h('b', {}, `+${n} %`), h('span', {}, l))));
/** Ce que vaut chaque grade ; `k` : celui de l'équipage. */
const ladder = (k: number) => h('section', {}, h('h3', {}, 'Ce que vaut chaque grade'), h('table.bpalm.grades', {}, h('tr', {}, h('th', {}, 'Grade'), ...perks(0).map(([l]) => h('th', {}, l))), ...RANKS.map((r, i) => h('tr' + (i === k ? '.icigrade' : ''), {}, h('td', {}, r), ...perks(i / SAGA.top).map(([, n]) => h('td', {}, n ? `+${n} %` : '0'))))), h('p', {}, `Un grade par bataille survécue, jusqu’à ${SAGA.top}. Les recrues font baisser la moyenne. Une coque restée à flot ${SAGA.top} batailles de suite résiste ${Math.round(SAGA.hull * 100)} % mieux.`));
const person = (f: Figure, note: string, cls = '') => h('li' + cls, {}, h('b', {}, f.n), h('span', {}, `${ROLES[f.r]}, ${note}`));
const tile = (v: string, l: string, em = '') => h('div' + (em ? '.rec' : ''), {}, h('b', {}, v), h('span', {}, l), em && h('em', {}, em));

/** Ce qu'il est advenu d'un navire commandé par le joueur. */
function story(q: PShip, f: Fate): HTMLElement {
  const n = q.spec.crew, u = f.u, up = f.after > f.before, out = f.fallen; return h('section.bequip', {}, h('h3', {}, q.name),
    h('div.btuiles', {}, tile(nf(n - f.dead), `survivants sur ${nf(n)}`), tile(nf(f.dead), `mort${s(f.dead)} au combat, autant de recrues`), tile(RANKS[f.after], 'grade de l’équipage', up ? 'Promotion !' : ''), tile(nf(u.b), f.lost ? 'navire neuf, il repart de zéro' : `bataille${s(u.b)} de suite à flot`)), h('div', {}, h('h4', {}, 'Ce que son expérience apporte'), gains(u)),
    f.lost && h('p', {}, `Le navire est perdu. Les ${nf(n - f.dead)} rescapés embarquent sur un neuf, avec toute leur expérience.`), f.after < f.before && h('p', {}, 'Trop de recrues d’un coup : l’équipage doit se refaire la main.'),
    out.length > 0 && h('div', {}, h('h4', {}, 'Tombés au combat'), h('ul.bprises', {}, ...out.map(x => person(x, fights(x.b), '.mort')))),
    h('h4', {}, 'À bord pour la prochaine'), h('ul.bprises', {}, ...u.fig.map(x => person(x, f.fresh.includes(x) ? 'vient d’embarquer' : `${fights(x.b)} de survie`))));
}
/** Le trésor du roi : ce qu'il a gagné à la dernière bataille, ce qu'il a bâti, ce qu'il prépare. */
export function crownCard(c: Camp): HTMLElement[] {
  const t = c.last, p = plan(c), all = t?.gains.reduce((a, q) => a + q.n, 0) ?? 0; return [t && h('h3', {}, `Gagné à la dernière bataille : ${nf(all)} pièces`), t && h('ul.revenus', {}, ...t.gains.map(q => h('li', {}, h('span', {}, q.why), h('b', {}, `+${nf(q.n)}`)))),
    t && t.built.length > 0 && h('p', {}, h('b', {}, `Il vient de bâtir : ${t.built.map(id => WORKS.find(w => w.id === id)!.name.toLowerCase()).join(', ')}.`)), p ? h('div.projet', {}, h('span', {}, `Prochain ouvrage : ${p.name.toLowerCase()}, ${nf(c.gold)} pièces sur ${nf(p.cost)}`), h('i', { role: 'presentation' }, h('i', { style: `width:${Math.round(p.k * 100)}%` }))) : h('p', {}, 'Son île est entièrement bâtie.')].filter(Boolean) as HTMLElement[];
}
/** Onglet « Équipage » du bilan. */
export function crewTab(m: Muster, me: PShip, held: Iterable<PShip>): Kid[] {
  const t = m.tale; if (!t) return []; const mine = [me, ...[...held].filter(q => q !== me)].filter(q => t.fates.has(q)).slice(0, 3), row = (l: string, a: number, b: number) => h('tr', {}, h('td', {}, l), h('td', {}, nf(a)), h('td', {}, nf(b)));
  const best = [...t.fates].sort(([, a], [, b]) => drill(b.u) - drill(a.u) || b.u.sunk - a.u.sunk).slice(0, 6);
  return [...mine.map(q => story(q, t.fates.get(q)!)),
    ladder(t.fates.has(me) ? t.fates.get(me)!.after : 0),
    h('section', {}, h('h3', {}, 'Les deux flottes'), h('table.bpalm.bcamps', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Pirates'), h('th', {}, 'Marine du roi')), row('Marins rentrés', t.live[0], t.live[1]), row('Marins morts', t.dead[0], t.dead[1]), t.saved && row('Marins repêchés', Math.round(t.saved[0]), Math.round(t.saved[1])), row('Équipages promus', t.up[0], t.up[1]), row('Navires perdus', t.deed.lost[0], t.deed.lost[1]))),
    !!saga().camps[1].last && h('section.tresor', {}, h('h3', {}, 'Le trésor du roi'), ...crownCard(saga().camps[1])),
    h('section', {}, h('h3', {}, 'Équipages les plus aguerris'), h('ul.bprises', {}, ...best.map(([q, f]) => h('li', {}, h('b', {}, q.name, stripes(f.u)), h('span', {}, `${m.camp(q) ? 'Marine du roi' : 'Pirates'}, ${RANKS[f.after].toLowerCase()}${f.u.sunk ? `, ${f.u.sunk} navire${s(f.u.sunk)} vaincu${s(f.u.sunk)}` : ''}`)))))];
}
/** Équipage qui attend à bord du navire `name`, avant de partir. */
export function waiting(sp: PSpec): HTMLElement {
  const { u, ashore } = boarding(sp.id, sp.name, sp.crew), new_ = !u.men.slice(1).some(n => n > 0); if (new_) return h('div.fld.attend', {}, h('span.lab', {}, 'Votre équipage'), h('p.dim', {}, 'Des novices. Les survivants s’aguerrissent à chaque bataille : ils rechargent plus vite, visent mieux et réparent mieux. Ils vous suivent quand vous changez de bateau. L’équipage du roi progresse aussi.'));
  const old = u.fig.filter(f => f.b > 0).sort((a, b) => b.b - a.b).slice(0, 4); return h('div.fld.attend', {}, h('span.lab', {}, 'Votre équipage'), h('p', {}, h('b', {}, RANKS[rank(u)]), stripes(u), h('span.dim', {}, u.b ? ` Navire à flot depuis ${u.b} bataille${s(u.b)}` : ' Navire neuf')), gains(u), h('p.dim', {}, `Vos marins vous suivent : ${nf(u.men[0])} recrue${s(u.men[0])} sur ${nf(sp.crew)}${ashore ? `, ${nf(ashore)} ancien${s(ashore)} à terre faute de place` : ''}.`), h('ul', {}, ...old.map(f => person(f, fights(f.b)))));
}
