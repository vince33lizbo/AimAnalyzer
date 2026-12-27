// La chasse au Kraken : combat spécial, très dur, choisi à la main. Trois équipages se disputent la bête, puis il faut rentrer avec les tentacules, l'amiral du roi aux trousses. Aucun affichage ici.
import { TAU, wrapPi } from '../sim/core';
import { CORSAIRS, GIANTS_ROYAL, ROYALS, SMALL } from './fleet';
import { Kraken } from './kraken';
import { type Haven, PIER } from './havre';
import { type Home, type Mission, nom } from './quest';
import { type Face, type Mood, type Speaker, WHO, rivalMemory } from './rival';
import type { PShip, PWorld } from './sim';
import type { PSpec } from './specs';
import { stow } from './tresor';
import type { Armada } from './war';

export const HUNT = { name: 'La chasse au Kraken', desc: 'Combat spécial, très dur. Vous, le roi et les Harponneurs, des baleiniers qui ont un compte à régler avec la bête. Une fois le Kraken mort, rentrez à notre île avec ses tentacules, le roi aux trousses.' };
/** Durée au plus (s), et temps que l'amiral passe à nous poursuivre avant de renoncer ; premier bouillonnement ; tentacules tranchés par le joueur pour en garder un de plus. */
export const TIME = 720, DUEL = 420, DAWN = 9, LIMBS = 5;
/** Grands et petits navires par équipage, sur téléphone puis sur ordinateur ; le navire du joueur compte en plus. */
const TEAM: [number, number][] = [[2, 4], [3, 6]];
/** Équipage rival : coques de l'époque, noms de mer. */
const BEASTS = ['Le Cachalot', 'Le Narval', 'L’Orque', 'Le Requin', 'La Murène', 'L’Espadon', 'Le Barracuda', 'La Raie', 'Le Congre', 'La Pieuvre'];

/** Voilure (0 à 1) rendue au moins à nos navires une fois la bête morte : de quoi rentrer, pas de quoi parader. */
const JURY = 0.55;
/** Part des coups que nos alliés encaissent, par difficulté : seuls contre trois, ils ne tiendraient pas jusqu'au retour. */
const OURS = [0.45, 0.6, 0.8];
/** Chef des Harponneurs : la même dans la guerre totale et dans l'aventure. */
export const CACHALOT: Face = { name: 'La Mère Cachalot', look: ['#2f6a45', '#cfcabb', '#dfa37c'], hat: 'bonnet' };
/** Ce qu'elle dit, et quand : au départ, le joueur tout près, la bête blessée, son navire coulé, puis la bête tuée par le joueur, par un autre, ou une fois sa flotte perdue. */
export const SAYS: Record<'salut' | 'proche' | 'saigne' | 'coule' | 'vous' | 'autre' | 'perdue', [string, Mood]> = {
  salut: ['Cette bête a mangé mon mari et mes deux frères. Elle est à MOI ! Qui y touche, je le coule !', 'colère'],
  proche: ['Pas touche, pirate ! Vingt ans que je la cherche !', 'colère'],
  saigne: ['Elle saigne ! À vos harpons, mes petits !', 'fier'],
  coule: ['Mon navire ! Continuez sans moi, mes petits !', 'panique'],
  vous: ['Vous l’avez eue, on est quittes. Gardez les tentacules, et filez : le roi arrive !', 'fier'],
  autre: ['Elle est morte, ça me suffit. Prenez les tentacules, et filez : le roi arrive !', 'fier'],
  perdue: ['Ma flotte est au fond, mais la bête est morte. Ça me va. Filez, le roi arrive !', 'fier'],
};
/** Arrivée : au large du bout du quai. */
export const landfall = (h: Haven): Home => ({ x: h.at.x, z: h.at.z + PIER.f1 + 45, r: 120, name: 'Notre île' });

