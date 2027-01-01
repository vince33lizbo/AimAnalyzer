// Mode pirate, escale : on visite son île, ou celle du roi. Rien à gérer : les lieux racontent les batailles passées (saga.ts).
import * as THREE from 'three';
import './escale.css';
import type { Game } from '../game/game';
import { K } from '../render/fx';
import { U } from '../render/glsl';
import { Rng, clamp, damp, wrapPi } from '../sim/core';
import { Terrain } from '../sim/terrain';
import { World } from '../sim/world';
import { btn, h } from '../ui/dom';
import { app, pt, view } from '../ui/view';
import { Balade, type But, lieux } from './balade';
import { yard } from './bateau';
import { affordable, tuned } from './chantier';
import { crownCard, felled, level, stripes, takings } from './equipage';
import { type Haven, PIER, PLACES, type PlaceId, YARD, haven } from './havre';
import { COFFER, PRICE, RANKS, ROLES, boarding, rank, saga, sell } from './saga';
import { PWorld } from './sim';
import { stash } from './tresor';
import { paint } from './style';
import { works } from './royaume';
import { type Work, WORKS, has, raise } from './travaux';
import { Troupe, loadMen, look } from './troupe';
import { PView } from './view';
import { spot, village } from './village';
import { band, voyage } from './aventure';
import { CHAPTERS } from './chapitres';
import { Recit } from './recit';
import { canon } from './touches';
const nf = (n: number) => n.toLocaleString('fr-FR'), s = (n: number) => (n > 1 ? 's' : ''), fights = (n: number) => `${n} bataille${s(n)}`;
const V = new THREE.Vector3(), o3 = new THREE.Object3D(), LOOK = new THREE.Vector3();
/** Habitant : il va et vient entre deux points, s'arrêtant à chaque bout. */
interface Folk { a: [number, number]; b: [number, number]; y: number; v: number; t0: number; n: number; chief: boolean; still: boolean; /** où il est, repère du village */ s: number; f: number }
interface Tag { e: HTMLElement; p: THREE.Vector3; place: PlaceId | null }
export class Escale {
  active = false; loading = false; side: 0 | 1 = 0; hv!: Haven; env!: World; w!: PWorld; private view: PView | null = null; private town: ReturnType<typeof village> | null = null; private folk: Folk[] = []; private troupe: Troupe | null = null; private tags: Tag[] = []; private last = 0; private t = 0; private smoke = 0;
  /** À pied, sur PC et chez soi ; `mix` : 0 vu d'en haut, 1 derrière l'épaule. */ private foot: Balade | null = null; private mix = 0;
  private el = h('div#ile', { hidden: true }); private pad = h('div.pad'); private card = h('div.fiche', { hidden: true }); private top = h('div.tete'); private bar = h('div.lieux'); private lay = h('div.noms'); private ptr = new Map<number, { x: number; y: number }>();
  private tale: Recit; private at: PlaceId | null = null; private yaw = 0.5; private up = 0.3; private dist = 260; private tyaw = 0.5; private tup = 0.3; private tdist = 230; private foc = new THREE.Vector3(); private tfoc = new THREE.Vector3(); /** la caméra tourne doucement tant qu'on ne touche à rien */ private drift = true;
  constructor(private g: Game, private act: { /** retour au menu */ back(): void; /** prendre la mer pour le chapitre en cours */ sail(): void; /** change d'île : recharge tout */ go(side: 0 | 1): void }) {
    this.tale = new Recit({ click: () => g.audio.ui('clic'), look: t => { this.visit(null); if (t) this.gaze('taverne'); this.top.hidden = this.bar.hidden = t; if (!t) this.foot?.grab(); }, sail: () => act.sail(), yard: () => { this.top.hidden = this.bar.hidden = false; this.visit('port'); }, reset: () => act.go(0) }); this.el.append(this.pad, this.lay, this.top, this.bar, this.card, this.tale.el); app.append(this.el); const P = this.pad;
    P.addEventListener('pointerdown', e => { P.setPointerCapture(e.pointerId); const q = pt(e); this.ptr.set(e.pointerId, q); this.drift = false; g.audio.start(); if (this.afoot) this.foot!.grab(); });
    P.addEventListener('pointermove', e => { const a = this.ptr.get(e.pointerId); if (!a) return; const q = pt(e); if (this.afoot) { if (!this.foot!.locked) this.foot!.look((q.x - a.x) * 2, (q.y - a.y) * 2); a.x = q.x; a.y = q.y; return; } const o = [...this.ptr].find(([i]) => i !== e.pointerId)?.[1]; if (o) { const l0 = Math.hypot(a.x - o.x, a.y - o.y), l1 = Math.hypot(q.x - o.x, q.y - o.y); this.zoom(l0 / Math.max(20, l1)); } else { this.tyaw -= (q.x - a.x) * 0.005; this.tup = clamp(this.tup + (q.y - a.y) * 0.004, 0.09, 1.3); } a.x = q.x; a.y = q.y; });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) P.addEventListener(t, e => { this.ptr.delete((e as PointerEvent).pointerId); }); P.addEventListener('contextmenu', e => e.preventDefault());
    this.el.addEventListener('wheel', e => { if ((e.target as HTMLElement).closest('.fiche')) return; e.preventDefault(); this.drift = false; const k = Math.exp(clamp(e.deltaMode ? e.deltaY * 33 : e.deltaY, -240, 240) * 0.0014); if (this.afoot) this.foot!.zoom(k); else this.zoom(k); }, { passive: false });
    addEventListener('keydown', e => { if (!this.active) return; if (canon(e.code) === 'KeyO' && !e.repeat && this.foot && !this.foot.on && !this.tale.open && !(e.target as HTMLElement).closest?.('input')) { e.preventDefault(); e.stopImmediatePropagation(); this.ground(true); return; } if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (this.foot?.locked) { this.foot.free(); return; } if (this.foot?.justFreed) return; if (this.at || (this.tale.open && !this.side)) { this.tale.close(); this.visit(null); this.top.hidden = this.bar.hidden = false; } else act.back(); } }, true);
  }
  private zoom(k: number) { this.tdist = clamp(this.tdist * k, 12, 420); }
  // ------- À pied -------
  /** On marche, et rien n'est ouvert par-dessus. */
  private get afoot() { return !!this.foot?.on && !this.at && !this.tale.open; }
  /** Pose le promeneur sur le quai, devant son bateau. */
  private stroll() {
    this.foot?.dispose(); this.foot = null; this.mix = 0; if (this.side || view.touch) return; const S = () => this.g.profile.settings, hv = this.hv, go = (b: But) => (b === 'mer' || b === 'taverne' ? this.tale.show() : this.visit(b));
    this.foot = new Balade({ hv, height: (x, z) => this.env.terrain.exact(x, z), mesh: this.town!.solid, pad: this.pad, places: lieux(hv, go), busy: () => (this.at ? 'fiche' : this.tale.open ? 'récit' : ''), shut: () => { this.tale.close(); this.top.hidden = this.bar.hidden = false; this.visit(null); this.foot!.grab(); }, sky: () => this.ground(false), sens: () => ({ k: S().sens, inv: S().invertY }), click: () => this.g.audio.ui('clic'), folk: () => this.folk.filter(q => !q.chief).map(q => ({ s: q.s, f: q.f, n: q.n, hold: () => { q.t0 -= this.dt; } })) });
    this.el.insertBefore(this.foot.el, this.top); this.foot.start(0.6, hv.ships[0].f + 9, -0.25); this.head();
  }
  /** À pied, ou vu d'en haut. */
  private ground(on: boolean) { const f = this.foot; if (!f) return; this.visit(null); if (on) { f.enter(); f.grab(); } else f.leave(); this.head(); }
  private dt = 0;
  // ------- Mise en place -------
  async open(side: 0 | 1, progress: (p: number, t: string) => void) { this.loading = true; try { await this.setup(side, progress); } finally { this.loading = false; } }
  private async setup(side: 0 | 1, progress: (p: number, t: string) => void) {
    const tick = () => new Promise(r => setTimeout(r, 30)), g = this.g; if (this.active) this.close(); this.side = side; progress(0.2, side ? 'On approche de l’île du roi' : 'Terre en vue'); await Promise.all([tick(), loadMen()]);
    const hv = (this.hv = haven(side, view.touch ? 5 : 8, undefined, undefined, side ? null : band())), mine = side ? null : hv.ships[0], windDir = 2.2, sea = { wind: 5, windDir, swell: 0.35, swellDir: 0.5, swellLen: 70 }, terrain = new Terrain(3200, [hv.isle], hv.flats, -60), sky = { cover: 0.32, storm: 0, vis: 26000, cirrus: 0.5 };
    if (mine) mine.spec = tuned(); this.env = new World({ seed: 4, sea, vis: sky.vis, terrain, hour: side ? 10.2 : 17.3 }); this.env.dayRate = 0; this.w = new PWorld(this.env.ocean, terrain, 5); this.w.windTo = windDir;
    for (const m of hv.ships) { const q = this.w.add(m.spec.id, side, m.name, hv.at.x + m.s, hv.at.z + m.f, m.h); q.sail = 0; q.set = 0; if (m === mine) q.spec = m.spec; }
    progress(0.5, 'On jette l’ancre'); await tick(); g.audio.hush(); g.audio.alarm(null); paint(true); g.stage(this.env, sky, sea); this.own = new Set(g.view.root.children); g.guest = this; this.view = new PView(g.view, this.w, g.audio, (x, z) => this.env.ocean.height(x, z, 1)); this.settle(); this.build(); this.people();
    this.at = null; this.t = 0; this.drift = true; this.tyaw = 0.55; this.yaw = 0.95; this.tup = this.up = 0.3; this.tdist = 215; this.dist = 330; this.place(this.tfoc, 0, 34, 6); this.foc.copy(this.tfoc); this.ui(); this.stroll(); progress(0.85, 'À terre'); await tick(); g.audio.paused = false; g.audio.timeScale = 1; g.audio.apply(); this.camera(0); await g.engine.prepare(); progress(1, 'À terre'); this.el.hidden = false; this.active = true; this.last = performance.now(); if (!side) { if (this.next) { this.tale.close(); this.visit(this.next); this.next = null; } else this.tale.arrive(); }
  }
  /** Les navires se posent sur l'eau avant la première image. */
  private settle() { for (let i = 0; i < 240; i++) { this.env.ocean.advance(this.w.time); this.w.step(1 / 60); } this.w.events.length = this.w.notes.length = 0; }
  private build() { this.town?.dispose(); this.town = village(this.hv, U.uLamp.value > 0.03); this.g.view.root.add(this.town.root); this.foot?.rebuild(this.hv, this.town.solid); }
  private place(o: THREE.Vector3, sx: number, f: number, y: number) { return o.set(this.hv.at.x + sx, YARD.h + y, this.hv.at.z + f); }
  private people() {
    const lo = has(this.hv.camp, 'marche') ? -20 : -40; /* les étals restent libres */
    const r = new Rng(9 + this.side), n = view.touch ? 14 : 30, R = (a: number, b: number) => r.range(a, b); this.folk = []; this.troupe?.dispose(); this.troupe = new Troupe(this.g.view.root, 60, view.touch ? 14 : 34, !view.touch);
    for (let i = 0; i < n; i++) { const dock = i % 4 === 1, a: [number, number] = dock ? [R(-1.6, 1.6), R(PIER.f0 + 4, PIER.f1 - 40)] : [Math.max(lo, R(-24, 24)), R(20, 44)], b: [number, number] = dock ? [R(-1.6, 1.6), R(PIER.f0 + 4, PIER.f1 - 6)] : [Math.max(lo, a[0] + R(-16, 16)), R(20, 46)]; this.folk.push({ a, b, y: dock ? PIER.y + 0.09 : YARD.h, v: R(0.9, 1.4), t0: R(0, 60), n: i, chief: i === 0, still: i % 5 === 0, s: a[0], f: a[1] }); }
  }
  // Le moteur d'image change de qualité pendant la visite.
  private own = new Set<THREE.Object3D>(); private held: THREE.Object3D[] = [];
  leave() { this.held = this.g.view.root.children.filter(o => !this.own.has(o)); for (const o of this.held) o.removeFromParent(); }
  async enter() { const v = this.g.view; paint(true); this.own = new Set(v.root.children); this.view!.move(v); v.root.add(...this.held); this.troupe!.move(v.root); this.held = []; this.camera(0); await this.g.engine.prepare(); this.last = performance.now(); }
  close() { this.active = false; this.foot?.dispose(); this.foot = null; this.tale.close(); this.el.hidden = true; this.g.guest = null; paint(false); this.town?.dispose(); this.town = null; this.troupe?.dispose(); this.troupe = null; this.view?.dispose(); this.view = null; this.ptr.clear(); }
  // ------- Écran -------
  /** lieu à montrer après avoir rechargé l'île : la coque vient de changer */ private next: PlaceId | null = null; private naming = { on: false };
  /** Un achat au chantier : la fiche, la toile ou toute la coque sont à refaire. */
  private built(o: { big?: boolean; sails?: boolean }) { this.g.audio.ui(o.big || o.sails ? 'ok' : 'clic'); if (o.big) { this.next = 'port'; this.act.go(0); return; } const m = this.hv.ships[0], q = this.w.ships[0]; m.name = band()[0][1]; m.spec = q.spec = tuned(); q.name = m.name; if (o.sails) this.view!.recut(q); this.label(); this.head(); this.fill('port'); if (this.naming.on) this.card.querySelector('input')?.select(); }
  private fill(id: PlaceId) { const y = this.card.scrollTop; this.card.replaceChildren(...this.tell(id)); this.card.scrollTop = y; }
  private ui() { this.tale.close(); this.top.hidden = this.bar.hidden = false; this.head(); this.label(); this.visit(null, false); }
  private head() {
    const click = (f: () => void) => () => { this.g.audio.ui('clic'); f(); }; this.el.classList.toggle('roi', !!this.side);
    this.top.replaceChildren(...([btn('Retour', click(() => this.act.back())), voyage().at >= CHAPTERS.findIndex(c => c.id === 'kraken') && h('div.deux', { role: 'group', 'aria-label': 'Île à visiter' }, ...(['Notre île', 'Île du roi'] as const).map((l, i) => btn(l, click(() => { if (i !== this.side) this.act.go(i as 0 | 1); }), { className: i === this.side ? 'on' : '', 'aria-pressed': String(i === this.side) }))), this.foot && btn(this.foot.on ? 'Vue du ciel' : 'Marcher sur l’île', click(() => this.ground(!this.foot!.on))), this.side ? null : btn('Prendre la mer', click(() => this.tale.show()), { className: 'go' })].filter(Boolean) as Node[]));
    this.bar.replaceChildren(...Object.values(PLACES).filter(p => p.id !== 'tombes' && (!this.side || p.id !== 'taverne')).map(p => btn(this.side ? { port: 'Port', maisons: 'Équipages', travaux: 'Travaux' }[p.id as string] ?? p.name : p.name, click(() => p.id === 'taverne' ? this.tale.show() : this.visit(this.at === p.id ? null : p.id)), { 'data-l': p.id, className: !this.side && p.id === 'port' && affordable() ? 'neuf' : '' })));
  }
  /** Noms des lieux, refaits quand l'île change. */
  private label() {
    const hv = this.hv, c = hv.camp; this.tags = []; this.lay.replaceChildren();
    const tag = (t: string, sub: string, p: THREE.Vector3, place: PlaceId | null) => { const e = h('div', { hidden: true }, h('b', {}, t), sub && h('span', {}, sub)); this.lay.append(e); this.tags.push({ e, p, place }); }, P = (a: number, f: number, y: number) => this.place(new THREE.Vector3(), a, f, y);
    tag('Trésor', `${nf(c.gold)} pièces d’or`, P(-34, -8, 12), null); tag('Palmarès', '', P(0, 6, 25), null); tag('Port', '', P(0, 150, 9), null); tag('Cimetière', c.graves.length ? 'une croix par ancien tombé' : '', P(52, 24, 5), null); hv.houses.slice(0, 9).forEach(o => { if (o.owner) tag(o.owner.fig.n, o.owner.ship, P(o.s, o.f, 9.5), 'maisons'); });
    hv.trophies.forEach((o, i) => { const [a, f] = spot(i, Math.max(3, hv.trophies.length)); tag(o.name, o.n > 1 ? `vaincu ${o.n} fois` : 'vaincu', P(a, f, 6.4), 'faits'); }); hv.ships.forEach(o => tag(o.name, o.unit ? RANKS[rank(o.unit)] : '', new THREE.Vector3(hv.at.x + o.s, o.spec.masts.reduce((a, m) => Math.max(a, m.h), 0) + o.spec.D + 3, hv.at.z + o.f), 'port')); for (const w of WORKS) if (has(c, w.id)) tag(w.name, '', P(w.s, w.f, w.y + 9), 'travaux'); const y = this.side ? works(c) : null; if (y) tag(y.name, 'en chantier', P(y.s, y.f, 13), 'travaux'); }
  /** Va voir un lieu, ou reprend de la hauteur. */
  visit(id: PlaceId | null, move = true) {
    this.at = id; this.naming.on = false; for (const b of this.bar.children as unknown as HTMLElement[]) { const on = b.dataset.l === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } this.card.hidden = !id; this.card.classList.toggle('large', id === 'port' && !this.side);
    if (id) { this.gaze(id); this.card.replaceChildren(...this.tell(id)); this.card.scrollTop = 0; } else if (move) { this.place(this.tfoc, 0, 34, 6); this.tyaw = this.yaw + wrapPi(0.55 - this.yaw); this.tup = 0.3; this.tdist = 215; this.drift = true; }
  }
  private gaze(id: PlaceId) { const p = PLACES[id]; this.place(this.tfoc, p.s, p.f, p.y); this.tyaw = this.yaw + wrapPi(p.yaw - this.yaw); this.tup = p.up; this.tdist = p.dist; this.drift = false; const m = this.hv.ships[0]; if (id === 'port' && !this.side && m) { /* de près, à la taille du bateau */ this.place(this.tfoc, m.s, m.f, m.spec.L * 0.12 - YARD.h); this.tdist = 16 + m.spec.L * 1.7; this.tup = 0.2; } }
  /** Ce que raconte un lieu. */
  private tell(id: PlaceId): Node[] {
    const hv = this.hv, c = hv.camp, S = saga(), us = !this.side, li = (a: string, b: string, x: Node | null = null) => h('li', {}, h('b', {}, a, x), h('span', {}, b)), none = (t: string) => h('p', {}, t), head = (t: string) => h('h2', {}, t);
    if (id === 'port') return us ? yard({ done: o => this.built(o) }, this.naming) : [head('Port'), none('La flotte du roi se répare ici.'), h('ul', {}, ...hv.ships.map(m => li(m.name, m.unit ? `${RANKS[rank(m.unit)]}${m.unit.sunk ? `, ${m.unit.sunk} vaincu${s(m.unit.sunk)}` : ''}` : 'Attend sa première bataille', m.unit && stripes(m.unit))))];
    if (id === 'maisons') {
      const L = hv.houses.filter(o => o.owner), sp = tuned(), u = us ? boarding(hv.ships[0].spec.id, hv.ships[0].name, sp.crew).u : null, old = [...c.graves].reverse().slice(0, 6); if (!u) return [head('Équipages du roi'), none('Ses marins progressent aussi, comme les vôtres.'), h('ul', {}, ...L.map(o => li(o.owner!.fig.n, `${ROLES[o.owner!.fig.r]}, ${o.owner!.ship}, ${fights(o.owner!.fig.b)}`)))];
      return [head('Votre équipage'), none(`${nf(sp.crew)} marins vivent ici et embarquent sur ${hv.ships[0].name}. Ils n’ont qu’un seul niveau, pour tous.`), ...level(u), h('h3', {}, 'Morts en mer'), none(c.dead ? `${nf(c.dead)} marin${s(c.dead)} depuis le début, tous remplacés.${old.length ? ' Les croix du cimetière sont pour ceux qui avaient déjà survécu à une sortie :' : ''}` : 'Personne. Continuez comme ça.'), h('ul', {}, ...old.map(q => li(q.n, `${fights(q.b)} avec vous`)))];
    }
    if (id === 'coffres') return us ? [head('Trésor'), h('p.gros', {}, h('b', {}, nf(c.gold)), ` pièce${s(c.gold)} d’or`), none('Tout votre or est ici. Il sert à deux choses : améliorer votre bateau, et bâtir l’île.'), h('div.vente', {}, btn('Mon bateau', () => this.visit('port'), { className: 'go' }), btn('Bâtir l’île', () => this.visit('travaux'))), h('h3', {}, 'Gagné à la dernière sortie'), ...(S.n ? takings(c) : [none('Vous n’êtes pas encore sorti.')]), h('h3', {}, 'Comment en gagner'), none(`Un coffre vaut ${COFFER} pièces, et chaque mission réussie en donne. Un navire capturé se vend mieux qu’un navire coulé.`), ...this.trade()] : [head('Trésor du roi'), h('p.gros', {}, h('b', {}, nf(c.gold)), ` pièce${s(c.gold)} d’or`), none('Il gagne de l’or à chaque bataille, et bâtit avec.')];
    if (id === 'tombes') return [];
    if (id === 'travaux') return [head(us ? 'Bâtir l’île' : 'Travaux du roi'), h('p.gros', {}, h('b', {}, nf(c.gold)), ` pièce${s(c.gold)} d’or`), none(us ? 'Chaque ouvrage pousse sur l’île, et vous sert pour toujours.' : 'Le roi touche de l’or à chaque bataille, même perdue, et bâtit avec.'), ...(us ? [] : crownCard(c)), h('ul.ouvrages', {}, ...WORKS.map(w => this.site(w, us)))];
    const W0 = us ? S.wins : S.n - S.wins, last = S.log[S.log.length - 1]; if (!us) return [head('Palmarès du roi'), hv.trophies.length ? h('ul', {}, ...hv.trophies.map(o => li(o.name, o.n > 1 ? `vaincu ${o.n} fois` : 'vaincu'))) : none('Il ne nous a encore rien pris.')];
    return [head('Palmarès'), h('p.gros', {}, h('b', {}, nf(W0)), ` sortie${s(W0)} réussie${s(W0)} sur ${nf(S.n)}`), h('h3', {}, 'Qui a coulé qui, à la dernière sortie'), ...(last ? felled(last) : [none('Vous n’êtes pas encore sorti.')]), h('h3', {}, 'Grands navires vaincus'), hv.trophies.length ? none('Leur figure de proue est plantée sur la place.') : none('Aucun pour l’instant. Leur figure de proue ornera la place.'), h('ul', {}, ...hv.trophies.map(o => li(o.name, `${o.spec?.desc.match(/^[^.]*/)![0] ?? 'Grand navire'}${o.n > 1 ? `, vaincu ${o.n} fois` : ''}`)))];
  }
  /** Trophées du Kraken et or : ce qui se vend. */
  private trade(): Node[] {
    const n = this.hv.kraken, b = (k: number, t: string) => btn(t, () => this.sale(k), { className: 'go' }); return n ? [h('h3', {}, 'Tentacules de Kraken'), h('p', {}, `${nf(n)} tentacule${s(n)}. Un marchand en donne ${nf(PRICE)} pièces d’or ${n > 1 ? 'chacun' : ''}.`.replace(' .', '.')), h('div.vente', {}, b(1, 'Vendre un tentacule'), n > 1 && b(n, 'Tout vendre'))] : [];
  }
  /** Un ouvrage dans la liste : on le bâtit, ou on va le voir. */
  private site(w: Work, us: boolean) {
    const c = this.hv.camp, done = has(c, w.id), lack = w.fee - c.gold, b = done ? btn('Voir', () => this.aim(w)) : us ? btn(lack > 0 ? `Il manque ${nf(lack)}` : `${nf(w.fee)} pièces`, () => this.found(w), { className: lack > 0 ? '' : 'go', disabled: lack > 0 }) : null;
    return h('li', {}, h('div', {}, h('b', {}, w.name), h('span', {}, us || done ? w.desc : `${w.desc}. ${nf(w.cost)} pièces`), us && h('span.sert', {}, w.use)), b);
  }
  private aim(w: Work) { this.g.audio.ui('clic'); this.place(this.tfoc, w.s, w.f, w.y); this.tyaw = this.yaw + wrapPi(w.yaw - this.yaw); this.tup = w.up; this.tdist = w.dist; this.drift = false; }
  private found(w: Work) { if (!raise(w.id)) return; this.g.audio.ui('ok'); this.build(); this.label(); this.people(); this.aim(w); const y = this.card.scrollTop; this.card.replaceChildren(...this.tell('travaux')); this.card.scrollTop = y; this.head(); }
  private sale(n: number) { const ok = sell(n); this.g.audio.ui(ok ? 'ok' : 'clic'); this.hv.kraken = stash().tentacule; if (ok) this.build(); const y = this.card.scrollTop; this.card.replaceChildren(...this.tell('coffres')); this.card.scrollTop = y; this.label(); this.head(); }
  // ------- Boucle -------
  frame(now: number) {
    if (this.g.bench) return; if (view.touch && now - this.last < 12.4) return; const real = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000)); this.last = now; if (document.hidden) return; const g = this.g, e = g.engine, cam = e.cam, t0 = performance.now(), dt = (this.dt = real); this.t += dt;
    this.env.step(dt); this.w.advance(dt); this.w.events.length = this.w.notes.length = 0; if (this.foot?.on) this.foot.step(dt); this.camera(real); const F = V.copy(this.foc).setY(0).clone(); this.view!.update(dt, cam.position); this.walk(cam.position); const lee = this.w.windTo; for (const [i, m] of this.town!.flags.entries()) m.rotation.y = Math.PI - lee + Math.sin(this.t * 0.7 + i) * 0.12; this.hearths(dt); g.view.update(dt, F); this.view!.wakes(cam.position); cam.updateMatrixWorld();
    try { g.audio.update(cam, this.env, false, false, real); } catch { /* le son ne doit jamais bloquer l'image */ } e.post.hit = 0; e.render(this.env.time, Math.max(dt, 1e-4), F, clamp(this.dist * 1.6, 300, 900)); this.names(); if (this.foot?.on) this.foot.names(cam); g.pulse(real, performance.now() - t0);
  }
  private camera(dt: number) {
    if (this.drift) this.tyaw += dt * 0.025; const k = dt || 0.016; this.yaw = damp(this.yaw, this.tyaw, 3, k); this.up = damp(this.up, this.tup, 3, k); this.dist = damp(this.dist, this.tdist, 2.4, k); this.foc.lerp(this.tfoc, 1 - Math.exp(-3 * k));
    /* la fiche couvre un côté de l'écran : on vise un peu à côté du lieu pour le garder au milieu du reste */ const e = this.g.engine, cam = e.cam, d = this.dist, c = Math.cos(this.up); cam.position.set(this.foc.x + Math.sin(this.yaw) * d * c, this.foc.y + Math.sin(this.up) * d, this.foc.z + Math.cos(this.yaw) * d * c); const land = this.env.terrain; cam.position.y = Math.max(cam.position.y, land.exact(cam.position.x, cam.position.z) + 2.4, 2.6); const side = this.at && view.W > 600 ? d * 0.2 : 0; LOOK.copy(this.foc); LOOK.x += Math.cos(this.yaw) * side; LOOK.z -= Math.sin(this.yaw) * side;
    cam.fov = 48; cam.near = 0.5; cam.lookAt(LOOK); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uUnder.value = 0; e.hs = this.env.ocean.hs; e.shadowAt.copy(this.foc); e.shadowR = clamp(d * 0.75, 30, 150); e.post.view = 0; e.post.fade = 1;
    const f = this.foot; if (!f) { this.el.classList.remove('marche', 'apied', 'pris'); return; } const on = this.afoot; this.el.classList.toggle('marche', f.on); this.mix = clamp(this.mix + (on ? k : -k) / 0.9, 0, 1); this.el.classList.toggle('apied', on); this.el.classList.toggle('pris', on && f.locked); if (!this.mix) return;
    /* de l'une à l'autre, la caméra glisse */ const m = this.mix * this.mix * (3 - 2 * this.mix), P0 = cam.position.clone(), Q0 = cam.quaternion.clone(), me = f.camera(cam); cam.position.lerpVectors(P0, cam.position, m); cam.quaternion.slerpQuaternions(Q0, cam.quaternion.clone(), m); cam.fov = 48 + 12 * m; cam.near = m < 0.9 ? 0.5 : 0.15; cam.position.y = Math.max(cam.position.y, land.exact(cam.position.x, cam.position.z) + 0.3, 0.6); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); if (m > 0.5) { e.shadowAt.copy(me); e.shadowR = 38; }
  }
  private walk(eye: THREE.Vector3) {
    const T = this.troupe!; T.begin(); T.eye.copy(eye); for (const q of this.folk) { if (q.chief && this.foot) continue; /* le capitaine, c'est nous */ const L = look(this.side, q.chief ? 'chef' : q.n % 9 === 4 ? 'officier' : 'matelot', q.n), D = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), go = D / q.v, rest = 6, p = (this.t + q.t0) % (2 * (go + rest)), back = p > go + rest, u = back ? p - go - rest : p, move = !q.still && u < go, k = q.still ? 0 : Math.min(1, u / go), w = back ? 1 - k : k, dx = (q.b[0] - q.a[0]) * (back ? -1 : 1), dz = (q.b[1] - q.a[1]) * (back ? -1 : 1);
      q.s = q.a[0] + (q.b[0] - q.a[0]) * w; q.f = q.a[1] + (q.b[1] - q.a[1]) * w; o3.position.set(this.hv.at.x + q.s, q.y, this.hv.at.z + q.f); o3.rotation.set(0, Math.atan2(-dx, -dz) + (q.still ? q.n : 0), 0); if (this.foot?.on && o3.position.distanceTo(eye) < 2.2) continue; /* collé à la caméra */ o3.scale.setScalar(1); o3.updateMatrix(); const c = move ? T.step(L.who, 'Walk', (this.t * q.v) / 1.5 + q.n * 0.3, true) : T.step(L.who, q.n % 7 === 0 ? 'Wave' : 'Idle', this.t * 0.5 + q.n * 0.37, true); T.add(o3.matrix, L, c, c, o3.position.distanceTo(eye)); } this.foot?.draw(T, this.t, eye); T.end();
  }
  /** Fumée des cheminées. */
  private hearths(dt: number) { if ((this.smoke -= dt) > 0) return; this.smoke = view.touch ? 0.6 : 0.3; const L = this.hv.houses, o = L[Math.floor(Math.random() * Math.min(L.length, 7))], c = Math.cos(o.ry), n = Math.sin(o.ry), a = o.w * 0.27, b = -o.l * 0.2, p = this.place(V, o.s + a * c + b * n, o.f - a * n + b * c, 8); this.g.view.fx.parts.add({ x: p.x, y: p.y, z: p.z, vy: 1.6, s0: 0.5, s1: 4, life: 7, kind: K.Smoke, c: [0.62, 0.6, 0.58], a: 0.3, drag: 0.2, wind: 0.5 }); }
  /** Noms posés sur l'image : les lieux vus de haut, puis le détail de celui qu'on visite. */
  private names() {
    const cam = this.g.engine.cam, box: number[][] = []; for (const t of this.tags) { if (this.afoot) { t.e.hidden = true; continue; } V.copy(t.p).project(cam); const x = (V.x * 0.5 + 0.5) * view.W, y = (0.5 - V.y * 0.5) * view.H, w = Math.max(60, t.e.childElementCount ? t.e.textContent!.length * 3.6 : 0); let on = t.place === this.at && V.z < 1 && x > 40 && x < view.W - 40 && y > 74 && y < view.H - 66; if (on && box.some(b => Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < 34)) on = false; if (t.e.hidden === on) t.e.hidden = !on; if (on) { box.push([x, y, w]); t.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; } }
  }
}
