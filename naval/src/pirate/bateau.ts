// Aventure, chantier du port : le bateau du joueur, ce qu'il vaut, et ce que l'or peut y changer. Affichage seulement ; les règles sont dans chantier.ts.
import './bateau.css';
import { btn, h } from '../ui/dom';
import { PARTS, PART_IDS, type PartId, TOP, boat, christen, enlarge, growth, guns, HULLS, hullSpec, improve, most, price, tuned } from './chantier';
import { saga } from './saga';
import type { PSpec } from './specs';
const nf = (n: number) => Math.round(n).toLocaleString('fr-FR');
/** Force d'un bateau en trois mesures de 0 à 1, comparées au plus grand qu'on puisse avoir, tout amélioré. */
function marks(s: PSpec, hull: number, coque: number): [string, number][] { const big = hullSpec(HULLS.length - 1), fire = (q: PSpec) => q.guns.reduce((a, b) => a + b.n * b.cal, 0) / q.reload, bulk = (q: PSpec) => q.L * q.B; return [['Canons', Math.sqrt(fire(s) / (fire(big) * 1.35))], ['Solidité', Math.sqrt((bulk(s) * (1 + 0.08 * coque)) / (bulk(big) * 1.4))], ['Vitesse', s.v / 15]].map(([l, k]) => [l as string, Math.min(1, k as number)]); }
const pips = (n: number, max: number) => h('span.niveau', { role: 'img', 'aria-label': `niveau ${n} sur ${TOP}` }, ...Array.from({ length: TOP }, (_, i) => h('i' + (i < n ? '.on' : i >= max ? '.non' : ''))));
export interface Yard { /** après un achat ou un nouveau nom : l'écran est à refaire. `big` : la coque a changé, `sails` : la toile aussi */ done(what: { big?: boolean; sails?: boolean }): void }
/** La fiche du chantier. `naming` : le nom est en train d'être changé. */
export function yard(act: Yard, naming: { on: boolean }): Node[] {
  const b = boat(), s = tuned(b), or = saga().camps[0].gold, g = growth(b), top = most(b.hull), field = h('input', { type: 'text', value: b.name, maxlength: '24', 'aria-label': 'Nom du bateau' }) as HTMLInputElement, name = () => { christen(field.value); naming.on = false; act.done({}); }; field.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') name(); });
  const buy = (cost: number, ok: boolean, f: () => void, label: string) => btn(or < cost ? `Il manque ${nf(cost - or)}` : `${nf(cost)} pièces`, f, { className: ok && or >= cost ? 'go' : '', disabled: !ok || or < cost, 'aria-label': `${label}, ${nf(cost)} pièces d’or` });
  const part = (id: PartId) => { const p = PARTS[id], n = b.up[id], c = price(id, b), full = n >= top; return h('li', {}, h('div', {}, h('b', {}, p.name, pips(n, top)), !n && h('span', {}, p.what), n > 0 && h('span.eu', {}, `Maintenant : ${p.say(n)}`), !full && h('span.apres', {}, `${n ? 'Ensuite' : 'Niveau 1'} : ${p.say(n + 1)}`)), c === null ? h('em', {}, 'Au maximum') : full ? h('em', {}, 'Coque trop petite') : buy(c, true, () => { if (improve(id)) act.done({ sails: id === 'voiles' }); }, `${p.name}, niveau ${n + 1}`)); };
  const next = g && hullSpec(b.hull + 1); return [
    naming.on ? h('div.bapteme', {}, field, btn('Baptiser', name, { className: 'go' })) : h('div.nomb', {}, h('h2', {}, b.name), btn('Renommer', () => { naming.on = true; act.done({}); })),
    h('p', {}, `Votre seul et unique bateau. ${HULLS[b.hull].name}, ${guns(s)} canons, ${nf(s.crew)} marins. ${b.hull || PART_IDS.some(i => b.up[i]) ? 'Coulé, il est repêché et réparé avec toutes ses améliorations.' : 'Il prend l’eau, ses voiles sont rapiécées, mais il flotte.'}`),
    h('p.gros', {}, h('b', {}, nf(or)), ' pièces d’or'),
    g ? h('div.agrandir', {}, h('h3', {}, `Agrandir : ${g.name.toLowerCase()}`), h('p', {}, `${guns(next!)} canons au lieu de ${guns(s)}. Le nom, l’équipage et les améliorations restent.`), g.open ? h('p.dit2', {}, `« ${g.why} »`) : h('p.peu', {}, 'Il faut d’abord avancer dans l’histoire pour trouver le bois et les canons.'), g.open && buy(g.cost, true, () => { if (enlarge()) act.done({ big: true }); }, `Agrandir en ${g.name.toLowerCase()}`)) : h('p', {}, 'Il n’y a pas de plus grande coque. Barnabé pleure de fierté.'),
    h('h3', {}, 'Ce qu’il vaut'),
    h('div.jauges', {}, ...marks(s, b.hull, b.up.coque).map(([l, k]) => h('div', {}, h('span', {}, l), h('i', { role: 'img', 'aria-label': `${l} : ${Math.round(k * 100)} sur 100` }, h('i', { style: `width:${Math.round(k * 100)}%` }))))),
    h('h3', {}, 'Améliorer'), top < TOP ? h('p.peu', {}, `Cette coque accepte ${top} niveaux. Une plus grande en accepte plus.`) : h('span', { hidden: true }), h('ul.pieces', {}, ...PART_IDS.map(part))];
}
