// Aventure, en mer : à quai dans un port, l'écran du marché. On vend, on achète, on marchande ; l'or reste à bord jusqu'à la maison.
import './affaires.css';
import { btn, h } from '../ui/dom';
import { voyage } from './aventure';
import { boat } from './chantier';
import type { Pirate } from './game';
import { GOODS, GOOD_IDS, NEGOCE, PORTS, type PortId, affairs, best, caisses, cost, count, empty, haggle, keepAffairs, load, offer, price, recover, regard, rep, room, sell, type Stock, sway } from './negoce';
import { keepSaga, saga } from './saga';
import { Sortie } from './sortie';
const nf = (n: number) => n.toLocaleString('fr-FR');
export class Comptoir {
  /** marchandises à bord */ hold: Stock = empty(); private at: PortId | null = null; private k = 1; private tried = false; private said = ''; private done = new Set<PortId>();
  constructor(private g: Pirate) {}
  get open() { return this.at !== null; }
  /** Au départ d'une course vers `p`, on charge l'entrepôt ; sinon la cale est vide. */
  ship(p: PortId | null) { this.at = null; this.done.clear(); recover(); this.hold = p ? load(p, boat().hull) : empty(); affairs().aboard = this.hold; }
  /** Ouvre le marché de `p` au premier appel ; vrai quand les affaires sont finies. */
  visit(p: PortId): boolean { if (this.done.has(p)) return true; if (this.at !== p) { this.at = p; this.k = 1; this.tried = false; this.said = ''; this.g.halt(true); this.draw(); } return false; }
  close() { if (!this.at) return; this.done.add(this.at); this.at = null; keepAffairs(); this.g.hud.stall(null); this.g.halt(false); }
  private get loot() { const q = this.g.quest; return q instanceof Sortie ? q.loot : null; }
  /** On paie d'abord avec l'or des ventes, puis avec le trésor. */
  private pay(n: number) { const L = this.loot, c = saga().camps[0], a = Math.min(n, L?.haul ?? 0); if ((L?.haul ?? 0) + c.gold < n) return false; if (L) L.haul -= a; if (n > a) { c.gold -= n - a; keepSaga(); } return true; }
  private draw() {
    const p = this.at!, P = PORTS[p], a = affairs(), [word, why] = regard(p), L = this.loot, snd = (s: 'ok' | 'clic') => this.g.g.audio.ui(s), all = (L?.haul ?? 0) + saga().camps[0].gold, act = (f: () => void) => () => { f(); this.draw(); }, r = rep(p);
    const row = GOOD_IDS.map(g => { const n = this.hold[g], hot = a.rush?.port === p && a.rush.good === g, one = Math.round(price(p, g) * this.k), top = best(g, voyage().at); const take = (q: number) => act(() => { const got = sell(p, g, q, this.hold, this.k); if (L) L.haul += got; this.said = `${caisses(q, g)} : ${nf(got)} pièces de plus à bord.`; snd('ok'); }); return h('li', { className: n ? '' : 'vide' }, h('div', {}, h('b', {}, GOODS[g].name), h('span', {}, n ? `${n} à bord, ${nf(one)} pièces la caisse` : `rien à vendre, ${nf(one)} la caisse`), hot ? h('em.haut', {}, 'S’arrache en ce moment') : top && top !== p && n > 0 ? h('em', {}, `Mieux payé à ${PORTS[top].name.replace(/^L’/, 'l’').replace(/^La /, 'la ')}`) : top === p && n > 0 ? h('em.haut', {}, 'Le meilleur prix que vous connaissez') : null), n > 0 && h('div.deal', {}, n > 1 && btn('Une', take(1)), btn(n > 1 ? `Tout : ${nf(offer(p, g, n, this.k))}` : `Vendre : ${nf(one)}`, take(n), { className: 'go' }))); });
    const spec = P.sells, c = cost(p), free = room(boat().hull) - count(this.hold), gift = P.watch && r < 0;
    this.g.hud.stall([h('h2', {}, P.name), h('p.accueil', { 'data-r': r < -0.5 ? 'mal' : r > 0.5 ? 'bien' : '' }, h('b', {}, word), ` ${why}`), h('p.caisse', {}, 'Or à bord ', h('b', {}, nf(L?.haul ?? 0)), h('span', {}, 'perdu si vous coulez avant le port')), h('ul.etal', {}, ...row), this.said && h('p.dit', { role: 'status' }, this.said),
      h('div.plus', {}, count(this.hold) > 0 && btn(this.tried ? 'Déjà marchandé' : `Marchander : ${Math.round((NEGOCE.luck + NEGOCE.nerve * r) * 100)} % de chances`, act(() => { this.tried = true; this.k = haggle(p, Math.random()); this.said = this.k > 1 ? `Il cède. Tous les prix montent de ${Math.round(NEGOCE.haggle * 100)} %.` : `Il se vexe. Tous les prix baissent de ${Math.round(NEGOCE.sulk * 100)} %.`; snd(this.k > 1 ? 'ok' : 'clic'); }), { disabled: this.tried }),
        btn(free < 1 ? 'Cale pleine' : `Acheter ${caisses(1, spec)} : ${nf(c)}`, act(() => { if (free > 0 && this.pay(c)) { this.hold[spec]++; this.said = `Une caisse ${GOODS[spec].de} à bord. À revendre ailleurs, plus cher.`; snd('ok'); } }), { disabled: free < 1 || all < c }),
        gift && btn(`Cadeau au gouverneur : ${NEGOCE.gift}`, act(() => { if (this.pay(NEGOCE.gift)) { sway(p, 1); this.said = `On vous regarde autrement : « ${regard(p)[0].toLowerCase()} ».`; snd('ok'); } }), { disabled: all < NEGOCE.gift })), btn('Larguer les amarres', () => { snd('clic'); this.close(); }, { className: 'go partir' })], 'marche');
  }
}
