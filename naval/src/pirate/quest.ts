// Guerre totale pirate : l'objectif de la bataille, son scénario et son temps limité. Les deux flottes entières se battent autour. Aucun affichage ici.
import { Rng } from '../sim/core';
import type { Isle } from '../sim/terrain';
import type { PConfig } from './game';
import type { Mood, Who } from './rival';
import { type PShip, type PWorld, lure } from './sim';
import { captain, hasCaptain } from './tales';
import type { Armada } from './war';

export type QuestId = 'convoi' | 'butin' | 'amiral' | 'sauvetage' | 'blocus' | 'tenir';
/** `limit` : durée au plus, en secondes. */
export const QUESTS: Record<QuestId, { name: string; goal: string; limit: number }> = {
  convoi: { name: 'Piller le convoi', goal: 'Coulez les marchands du roi avant qu’ils ne s’échappent', limit: 300 },
  butin: { name: 'Rentrer le butin', goal: 'Mettez à l’abri nos navires chargés d’or', limit: 300 },
  amiral: { name: 'Couler l’amiral', goal: 'Coulez le navire amiral avant qu’il ne s’échappe', limit: 330 },
  sauvetage: { name: 'Sauver un des nôtres', goal: 'Gardez-le à flot jusqu’à ce que le vent le sorte de là', limit: 270 },
  blocus: { name: 'Briser le blocus', goal: 'Coulez assez de navires du roi avant la marée', limit: 285 },
  tenir: { name: 'Tenir la passe', goal: 'Résistez en nombre inférieur jusqu’à la marée', limit: 270 },
};
const IDS = Object.keys(QUESTS) as QuestId[], CARGO = 5;
/** Objectif d'une bataille : celui choisi, sinon tiré au sort, jamais deux fois de suite le même. */
export function draw(c: Pick<PConfig, 'seed' | 'quest'>, last: QuestId | null = null): QuestId { if (c.quest) return c.quest; const L = IDS.filter(q => q !== last), r = new Rng(c.seed * 11 + 5); r.next(); r.next(); return r.pick(L); }
/** Îles qui laissent la route libre au convoi ; nul : le lieu habituel. */
export function shores(id: QuestId, seed: number): Isle[] | null { if (id !== 'convoi' && id !== 'butin') return null; const k = id === 'convoi' ? 1 : -1, I = (x: number, z: number, r: number, h: number, s: number): Isle => ({ x, z: z * k, r, h, seed: s, kind: 'tropical' }); return [I(1080, 420, 400, 150, 3 + (seed % 5)), I(-1130, 480, 430, 170, 11 + (seed % 7)), I(80, -1330, 540, 210, 17)]; }
/** Nom à mettre dans une phrase : « l’amiral de Grandmorgue », « HMS Lyme ». */
const nom = (s: PShip) => s.name.replace(/^A(?=mirale? )/, 'l’a'), elle = (s: PShip) => /^Amirale /.test(s.name);
const big1 = (t: string) => t[0].toUpperCase() + t.slice(1), who = (s: PShip | undefined) => (s && hasCaptain(s.spec.id) ? captain(s) : null);

