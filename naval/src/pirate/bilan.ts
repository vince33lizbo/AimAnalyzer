// Mode pirate, bilan : toutes les statistiques d'une bataille, en onglets. Sert en fin de combat, en pause et vu du ciel.
import './bilan.css';
import { btn, h, txt } from '../ui/dom';
import { SMALL } from './fleet';
import { BESTS, type Career, type Out, type Rec, type Tally, career, verdict } from './stats';

export type Kid = Node | string | null | false;
const nf = (n: number, d = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 }), s = (n: number) => (n > 1 ? 's' : '');
const pc = (k: number) => nf(k * 100, k < 0.1 && k > 0 ? 1 : 0) + ' %', clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const span = (t: number) => (t >= 3600 ? `${Math.floor(t / 3600)} h ${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}` : t >= 60 ? `${Math.floor(t / 60)} min` : `${Math.floor(t)} s`), km = (m: number) => (m < 1000 ? `${nf(m)} m` : `${nf(m / 1000, 1)} km`), mass = (lb: number) => { const k = lb * 0.4895; return k < 1000 ? `${nf(k)} kg` : `${nf(k / 1000, 1)} t`; };
const tile = (v: string, l: string, hot = false) => h('div' + (hot ? '.rec' : ''), {}, h('b', {}, v), h('span', {}, l), hot && h('em', {}, 'Record !'));
const rows = (title: string, L: [string, string][]) => h('section', {}, h('h3', {}, title), h('dl', {}, ...L.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])));
const big = (o: Out) => o.guns * 100 + o.tier;
/** Prises, les plus grosses d'abord ; les petits bateaux de même sort sont regroupés. */
function preys(L: Out[]) {
  const small = (o: Out) => SMALL.some(p => p.id === o.id), few = L.filter(small), M = new Map<string, number>(); for (const o of few) M.set(o.how, (M.get(o.how) ?? 0) + 1);
  return h('ul.bprises', {}, ...L.filter(o => !small(o)).sort((a, b) => big(b) - big(a)).map(o => h('li', {}, h('b', {}, o.name), h('span', {}, `${o.guns} canons, ${o.how} à ${clock(o.t)}`))), ...[...M].map(([how, n]) => h('li', {}, h('b', {}, `${n} petit${s(n)} bateau${n > 1 ? 'x' : ''}`), h('span', {}, /pièces/.test(how) ? how : how + s(n)))));
}

