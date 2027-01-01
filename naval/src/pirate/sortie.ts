// Aventure : une sortie en mer. Le déroulé vient de chapitres.ts ; ici, les règles communes : étapes, port où l'on peut toujours rentrer,
// voyage, rencontres, prises au harpon. On gagne en obtenant le résultat demandé, quelle que soit la façon. Aucun affichage.
import { Rng, TAU, clamp } from '../sim/core';
import type { Chapter, Stage } from './chapitres';
import { ALL } from './fleet';
import { FORT, Fort } from './fort';
import { GENS, type Line } from './gens';
import { Epaves } from './epaves';
import { Large } from './large';
import { GUARD, HOME_R, KEEP, LIEUX, type Region } from './monde';
import type { Home, Mission } from './quest';
import { COFFER, type Muster } from './saga';
import type { PShip, PWorld } from './sim';
import type { Armada } from './war';

/** Prise au harpon : secondes à tenir un navire qui ne peut plus manœuvrer, pour nous puis pour eux ; voilure et barre sous lesquelles il est impuissant. */
export const GRAB = { us: 9, them: 14, /** un navire à protéger tient plus longtemps : on a le temps de venir */ kept: 45, rig: 0.34, steer: 0.15 };
/** Voyage : vitesse ajoutée, au plus, quand aucun ennemi n'est à cette distance (m) ; le lieu s'anime quand on en est à `near`, ou à `spot` d'un de ses navires. */
const TRIP = { more: 1.7, calm: 520, near: 390, spot: 320 };
/** Ce que chaque échec sur un chapitre enlève à l'adversaire, trois fois au plus. */
const EASE = 0.13;
/** Impuissant : plus de mâts ou plus de gouvernail. La taille ne compte pas. */
const de = (v: string) => (/^[aeiouéèh]/.test(v) ? 'd’' : 'de ') + v;
/** La terre cache-t-elle b à a ? */
export function hidden(L: PWorld['land'], a: { x: number; z: number }, b: { x: number; z: number }) { if (L.empty) return false; const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 14); for (let i = 1; i < n; i++) if (L.depth(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n) < -5) return true; return false; }
/** Autour du port, on n'accoste pas tant qu'un ennemi en état de nuire est à cette distance (m). */
export const PORT = 300;
export const helpless = (s: PShip) => s.rig < GRAB.rig || s.steer < GRAB.steer;
/** Hors de combat, de n'importe quelle manière : coulé, rendu, pris à l'abordage ou au harpon. */
export const done = (s: PShip) => !s.alive || s.side !== 1;
export type Spot = Home;
export type Setup = { w: PWorld; war: Armada; me: () => PShip; region: Region; seed: number; fails?: number; twist?: number; muster?: Muster | null; fort?: Fort | null; /** trajet complet depuis le port, avec ses rencontres (ordinateur) */ trip?: boolean; touch?: boolean; /** secondes gagnées par nos harpons (chantier.ts) */ grip?: number; /** le colosse du port fait trembler les canonniers du roi */ dread?: boolean; /** nom du bateau du joueur, à la place de « La Puce » dans les répliques */ name?: string; /** mission accomplie, la mer reste ouverte : on pille, et on rentre quand on veut */ loose?: boolean; /** les prises se vendent mieux (deuxième quai) */ rich?: number; /** la caisse du roi : ce qu'elle doit payer, et ce qu'il en advient */ crown?: { plan: string; take(): void; pay(): void } };

/** Le navire du joueur, au port ou près du lieu, tourné vers lui. Sur téléphone (`near`), on part plus près. */
export function launch(w: PWorld, ch: Chapter, R: Region, near: boolean, [id, name]: [string, string] = [ch.hull, 'La Puce']) { const h = R.home, l = Math.hypot(h.x, h.z), dry = (d: number) => !w.land.empty && w.land.depth((h.x / l) * d, (h.z / l) * d) < 12; let d = Math.min(l, ch.from ?? (near ? 380 : l)); for (let k = 0; k < 20 && dry(d); k++) d *= 0.93; return w.add(id, 0, name, (h.x / l) * d, (h.z / l) * d, Math.atan2(-h.x, h.z)); }
/** Le fort de la Passe, ou la batterie de notre port. Les murs du roi cèdent plus vite qu'en guerre totale : on y va avec peu de navires. */
export function bastion(w: PWorld, ch: Chapter, R: Region, /** remparts bâtis */ walls = false) { if (!ch.keep && !ch.guard) return null; const king = !!ch.keep, p = R.to(king ? KEEP : GUARD), f = new Fort(w, p.x, p.z, king ? 1 : 0, king ? 0 : 2, king ? 'Fort de la Passe' : 'Batterie du port'); if (king) { f.core *= 0.6; for (const b of f.bays) b.wound = FORT.wall * 0.4; } else if (walls) f.core *= 1.6; return f; }