/** Ce que l'écran montre d'un but de bataille, et ce que la partie lui demande. */
export interface Mission { id: string; title: string; intro: string; goal: string; limit: number; /** secondes restantes, puis en clair */ left: number; clock: string; progress: string; /** navires au cœur du but, et ceux encore en jeu */ marks: PShip[]; live: PShip[]; reward: number; cues: { msg: string; lvl: 0 | 1 | 2 }[]; over: { win: boolean; title: string; text: string } | null; /** lieu où aller, en doré, et port où l'on est à l'abri, en vert */ spot?: Berth | null; home?: Berth | null; /** quelqu'un parle : portrait et réplique, effacée une fois montrée */ voice?: { who: Pick<Who, 'name' | 'look' | 'hat'>; line: { t: string; mood: Mood } | null } | null; step(dt: number): number }
/** Un lieu en mer : on y est à moins de `r` mètres. */
export interface Berth { x: number; z: number; r: number; name: string }
export class Quest implements Mission {
  title = ''; intro = ''; /** consigne, en une phrase */ goal: string; limit: number; time = 0; /** navires au cœur de l'objectif */ marks: PShip[] = []; over: { win: boolean; title: string; text: string } | null = null;
  /** réussite : 0 si perdu, sinon de 0,6 à 1 */ reward = 0; /** annonces à faire au joueur */ cues: { msg: string; lvl: 0 | 1 | 2 }[] = []; private safe = 0; private dead = 0; private need = 0; private start = 0; private seen = new Set<PShip>(); private told = 0; private way = 1;
  constructor(public id: QuestId, private w: PWorld, private war: Armada, private me: () => PShip, seed: number, diff = 1, /** l'amiral rival, s'il est là : c'est lui qu'il faut couler */ private boss: PShip | null = null) {
    const q = QUESTS[id], r = new Rng(seed * 5 + 3); r.next(); this.goal = q.goal; this.limit = q.limit; this.way = r.chance(0.5) ? 1 : -1; const K = this.chiefs(1), P = this.chiefs(0), roi = who(K.find(s => hasCaptain(s.spec.id))) ?? 'l’amiral du roi';
    if (id === 'convoi' || id === 'butin') { const side = id === 'convoi' ? 1 : 0; const many = war.size >= 20; this.need = side ? (diff > 1 ? 3 : 2) : many ? 3 : 2; this.goal = side ? `Coulez ${this.need} marchands sur ${CARGO} avant qu’ils ne s’échappent` : `Mettez à l’abri ${this.need} navires chargés d’or sur ${CARGO}`; this.fret(side, r); if (side) { this.title = r.pick(['L’or du roi', 'La route des marchands']); this.intro = `Cinq marchands chargés d’or filent derrière la flotte du roi. ${big1(roi)} les couvre.`; } else { this.title = r.pick(['Le butin doit rentrer', 'L’or de l’année']); this.intro = `Cinq navires rapportent notre or au repaire, derrière nos lignes. ${big1(roi)} veut tout reprendre.`; } }
    else if (id === 'amiral') { const a = boss ?? K[0]; this.marks = [a]; a.guard = 1.05; this.title = 'La tête de l’amiral'; this.intro = boss ? `${big1(nom(a))} commande la flotte en personne. L’occasion ne reviendra pas.` : `${big1(who(a) ?? 'l’amiral du roi')} commande en personne, à bord de ${a.name}. L’occasion ne reviendra pas.`; this.goal = `Coulez ${nom(a)} avant qu’${elle(a) ? 'elle' : 'il'} ne s’échappe`; }
    else if (id === 'sauvetage') { const a = P.find(s => s !== me()) ?? P[0]; this.marks = [a]; this.wreck(a, r); this.title = `Il faut sauver ${who(a) ?? a.name}`; this.intro = `${a.name} dérive entre les deux flottes, mâts abattus. ${big1(roi)} veut l’achever.`; this.goal = `Gardez ${a.name} à flot jusqu’à ce que le courant l’emporte`; }
    else if (id === 'blocus') { this.start = war.left(1); this.need = Math.ceil(this.start * (this.start < 20 ? 0.45 : 0.68)); this.title = 'Briser le blocus'; this.intro = `La flotte du roi ferme la passe et affame notre port. ${big1(roi)} attend des renforts à la marée.`; this.goal = `Coulez ${this.need} navires du roi avant la marée`; }
    else { this.start = war.left(0); this.need = Math.ceil(this.start * 0.25); this.title = 'Tenir la passe'; this.intro = `Le roi attaque avec toute sa flotte, et une partie des nôtres est au loin. ${big1(roi)} veut en finir avant la marée.`; this.goal = `Gardez au moins ${this.need} navires à flot jusqu’à la marée`; }
  }
  /** Grands navires d'un camp, le plus gros d'abord. */
  private chiefs(k: number) { return this.w.ships.filter(s => s.side === k && s.alive && (s.spec.tier ?? 0) > 0).sort((a, b) => b.spec.L - a.spec.L || a.id - b.id); }
  /** Le convoi : cinq petits navires, derrière la ligne de leur camp, qui traversent d'un bord à l'autre. */
  private fret(side: 0 | 1, r: Rng) { const z = side ? -430 : 440, m = this.way; if (side) this.war.size += CARGO; for (let i = 0; i < CARGO; i++) { const s = this.war.add(side, r.pick(['goelette', 'lougre']), m * (-330 - i * 62), z + (i % 2 ? 26 : -26), (m * Math.PI) / 2); s.name = side ? `Marchand ${i + 1}` : `Porteur d’or ${i + 1}`; s.gold = r.int(1, 5); s.guard = side ? 1.7 : 0.8; s.ai!.order.to = { x: m * 3000, z: z * 1.25 }; s.ai!.order.pace = 0.35; this.marks.push(s); } }
  /** Navire démâté entre les deux lignes : il file droit et tire ce qu'il peut. */
  private wreck(s: PShip, r: Rng) { s.pos.x = 0; s.pos.z = 70; s.heading = (this.way * Math.PI) / 2; s.u = 0.5; s.set = 0.2; s.guard = 0.26; s.steer = 0.3; s.crew = Math.round(s.spec.crew * 0.75); s.masts.forEach((q, i) => { if (i < 2) { q.top = q.h * r.range(0.15, 0.35); for (const v of q.sails) if (v.y > q.top) v.ok = false; } }); s.ai!.order.to = { x: this.way * 3000, z: 70 }; }
  /** Navires de l'objectif encore en jeu. */
  get live() { return this.marks.filter(s => s.alive && !s.out); }
  get left() { return Math.max(0, this.limit - this.time); }
  get clock() { const t = Math.ceil(this.left); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  /** Avancée, en quelques mots. */
  get progress(): string {
    if (this.id === 'convoi') return `Marchands coulés : ${this.dead} sur ${this.need}`; if (this.id === 'butin') return `Or à l’abri : ${this.safe} sur ${this.need}${this.dead ? `, ${this.dead} perdu${this.dead > 1 ? 's' : ''}` : ''}`; if (this.id === 'blocus') return `Navires du roi : ${Math.max(0, this.start - this.war.left(1))} sur ${this.need}`; if (this.id === 'tenir') return `À flot : ${this.war.left(0)}, minimum ${this.need}`; const s = this.marks[0]; return `${this.id === 'amiral' ? 'Coulez' : 'Sauvez'} ${nom(s)} : ${s.alive ? Math.round(s.health * 100) : 0} %`;
  }
  /** Consignes liées à l'objectif : une partie de chaque flotte s'en occupe, le reste se bat librement. Les ordres du joueur passent avant. */
  private orders() {
    const L = this.live, /* le plus proche, ou un peu plus loin s'il est mieux chargé */ far = (a: PShip, s: PShip) => a.pos.distanceTo(s.pos) / lure(a), near = (s: PShip) => L.reduce((a, b) => (far(a, s) < far(b, s) ? a : b)); for (const s of this.marks) if (s.ai?.order.to) s.ai.order.follow = s.ai.order.focus = null;
    if (!L.length) { for (const s of this.w.ships) if (s.side && s.ai) s.ai.order.focus = null; return; } const foe = 1 - L[0].side, k = this.id === 'sauvetage' ? 4 : this.id === 'butin' ? 2 : 3; if (foe === 0 && this.war.order !== 'attaque') return; if (this.id === 'amiral' && this.time < 25) return; for (const s of this.w.ships) if (s.side === foe && s.ai && s.alive && s !== this.me() && s.id % k === 0) s.ai.order.focus = near(s);
  }
  private say(msg: string, lvl: 0 | 1 | 2) { this.cues.push({ msg, lvl }); }
  private end(win: boolean, title: string, text: string, k = 1) { this.over = { win, title, text }; this.reward = win ? 0.6 + 0.4 * Math.min(1, Math.max(0, k)) : 0; return win ? 1 : -1; }
  /** 1 gagné, -1 perdu, 0 en cours. Mène aussi la bataille. */
  step(dt: number): number {
    const war = this.war, r = war.step(dt); if (this.over) return this.over.win ? 1 : -1; this.time += dt; this.orders(); const done = this.time >= this.limit, spare = this.left / this.limit;
    for (const s of this.marks) if (!s.alive && !this.seen.has(s)) { this.seen.add(s); this.dead++; if (this.id === 'convoi') this.say(this.dead < this.need ? `${s.name} est pris ! Encore ${this.need - this.dead}` : `${s.name} est pris !`, 1); else if (this.id === 'butin') this.say(`${s.name} est perdu !`, 2); }
    if (this.id === 'convoi' || this.id === 'butin') {
      const m = this.id === 'convoi'; for (const s of this.live) if (s.pos.x * this.way > 640) { s.out = true; this.safe++; this.say(m ? `${s.name} s’est échappé` : `${s.name} est à l’abri !`, m ? 2 : 1); } const rest = this.live.length;
      if (m) { if (this.dead >= this.need) return this.end(true, 'Le convoi est à nous', `${this.dead} marchands pris sur ${CARGO}. L’or du roi change de mains.`, (this.dead - this.need + rest) / 3); if (done || r || this.safe > CARGO - this.need) return this.end(false, 'Le convoi est passé', `${this.dead} marchand${this.dead > 1 ? 's' : ''} pris sur les ${this.need} qu’il fallait.`); }
      else { if (this.safe >= this.need) return this.end(true, 'L’or est à l’abri', `${this.safe} navires sont rentrés au repaire avec leur or.`, (CARGO - this.need - this.dead) / 2); if (r > 0) return this.end(true, 'L’or est à l’abri', 'Plus un navire du roi pour barrer la route.', 1 - this.dead / CARGO); if (r < 0 || this.dead > CARGO - this.need) return this.end(false, 'Le butin est perdu', `Le roi a repris ${this.dead} navires chargés d’or.`); if (done) return this.safe + rest >= this.need ? this.end(true, 'L’or est à l’abri', 'Le roi abandonne la poursuite.', 0) : this.end(false, 'Le butin est perdu', 'Trop peu de navires sont rentrés.'); }
    } else if (this.id === 'amiral') { const a = this.marks[0]; if (!a.alive || r > 0) return this.end(true, elle(a) ? 'L’amirale est vaincue' : 'L’amiral est vaincu', this.boss ? `${big1(nom(a))} a perdu son navire. La marine du roi s’en souviendra.` : `${a.name} n’est plus. La marine du roi s’en souviendra.`, spare * 2); if (done || r < 0) return this.end(false, elle(a) ? 'L’amirale s’échappe' : 'L’amiral s’échappe', `${big1(nom(a))} s’éloigne, ${Math.round(a.health * 100)} % en état.`); }
    else if (this.id === 'sauvetage') { const a = this.marks[0]; if (!a.alive || r < 0) return this.end(false, `${a.name} est perdu`, `Il aura tenu ${Math.floor(this.time / 60)} min ${String(Math.floor(this.time % 60)).padStart(2, '0')}.`); if (done || r > 0) return this.end(true, `${a.name} est sauvé`, 'Le courant l’emporte loin des canons du roi.', a.health * 1.3); }
    else if (this.id === 'blocus') { const n = this.start - war.left(1); if (n >= this.need || r > 0) return this.end(true, 'Le blocus est brisé', `${n} navires du roi hors de combat. La passe est libre.`, spare * 2); if (done || r < 0) return this.end(false, 'Le blocus tient', `${n} navires du roi hors de combat sur ${this.need} : la marée amène ses renforts.`); }
    else { const n = war.left(0); if (r < 0 || n < this.need) return this.end(false, 'La passe est tombée', `Il ne reste que ${n} navire${n > 1 ? 's' : ''} pour la défendre.`); if (done || r > 0) return this.end(true, 'La passe a tenu', 'La marée tourne et le roi se retire.', (n - this.need) / (this.start - this.need)); }
    for (const [i, t] of [60, 20].entries()) if (this.left < t && this.told <= i && this.limit > t * 2) { this.told = i + 1; this.say(i ? 'Plus que 20 secondes' : 'Plus qu’une minute !', i ? 2 : 1); } return 0;
  }
}
