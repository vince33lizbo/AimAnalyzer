// La chasse au Kraken : combat spécial, très dur, choisi à la main. Trois équipages se disputent la bête, puis l'amiral du roi vient voler le trophée. Aucun affichage ici.
import { TAU } from '../sim/core';
import { CORSAIRS, GIANTS_ROYAL, ROYALS, SMALL } from './fleet';
import { Kraken } from './kraken';
import type { Mission } from './quest';
import type { PShip, PWorld } from './sim';
import type { PSpec } from './specs';
import { stow } from './tresor';
import type { Armada } from './war';

export const HUNT = { name: 'La chasse au Kraken', desc: 'Combat spécial, très dur. Vous, les Harponneurs et le roi contre la bête, tous ennemis. Puis l’amiral du roi vient voler le trophée. À gagner : des tentacules à vendre.' };
/** Durée au plus (s), et ce qu'il reste au moins quand l'amiral arrive ; premier bouillonnement ; tentacules tranchés par le joueur pour en garder un de plus. */
export const TIME = 720, DUEL = 330, DAWN = 9, LIMBS = 5;
/** Grands et petits navires par équipage, sur téléphone puis sur ordinateur ; le navire du joueur compte en plus. */
const TEAM: [number, number][] = [[2, 4], [3, 6]];
/** Équipage rival : coques de l'époque, noms de mer. */
const BEASTS = ['Le Cachalot', 'Le Narval', 'L’Orque', 'Le Requin', 'La Murène', 'L’Espadon', 'Le Barracuda', 'La Raie', 'Le Congre', 'La Pieuvre'];

/** Met les trois équipages en triangle autour de l'endroit où la bête va surgir. */
export function trio(war: Armada, ship: string, seed: number, touch: boolean) {
  const [b, n] = TEAM[touch ? 0 : 1], turn = (L: PSpec[], k: number) => L.map((_, i) => L[(i + seed) % L.length]).slice(0, k), own = turn(CORSAIRS.filter(s => s.id !== ship && !s.mortars), 2 * b), big: PSpec[][] = [own.slice(0, b), turn(ROYALS.filter(s => s.tier! > 0 && s.tier! < 4 && !s.mortars), b), own.slice(b)];
  for (const side of [0, 1, 2] as const) {
    const a = (side * TAU) / 3, d = side ? 300 : 235, ux = -Math.sin(a), uz = Math.cos(a), h = Math.atan2(-ux, uz), put = (sp: PSpec, x: number, z: number) => war.add(side, sp, ux * (d + z) + uz * x, uz * (d + z) - ux * x, h), L: PShip[] = [];
    big[side].forEach((sp, i) => { /* le joueur tient le centre de sa ligne */ const k = side ? i : i + 1, q = k % 2 ? -(k + 1) / 2 : k / 2; L.push(put(sp, q * 92, (k % 2) * 30)); }); for (let i = 0; i < n; i++) L.push(put(SMALL[i % SMALL.length], (i - (n - 1) / 2) * 52, i % 2 ? -58 : 70)); if (side === 2) L.forEach((s, i) => { s.name = BEASTS[i % BEASTS.length]; });
  }
}

