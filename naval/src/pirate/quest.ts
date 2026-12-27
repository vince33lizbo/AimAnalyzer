// Guerre totale pirate : l'objectif de la bataille, son scénario et son temps limité. Les deux flottes entières se battent autour. Aucun affichage ici.
import { Rng } from '../sim/core';
import type { Isle } from '../sim/terrain';
import type { PConfig } from './game';
import { type Cove, RAID, type RaidEvent, Razzia, type Spot, cove } from './razzia';
import { type PShip, type PWorld, lure } from './sim';
import type { Speaker } from './rival';
import { captain, hasCaptain } from './tales';
import type { Armada } from './war';

export type QuestId = 'convoi' | 'butin' | 'amiral' | 'sauvetage' | 'blocus' | 'tenir';
/** `limit` : durée au plus, en secondes. */
export const QUESTS: Record<QuestId, { name: string; goal: string; limit: number }> = {
  convoi: { name: 'Piller le convoi', goal: 'Coulez les marchands du roi avant qu’ils ne s’échappent', limit: 300 },
  butin: { name: 'Le trésor de l’île', goal: 'Débarquez, prenez les coffres du roi et ramenez-les au mouillage', limit: 510 },
  amiral: { name: 'Couler l’amiral', goal: 'Coulez le navire amiral avant qu’il ne s’échappe', limit: 330 },
  sauvetage: { name: 'Sauver un des nôtres', goal: 'Gardez-le à flot jusqu’à ce que le vent le sorte de là', limit: 270 },
  blocus: { name: 'Briser le blocus', goal: 'Coulez assez de navires du roi avant la marée', limit: 285 },
  tenir: { name: 'Tenir la passe', goal: 'Résistez en nombre inférieur jusqu’à la marée', limit: 270 },
};
const IDS = Object.keys(QUESTS) as QuestId[], CARGO = 5;
/** Objectif d'une bataille : celui choisi, sinon tiré au sort, jamais deux fois de suite le même. */
export function draw(c: Pick<PConfig, 'seed' | 'quest'>, last: QuestId | null = null): QuestId { if (c.quest) return c.quest; const L = IDS.filter(q => q !== last), r = new Rng(c.seed * 11 + 5); r.next(); r.next(); return r.pick(L); }
/** Îles qui laissent la route libre au convoi ; nul : le lieu habituel. */
export function shores(id: QuestId, seed: number): Isle[] | null { if (id !== 'convoi') return null; const I = (x: number, z: number, r: number, h: number, s: number): Isle => ({ x, z, r, h, seed: s, kind: 'tropical' }); return [I(1080, 420, 400, 150, 3 + (seed % 5)), I(-1130, 480, 430, 170, 11 + (seed % 7)), I(80, -1330, 540, 210, 17)]; }
/** L'île au trésor, sur un flanc, un peu du côté du roi ; nul pour les autres objectifs. */
export const lair = (id: QuestId, seed: number): Cove | null => (id === 'butin' ? cove(seed % 2 ? -470 : 470, -140, seed) : null);
/** Nom à mettre dans une phrase : « l’amiral de Grandmorgue », « HMS Lyme ». */
export const nom = (s: PShip) => s.name.replace(/^A(?=mirale? )/, 'l’a'), elle = (s: PShip) => /^Amirale /.test(s.name);
const big1 = (t: string) => t[0].toUpperCase() + t.slice(1), who = (s: PShip | undefined) => (s && hasCaptain(s.spec.id) ? captain(s) : null);

