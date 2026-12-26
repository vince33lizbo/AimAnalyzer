// Jeu avec un ami : branche la bataille à deux sur le mode pirate. Le même écran, la même vue, les mêmes commandes ;
// ce fichier remplace seulement qui fait avancer le monde (celui qui calcule, ou celui qui reproduit) et les règles de la guerre totale.
import { btn, keyName } from '../ui/dom';
import { view } from '../ui/view';
import { clamp } from '../sim/core';
import { type Design, own } from '../pirate/sails';
import type { Ile, IleEvent } from '../pirate/ile';
import type { place } from '../pirate/bout';
import type { Match, Pirate } from '../pirate/game';
import type { Aim, Ammo, PShip, PWorld } from '../pirate/sim';
import { AMMO } from '../pirate/sim';
import { type Armada, ORDERS } from '../pirate/war';
import { Decor } from './decor';
import { type Banner, FIELDS, lands } from './flotte';
import type { Link } from './lien';
import { type Cmd, Rules, type RulesState, type Setup, type Why, makeIle, muster, scout } from './regles';
import { Feed, Mirror, type Packet, RATE } from './reseau';
const NEW: { c: Cmd; name: string; say: string; key: string }[] = [{ c: 'ile', name: 'À l’île', say: 'La flotte fait route vers l’île', key: 'Digit9' }, { c: 'repli', name: 'Repli', say: 'La flotte se replie et répare', key: 'Digit8' }];
/** Sur chaque écran, ma flotte a des voiles sombres et l'autre des voiles claires, comme pirates et marine du roi ailleurs dans le jeu : on les distingue de loin, quelles que soient les couleurs choisies. */
export const design = (b: Banner, first: boolean): Design => ({ tint: first ? [0.2, 0.17, 0.15] : [0.93, 0.88, 0.76], pat: b.pat, col: b.col, emb: b.emb, ink: first ? '#efe6d0' : '#1b1512' });
export interface Hooks { end(win: boolean, why: Why): void; pause(panel: HTMLElement): void }
const num = (v: any, a: number, b: number) => clamp(Number.isFinite(v) ? v : 0, a, b);
export class Duel implements Match {
  frozen = true; war: Armada; ile: Ile | null; state: RulesState | null = null; tags: [string, string] = ['Vous', 'Ami']; g!: Pirate; w!: PWorld; done = false;
  private rules: Rules | null = null; private feed: Feed | null = null; private mirror: Mirror | null = null; private decor: Decor | null = null; private env!: ReturnType<typeof place>['env'];
  private out = 0; private slow = 0; private seenIds = new Set<number>(); private last = ''; private sent = ''; private news: IleEvent[] = []; private ord: HTMLElement[] = []; private want = 0; private wantT = 0; private shock = [0, 0]; private endT = 0;
  /** `master` : cet appareil calcule. `banners` : le mien d'abord. */
  constructor(private link: Link, public o: Setup, public master: boolean, private banners: [Banner, Banner], private on: Hooks) { this.ile = makeIle(o, !master); this.war = new War(this) as unknown as Armada; }
  /** îles, pour la petite carte */ get land() { return lands(this.o.rules.aim, this.o.seed); }
  /** Je débarque (assaut), ou je défends. */ get attack() { return this.o.attacker === (this.master ? 0 : 1); }
  // ------- Mise en place -------
  mount(P: ReturnType<typeof place>) { this.env = P.env; own[0] = design(this.banners[0], true); own[1] = design(this.banners[1], false); if (!this.master) { const m = new Mirror(P.env.ocean, P.env.terrain, this.o.seed); m.windTo = P.w.windTo; m.gale = P.w.gale; m.rain = P.w.rain; m.send = q => this.link.send(q); m.mine = () => this.g?.p ?? null; m.onRules = d => this.take(d); this.mirror = m; P.w = m; } this.w = P.w; }
  muster(g: Pirate): PShip {
    this.g = g; const o = this.o; if (this.mirror) { const f = muster(this.w, o, true); this.mirror.index(g.wx); this.pose(); return f[1]; }
    const r = (this.rules = new Rules(this.w, o)); this.ile = r.ile; this.feed = new Feed(this.w, () => r.side[1].helm); return r.side[0].helm!;
  }
  /** Avant la première image reçue, les navires sont posés sur l'eau. */
  private pose() { for (const s of this.w.ships) s.sync(); }
  /** Tout est chargé : boutons et décors. */
  ready() { this.g.hud.el.classList.add('entre-amis'); const g = this.g, box = g.hud.el.querySelector('.ord'); if (box) for (const n of NEW) if (n.c !== 'ile' || this.ile) { const b = btn(n.name, () => { this.order(n.c); (box as HTMLElement).hidden = true; }); b.dataset.c = n.c; box.insertBefore(b, box.children[3]); this.ord.push(b); } addEventListener('keydown', this.key, true); this.decor = new Decor(this); this.look(); }
  private key = (e: KeyboardEvent) => { if (e.repeat || this.g.paused || this.done) return; const n = NEW.find(q => q.key === e.code); if (!n || (n.c === 'ile' && !this.ile)) return; e.preventDefault(); e.stopImmediatePropagation(); this.order(n.c); };
  stop() { own[0] = own[1] = null; this.g?.hud.el.classList.remove('entre-amis'); removeEventListener('keydown', this.key, true); for (const b of this.ord) b.remove(); this.ord = []; this.decor?.dispose(); this.decor = null; this.done = true; }
  // ------- À chaque image -------
  /** Même arrêtée, la partie continue de parler à l'autre appareil. */
  tick(real: number) {
    if (this.done) return; if (this.wantT > 0) this.wantT -= real; if ((this.out += real) < 1 / RATE) return; this.out = Math.min(this.out - 1 / RATE, 1 / RATE);
    if (this.feed) { if (this.frozen) return; const p = this.feed.packet(this.g.wx, this.extra()); this.link.frame(this.feed.frame(this.env.time)); if (Object.keys(p).length > 1) this.link.send({ k: 'p', p }); }
    else if (this.g?.p) { const s = this.g.p, m = [s.id, Math.round(s.helm * 50) / 50, s.sail, s.repair ? 1 : 0], j = JSON.stringify(m); if (j !== this.sent) { this.sent = j; this.link.send({ k: 'barre', m }); } }
  }
  private extra() { const n = this.news.length ? this.news.map(e => ({ ...e, side: 1 - e.side })) : undefined, s = this.rules!.pack(true), j = JSON.stringify(s); if (j === this.last && !n) return null; this.last = j; this.news = []; return n ? { ...s, n } : s; }
  /** Repartir d'un état complet : début, ou lien retrouvé. */
  resync() { this.feed?.reset(); this.last = ''; this.sent = ''; }
  drive(dt: number) {
    const g = this.g; if (this.rules) { const r = this.rules; this.env.step(dt); g.wx.step(dt); this.w.advance(dt, s => r.step(s)); this.feed!.gather(g.wx.cues); if (this.ile?.events.length) { for (const e of this.ile.events) { this.news.push(e); this.tell(e); } this.ile.events = []; } }
    else if (this.mirror) { const E = this.env, t = this.mirror.play(dt), d = clamp(t - E.time, 0, 0.1); E.time = t - d; E.step(d); }
    if ((this.slow -= dt) <= 0) { this.slow = 0.25; this.look(); }
  }
  private look() { this.seenIds = scout(this.w, 0, FIELDS[this.o.rules.field].sight); if (this.ile) for (const c of this.ile.chests) if (c.at === 'bord' && c.side === 1) this.seenIds.add(c.ship); if (this.rules) this.take(this.rules.pack(false)); this.decor?.line(); for (const b of this.ord) b.classList.toggle('on', this.state?.a[3] === b.dataset.c); }
  /** État des règles, mon camp d'abord. */
  private take(d: RulesState & { n?: IleEvent[] }) {
    this.state = d; if (this.mirror && this.ile && d.i) this.ile.unpack(d.i); for (const e of d.n ?? []) this.tell(e); const A = [d.a[2], d.b[2]]; if (this.g?.active) { if (A[0] && !this.shock[0]) this.g.hud.say('Votre navire amiral est perdu, la flotte se désorganise !', 2); if (A[1] && !this.shock[1]) this.g.hud.say('Leur navire amiral est perdu, la flotte ennemie se désorganise !', 1); } this.shock = A;
    /* celui qui calcule n'a pas retenu mon choix de navire : je suis le sien */ if (this.mirror && this.g?.active && this.wantT <= 0 && d.a[0] && d.a[0] !== this.g.p.id) { const s = this.w.ships.find(q => q.id === d.a[0]); if (s?.alive) this.g.board(s); }
  }
  private tell(e: IleEvent) { const H = this.g.hud, s = this.w.ships.find(q => q.id === e.ship), n = s?.name.replace('⚑ ', '') ?? '', me = e.side === 0, k = e.n > 1 ? `${e.n} coffres` : 'un coffre'; H.say(e.t === 'chargé' ? (me ? (s === this.g.p ? 'Coffre à bord ! Ramenez-le à votre mouillage' : `${n} a chargé un coffre`) : `L’ennemi a chargé un coffre : ${n}`) : e.t === 'repêché' ? (me ? 'Coffre repêché !' : `L’ennemi repêche un coffre : ${n}`) : e.t === 'perdu' ? 'Un coffre flotte sur l’eau, il est à prendre !' : me ? `${k[0].toUpperCase() + k.slice(1)} à l’abri !` : `L’ennemi met ${k} à l’abri`, me ? 1 : e.t === 'perdu' ? 1 : 2); }
  sees(s: PShip) { return s.side === 0 || !s.alive || this.seenIds.has(s.id); }
  draw(dt: number) { this.decor?.draw(dt); }
  map(x: CanvasRenderingContext2D, to: (x: number, z: number) => [number, number], k: number) { this.decor?.map(x, to, k); }
  pause(panel: HTMLElement) { this.on.pause(panel); }
  /** Texte d'aide des commandes, pour la pause. */
  get tips() { const K = this.g.g.profile.settings.keys; return view.touch ? 'Pouce gauche : la barre. Glissement à droite : le regard et la visée. Touchez « Ordres » en haut pour commander la flotte.' : `${keyName(K.gauche)} et ${keyName(K.droite)} : barre. ${keyName(K.plus)} et ${keyName(K.moins)} : voiles. ${keyName(K.feu)} : feu. 1 à 3 : projectiles. 4 à 6, 8${this.ile ? ' et 9' : ''} : ordres à la flotte. 7 : changer de navire.`; }
  // ------- Ordres -------
  get order_() { return this.state?.a[3] ?? 'attaque'; }
  order(c: Cmd) {
    const g = this.g, H = g.hud, S = this.state?.a[2] ?? 0; if (S > 0) { H.say(`La flotte est désorganisée, ordres dans ${S} s`, 0); return; } const T = c === 'cible' ? g.lock ?? this.w.ships.filter(s => s.side === 1 && s.alive && this.sees(s)).sort((a, b) => a.pos.distanceTo(g.p.pos) - b.pos.distanceTo(g.p.pos))[0] ?? null : null; if (c === 'cible' && !T) { H.say('Aucun ennemi en vue', 0); return; }
    if (this.rules) this.rules.order(0, c, T); else this.link.send({ k: 'ordre', c, t: T?.id ?? 0 }); if (this.state) this.state.a[3] = c; H.say(T ? `Toute la flotte sur : ${T.name}` : NEW.find(n => n.c === c)?.say ?? ORDERS[c as 'attaque'].say, 1);
  }
  board(s: PShip) { if (this.rules) { if (!this.rules.take(0, s)) return; } else { this.link.send({ k: 'prendre', id: s.id }); this.want = s.id; this.wantT = 2; } const old = this.g.p; if (this.mirror) old.helm = 0; this.g.board(s); this.g.hud.choose(null); this.g.hud.say(`Vous commandez : ${s.name}`, 1); }
  yield() { if (this.rules) this.rules.yield(0); else this.link.send({ k: 'abandon' }); }
  /** Fin de manche, dite une seule fois, quelques secondes après le dernier coup. */
  over(dt: number): number { const d = this.state; if (!d || d.w < 0) return 0; this.g.hud.ended = true; if (!this.endT) { this.g.hud.say(d.w === 0 ? 'Manche gagnée !' : 'Manche perdue', d.w === 0 ? 1 : 2); setTimeout(() => { if (!this.done) this.on.end(d.w === 0, d.y); }, 3800); } this.endT += dt + 1e-3; return d.w === 0 ? 1 : -1; }
  // ------- Messages de l'autre appareil -------
  frame(b: ArrayBuffer) { this.mirror?.onFrame(b); }
  /** Rien de ce qui arrive n'est cru sur parole : l'ami ne commande que ses navires. */
  recv(m: any) {
    if (m.k === 'p') { this.mirror?.onPacket(m.p as Packet); return; } const r = this.rules, w = this.w; if (!r || this.done) return; const S = r.side[1], s = S.helm, by = (i: any) => w.ships.find(q => q.id === i) ?? null;
    if (m.k === 'ordre') { if (['attaque', 'suivre', 'cible', 'repli', 'ile'].includes(m.c)) r.order(1, m.c, by(m.t)); return; } if (m.k === 'prendre') { const q = by(m.id); if (q) r.take(1, q); return; } if (m.k === 'abandon') { r.yield(1); return; } if (!s?.alive || this.frozen) return;
    if (m.k === 'barre' && Array.isArray(m.m) && m.m[0] === s.id) { s.helm = num(m.m[1], -1, 1); s.sail = [0, 0.5, 1].includes(m.m[2]) ? m.m[2] : s.sail; s.repair = !!m.m[3]; }
    else if (m.k === 'feu' && Array.isArray(m.aim) && m.ammo in AMMO) { const t = m.aim[0] ? by(m.aim[0]) : null; if (m.aim[0] && !t) return; const L = t ? 80 : 5000, a: Aim = { ship: t, x: num(m.aim[1], -L, L), y: num(m.aim[2], -60, 120), f: num(m.aim[3], -L, L) }; w.broadside(s, m.side ? 1 : 0, a, m.ammo as Ammo, num(m.err, 0.75, 1)); }
    else if (m.k === 'harpon') { const t = by(m.to); if (t && t !== s && !t.lost) w.hook(s, t); } else if (m.k === 'couper') w.cut(s);
  }
}
/** Ce que l'écran attend de la guerre totale (voir pirate/war.ts), rempli par la partie à deux. */
class War {
  reserve = [[], []]; line = 16; pick = 0; private away = 0; total: number;
  constructor(private d: Duel) { this.total = d.o.fleets[d.master ? 1 : 0].ships.length; }
  get tags() { return this.d.tags; } get order() { return this.d.order_; }
  up(side: number) { return this.d.w.ships.filter(s => s.side === side && s.alive); } left(side: 0 | 1) { return this.up(side).length; }
  choices() { const p = this.d.g.p, val = (s: PShip) => s.gunsOk * (1 - s.flood) * (0.4 + 0.6 * s.rig) * (0.4 + (0.6 * s.crew) / s.spec.crew) - s.pos.distanceTo(p.pos) * 0.02; return this.up(0).filter(s => s !== p).sort((a, b) => val(b) - val(a)); }
  take(s: PShip) { if (!s.alive || s === this.d.g.p) return; this.pick = 0; this.d.board(s); }
  set(o: Cmd) { this.d.order(o); }
  /** Rend 1 ou -1 quand la manche est finie. Navire perdu : choix d'un autre, comme en guerre totale. */
  step(dt: number): number {
    const g = this.d.g, e = this.d.over(dt); if (e) return e; if (g.p.alive) { this.away = 0; return 0; } const L = this.choices(); if (!L.length) return 0; this.away += dt; if (this.away < 2.2) return 0; if (!this.pick) { this.pick = 9; g.hud.choose(L.slice(0, 4)); } else if ((this.pick -= dt) <= 0) this.take(L[0]); return 0;
  }
}