function mine(T: Tally, won: Set<string>): Kid[] {
  const m = T.mine, top = [...m.sunk].sort((a, b) => big(b) - big(a))[0]; return [
    h('div.btuiles', {}, tile(nf(m.sunk.length), `navire${s(m.sunk.length)} ennemi${s(m.sunk.length)} hors de combat`, won.has('sunk')), tile(pc(m.acc), 'de coups au but', won.has('acc')), tile(nf(m.men), `marin${s(m.men)} fauché${s(m.men)}`, won.has('men')), tile(m.far ? `${nf(m.far)} m` : '–', 'plus long coup au but', won.has('far')), tile(nf(m.best), 'coups au but en une bordée', won.has('salvo'))),
    m.sunk.length > 0 && h('section', {}, h('h3', {}, 'Vos prises'), preys(m.sunk)),
    beast(T), spouts(T), h('div.bcols', {}, rows('Vos canons', [['Bordées', nf(m.salvos)], ['Coups tirés', nf(m.shots)], ['Coups au but', nf(m.hits)], ...([['boulet', 'dont boulets'], ['ramé', 'dont chaînes'], ['mitraille', 'dont mitraille'], ['bombe', 'dont bombes']] as const).filter(([k]) => m.ammo[k] && m.ammo[k] < m.shots).map(([k, l]) => [l, nf(m.ammo[k])] as [string, string]), ['Fer envoyé', mass(m.iron)]]),
      rows('Dégâts infligés', [['Trous percés', nf(m.holes)], ['Mâts brisés', nf(m.masts)], ['Canons détruits', nf(m.guns)], ['Coups critiques', nf(m.crits)], ['Éperonnages', nf(m.rams)], ['Harpons accrochés', nf(m.hooks)], ...(m.fires ? [['Brûlots lancés', nf(m.fires)], ['Navires incendiés', nf(m.burnt)]] as [string, string][] : []), ['Coulés avec votre aide', nf(m.assists)], ...(m.legends ? [['Coups de légende', nf(m.legends)]] as [string, string][] : []), ...(m.forts ? [['Fort du roi', 'écrasé par vous']] as [string, string][] : []), ...(top ? [['Plus grosse prise', top.name] as [string, string]] : [])]),
      rows('Dégâts reçus', [['Coups encaissés', nf(m.got.hits + m.got.friend)], ['Trous', nf(m.got.holes)], ['Mâts brisés', nf(m.got.masts)], ['Canons perdus', nf(m.got.guns)], ['Marins touchés', nf(m.got.men)], ['Navires perdus sous vos pieds', nf(m.lost.length)]]),
      rows('Votre navigation', [['À la barre', span(T.helm)], ['Route parcourue', km(T.dist)], ['Vitesse maximale', `${nf(T.top * 1.944, 1)} nœuds`], ['Navires commandés', nf(T.held.size)]])),
  ];
}
/** Trombes marines de la tempête. */
function spouts(T: Tally): Kid { const o = T.spout, n = o.ships.size; if (!n) return false; return h('section', {}, h('h3', {}, 'Dans les trombes'), h('p', {}, o.me ? `Une trombe vous a pris ${o.me > 1 ? `${nf(o.me)} fois` : 'et recraché'}. Peu de capitaines peuvent en dire autant.` : 'Vous les avez toutes évitées.'), h('div.btuiles', {}, tile(nf(o.seen), `trombe${s(o.seen)} dans la bataille`), tile(nf(n), `navire${s(n)} pris dedans`), tile(nf(o.masts), `mât${s(o.masts)} arraché${s(o.masts)}`))); }
/** Face au Kraken : ce que le joueur lui a fait, et ce qu'il a emporté. */
function beast(T: Tally): Kid {
  if (!T.beast.met) return false; const b = T.mine.beast, D = T.beast.dead, own = T.outs.filter(o => o.by === 'le Kraken'), eaten = own.filter(o => o.how === 'emporté'); const say = b.slain ? 'Vous avez tué le Kraken. On en parlera dans toutes les tavernes.' : D ? `Le Kraken est mort à ${clock(D.t)}${D.by ? `, achevé par ${D.by}` : ''}.` : b.cut || b.hits ? 'Le Kraken court toujours, mais il se souviendra de vous.' : 'Le Kraken court toujours. Vous l’avez laissé tranquille.';
  return h('section', {}, h('h3', {}, 'Contre le Kraken'), h('p', {}, say), h('div.btuiles', {}, tile(nf(b.cut), `tentacule${s(b.cut)} tranché${s(b.cut)}`), tile(pc(Math.min(1, b.harm)), 'de sa vie enlevée par vous'), tile(nf(b.freed), `allié${s(b.freed)} libéré${s(b.freed)}`), tile(b.seized ? `${nf(b.fled)} sur ${nf(b.seized)}` : '–', 'fois où vous lui avez échappé'), tile(nf(eaten.length), `navire${s(eaten.length)} emporté${s(eaten.length)} au fond`)), own.length > 0 && h('p.dim', {}, `Ses victimes : ${own.map(o => `${o.name} (${['pirate', 'roi', 'Harponneur'][o.side]})`).join(', ')}.${b.foes ? ` Vous avez aussi libéré ${nf(b.foes)} ennemi${s(b.foes)}. Beau geste.` : ''}`));
}
function shame(T: Tally, won: Set<string>): Kid[] {
  const m = T.mine, o = m.oops, v = verdict(m), all = m.hits + o.hits; return [
    h('div.bverdict', {}, h('b', {}, v.rank), h('p', {}, v.say)),
    h('div.btuiles', {}, tile(nf(o.sunk.length), `allié${s(o.sunk.length)} coulé${s(o.sunk.length)}`, won.has('allies')), tile(nf(o.hits), `coup${s(o.hits)} de canon sur un allié`), tile(nf(o.men), `collègue${s(o.men)} fauché${s(o.men)}`), tile(pc(all ? o.hits / all : 0), 'de vos coups au but étaient pour un ami')),
    o.sunk.length > 0 && h('section', {}, h('h3', {}, 'À la mémoire de'), preys(o.sunk)),
    h('div.bcols', {}, rows('Chez les collègues', [['Trous percés', nf(o.holes)], ['Mâts brisés', nf(o.masts)], ['Canons détruits', nf(o.guns)], ['Alliés éperonnés', nf(o.rams)], ['Alliés incendiés par vos brûlots', nf(o.burnt)], ['Perdus un peu à cause de vous', nf(o.assists)]]), rows('Autres écarts', [['Coups sur un navire déjà rendu', nf(m.dis)], ['Tirs alliés reçus en retour', nf(m.got.friend)]])),
  ];
}
/** Deux valeurs face à face, avec une barre partagée. */
function versus(T: Tally, A: Rec, B: Rec, start: number[]) {
  const line = (l: string, a: number, b: number, f: (n: number) => string = nf) => { const k = a + b ? a / (a + b) : 0.5; return h('div', {}, h('b', {}, f(a)), h('span', {}, l), h('b', {}, f(b)), h('i', {}, h('u', { style: `flex:${k}` }), h('u', { style: `flex:${1 - k}` }))); };
  return h('div.bface', {}, h('div.t', {}, h('b', {}, 'Pirates'), h('span'), h('b', {}, 'Marine du roi')), line('Navires au départ', start[0], start[1]), line('Navires perdus', A.lost.length, B.lost.length), line('Coups tirés', A.shots, B.shots), line('Précision', A.acc, B.acc, pc), line('Marins touchés', A.got.men, B.got.men), line('Mâts brisés', A.got.masts, B.got.masts), line('Canons perdus', A.got.guns, B.got.guns), line('Trous dans la coque', A.got.holes, B.got.holes), line('Fer envoyé', A.iron, B.iron, mass), line('Coups sur son propre camp', A.oops.hits, B.oops.hits), line('Navires coulés par leur camp', A.oops.sunk.length, B.oops.sunk.length), ...(T.beast.met ? [line('Pris par le Kraken', ...(([0, 1] as const).map(k => T.outs.filter(o => o.by === 'le Kraken' && o.side === k).length) as [number, number])), line('Tentacules tranchés', A.beast.cut, B.beast.cut)] : []));
}
const NS = 'http://www.w3.org/2000/svg', W = 600, H = 150, L0 = 26, R0 = 12, T0 = 8, B0 = 20;
function svg(t: string, a: Record<string, string | number>, ...k: (Node | string)[]) { const e = document.createElementNS(NS, t); for (const x in a) e.setAttribute(x, String(a[x])); e.append(...k); return e; }
/** Navires encore au combat, minute par minute. Le doigt ou la souris lit la valeur d'un instant. */
function curve(T: Tally) {
  const C = T.curve; if (C.length < 3) return null; const end = C[C.length - 1].t || 1, top = Math.max(1, ...C.map(p => Math.max(...p.n))), x = (t: number) => L0 + (t / end) * (W - L0 - R0), y = (n: number) => T0 + (1 - n / top) * (H - T0 - B0), tri = C.some(p => p.n[2] > 0), path = (k: 0 | 1 | 2) => C.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.n[k]).toFixed(1)}`).join('');
  const every = [15, 30, 60, 120, 300, 600].find(q => end / q <= 7) ?? 1200, ticks: number[] = []; for (let t = 0; t <= end; t += every) ticks.push(t);
  const cur = svg('line', { class: 'cur', y1: T0, y2: H - B0, visibility: 'hidden' }), dots = (tri ? [0, 1, 2] : [0, 1]).map(k => svg('circle', { class: 'c' + k, r: 4.5, visibility: 'hidden' })), names = [h('b', {}), h('b', {}), h('b', {})], when = h('span', {});
  const read = (i: number, on: boolean) => { const p = C[i]; cur.setAttribute('x1', String(x(p.t))); cur.setAttribute('x2', String(x(p.t))); dots.forEach((d, k) => { d.setAttribute('cx', String(x(p.t))); d.setAttribute('cy', String(y(p.n[k]))); }); for (const e of [cur, ...dots]) e.setAttribute('visibility', on ? 'visible' : 'hidden'); txt(names[0], `Pirates ${p.n[0]}`); txt(names[1], `Marine du roi ${p.n[1]}`); txt(names[2], `Harponneurs ${p.n[2]}`); txt(when, `à ${clock(p.t)}`); };
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Navires encore au combat au fil de la bataille' }, ...[0, Math.round(top / 2), top].flatMap(n => [svg('line', { class: 'gr', x1: L0, x2: W - R0, y1: y(n), y2: y(n) }), svg('text', { x: L0 - 6, y: y(n) + 4, 'text-anchor': 'end' }, String(n))]), ...ticks.map(t => svg('text', { x: x(t), y: H - 4, 'text-anchor': t ? 'middle' : 'start' }, clock(t))), svg('path', { class: 'c0', d: path(0) }), svg('path', { class: 'c1', d: path(1) }), ...(tri ? [svg('path', { class: 'c2', d: path(2) })] : []), cur, ...dots) as SVGSVGElement;
  const at = (e: PointerEvent) => { /* passe par la matrice du dessin : juste aussi quand l'écran du téléphone est tourné */ const M = g.getScreenCTM(); if (!M) return; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(M.inverse()), t = ((p.x - L0) / (W - L0 - R0)) * end; let b = 0; C.forEach((q, i) => { if (Math.abs(q.t - t) < Math.abs(C[b].t - t)) b = i; }); read(b, true); }; g.addEventListener('pointermove', at); g.addEventListener('pointerdown', at); g.addEventListener('pointerleave', () => read(C.length - 1, false)); read(C.length - 1, false);
  return h('section.bcourbe', {}, h('h3', {}, 'Navires encore au combat'), h('div.leg', {}, h('i.c0'), names[0], h('i.c1'), names[1], ...(tri ? [h('i.c2'), names[2]] : []), when), g);
}
function fleets(T: Tally): Kid[] {
  const first = T.outs[0], who = (o: Out) => (o.mine ? 'par vous' : o.by ? `par ${o.by}` : 'par la mer'); return [curve(T), versus(T, T.camp[0], T.camp[1], T.start), first && h('p', {}, `Première perte : ${first.name}, ${first.how} ${who(first)} à ${clock(first.t)}.`),
    T.outs.length > 0 && h('details', {}, h('summary', {}, `Journal des ${T.outs.length} pertes`), h('ol.bjournal', {}, ...T.outs.map(o => h('li.c' + o.side, {}, h('span', {}, clock(o.t)), h('b', {}, o.name), h('span', {}, `${o.how} ${who(o)}${o.bySide === o.side ? ', un allié !' : ''}`)))))];
}
function podium(T: Tally): Kid[] {
  const L = T.ranking(10); if (!L.length) return [h('p', {}, 'Personne n’a encore fait de dégâts.')]; return [h('table.bpalm', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Navire'), h('th', {}, 'Mis hors de combat'), h('th', {}, 'Marins'), h('th', {}, 'Mâts'), h('th', {}, 'Précision'), h('th', {}, 'État')), ...L.map(({ ship: q, r }, i) => h('tr.c' + q.side + (T.held.has(q) ? '.toi' : ''), {}, h('td', {}, String(i + 1)), h('td', {}, h('b', {}, r.name), T.held.has(q) && h('em', {}, 'commandé par vous')), h('td', {}, nf(r.sunk.length)), h('td', {}, nf(r.men)), h('td', {}, nf(r.masts)), h('td', {}, pc(r.acc)), h('td', {}, q.alive ? 'À flot' : q.struck && !q.lost ? 'Rendu' : 'Perdu'))))];
}
function life(c: Career, won: Set<string>): Kid[] {
  if (!c.battles) return [h('p', {}, 'Votre carrière commence à la fin de votre première bataille.')]; const b = c.best, show: Record<keyof typeof BESTS, string> = { sunk: nf(b.sunk), men: nf(b.men), far: `${nf(b.far)} m`, salvo: `${nf(b.salvo)} coups au but`, acc: pc(b.acc), allies: nf(b.allies) };
  return [h('div.btuiles', {}, tile(nf(c.battles), `bataille${s(c.battles)}`), tile(nf(c.wins), `victoire${s(c.wins)}, ${pc(c.wins / c.battles)}`), tile(nf(c.sunk), `navire${s(c.sunk)} ennemi${s(c.sunk)}`), tile(nf(c.allies), `allié${s(c.allies)} coulé${s(c.allies)}`), tile(span(c.time), 'à la barre')),
    h('div.bcols', {}, h('section', {}, h('h3', {}, 'Vos records'), h('dl', {}, ...(Object.keys(BESTS) as (keyof typeof BESTS)[]).flatMap(k => [h('dt', {}, BESTS[k], won.has(k) && h('em', {}, 'Nouveau !')), h('dd', {}, show[k])]))), rows('Depuis le début', [['Coups tirés', nf(c.shots)], ['Précision', pc(c.shots ? c.hits / c.shots : 0)], ['Fer envoyé', mass(c.iron)], ['Marins fauchés', nf(c.men)], ['Mâts brisés', nf(c.masts)], ['Trous percés', nf(c.holes)], ['Coups sur un allié', nf(c.oops)], ['Navires perdus', nf(c.lost)], ['Tentacules tranchés', nf(c.limbs)], ['Krakens tués', nf(c.krakens)], ['Route parcourue', km(c.dist)]]))];
}
/** Remplit le panneau `P`. `won` : records battus. `foot` : boutons du bas. */
export function board(P: HTMLElement, T: Tally, o: { title: string; sub: string; won?: Set<string>; foot: HTMLElement[]; click?: () => void; /** onglets en plus, après les exploits */ more?: [string, () => Kid[]][] }) {
  const won = o.won ?? new Set<string>(), n = T.mine.oops.sunk.length, body = h('div.bcorps'), played = T.held.size > 0; const tabs: [string, () => Kid[]][] = [...(played ? ([['Mes exploits', () => mine(T, won)], ...(o.more ?? []), [n ? `Honte (${n})` : 'Honte', () => shame(T, won)]] as [string, () => Kid[]][]) : []), [T.start[2] ? 'Les trois camps' : 'Les deux camps', () => fleets(T)], ['Palmarès', () => podium(T)], ...(played ? ([['Carrière', () => life(career(), won)]] as [string, () => Kid[]][]) : [])];
  const B = tabs.map(([l], i) => btn(l, () => { o.click?.(); go(i); }, { role: 'tab' })), go = (i: number) => { B.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', String(k === i)); }); body.replaceChildren(...tabs[i][1]().filter((k): k is Node | string => !!k)); body.scrollTop = 0; };
  P.classList.add('bilan'); P.replaceChildren(h('div.btete', {}, h('div', {}, h('h2', {}, o.title), h('p', {}, o.sub)), ...o.foot), h('div.bonglets', { role: 'tablist' }, ...B), body); go(0);
}