/** Met les trois équipages en triangle autour de l'endroit où la bête va surgir. */
export function trio(war: Armada, ship: string, seed: number, touch: boolean) {
  const [b, n] = TEAM[touch ? 0 : 1], turn = (L: PSpec[], k: number) => L.map((_, i) => L[(i + seed) % L.length]).slice(0, k), own = turn(CORSAIRS.filter(s => s.id !== ship && !s.mortars), 2 * b), big: PSpec[][] = [own.slice(0, b), turn(ROYALS.filter(s => s.tier! > 0 && s.tier! < 4 && !s.mortars), b), own.slice(b)];
  for (const side of [0, 1, 2] as const) {
    const a = (side * TAU) / 3, d = side ? 300 : 235, ux = -Math.sin(a), uz = Math.cos(a), h = Math.atan2(-ux, uz), put = (sp: PSpec, x: number, z: number) => war.add(side, sp, ux * (d + z) + uz * x, uz * (d + z) - ux * x, h), L: PShip[] = [];
    big[side].forEach((sp, i) => { /* le joueur tient le centre de sa ligne */ const k = side ? i : i + 1, q = k % 2 ? -(k + 1) / 2 : k / 2; L.push(put(sp, q * 92, (k % 2) * 30)); }); for (let i = 0; i < n; i++) L.push(put(SMALL[i % SMALL.length], (i - (n - 1) / 2) * 52, i % 2 ? -58 : 70)); if (side === 2) L.forEach((s, i) => { s.name = i ? BEASTS[i % BEASTS.length] : 'La Vieille Rancune'; });
  }
}