/** Ce que l'écran montre d'un but de bataille, et ce que la partie lui demande. */
export interface Mission { id: string; title: string; intro: string; goal: string; limit: number; /** secondes restantes, puis en clair */ left: number; clock: string; progress: string; /** navires au cœur du but, et ceux encore en jeu */ marks: PShip[]; live: PShip[]; reward: number; cues: { msg: string; lvl: 0 | 1 | 2 }[]; over: { win: boolean; title: string; text: string } | null; /** lieu où aller, en doré */ spot?: Home | null; /** où rentrer : repère vert à l'écran, ancre sur la carte ; c'est la mission qui juge l'arrivée */ home?: Home | null; /** quelqu'un parle : portrait et bulle ; l'écran prend `line` */ voice?: Speaker | null; /** trésor à terre */ raid?: Razzia | null; step(dt: number): number }
/** Lieu à rejoindre, et rayon où l'on est arrivé. */
export interface Home { x: number; z: number; r: number; name: string }
export class Quest implements Mission {
  title = ''; intro = ''; /** consigne, en une phrase */ goal: string; limit: number; time = 0; /** navires au cœur de l'objectif */ marks: PShip[] = []; over: { win: boolean; title: string; text: string } | null = null;
  /** réussite : 0 si perdu, sinon de 0,6 à 1 */ reward = 0; /** annonces à faire au joueur */ cues: { msg: string; lvl: 0 | 1 | 2 }[] = []; private safe = 0; private dead = 0; private need = 0; private start = 0; private seen = new Set<PShip>(); private told = 0; private way = 1; raid: Razzia | null = null; private watch: PShip[] = []; private shelled = 0; private shellT = 0;
  constructor(public id: QuestId, private w: PWorld, private war: Armada, private me: () => PShip, seed: number, diff = 1, /** l'amiral rival, s'il est là : c'est lui qu'il faut couler */ private boss: PShip | null = null, /** l'île au trésor */ isle: Cove | null = null, /** l'ordinateur mène le navire du joueur : il va aussi chercher les coffres */ private auto: () => boolean = () => !!me().ai) {
    const q = QUESTS[id], r = new Rng(seed * 5 + 3); r.next(); this.goal = q.goal; this.limit = q.limit; this.way = r.chance(0.5) ? 1 : -1; const K = this.chiefs(1), P = this.chiefs(0), roi = who(K.find(s => hasCaptain(s.spec.id))) ?? 'l’amiral du roi';
    if (id === 'convoi') { this.need = diff > 1 ? 3 : 2; this.goal = `Coulez ${this.need} marchands sur ${CARGO} avant qu’ils ne s’échappent`; this.fret(r); this.title = r.pick(['L’or du roi', 'La route des marchands']); this.intro = `Cinq marchands chargés d’or filent derrière la flotte du roi. ${big1(roi)} les couvre.`; }
    else if (id === 'butin') {
      const C = isle ?? cove(470, -140, seed), R = (this.raid = new Razzia(w, C, [{ x: -Math.sign(C.at.x) * 110, z: 590 }, { x: C.at.x * 0.7, z: -640 }], diff)); this.need = R.need; w.onLand = (x, z, cal, from) => { if (from.side === R.raiders) { const n = R.shell(x, z, cal); if (from === me()) this.shelled += n; } }; this.watch = w.ships.filter(s => s.side === 1 && s.alive && s !== boss && (s.spec.tier ?? 0) > 1).sort((a, b) => R.dist(a) - R.dist(b)).slice(0, 4 + diff);
      this.title = r.pick(['Le trésor du roi', 'L’île aux coffres']); this.intro = `Cinq coffres du roi dorment sur cette île, gardés par ${Math.round(R.guard)} soldats. ${big1(roi)} n’est pas loin.`; this.goal = `Débarquez, prenez les coffres et ramenez-en ${this.need} au mouillage`;
    }
    else if (id === 'amiral') { const a = boss ?? K[0]; this.marks = [a]; a.guard = 1.05; this.title = 'La tête de l’amiral'; this.intro = boss ? `${big1(nom(a))} commande la flotte en personne. L’occasion ne reviendra pas.` : `${big1(who(a) ?? 'l’amiral du roi')} commande en personne, à bord de ${a.name}. L’occasion ne reviendra pas.`; this.goal = `Coulez ${nom(a)} avant qu’${elle(a) ? 'elle' : 'il'} ne s’échappe`; }
    else if (id === 'sauvetage') { const a = P.find(s => s !== me()) ?? P[0]; this.marks = [a]; this.wreck(a, r); this.title = `Il faut sauver ${who(a) ?? a.name}`; this.intro = `${a.name} dérive entre les deux flottes, mâts abattus. ${big1(roi)} veut l’achever.`; this.goal = `Gardez ${a.name} à flot jusqu’à ce que le courant l’emporte`; }
    else if (id === 'blocus') { this.start = war.left(1); this.need = Math.ceil(this.start * (this.start < 20 ? 0.45 : 0.68)); this.title = 'Briser le blocus'; this.intro = `La flotte du roi ferme la passe et affame notre port. ${big1(roi)} attend des renforts à la marée.`; this.goal = `Coulez ${this.need} navires du roi avant la marée`; }
    else { this.start = war.left(0); this.need = Math.ceil(this.start * 0.25); this.title = 'Tenir la passe'; this.intro = `Le roi attaque avec toute sa flotte, et une partie des nôtres est au loin. ${big1(roi)} veut en finir avant la marée.`; this.goal = `Gardez au moins ${this.need} navires à flot jusqu’à la marée`; }
  }
  /** Grands navires d'un camp, le plus gros d'abord. */
  private chiefs(k: number) { return this.w.ships.filter(s => s.side === k && s.alive && (s.spec.tier ?? 0) > 0).sort((a, b) => b.spec.L - a.spec.L || a.id - b.id); }
  /** Le convoi : cinq petits navires, derrière la ligne du roi, qui traversent d'un bord à l'autre. */
  private fret(r: Rng) { const z = -430, m = this.way; this.war.size += CARGO; for (let i = 0; i < CARGO; i++) { const s = this.war.add(1, r.pick(['goelette', 'lougre']), m * (-330 - i * 62), z + (i % 2 ? 26 : -26), (m * Math.PI) / 2); s.name = `Marchand ${i + 1}`; s.gold = r.int(1, 5); s.guard = 1.7; s.ai!.order.to = { x: m * 3000, z: z * 1.25 }; s.ai!.order.pace = 0.35; this.marks.push(s); } }
  /** Navire démâté entre les deux lignes : il file droit et tire ce qu'il peut. */
  private wreck(s: PShip, r: Rng) { s.pos.x = 0; s.pos.z = 70; s.heading = (this.way * Math.PI) / 2; s.u = 0.5; s.set = 0.2; s.guard = 0.26; s.steer = 0.3; s.crew = Math.round(s.spec.crew * 0.75); s.masts.forEach((q, i) => { if (i < 2) { q.top = q.h * r.range(0.15, 0.35); for (const v of q.sails) if (v.y > q.top) v.ok = false; } }); s.ai!.order.to = { x: this.way * 3000, z: 70 }; }
  /** Navires de l'objectif encore en jeu. */
  get live() { return this.marks.filter(s => s.alive && !s.out); }
  get left() { return Math.max(0, this.limit - this.time); }
  get clock() { const t = Math.ceil(this.left); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  /** Avancée, en quelques mots. */
  get progress(): string {
    if (this.id === 'convoi') return `Marchands coulés : ${this.dead} sur ${this.need}`; if (this.raid) return this.tell(this.raid); if (this.id === 'blocus') return `Navires du roi : ${Math.max(0, this.start - this.war.left(1))} sur ${this.need}`; if (this.id === 'tenir') return `À flot : ${this.war.left(0)}, minimum ${this.need}`; const s = this.marks[0]; return `${this.id === 'amiral' ? 'Coulez' : 'Sauvez'} ${nom(s)} : ${s.alive ? Math.round(s.health * 100) : 0} %`;
  }
  /** Consignes liées à l'objectif : une partie de chaque flotte s'en occupe, le reste se bat librement. Les ordres du joueur passent avant. */
  private orders() {
    if (this.raid) { this.lead(this.raid); return; }
    const L = this.live, /* le plus proche, ou un peu plus loin s'il est mieux chargé */ far = (a: PShip, s: PShip) => a.pos.distanceTo(s.pos) / lure(a), near = (s: PShip) => L.reduce((a, b) => (far(a, s) < far(b, s) ? a : b)); for (const s of this.marks) if (s.ai?.order.to) s.ai.order.follow = s.ai.order.focus = null;
    if (!L.length) { for (const s of this.w.ships) if (s.side && s.ai) s.ai.order.focus = null; return; } const foe = 1 - L[0].side, k = this.id === 'sauvetage' ? 4 : 3; if (foe === 0 && this.war.order !== 'attaque') return; if (this.id === 'amiral' && this.time < 25) return; for (const s of this.w.ships) if (s.side === foe && s.ai && s.alive && s !== this.me() && s.id % k === 0) s.ai.order.focus = near(s);
  }
  // ------- Le trésor de l'île -------
  /** Où aller maintenant : l'île, le mouillage quand on est chargé, ou un coffre qui flotte. */
  get spot(): (Spot & { name: string; r: number }) | null {
    const R = this.raid; if (!R || this.over) return null; const p = this.me(), n = R.cargo(p); if (R.party?.ship === p) return null; const f = R.adrift(p); if (f && Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 420) return { x: f.x, z: f.z, name: 'Coffre à la dérive', r: RAID.grab }; if (n && (n + R.won[0] >= this.need || !R.count('île'))) return { ...R.homes[0], name: 'Mouillage', r: RAID.home }; if (R.count('île')) return { ...R.at, name: 'Île au trésor', r: RAID.reach }; return n ? { ...R.homes[0], name: 'Mouillage', r: RAID.home } : null;
  }
  private tell(R: Razzia) {
    const p = this.me(), n = R.cargo(p), P = R.party, c = R.count('canot'), won = R.won[0], s = (k: number) => (k > 1 ? 's' : ''); if (P && P.ship === p) return P.phase === 'terre' && !P.foot ? `À terre : ${Math.round(P.men)} hommes contre ${Math.ceil(R.guard)}, ${c} coffre${s(c)} pris` : `Chaloupe : ${c} coffre${s(c)}, il en faut ${this.need - won}`;
    if (n) return n + won >= this.need || !R.count('île') ? `Rentrez au mouillage : ${n} coffre${s(n)} à bord` : `${n} coffre${s(n)} à bord, il en faut ${this.need - won}`; const o = this.w.ships.find(q => q.side && q.alive && R.cargo(q)); if (o && !R.count('île')) return `Reprenez les coffres à ${o.name}`; return won ? `Coffres au mouillage : ${won} sur ${this.need}` : `Abordez l’île au trésor, ${this.need} coffres à prendre`;
  }
  /** Annonces. */
  private hear(R: Razzia, dt: number) {
    const p = this.me(), s = (n: number) => (n > 1 ? 's' : ''), W: Record<RaidEvent['t'], (e: RaidEvent) => [string, 0 | 1 | 2] | null> = {
      débarque: e => [`Les chaloupes sont à l’eau : ${e.n} hommes`, 1], alerte: () => ['La cloche sonne : le roi sait que nous sommes là !', 2], coffre: e => [`${e.n} coffre${s(e.n)} dans la chaloupe`, 1], reddition: () => ['Le camp est à nous, chargez tout !', 1], repli: () => ['Trop de soldats, nos hommes se replient !', 2],
      retour: e => (!e.n ? ['Les hommes sont à bord, sans rien', 0] : [`${R.cargo(e.ship)} coffre${s(R.cargo(e.ship))} à bord${R.cargo(e.ship) + R.won[0] >= this.need ? ' : au mouillage, vite !' : ''}`, 1]), repêché: e => [e.ship === p ? 'Coffre repêché !' : `${e.ship.name} a repêché un coffre`, 1], perdu: e => (e.ship.side ? [`Un coffre flotte : ${e.ship.name} l’a perdu`, 1] : ['Un coffre est à la mer, repêchez-le !', 2]), abri: e => (e.ship.side ? ['Un coffre est reparti chez le roi', 2] : [`${e.n} coffre${s(e.n)} au mouillage !`, 1]), repris: e => [`${e.ship.name} a repris un coffre ! Coulez-le`, 2],
    }; for (const e of R.events) { const m = W[e.t](e); if (m) this.say(...m); } R.events.length = 0; if ((this.shellT -= dt) < 0 && this.shelled >= 1) { this.shellT = 5; const n = Math.round(this.shelled); this.shelled = 0; this.say(`${n} soldat${s(n)} fauché${s(n)} dans le camp`, 1); }
  }
  /** Consignes : une garde devant l'île, la chasse aux navires chargés, une escorte autour du chef. */
  private lead(R: Razzia) {
    const w = this.w, p = this.me(), free = this.war.order === 'attaque', loot = w.ships.filter(s => s.alive && !s.side && s.gold > 0), ashore = R.party?.ship ?? null, prey = loot.length ? loot : ashore ? [ashore] : [], drift = R.count('mer') > 0, k = [3, 2, 2][R.diff];
    const near = (s: PShip, L: PShip[]) => L.reduce((a, b) => (a.pos.distanceTo(s.pos) < b.pos.distanceTo(s.pos) ? a : b)), go = (s: PShip, q: Spot, pace = 1) => { const o = s.ai!.order; o.to = R.clear(s, q); o.pace = pace; o.focus = o.follow = null; this.sent.add(s); };
    for (const s of this.sent) if (s.ai) s.ai.order.to = null; this.sent.clear();
    /* devant l'île, tant que personne n'approche */ this.watch = this.watch.filter(s => s.alive); if (this.watch.length && (prey.length || w.ships.some(s => !s.side && s.alive && R.dist(s) < 300))) this.watch.length = 0; this.watch.forEach((s, i) => { const a = this.time * 0.035 + (i * 6.28) / this.watch.length; if (s.ai) go(s, { x: R.road.x + Math.cos(a) * 130, z: R.road.z + 30 + Math.sin(a) * 45 }, 0.5); });
    for (const s of w.ships) { if (!s.side || !s.ai || !s.alive || s.fuse) continue; if (R.cargo(s)) { go(s, R.homes[1]); continue; } if (this.sent.has(s)) continue; s.ai.order.focus = prey.length && s.id % k === 0 ? near(s, prey) : null; }
    /* la cloche a sonné : quelques navires vont barrer la route du mouillage */ const H = R.homes[0], tail = loot.find(s => s === p) ?? loot[0] ?? ashore; if (R.alert && tail && !this.block) { const m = this.gate(R); this.block = w.ships.filter(s => s.side === 1 && s.ai && s.alive && !s.fuse && s.health > 0.5 && (s.spec.tier ?? 0) > 0 && !w.rescue?.has(s)).sort((a, b) => Math.hypot(a.pos.x - m.x, a.pos.z - m.z) - Math.hypot(b.pos.x - m.x, b.pos.z - m.z)).slice(0, 3 + R.diff * 2); if (this.block.length) this.say('Le roi barre la route du mouillage !', 2); }
    if (this.block && tail) { const m = this.gate(R), l = Math.hypot(H.x - R.road.x, H.z - R.road.z), nx = -(H.z - R.road.z) / l, nz = (H.x - R.road.x) / l; this.block.forEach((s, i) => { if (!s.alive || !s.ai || this.sent.has(s)) return; if (s.pos.distanceTo(tail.pos) < 230) { s.ai.order.focus = tail; return; } const q = (i - (this.block!.length - 1) / 2) * 95 + Math.sin(this.time * 0.09 + i) * 60; go(s, { x: m.x + nx * q, z: m.z + nz * q }, s.pos.distanceTo(tail.pos) > 500 ? 1 : 0.5); }); }
    /* un coffre flotte : le plus proche de chaque camp y va, le joueur mis à part */ if (drift) for (const side of [0, 1]) { if (!side && !free) continue; let b: PShip | null = null, bd = 260; for (const s of w.ships) if (s.side === side && s.ai && s.alive && !s.fuse && s !== p && !R.cargo(s) && !w.rescue?.has(s)) { const c = R.adrift(s)!, d = Math.hypot(c.x - s.pos.x, c.z - s.pos.z); if (d < bd) { bd = d; b = s; } } if (b) { const c = R.adrift(b)!; go(b, c); } }
    let n = 0; for (const s of w.ships) { if (s.side || !s.ai || !s.alive || s.fuse || s === p) continue; if (R.cargo(s)) go(s, R.homes[0]); else if (free && !this.sent.has(s) && p.alive && !this.auto() && s.id % 4 === 0 && (R.dist(p) < 480 || p.gold) && s.pos.distanceTo(p.pos) < 420 && n < 4) { s.ai.order.follow = p; s.ai.order.slot = ++n; } }
    if (this.auto() && p.ai && p.alive) { const q = R.errand(p), o = p.ai.order; if (q) { o.to = q; o.pace = q.stop ? 0 : !p.gold && R.dist(p) < 270 ? 0.5 : 1; } else o.to = null; this.sent.add(p); }
  } private sent = new Set<PShip>(); private block: PShip[] | null = null;
  /** Milieu de la route entre l'île et le mouillage. */ private gate(R: Razzia): Spot { const a = R.road, b = R.homes[0]; return { x: a.x + (b.x - a.x) * 0.55, z: a.z + (b.z - a.z) * 0.55 }; }
  private say(msg: string, lvl: 0 | 1 | 2) { this.cues.push({ msg, lvl }); }
  private end(win: boolean, title: string, text: string, k = 1) { this.over = { win, title, text }; this.reward = win ? 0.6 + 0.4 * Math.min(1, Math.max(0, k)) : 0; return win ? 1 : -1; }
  /** 1 gagné, -1 perdu, 0 en cours. Mène aussi la bataille. */
  step(dt: number): number {
    const war = this.war, r = war.step(dt); if (this.over) return this.over.win ? 1 : -1; this.time += dt; this.orders(); const done = this.time >= this.limit, spare = this.left / this.limit;
    for (const s of this.marks) if (!s.alive && !this.seen.has(s)) { this.seen.add(s); this.dead++; if (this.id === 'convoi') this.say(this.dead < this.need ? `${s.name} est pris ! Encore ${this.need - this.dead}` : `${s.name} est pris !`, 1); }
    if (this.id === 'convoi') {
      for (const s of this.live) if (s.pos.x * this.way > 640) { s.out = true; this.safe++; this.say(`${s.name} s’est échappé`, 2); } const rest = this.live.length;
      if (this.dead >= this.need) return this.end(true, 'Le convoi est à nous', `${this.dead} marchands pris sur ${CARGO}. L’or du roi change de mains.`, (this.dead - this.need + rest) / 3); if (done || r || this.safe > CARGO - this.need) return this.end(false, 'Le convoi est passé', `${this.dead} marchand${this.dead > 1 ? 's' : ''} pris sur les ${this.need} qu’il fallait.`);
    } else if (this.raid) {
      const R = this.raid, w0 = R.won[0]; R.step(dt); this.hear(R, dt); const n = R.won[0], S = n > 1 ? 's' : ''; if (n > w0 && n >= this.need) return this.end(true, 'Le trésor est à nous', `${n} coffres du roi rapportés au mouillage${n === R.chests.length ? ', jusqu’au dernier' : ''}.`, (n - this.need + 1) / (R.chests.length - this.need + 1)); if (r > 0) return this.end(true, 'Le trésor est à nous', 'Plus un navire du roi pour défendre l’île.', 0.7);
      if (R.hope < this.need) return this.end(false, 'Le trésor est perdu', `Le roi a repris ${R.won[1]} coffres.`); if (r < 0) return this.end(false, 'Le trésor est perdu', 'Plus personne pour aller le chercher.'); if (done) return this.end(false, 'Le trésor est perdu', n ? `Seulement ${n} coffre${S} rapporté${S} sur les ${this.need} qu’il fallait.` : R.cargo(this.me()) ? 'Les coffres étaient à bord, mais la nuit est tombée avant le mouillage.' : 'Les coffres du roi sont restés sur l’île.');
    } else if (this.id === 'amiral') { const a = this.marks[0]; if (!a.alive || r > 0) return this.end(true, elle(a) ? 'L’amirale est vaincue' : 'L’amiral est vaincu', this.boss ? `${big1(nom(a))} a perdu son navire. La marine du roi s’en souviendra.` : `${a.name} n’est plus. La marine du roi s’en souviendra.`, spare * 2); if (done || r < 0) return this.end(false, elle(a) ? 'L’amirale s’échappe' : 'L’amiral s’échappe', `${big1(nom(a))} s’éloigne, ${Math.round(a.health * 100)} % en état.`); }
    else if (this.id === 'sauvetage') { const a = this.marks[0]; if (!a.alive || r < 0) return this.end(false, `${a.name} est perdu`, `Il aura tenu ${Math.floor(this.time / 60)} min ${String(Math.floor(this.time % 60)).padStart(2, '0')}.`); if (done || r > 0) return this.end(true, `${a.name} est sauvé`, 'Le courant l’emporte loin des canons du roi.', a.health * 1.3); }
    else if (this.id === 'blocus') { const n = this.start - war.left(1); if (n >= this.need || r > 0) return this.end(true, 'Le blocus est brisé', `${n} navires du roi hors de combat. La passe est libre.`, spare * 2); if (done || r < 0) return this.end(false, 'Le blocus tient', `${n} navires du roi hors de combat sur ${this.need} : la marée amène ses renforts.`); }
    else { const n = war.left(0); if (r < 0 || n < this.need) return this.end(false, 'La passe est tombée', `Il ne reste que ${n} navire${n > 1 ? 's' : ''} pour la défendre.`); if (done || r > 0) return this.end(true, 'La passe a tenu', 'La marée tourne et le roi se retire.', (n - this.need) / (this.start - this.need)); }
    for (const [i, t] of [60, 20].entries()) if (this.left < t && this.told <= i && this.limit > t * 2) { this.told = i + 1; this.say(i ? 'Plus que 20 secondes' : 'Plus qu’une minute !', i ? 2 : 1); } return 0;
  }
}
