// Aventure, à terre : ce qui se dit à la taverne. Le retour de la dernière sortie, la nouvelle qui arrive, puis la carte et le départ.
import './recit.css';
import { btn, h, txt } from '../ui/dom';
import { view } from '../ui/view';
import { band, chapter, keepVoyage, over, restart, voyage } from './aventure';
import { HULLS, affordable, behind, boat, guns, tuned } from './chantier';
import { mapCanvas } from './carte';
import { CHAPTERS } from './chapitres';
import { GENS, type Line } from './gens';
import { LIEUX } from './monde';
import { affairs, keepAffairs, recover } from './negoce';
import { face } from './rivalui';
export class Recit {
  readonly el = h('div.recit', { hidden: true }); private pic = h('div.rp'); private who = h('b'); private what = h('p'); private kick = h('span.nouv'); private next = btn('Suite', () => this.step()); private box = h('div.dit', { role: 'status', 'aria-live': 'polite' }, this.pic, h('div.mots', {}, this.kick, this.who, this.what, h('div.suite', {}, btn('Passer', () => this.skip()), this.next))); private L: { l: Line; k: string }[] = []; private sure = false;
  constructor(private act: { click(): void; /** la caméra va à la taverne, ou reprend de la hauteur */ look(tavern: boolean): void; sail(): void; /** ouvre le chantier */ yard(): void; /** tout a été remis à zéro */ reset(): void }) { this.next.className = 'go'; this.el.addEventListener('click', e => { if (!(e.target as HTMLElement).closest('button') && !this.box.hidden) this.step(); }); }
  get open() { return !this.el.hidden; }
  close() { this.el.hidden = true; }
  /** À l'arrivée sur l'île : le retour, puis la nouvelle du jour si elle n'a pas été entendue. */
  arrive() {
    const v = voyage(), prev = CHAPTERS[v.at - 1], c = chapter(v), q = (L: Line[], k = '') => L.map((l, i) => ({ l, k: i ? '' : k })); this.L = v.last === 'gagné' && prev ? q(prev.won, 'De retour au port') : v.last === 'perdu' ? q(c.lost, 'Repêchés') : v.last === 'rentré' ? q(c.fled, 'De retour au port') : [];
    /* prises, prison, îles, rumeurs : ce que le second a noté pendant la sortie */ recover(); const A = affairs(); this.L.push(...q(A.news.map(t => ['nine', t] as Line), 'Les affaires')); A.news = []; keepAffairs(A);
    if (!over(v) && v.told !== v.at) this.L.push(...q(c.talk, c.news)); v.last = ''; if (!over(v)) v.told = v.at; keepVoyage(v); this.show();
  }
  /** Rouvre la taverne : directement la carte. */ show() { this.el.hidden = false; this.sure = false; this.act.look(true); if (this.L.length) this.step(); else this.order(); }
  private step() { const o = this.L.shift(); this.act.click(); if (!o) { this.order(); return; } const [w, t, m] = o.l; this.el.replaceChildren(this.box); this.box.hidden = false; this.pic.innerHTML = face(GENS[w], m ?? 'fier'); txt(this.kick, o.k); this.kick.hidden = !o.k; txt(this.who, GENS[w].name); txt(this.what, t.replaceAll('La Puce', boat().name)); txt(this.next, this.L.length ? 'Suite' : over() ? 'Fin' : 'La carte'); this.next.focus({ preventScroll: true }); }
  private skip() { this.L = []; this.act.click(); this.order(); }
  /** L'ordre de départ : la carte, ce qu'on attend de nous, et avec quoi. */
  private order() {
    const v = voyage(), c = chapter(v), end = over(v), [, ...mates] = band(), b = boat(), late = behind(b), px = Math.round(Math.min(view.H * 0.74, view.W * (view.W > 700 ? 0.42 : 0.8), 560)), close = () => { this.act.click(); this.close(); this.act.look(false); }; this.box.hidden = true;
    const again = btn(this.sure ? 'Oui, tout effacer et recommencer' : 'Recommencer l’aventure', () => { if (!this.sure) { this.sure = true; this.order(); return; } restart(); this.act.reset(); }, { className: 'peu' });
    const card = h('div.ordre', {}, mapCanvas(px, { at: end ? CHAPTERS.length : v.at, ch: end ? null : c }), h('div.mission', {}, h('span.nouv', {}, end ? 'Fin de l’histoire' : `Chapitre ${v.at + 1} sur ${CHAPTERS.length}`), h('h2', {}, end ? 'La mer est à vous' : c.title), h('p', {}, end ? 'Grandmorgue est vaincu, le Kraken aussi, et votre île tient debout. Vous pouvez reprendre la mer contre lui quand vous voulez, ou tout recommencer depuis la chaloupe.' : c.intro), !end && h('p', {}, h('b', {}, 'Cap sur '), LIEUX[c.place].name), h('p', {}, h('b', {}, 'Votre bateau '), `${b.name}, ${HULLS[b.hull].name.toLowerCase()}, ${guns(tuned(b))} canons`), mates.length > 0 && h('p', {}, h('b', {}, 'Vos amis '), mates.map(m => m[1]).join(', ')), late > 0 && h('p.peu', {}, `${b.name} est petite pour cette sortie. Le chantier peut l’agrandir, ou on fera avec de la ruse.`), v.fails > 0 && !end && h('p.peu', {}, v.fails > 1 ? 'Vos échecs les ont rendus trop sûrs d’eux : ils se méfient moins.' : 'On connaît leurs habitudes, maintenant.'), h('div.suite', {}, btn(end ? 'Défier Grandmorgue' : 'Prendre la mer', () => { this.act.click(); this.act.sail(); }, { className: 'go' }), btn(affordable() ? 'Améliorer le bateau' : 'Chantier', () => { this.close(); this.act.yard(); }, { className: late || affordable() ? 'or' : '' }), btn('Visiter l’île', close)), v.at > 0 && again)); this.el.replaceChildren(card);
  }
}