export class Hunt implements Mission {
  readonly id = 'kraken'; title = 'La chasse au Kraken'; intro = 'Le roi a mis la tête du Kraken à prix, et sa marine est là pour l’avoir. En vert, les Harponneurs : des baleiniers dont la bête a mangé les familles. Ils la veulent pour eux seuls.'; goal = 'Tuez le Kraken, puis rentrez avec ses tentacules'; limit = TIME; time = 0; reward = 0; cues: Mission['cues'] = []; over: Mission['over'] = null; marks: PShip[] = [];
  /** la bête d'abord, le retour ensuite */ phase: 'bête' | 'roi' = 'bête'; /** tentacules rapportés */ limbs = 0; readonly beast: Kraken; voice: Speaker = { who: CACHALOT, line: null }; private told = 0; private tell = 0; private said = new Set<string>(); private late: { t: number; who: Face; line: { t: string; mood: Mood } }[] = []; private readonly mother: PShip | undefined;
  /** `port` : où rentrer une fois la bête morte ; sans lui, il faut couler l'amiral ou tenir jusqu'à ce qu'il renonce. */
  constructor(private w: PWorld, private war: Armada, private me: () => PShip, private seed: number, private diff = 1, private port: Home | null = null) { this.beast = w.kraken = new Kraken(w, diff ? 2 : 1); this.beast.lure(DAWN, 0, 0); this.mother = w.ships.find(s => s.side === 2); for (const s of w.ships) if (!s.side && s !== me()) s.guard *= OURS[diff] ?? 0.7; }
  get chief(): PShip | null { return this.marks[0] ?? null; }
  get live() { return this.marks.filter(s => s.alive && s.side === 1); }
  get home(): Home | null { return this.phase === 'roi' ? this.port : null; }
  get left() { return Math.max(0, this.limit - this.time); }
  get clock() { const t = Math.ceil(this.left); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  /** Mètres restants avant le port. */ private get far() { const h = this.port, p = this.me().pos; return h ? Math.max(0, Math.hypot(p.x - h.x, p.z - h.z) - h.r) : 1e9; }
  get progress() { const c = this.chief; return !c ? `Tuez le Kraken : ${Math.ceil(this.beast.force01 * 100)} %` : this.port ? `Rentrez à notre île : ${Math.round(this.far)} m` : `Coulez ${nom(c)} : ${c.alive ? Math.round(c.health * 100) : 0} %`; }
  private say(msg: string, lvl: 0 | 1 | 2) { this.cues.push({ msg, lvl }); }
  /** La Mère Cachalot parle, une fois par réplique. */ private speak(k: keyof typeof SAYS) { if (this.said.has(k)) return; this.said.add(k); const [t, mood] = SAYS[k]; this.voice = { who: CACHALOT, line: { t, mood } }; }
  private end(win: boolean, title: string, text: string) { this.over = { win, title, text }; this.reward = win ? Math.min(1, this.limbs / 3) : 0; return win ? 1 : -1; }
  /** On garde les tentacules : un pour la victoire, un pour le coup de grâce, un pour cinq tranchés, un si l'amiral est coulé. */
  private keep(title: string, how: string) { const m = this.w.tally.mine.beast, c = this.chief!; this.limbs = 1 + (m.slain ? 1 : 0) + (m.cut >= LIMBS ? 1 : 0) + (c.alive ? 0 : 1); stow('tentacule', this.limbs); const n = this.limbs, why = [m.slain ? 'le coup de grâce' : '', m.cut >= LIMBS ? `${m.cut} tranchés` : '', c.alive ? '' : 'l’amiral coulé'].filter(Boolean).join(', '); return this.end(true, title, `${how} Vous gardez ${n} tentacule${n > 1 ? 's' : ''} de Kraken${why ? ` (${why})` : ''}, à vendre sur notre île.`); }
  /** L'amiral et son escorte arrivent du large : dans notre dos quand on regarde le port, sinon de l'autre côté de la bête. */
  private admiral() {
    const w = this.w, K = this.beast, p = this.me().pos, H = this.port, a0 = H ? Math.atan2(p.x - H.x, -(p.z - H.z)) : Math.atan2(K.x - p.x, -(K.z - p.z)), O = H ? { x: p.x, z: p.z } : { x: K.x, z: K.z }; let x = 0, z = 0, b = 0; for (let i = 0; i < 16; i++) { b = a0 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.35; x = O.x + Math.sin(b) * 480; z = O.z - Math.cos(b) * 480; if ((w.land.empty || w.land.depth(x, z) > 18) && !w.ships.some(s => s.afloat && Math.hypot(s.pos.x - x, s.pos.z - z) < 130)) break; }
    const h = b + Math.PI, put = (sp: PSpec, side: number, back: number) => this.war.add(1, sp, x + Math.cos(b) * side + Math.sin(b) * back, z + Math.sin(b) * side - Math.cos(b) * back, h), G = GIANTS_ROYAL.filter(s => s.guns.length), T = ROYALS.filter(s => s.tier === 3 || s.tier === 2).filter(s => !s.mortars), c = put(G[this.seed % G.length], 0, 0), who = WHO[rivalMemory().who]; /* le même amiral que dans les autres batailles */ c.name = who.name; c.guard = [2.4, 1.9, 1.35][this.diff] ?? 1.9; this.marks = [c]; const n = this.diff; for (let i = 0; i < n; i++) put(T[(this.seed + i) % T.length], i ? -95 : 95, 40); for (let i = 0; i < 1 + this.diff; i++) put(SMALL[i % SMALL.length], (i % 2 ? -1 : 1) * (55 + 40 * i), -50); this.war.size += 2 + 2 * this.diff;
    this.late.push({ t: 18, who, line: { t: who.name.includes('Bragg') ? 'CES TENTACULES SONT AU ROI ! RENDEZ-LES OU JE VIENS LES CHERCHER !' : who.name.includes('Pétoche') ? 'Ces tentacules sont au roi. Si vous partez vite, je dirai que je ne vous ai pas vus.' : 'Ces tentacules appartiennent au roi. Rendez-les, et je vous coulerai proprement.', mood: 'fier' } });
  }
  /** La bête morte, on se remet en état de rentrer : trous bouchés, eau pompée, canons remontés, une partie des hommes relevée, un mât de fortune si besoin. */
  private rally() { for (const s of this.w.ships) if (s.side === 0 && s.alive) { for (const h of s.holes) h.plug = 1; for (let i = 0; i < s.water.length; i++) s.water[i] *= 0.3; s.fire.fill(0); s.steer = 1; s.crew = Math.min(s.spec.crew, s.crew + Math.round(s.spec.crew * 0.35)); for (const q of s.guns) q.ok = true; let up = false; for (const m of s.masts) { if (s.rig >= JURY) break; m.top = m.h; m.crack = false; m.wound = 0; for (const v of m.sails) { v.ok = true; v.k = Math.max(v.k, 0.8); v.holes.length = 0; } up = true; } if (up) this.w.emit({ t: 'mâté', ship: s }); } }
  /** Leur compte est réglé : les Harponneurs s'en vont sans tirer, et plus personne ne les vise. */
  private leave() { const H = this.port, a = H ? Math.atan2(-H.x, H.z) : 0; for (const s of this.w.ships) if (s.side === 2 && s.alive) { s.out = true; const d = Math.atan2(s.pos.x, -s.pos.z), b = Math.abs(wrapPi(d - a)) < 1.2 ? d : a + (wrapPi(d - a) < 0 ? -1.2 : 1.2); s.ai!.order.to = { x: Math.sin(b) * 5000, z: -Math.cos(b) * 5000 }; s.ai!.order.pace = 1; } }
  /** Ce que dit la Mère Cachalot pendant la chasse. */
  private chat(dt: number) {
    const M = this.mother; if (this.tell > 0 && (this.tell -= dt) <= 0) this.say(this.port ? 'Rentrez à notre île, au repère vert !' : `Le roi veut votre trophée ! ${this.chief!.name} arrive`, 2); for (const L of this.late) if ((L.t -= dt) <= 0 && (L.who === CACHALOT || this.chief?.alive)) this.voice = { who: L.who, line: L.line }; this.late = this.late.filter(L => L.t > 0); if (this.phase === 'roi' || !M) return;
    if (this.time > 2) this.speak('salut'); if (this.time < 20) return; if (!M.alive) { if (this.w.ships.some(s => s.side === 2 && s.alive)) this.speak('coule'); return; } if (this.beast.force01 < 0.55) this.speak('saigne'); else if (M.pos.distanceTo(this.me().pos) < 170) this.speak('proche');
  }
  /** 1 gagné, -1 perdu, 0 en cours. Mène aussi la bataille. */
  step(dt: number): number {
    const r = this.war.step(dt); if (this.over) return this.over.win ? 1 : -1; this.time += dt; const w = this.w, D = w.tally.beast.dead, m = w.tally.mine.beast; this.chat(dt);
    if (this.phase === 'bête' && D) { this.phase = 'roi'; this.limit = this.time + DUEL; this.told = 0; const green = w.ships.some(s => s.side === 2 && s.alive); this.rally(); this.leave(); this.admiral(); const c = this.chief!; this.goal = this.port ? 'Rentrez à notre île avec les tentacules' : `Coulez ${nom(c)}, ou tenez jusqu’à ce que le roi renonce`; /* après l'annonce de la mort de la bête */ this.tell = 2.6; /* elle attend que l'annonce soit lue */ const [t, mood] = SAYS[!green ? 'perdue' : m.slain ? 'vous' : 'autre']; this.late.push({ t: 6, who: CACHALOT, line: { t, mood } }); }
    if (r < 0) return this.end(false, this.phase === 'bête' ? 'Le Kraken a gagné' : 'Le roi emporte le trophée', this.phase === 'bête' ? `Il lui restait ${Math.ceil(this.beast.force01 * 100)} % de vie.` : 'La bête est morte, mais il ne reste personne pour garder ses tentacules.');
    if (this.phase === 'roi') {
      const p = this.me(), c = this.chief!; /* sans joueur à la barre, le navire rentre aussi */ if (p.ai && this.port) { p.ai.order.to = { x: this.port.x, z: this.port.z }; p.ai.order.pace = 1; }
      if (!this.live.length) return this.keep('L’amiral est coulé', `${c.name} voulait vos tentacules, il a eu le fond.`.replace(/il a eu/, c.name.startsWith('Amirale') ? 'elle a eu' : 'il a eu'));
      if (p.alive && this.far <= 0) return this.keep('Rentrés au port', 'Le roi n’ose pas venir sous les canons de notre île.');
      if (this.time >= this.limit) return this.keep('Le roi renonce', 'Vous l’avez semé.');
    } else if (this.time >= this.limit) return this.end(false, 'Le Kraken s’échappe', `Il replonge pour de bon, avec ${Math.ceil(this.beast.force01 * 100)} % de sa vie.`);
    if (this.phase === 'bête') for (const [i, t] of [60, 20].entries()) if (this.left < t && this.told <= i) { this.told = i + 1; this.say(i ? 'Plus que 20 secondes' : 'Plus qu’une minute !', i ? 2 : 1); } return 0;
  }
}