export class Hunt implements Mission {
  readonly id = 'kraken'; title = 'La chasse au Kraken'; intro = 'Une bête énorme rôde ici, et vous n’êtes pas seuls à la vouloir. Les Harponneurs, en vert, et la marine du roi sont déjà là.'; goal = 'Tuez le Kraken, puis battez l’amiral du roi'; limit = TIME; time = 0; reward = 0; cues: Mission['cues'] = []; over: Mission['over'] = null; marks: PShip[] = [];
  /** la bête d'abord, l'amiral ensuite */ phase: 'bête' | 'roi' = 'bête'; /** tentacules rapportés */ limbs = 0; readonly beast: Kraken; private told = 0;
  constructor(private w: PWorld, private war: Armada, private me: () => PShip, private seed: number, private diff = 1) { this.beast = w.kraken = new Kraken(w, diff ? 2 : 1); this.beast.lure(DAWN, 0, 0); }
  get chief(): PShip | null { return this.marks[0] ?? null; }
  get live() { return this.marks.filter(s => s.alive && s.side === 1); }
  get left() { return Math.max(0, this.limit - this.time); }
  get clock() { const t = Math.ceil(this.left); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  get progress() { const c = this.chief; return c ? `Coulez ${c.name} : ${c.alive ? Math.round(c.health * 100) : 0} %` : `Tuez le Kraken : ${Math.ceil(this.beast.force01 * 100)} %`; }
  private say(msg: string, lvl: 0 | 1 | 2) { this.cues.push({ msg, lvl }); }
  private end(win: boolean, title: string, text: string) { this.over = { win, title, text }; this.reward = win ? this.limbs / 3 : 0; return win ? 1 : -1; }
  /** L'amiral et son escorte, au large de l'endroit où la bête est morte, du côté opposé au joueur. */
  private admiral() {
    const w = this.w, K = this.beast, p = this.me().pos, a0 = Math.atan2(K.x - p.x, -(K.z - p.z)); let x = 0, z = 0, b = 0; for (let i = 0; i < 16; i++) { b = a0 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.35; x = K.x + Math.sin(b) * 480; z = K.z - Math.cos(b) * 480; if ((w.land.empty || w.land.depth(x, z) > 18) && !w.ships.some(s => s.afloat && Math.hypot(s.pos.x - x, s.pos.z - z) < 130)) break; }
    const h = b + Math.PI, put = (sp: PSpec, side: number, back: number) => this.war.add(1, sp, x + Math.cos(b) * side + Math.sin(b) * back, z + Math.sin(b) * side - Math.cos(b) * back, h), G = GIANTS_ROYAL.filter(s => s.guns.length), T = ROYALS.filter(s => s.tier === 3 || s.tier === 2).filter(s => !s.mortars), c = put(G[this.seed % G.length], 0, 0); c.guard = [2.4, 1.9, 1.35][this.diff] ?? 1.9; this.marks = [c]; const n = this.diff; for (let i = 0; i < n; i++) put(T[(this.seed + i) % T.length], i ? -95 : 95, 40); for (let i = 0; i < 1 + this.diff; i++) put(SMALL[i % SMALL.length], (i % 2 ? -1 : 1) * (55 + 40 * i), -50); this.war.size += 2 + 2 * this.diff;
  }
  /** La bête morte, les pirates reprennent courage : trous bouchés, eau pompée, canons remontés, une partie des hommes relevée. */
  private rally() { for (const s of this.w.ships) if (s.side === 0 && s.alive) { for (const h of s.holes) h.plug = 1; for (let i = 0; i < s.water.length; i++) s.water[i] *= 0.3; s.fire.fill(0); s.steer = 1; s.crew = Math.min(s.spec.crew, s.crew + Math.round(s.spec.crew * 0.35)); for (const q of s.guns) q.ok = true; } }
  /** 1 gagné, -1 perdu, 0 en cours. Mène aussi la bataille. */
  step(dt: number): number {
    const r = this.war.step(dt); if (this.over) return this.over.win ? 1 : -1; this.time += dt; const w = this.w, D = w.tally.beast.dead, m = w.tally.mine.beast;
    if (this.phase === 'bête' && D) { this.phase = 'roi'; this.limit = Math.max(this.limit, this.time + DUEL); this.told = 0; this.rally(); this.admiral(); const c = this.chief!; this.goal = `Coulez ${c.name} avant qu’il n’emporte le trophée`; this.say(`Le roi veut votre trophée ! ${c.name} arrive`, 2); }
    if (r < 0) return this.end(false, this.phase === 'bête' ? 'Le Kraken a gagné' : 'Le roi emporte le trophée', this.phase === 'bête' ? `Il lui restait ${Math.ceil(this.beast.force01 * 100)} % de vie.` : 'La bête est morte, mais il ne reste personne pour garder ses tentacules.');
    if (this.chief && !this.live.length) { this.limbs = 1 + (m.slain ? 1 : 0) + (m.cut >= LIMBS ? 1 : 0); stow('tentacule', this.limbs); const n = this.limbs, why = [m.slain ? 'le coup de grâce était de vous' : '', m.cut >= LIMBS ? `vous en avez tranché ${m.cut}` : ''].filter(Boolean).join(' et '); return this.end(true, 'La bête est à vous', `Vous rapportez ${n} tentacule${n > 1 ? 's' : ''} de Kraken${why ? ` : ${why}` : ''}. ${n > 1 ? 'Ils valent' : 'Il vaut'} une fortune.`); }
    if (this.time >= this.limit) return this.phase === 'bête' ? this.end(false, 'Le Kraken s’échappe', `Il replonge pour de bon, avec ${Math.ceil(this.beast.force01 * 100)} % de sa vie.`) : this.end(false, 'Le roi emporte le trophée', `${this.chief!.name} s’éloigne avec la bête en remorque.`);
    for (const [i, t] of [60, 20].entries()) if (this.left < t && this.told <= i) { this.told = i + 1; this.say(i ? 'Plus que 20 secondes' : 'Plus qu’une minute !', i ? 2 : 1); } return 0;
  }
}