export class Sortie implements Mission {
  id: string; title: string; intro: string; goal = ''; limit = 0; time = 0; reward = 0; cues: Mission['cues'] = []; over: Mission['over'] = null; marks: PShip[] = [];
  /** destination du moment */ spot: Spot | null = null; home: Spot | null; voice: NonNullable<Mission['voice']> | null = null; /** rentré au port avant la fin : ni gagné, ni perdu */ fled = false; /** coffres ramassés en route */ found = 0; /** temps limité de l'étape, sinon nul */ until: number | null = null; /** avancée, écrite par l'étape */ note = '';
  readonly w: PWorld; readonly war: Armada; readonly r: Rng; /** variante du jour : une surprise différente d'une fois à l'autre */ readonly twist: number; readonly fort: Fort | null; readonly touch: boolean;
  /** butin à ramasser et à bord */ readonly loot: Epaves; /** la vie de la mer entre les missions (ordinateur) */ readonly sea: Large | null = null; /** rentré sans avoir commencé la mission : une simple sortie en mer */ roam = false; /** mission accomplie, on est libre de rester ou de rentrer */ won: { title: string; text: string } | null = null; private hold = 0;
  private stages: Stage[]; private n = -1; private talk: Line[] = []; private hush = 1.5; private held = new Map<PShip, { t: number; said: boolean }>(); private left0 = false; private inT = 0; private lostT = 0; private memo = new Map<string, number>(); private pace = 0; private fun: Encounter | null = null; /** en route : ce qui attend sur place, figé jusqu'à l'arrivée */ private way: { goal: string; spot: Spot | null; marks: PShip[]; talk: Line[]; pins: { s: PShip; x: number; z: number }[] } | null = null; private lostSea = false;
  constructor(readonly ch: Chapter, readonly o: Setup) {
    this.id = ch.id; this.title = ch.title; this.intro = ch.intro; this.w = o.w; this.war = o.war; this.r = new Rng(o.seed * 7 + 5); this.r.next(); this.r.next(); this.twist = o.twist ?? 0; this.fort = o.fort ?? null; this.touch = !!o.touch; const h = o.region.home; this.home = { ...h, r: HOME_R, name: 'Notre île' }; o.w.grab = true; this.loot = new Epaves(o.w, o.rich ?? 1, (m, l) => this.tell(m, l));
    if (o.trip && Math.hypot(h.x, h.z) > 620 && ch.from === undefined) this.fun = new Encounter(this, o.crown && this.r.chance(0.45) ? 1 : this.r.int(0, 3), 0); this.stages = ch.stages(this); const had = new Set(o.w.ships); this.next(); if (o.trip && ch.from === undefined && this.me.pos.length() > TRIP.near + 60) this.depart(had); if (o.trip && o.loose) this.sea = new Large(this);
  }
  get me() { return this.o.me(); }
  get live() { return this.marks.filter(s => s.alive && !s.out); }
  get left() { return this.until === null ? Infinity : Math.max(0, this.until - this.time); }
  get clock() { if (this.until === null) return ''; const t = Math.ceil(this.left); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  get progress() { return this.note || this.goal; }
  /** Adversaire adouci après des échecs : de 1 à 0,6. */ get ease() { return (1 - EASE * Math.min(3, this.o.fails ?? 0)) * (this.o.dread ? 0.92 : 1); }
  // ------- Ce dont les chapitres se servent -------
  /** Annonce à l'écran. */ tell(msg: string, lvl: 0 | 1 | 2 = 1) { this.cues.push({ msg, lvl }); }
  /** Un personnage parle ; les répliques attendent leur tour. */ say(...L: Line[]) { this.talk.push(...L); }
  /** Une seule fois par sortie. */ once(k: string) { if (this.memo.has(k)) return false; this.memo.set(k, this.time); return true; }
  /** Vrai `t` secondes après le premier appel. */ after(k: string, t: number) { if (!this.memo.has(k)) this.memo.set(k, this.time); return this.time - this.memo.get(k)! >= t; }
  dist(s: { x: number; z: number } | PShip, q: PShip = this.me) { const p = 'pos' in s ? s.pos : s; return Math.hypot(p.x - q.pos.x, p.z - q.pos.z); }
  /** Un point de la carte, dans le repère de la mer. */ at(x: number, z: number) { return this.o.region.to({ x, z }); }
  private put(side: 0 | 1, id: string, name: string, x: number, z: number, h: number) { const s = this.war.add(side, ALL.find(q => q.id === id)!, x, z, h); s.name = name; return s; }
  /** Un navire du roi. `skill` : dispersion de ses tirs (grand, il vise mal) ; `soft` : part des dégâts qu'il subit. */
  foe(id: string, name: string, x: number, z: number, h = Math.atan2(this.me.pos.x - x, -(this.me.pos.z - z)), o: { skill?: number; soft?: number; lag?: number; wait?: boolean; to?: { x: number; z: number }; pace?: number } = {}) {
    const s = this.put(1, id, name, x, z, h), e = this.ease, a = s.ai!; a.skill = (o.skill ?? a.skill) / e; s.lag = (o.lag ?? s.lag) / e; s.guard = (o.soft ?? 1.15) / e; if (o.wait) { a.order.wait = true; s.u = 0; s.sail = s.set = 0; } if (o.to) { a.order.to = o.to; a.order.pace = o.pace ?? 0.5; }
    this.war.size++; if (!o.to) { this.o.muster?.enlist(s); /* sa force vient du chapitre, pas des batailles passées */ s.drill = s.stout = 0; } return s;
  }
  /** Un ami qui se bat à nos côtés. */ ally(id: string, name: string, x: number, z: number, h = this.me.heading) { const s = this.put(0, id, name, x, z, h); s.guard = 0.6; s.lag = 1.8; this.o.muster?.enlist(s); return s; }
  /** Un bateau à protéger ou à attendre : il ne se commande pas. */ civil(id: string, name: string, x: number, z: number, h: number, to: { x: number; z: number }, pace = 0.5) { const s = this.put(0, id, name, x, z, h); s.guard = 0.45; s.ai!.order.to = to; s.ai!.order.pace = pace; return s; }
  /** Réveille un navire à l'affût, ou libère de sa route. */ wake(s: PShip) { if (!s.ai) return; s.ai.order.wait = false; s.ai.order.to = null; s.sail = 1; }
  /** Ennemi réveillé qui voit le point `p` à moins de `d` mètres : une île ou un rocher suffit à cacher. */
  threat(p: { x: number; z: number }, d: number) { /* devant notre port, ou tout près, la terre ne suffit pas : on les voit rôder */ const port = !!this.home && Math.hypot(p.x - this.home.x, p.z - this.home.z) < this.home.r + 40; const L = this.w.land; let best: PShip | null = null, b = d; for (const s of this.w.ships) { if (s.side !== 1 || !s.alive || s.fuse || s.ai?.order.wait || !s.ai || helpless(s)) continue; const k = Math.hypot(s.pos.x - p.x, s.pos.z - p.z); if (k < b && (port || k < 120 || !hidden(L, s.pos, p))) { b = k; best = s; } } return best; }
  /** Décharger, charger, accoster : il faut être sur place, presque arrêté, et sans ennemi à portée. Rend l'avancée, de 0 à 1. */
  unload(dt: number, what: string, need: number, clear = 230) {
    const s = this.spot; if (!s) return 0; const k = this.hold / need, me = this.me; if (this.dist(s) > s.r) { this.note = `${s.name} : ${Math.round(this.dist(s))} m${k > 0 ? `, ${what} fait à ${Math.round(k * 100)} %` : ''}`; return k; }
    const e = this.threat(me.pos, clear) ?? this.threat(s, clear); if (e) { this.menace(e, what); return k; }
    if (Math.abs(me.u) > 4) { this.note = `Trop vite pour ${what} : serrez les voiles`; return k; } this.hold += dt; this.note = `On est en train ${de(what)} : encore ${Math.max(0, Math.ceil(need - this.hold))} s`; return this.hold / need;
  }
  /** Dit clairement ce qui empêche de finir, et ce qu'il reste à faire. */
  private menace(e: PShip, what: string) { const n = this.w.ships.filter(s => s.side === 1 && s.alive && !s.fuse && s.ai && !s.ai.order.wait && !helpless(s) && this.dist(s) < 700).length; this.note = `Impossible ${de(what)} : ${n > 1 ? `${n} ennemis rôdent encore` : `${e.name} rôde encore`}, à ${Math.round(this.dist(e))} m. Coulez, capturez ou semez`; if (this.once('trop près')) this.say(['nine', 'Pas sous leurs canons ! Coulez-les, capturez-les, ou attirez-les plus loin et revenez sans eux.']); }
  /** Fin choisie par le joueur, une fois la mission accomplie. Faux si un ennemi est trop près. */
  leave() { if (!this.won || this.over || !this.me.alive) return false; if (this.threat(this.me.pos, 350)) { this.tell('Un ennemi est trop près pour rentrer tranquillement', 1); return false; } this.moored(); return true; }
  private moored() { const o = this.won!; this.finish(true, o.title, `${o.text}${this.loot.haul ? ` Butin ramassé en mer : ${this.loot.haul} pièces.` : ''}`); }
  /** La mission est accomplie, mais la mer reste ouverte. */
  private free(title: string, text: string) { this.won = { title, text }; this.until = null; this.marks = []; this.spot = this.home; this.goal = 'Mission accomplie. Rentrez au port quand vous voulez'; this.note = ''; this.hold = 0; this.inT = 0; this.tell('Mission accomplie !', 1); this.say(['nine', this.loot.left() ? 'C’est fait, capitaine. Il y a des caisses à l’eau : on les prend en passant, ou on rentre tout de suite. Comme vous voulez.' : 'C’est fait, capitaine. On rentre quand vous voulez.']); if (this.o.trip && !this.fun && this.home && this.dist(this.home) > 700) this.fun = new Encounter(this, this.o.crown && this.r.chance(0.5) ? 1 : this.r.int(0, 3), this.dist(this.home)); }
  private loose(dt: number): number {
    const H = this.home, me = this.me, n = this.loot.left(); if (!me.alive) { this.lostT += dt; if (this.lostT < 3) return 0; const k = this.loot.sink(), o = this.won!; return this.finish(true, o.title, `${o.text} Mais vous avez coulé après la mission${k ? `, avec ${k} pièces à bord` : ''}.`); }
/* c'est le retour qui finit la mission ; les caisses sont un bonus, jamais une condition */ this.note = `Rentrez au port pour finir${this.loot.haul ? `. Butin à bord : ${this.loot.haul} pièces` : ''}${n ? `. En bonus, si vous voulez : ${n} prise${n > 1 ? 's' : ''} à ramasser` : ''}`; if (!H || this.dist(H) > H.r) { this.inT = 0; return 0; }
    const e = this.threat(H, PORT); if (e) { this.inT = 0; this.menace(e, 'accoster'); return 0; } this.note = 'On accoste'; if ((this.inT += dt) < 1.5) return 0; this.moored(); return 1;
  }
  get region() { return this.o.region; }
  end(win: boolean, title: string, text: string) { if (win && this.o.loose && !this.over) { /* déjà amarré au port : la sortie est finie */ const H = this.home, at = !!H && this.dist(H) < H.r; if (!at) { if (!this.won) this.free(title, text); return 0; } } return this.finish(win, title, text); }
  private finish(win: boolean, title: string, text: string) { if (!this.over) { this.over = { win, title, text }; this.found += this.loot.chests; this.reward = win ? (this.ch.chests + this.found) / 3 : 0; this.spot = null; } return win ? 1 : -1; }
  private next() { const s = this.stages[++this.n]; if (!s) return; this.hold = 0; this.marks = []; this.spot = null; this.until = null; this.note = ''; this.goal = s.goal; s.start?.(this); if (this.n) this.tell(this.goal, 1); }
  // ------- Le trajet -------
  /** Le lieu attend : ses navires ne bougent pas, son histoire commence à l'arrivée. */
  private depart(had: Set<PShip>) { const name = LIEUX[this.ch.place].name; this.way = { goal: this.goal, spot: this.spot, marks: this.marks, talk: this.talk, pins: this.w.ships.filter(s => !had.has(s) && this.dist(s) > 200).map(s => ({ s, x: s.pos.x, z: s.pos.z })) }; this.goal = `Cap sur ${name.replace(/^L(?=[ae’])/, 'l')}`; this.spot = { x: 0, z: 0, r: TRIP.near, name }; this.marks = []; this.talk = []; }
  /** Vrai tant qu'on est en route. */
  private sail() {
    const W = this.way; if (!W) return false; const me = this.me; for (const s of this.w.ships) if (s.side === 0 && s.ai && s !== me && !s.ai.order.to && !W.pins.some(p => p.s === s) && !this.sea?.ships.some(q => q.s === s)) s.ai.order.follow = me; for (const p of W.pins) { p.s.pos.x = p.x; p.s.pos.z = p.z; p.s.u = 0; }
    if (me.pos.length() > TRIP.near && !W.pins.some(p => this.dist(p.s) < TRIP.spot || p.s.lastHit > 0)) { this.note = `${this.spot!.name} : ${Math.round(me.pos.length() / 10) * 10} m`; return true; }
    this.sea?.clear(); this.w.hub.x = this.w.hub.z = 0; this.way = null; this.goal = W.goal; this.spot = W.spot; this.marks = W.marks; this.talk.push(...W.talk); this.note = ''; for (const { s } of W.pins) if (!s.ai?.order.wait) { s.u = 4; s.sail = Math.max(s.sail, 0.5); } this.tell(this.goal, 1); return false;
  }
  // ------- Déroulement -------
  /** 1 gagné, -1 perdu ou rentré, 0 en cours. Mène aussi la bataille. */
  step(dt: number): number {
    this.war.step(dt); if (this.over) return this.over.win ? 1 : -1; const way = this.sail(); if (!way) this.time += dt; this.speak(dt); this.ropes(dt); this.loot.step(dt, this.me, !!this.threat(this.me.pos, 150)); this.fun?.step(); if (this.sea && (way || this.won || this.ch.from === undefined && this.me.pos.length() > 700)) { this.sea.step(dt); this.edge(); } else if (this.sea) this.w.hub.x = this.w.hub.z = 0; if (!this.over) this.travel(dt); if (way) return this.me.alive ? this.shelter(dt, false) : this.wrecked(dt); if (!this.sea) this.edge(); if (this.won) return this.loose(dt);
    const s = this.stages[this.n], res = s.step?.(this, dt), o = this.over as Mission['over']; if (o) return o.win ? 1 : -1; if (res) return res; if (s.done(this)) { if (this.n + 1 >= this.stages.length) return this.end(true, this.ch.end[0], this.ch.end[1]); this.next(); return 0; }
    if (this.until !== null && this.left <= 0 && s.late) return this.end(false, s.late[0], s.late[1]);
    if (!this.me.alive) return this.wrecked(dt); this.lostT = 0;
    return this.shelter(dt, !!s.home);
  }
  /** Le butin à bord coule avec le navire. */ private drowned() { this.loot.sink(); return 0; }
  private wrecked(dt: number) { this.lostT += dt; return this.lostT > 3 ? this.drowned() || this.end(false, 'Navire perdu', 'On vous repêche, vous et une partie de l’équipage. L’histoire continue.') : 0; }
  /** Au large de tout : on le dit une fois. */ private edge() { const p = this.me.pos, off = Math.min(p.length(), this.home ? this.dist(this.home) : 1e9) > 2300; if (off && !this.lostSea) this.say(['nine', 'Il n’y a que de l’eau par là, capitaine. Regardez la carte.']); this.lostSea = off; }
  private speak(dt: number) { this.hush -= dt; if (this.hush > 0 || !this.talk.length || this.voice?.line) return; const [who, t, mood] = this.talk.shift()!; this.voice = { who: GENS[who], line: { t: t.replaceAll('La Puce', this.o.name ?? 'La Puce'), mood: mood ?? 'fier' } }; this.hush = 3 + t.length * 0.045; }
  /** Le port reste ouvert : y revenir met fin à la sortie, sans rien perdre. */
  private shelter(dt: number, asked: boolean) {
    const H = this.home; if (!H || !this.me.alive || asked) return 0; const d = this.dist(H); if (!this.left0) { this.left0 = d > H.r + 70; return 0; } if (d > H.r) { this.inT = 0; return 0; }
    if (this.way && this.sea) { /* rien n'était commencé : on rentre quand on veut, avec ce qu'on a trouvé */ if ((this.inT += dt) < 1.5) return 0; this.fled = this.roam = true; this.loot.haul += this.loot.chests * COFFER; this.loot.chests = 0; return this.end(false, 'Retour au port', `${this.loot.haul ? `Vous rapportez ${this.loot.haul} pièces.` : 'Une belle promenade, les cales vides.'} La mission vous attend toujours, quand vous voudrez.`); } if (!this.inT) this.tell('Restez au port quelques secondes pour rentrer. La mission vous attendra', 1); if ((this.inT += dt) < 5) return 0; this.fled = true; return this.end(false, 'Rentré au port', 'Vous avez sauvé le navire et l’équipage. On repartira quand vous serez prêt.');
  }
  /** Rien autour : le voyage est plus rapide, pour nous et ceux qui nous suivent. */
  private travel(dt: number) {
    const w = this.w, p = this.me, free = p.alive && p.sail > 0.4 && /* on ne traverse pas le port sans s'arrêter */ !(this.home && this.dist(this.home) < 190) && w.time - p.lastHit > 8 && !w.forts.some(f => f.side === 1 && !f.fallen && Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < TRIP.calm) && !w.linked(p).length && !w.ships.some(s => s.side > 0 && s.alive && this.dist(s) < TRIP.calm) && !(w.kraken && w.kraken.mode !== 'guette' && w.kraken.mode !== 'fini'); this.pace = clamp(this.pace + (free ? dt * 0.25 : -dt * 0.8), 0, 1); if (this.pace <= 0) return;
    for (const s of w.ships) if (s === p || (s.side === 0 && s.ai?.order.follow === p && s.alive)) { const k = s.u * TRIP.more * this.pace * dt, x = s.pos.x + s.fx * k, z = s.pos.z + s.fz * k; if (w.land.empty || w.land.depth(s.pos.x + s.fx * (s.spec.L + 25), s.pos.z + s.fz * (s.spec.L + 25)) > s.spec.T + 6) { s.pos.x = x; s.pos.z = z; } }
  }
  /** Un navire sans mâts ou sans gouvernail, tenu au harpon assez longtemps, est pris. La règle vaut dans les deux sens, et pour toutes les tailles. */
  private ropes(dt: number) {
    const w = this.w, on = new Map<PShip, PShip>(); for (const q of w.ropes) if (q.state === 'prise' && !q.dead) { const { from: a, to: b } = q; if (a.side === b.side || !a.alive || !b.alive || a.fuse || b.fuse) continue; /* la prise est toujours l'impuissant des deux */ if (helpless(b) && !helpless(a)) on.set(b, a); else if (helpless(a) && !helpless(b)) on.set(a, b); }
    for (const [s] of this.held) if (!on.has(s)) this.held.delete(s);
    for (const [s, by] of on) { const h = this.held.get(s) ?? { t: 0, said: false }, need = s.side ? GRAB.us - (by === this.me ? this.o.grip ?? 0 : 0) : this.marks.includes(s) ? GRAB.kept : GRAB.them, me = this.me; h.t += dt; this.held.set(s, h); if (!h.said) { h.said = true; if (s === me) this.tell(`${by.name} vous tient ! Coupez les cordes ou vous êtes pris`, 2); else if (by === me) this.tell(`${s.name} ne peut plus manœuvrer : tenez-le au harpon !`, 1); else if (this.marks.includes(s) && !s.side) this.tell(`${by.name} emporte ${s.name} ! Chassez-le`, 2); }
      if (h.t < need) continue; this.held.delete(s); s.struck = true; s.sail = 0; s.sunkBy = by; w.emit({ t: 'rend', ship: s }); w.note(s, `est pris au harpon par ${by.name}`, 2); w.cut(s); }
  }
}
const boatTier = (s: PShip) => (s.spec.L > 18 ? 1 : 0);
/** Ce qu'on croise en route, sur ordinateur : une seule chose par sortie, jamais obligatoire. */
class Encounter {
  readonly x: number; readonly z: number; private ship: PShip | null = null; private over = false; private said = false;
  constructor(private S: Sortie, private kind: number, /** au retour : distance du port ; 0 à l'aller */ back: number) {
    const me = S.me.pos, H = S.home!, h = back ? { x: H.x - me.x, z: H.z - me.z } : H, k = S.r.range(0.45, 0.58), l = Math.hypot(h.x, h.z), side = S.r.chance(0.5) ? 1 : -1; let off = 70 * side; const ox = back ? me.x : 0, oz = back ? me.z : 0, free = (o: number) => S.w.land.empty || S.w.land.depth(ox + h.x * k + (h.z / l) * o, oz + h.z * k - (h.x / l) * o) > 14; if (!free(off)) off = -off; if (!free(off)) off = 0; this.x = ox + h.x * k + (h.z / l) * off; this.z = oz + h.z * k - (h.x / l) * off;
    if (kind === 1) { /* l'or des impôts part pour Fort-Royal : c'est lui qui paie les ouvrages du roi */ const to = S.o.crown ? S.at(LIEUX.royal.x, LIEUX.royal.z) : { x: this.x + 3000 * side, z: this.z + 900 }; this.ship = S.foe('goelette', S.o.crown ? 'La Caisse du roi' : 'Marchand égaré', this.x, this.z, Math.atan2(to.x - this.x, -(to.z - this.z)), { skill: 6, soft: 1.7, to, pace: 0.3 }); this.ship.gold = 2; if (S.o.crown && boatTier(S.me) > 0) S.foe('chaloupe', 'Escorte de la caisse', this.x + 45 * side, this.z + 25, 0, { skill: 6.5, lag: 4.4, soft: 1.9, to: { x: to.x + 45 * side, z: to.z + 25 }, pace: 0.36 }); } else if (kind === 2) this.ship = S.civil('chaloupe', 'Barque de pêche', this.x, this.z, 0, { x: h.x, z: h.z }, 0.4);
  }
  step() {
    if (this.over) return; const S = this.S, d = this.ship ? S.dist(this.ship) : S.dist(this); if (d < 330 && !this.said) { this.said = true; if (this.kind === 1) S.say(S.o.crown ? ['nine', `L’or des impôts, en route pour Fort-Royal. ${S.o.crown.plan ? `C’est avec ça que le roi veut bâtir ${S.o.crown.plan}.` : 'C’est comme ça que le roi s’enrichit.'} On le prend, ou on file.`] : ['nine', 'Un marchand tout seul, là. On le prend au passage, ou on file. Les deux me vont.']); else if (!this.kind || this.kind === 3) S.say(['nine', 'Des caisses flottent devant. Passez dessus, on les ramassera.']); }
    if (this.kind === 2) { if (d < 130) { this.over = true; S.say(['pecheur', S.ch.hint?.[S.twist] ?? 'Bonne pêche à vous. Le roi patrouille partout, ces temps-ci.']); } return; }
    if (this.ship) { if (!this.ship.alive || this.ship.side !== 1) { this.over = true; if (S.o.crown) { S.o.crown.take(); S.tell('L’or des impôts n’arrivera pas au roi', 1); } } else if (S.o.crown && S.dist(this.ship.ai?.order.to ?? this.ship, this.ship) < 180) { this.over = true; this.ship.out = true; S.o.crown.pay(); S.tell('L’or des impôts est arrivé à Fort-Royal', 1); } return; }
    if (d < 420) { this.over = true; S.loot.spill(this.x, this.z, 3, 60, 1); }
  }
}
