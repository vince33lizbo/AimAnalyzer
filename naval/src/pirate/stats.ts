// Mode pirate, statistiques : la simulation y note chaque tir, chaque coup et chaque perte. Aucun affichage ici (bilan.ts).
// Tout est compté trois fois : pour le navire qui agit, pour son camp, et pour le joueur quand c'est lui qui tient la barre.
import type { Vector3 } from 'three';
import type { Ammo, Ball, PEvent, PShip } from './sim';
import type { PSpec } from './specs';

export type End = 'coulé' | 'rendu' | 'explosé' | 'mis en pièces' | 'renversé' | 'emporté';
/** Navire mis hors de combat. `by` : son vainqueur, ou nul si c'est la mer. */
export interface Out { ship: PShip; id: string; name: string; side: number; tier: number; guns: number; how: End; t: number; by: string | null; bySide: number; mine: boolean }
/** Une bordée : ce qui est parti, ce qui a touché l'ennemi. */
export interface Volley { n: number; hit: number }
/** Un coup de canon : tous ses projectiles partagent la même fiche, il ne touche donc qu'une fois. */
export interface Lot { hit: boolean; m: Vector3; v: Volley }
export class Rec {
  shots = 0; ammo: Record<Ammo | 'bombe', number> = { boulet: 0, ramé: 0, mitraille: 0, bombe: 0 }; /** poids de fer tiré, en livres */ iron = 0; salvos = 0;
  hits = 0; /** plus long coup au but (m) */ far = 0; /** le plus de coups au but en une bordée */ best = 0; holes = 0; masts = 0; guns = 0; men = 0; crits = 0; rams = 0; hooks = 0; /** brûlots lancés, navires ennemis qu'ils ont incendiés */ fires = 0; burnt = 0; /** forteresses écrasées */ forts = 0; /** géants achevés au ralenti */ legends = 0; sunk: Out[] = []; assists = 0;
  /** la même chose, sur son propre camp */ oops = { hits: 0, holes: 0, masts: 0, guns: 0, men: 0, rams: 0, burnt: 0, sunk: [] as Out[], assists: 0 }; /** coups sur un navire déjà rendu */ dis = 0;
  /** face au Kraken : coups au but, tentacules tranchés, part de sa vie enlevée, navires libérés (et ennemis libérés par mégarde), fois où il a saisi ce navire, fois où ce navire s'en est sorti, coup de grâce */ beast = { hits: 0, cut: 0, harm: 0, freed: 0, foes: 0, seized: 0, fled: 0, slain: 0 };
  /** ce qu'il a subi, tir allié compris */ got = { hits: 0, friend: 0, holes: 0, masts: 0, guns: 0, men: 0 }; lost: Out[] = []; damage = 0;
  constructor(public name = '', public side = 0, public spec: PSpec | null = null) {}
  get acc() { return this.shots ? this.hits / this.shots : 0; }
}
type Dealt = 'holes' | 'masts' | 'guns' | 'men';
/** Part des dégâts d'un navire à partir de laquelle on a « aidé » à le couler. */
const HELP = 0.15; /** Secondes entre deux points de la courbe, et nombre de points gardés. */
const EVERY = 3, POINTS = 160;

export class Tally {
  /** navire tenu par le joueur en ce moment, ou nul */ me: PShip | null = null; mine = new Rec('Vous'); ships = new Map<PShip, Rec>(); camp = [new Rec('Pirates', 0), new Rec('Marine du roi', 1), /* chasse au Kraken seulement */ new Rec('Harponneurs', 2)]; outs: Out[] = []; start = [0, 0, 0];
  /** navires en état de se battre, au fil du temps */ curve: { t: number; n: number[] }[] = []; time = 0;
  /** temps à la barre (s), route parcourue (m), vitesse maxi (m/s), navires commandés */ helm = 0; dist = 0; top = 0; held = new Set<PShip>();
  /** auteur du coup en cours, et son coup de canon */ by: PShip | null = null; /** ou la bête, la mer : ce qui frappe sans être un navire */ wild: Rec | null = null; /** le Kraken s'est montré ; sa mort */ beast = { met: false, dead: null as { t: number; by: string | null } | null }; lot: Lot | null = null; /** trombes marines : combien, mâts arrachés, navires pris, fois où le joueur y est passé */ spout = { seen: 0, masts: 0, ships: new Set<PShip>(), me: 0 };
  private log = new Map<PShip, Map<Rec, { k: number; ship: PShip | null }>>(); private gone = new Map<PShip, number>(); private every = EVERY; private next = 0;
  rec(s: PShip) { let r = this.ships.get(s); if (!r) this.ships.set(s, (r = new Rec(s.name, s.side, s.spec))); return r; }
  private give(s: PShip, f: (r: Rec) => void) { f(this.rec(s)); f(this.camp[s.side]); if (s === this.me) f(this.mine); }
  // ------- Ce que la simulation signale -------
  step(dt: number, ships: PShip[]) {
    const m = this.me; if (m?.alive) { this.held.add(m); this.helm += dt; this.dist += Math.abs(m.u) * dt; this.top = Math.max(this.top, m.u); } this.time += dt; if (this.time >= this.next) { this.next = this.time + this.every; this.point(ships); }
  }
  /** Ajoute un point à la courbe. Trop de points : on en garde un sur deux, deux fois plus espacés. */
  point(ships: PShip[]) { const n = [0, 0, 0]; for (const s of ships) if (s.alive && !s.out && !s.fuse) n[s.side]++; if (!this.curve.length) this.start = [...n]; if (this.curve[this.curve.length - 1]?.t === this.time) this.curve.pop(); this.curve.push({ t: this.time, n }); if (this.curve.length > POINTS) { this.curve = this.curve.filter((_, i) => i % 2 === 0); this.every *= 2; } }
  /** Bordée qui part : rend sa fiche. */
  salvo(s: PShip, n: number): Volley { if (n) this.give(s, r => r.salvos++); return { n, hit: 0 }; }
  shot(s: PShip, kind: Ammo | 'bombe', cal: number, m: Vector3, v: Volley): Lot { this.give(s, r => { r.shots++; r.ammo[kind]++; r.iron += cal; }); return { hit: false, m, v }; }
  /** Le coup d'un boulet commence : tout ce qui suit lui revient, jusqu'à `end`. */
  begin(b: Ball) { this.by = b.from; this.lot = b.lot ?? null; } end() { this.by = this.lot = null; }
  /** Premier contact d'un coup de canon avec un navire. */
  touch(s: PShip) {
    const f = this.by, L = this.lot; if (!f || !L || L.hit || s.lost || s === f) return; L.hit = true; if (s.struck) { this.give(f, r => r.dis++); return; }
    if (f.side === s.side) { this.give(f, r => r.oops.hits++); this.give(s, r => r.got.friend++); } else { const d = L.m.distanceTo(s.pos); L.v.hit++; this.give(f, r => { r.hits++; r.far = Math.max(r.far, d); r.best = Math.max(r.best, L.v.hit); }); this.give(s, r => r.got.hits++); }
  }
  /** Dégâts : `n` à afficher, `k` leur poids (1 : de quoi mettre ce navire hors de combat). */
  private hurt(s: PShip, w: Dealt, n: number, k: number) {
    if (s.lost || s.struck) return; this.give(s, r => { r.got[w] += n; }); const f = this.by; if (!f && this.wild) { let L = this.log.get(s); if (!L) this.log.set(s, (L = new Map())); const o = L.get(this.wild); if (o) o.k += k; else L.set(this.wild, { k, ship: null }); return; } if (!f || f === s) return; const ami = f.side === s.side; this.give(f, r => { if (ami) r.oops[w] += n; else { r[w] += n; r.damage += k; } });
    let L = this.log.get(s); if (!L) this.log.set(s, (L = new Map())); const key = f === this.me ? this.mine : this.rec(f), o = L.get(key); if (o) { o.k += k; o.ship = f; } else L.set(key, { k, ship: f });
  }
  hole(s: PShip, cal: number) { this.hurt(s, 'holes', 1, cal / 18 / (s.spec.L * 5)); }
  men(s: PShip, n: number) { if (n > 0) this.hurt(s, 'men', n, n / s.spec.crew / 0.78); }
  raze(s: PShip) { this.give(s, r => r.forts++); }
  launch(s: PShip) { this.give(s, r => r.fires++); } /** Un brûlot de `f` met le feu à `s`. */ scorch(f: PShip, s: PShip) { if (s.struck) return; const ami = f.side === s.side; this.give(f, r => { if (ami) r.oops.burnt++; else r.burnt++; }); if (ami && s !== f) this.give(s, r => r.got.friend++); }
  crit() { if (this.by) this.give(this.by, r => r.crits++); }
  /** `by` ouvre le flanc de `s` avec son étrave. */
  ram(by: PShip, s: PShip) { if (s.lost || by.lost) return; this.give(by, r => { if (by.side === s.side) r.oops.rams++; else r.rams++; }); }
  event(e: PEvent) {
    if (e.t === 'bois' || e.t === 'voile' || e.t === 'homme') this.touch(e.ship); else if (e.t === 'pièce') { if (!e.ship.broken) this.hurt(e.ship, 'guns', 1, 0.4 / e.ship.guns.length); } else if (e.t === 'mât') { if (!e.ship.broken) this.hurt(e.ship, 'masts', 1, 0.12); }
    else if (e.t === 'coule' || e.t === 'rend') this.out(e.ship); else if (e.t === 'grappin') this.give(e.rope.from, r => r.hooks++);
  }
  /** Navire hors de combat. Il revient à qui l'a le plus abîmé ; explosion, bateau renversé ou pont pris (`boss`) : à l'auteur du coup. Un navire rendu puis sabordé ne compte qu'une fois, un navire pris puis perdu par ses nouveaux maîtres compte pour eux. */
  out(s: PShip, boss: PShip | null = null) {
    if (s.fuse || this.gone.get(s) === s.side) return; this.gone.set(s, s.side); const L = [...(this.log.get(s) ?? [])], sum = L.reduce((a, [, o]) => a + o.k, 0), direct = boss ?? ((s.broken || s.over) && this.by !== s ? this.by : null); this.log.delete(s);
    let who: { r: Rec; ship: PShip | null } | null = this.wild && !this.by && !boss ? { r: this.wild, ship: null } : direct ? { r: direct === this.me ? this.mine : this.rec(direct), ship: direct } : null; if (!who && !s.over) { let m = 0; for (const [r, o] of L) if (o.k > m) { m = o.k; who = { r, ship: o.ship }; } }
    const mine = who?.r === this.mine, how: End = s.eaten ? 'emporté' : s.over ? 'renversé' : s.broken ? (s.wrecked ? 'mis en pièces' : 'explosé') : s.struck ? 'rendu' : 'coulé', o: Out = { ship: s, id: s.spec.id, name: s.name, side: s.side, tier: s.spec.tier ?? 0, guns: s.guns.length, how, t: this.time, by: who?.ship?.name ?? who?.r.name ?? null, bySide: who?.ship?.side ?? -1, mine };
    this.outs.push(o); for (const r of [this.rec(s), this.camp[s.side], ...(s === this.me ? [this.mine] : [])]) r.lost.push(o);
    if (who && !who.ship) who.r.sunk.push(o); if (who?.ship) { const ami = who.ship.side === s.side; for (const r of [this.rec(who.ship), this.camp[who.ship.side], ...(mine ? [this.mine] : [])]) (ami ? r.oops.sunk : r.sunk).push(o); }
    for (const [r, x] of L) if (r !== who?.r && x.k > sum * HELP) { if (!x.ship) continue; if (x.ship.side === s.side) r.oops.assists++; else r.assists++; }
  }
  // ------- Trombes marines -------
  whirl(s: PShip) { this.spout.ships.add(s); if (s === this.me) this.spout.me++; }
  torn() { this.spout.masts++; }
  // ------- Le Kraken -------
  /** Un tir touche la bête : il compte comme un coup au but. */
  strike(b: Ball | null) { const f = b?.from ?? this.by, L = b ? b.lot : this.lot; if (!f || !L || L.hit) return; L.hit = true; L.v.hit++; this.give(f, r => { r.hits++; r.beast.hits++; r.best = Math.max(r.best, L.v.hit); }); }
  harm(s: PShip, k: number) { this.give(s, r => { r.beast.harm += k; }); }
  sever(s: PShip) { this.give(s, r => r.beast.cut++); }
  seized(s: PShip) { this.give(s, r => r.beast.seized++); }
  /** `s` échappe à la bête, grâce à `by`. */
  free(s: PShip, by: PShip | null) { this.give(s, r => r.beast.fled++); if (by && by !== s) this.give(by, r => { if (by.side === s.side) r.beast.freed++; else r.beast.foes++; }); }
  slain(by: PShip | null) { this.beast.dead = { t: this.time, by: by?.name ?? null }; if (by) this.give(by, r => r.beast.slain++); }
  /** Meilleurs navires de la bataille : navires mis hors de combat, puis dégâts. */
  ranking(n = 8) { return [...this.ships].filter(([, r]) => r.damage > 0 || r.sunk.length).sort(([, a], [, b]) => b.sunk.length - a.sunk.length || b.damage - a.damage).slice(0, n).map(([ship, r]) => ({ ship, r })); }
}

// ------- Carrière : ce qui reste d'une bataille à l'autre, sur cet appareil -------
export interface Career { v: 1; battles: number; wins: number; time: number; dist: number; shots: number; hits: number; iron: number; men: number; masts: number; holes: number; sunk: number; allies: number; oops: number; lost: number; /** tentacules tranchés, Krakens tués */ limbs: number; krakens: number; best: Bests }
export interface Bests { sunk: number; men: number; far: number; salvo: number; acc: number; allies: number }
export const BESTS: Record<keyof Bests, string> = { sunk: 'Navires ennemis en une bataille', men: 'Marins ennemis fauchés en une bataille', far: 'Plus long coup au but', salvo: 'Meilleure bordée', acc: 'Meilleure précision', allies: 'Alliés coulés en une bataille' };
/** Coups tirés au moins pour que la précision compte comme record. */ const FAIR = 50;
export const fresh = (): Career => ({ v: 1, battles: 0, wins: 0, time: 0, dist: 0, shots: 0, hits: 0, iron: 0, men: 0, masts: 0, holes: 0, sunk: 0, allies: 0, oops: 0, lost: 0, limbs: 0, krakens: 0, best: { sunk: 0, men: 0, far: 0, salvo: 0, acc: 0, allies: 0 } });
const KEY = 'merdefer.pirate.carriere'; let kept: Career | null = null;
export function career(): Career { if (kept) return kept; const d = fresh(); try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j?.v === 1) return (kept = { ...d, ...j, best: { ...d.best, ...j.best } }); } catch { /* illisible ou stockage bloqué : carrière neuve */ } return (kept = d); }
/** Ajoute une bataille à la carrière. Rend les records battus ; la première bataille n'en bat aucun. */
export function enlist(c: Career, T: Tally, win: boolean): Set<keyof Bests> {
  const m = T.mine, b: Bests = { sunk: m.sunk.length, men: m.men, far: m.far, salvo: m.best, acc: m.shots >= FAIR ? m.acc : 0, allies: m.oops.sunk.length }, won = new Set<keyof Bests>(); for (const k of Object.keys(b) as (keyof Bests)[]) if (b[k] > c.best[k]) { if (c.battles) won.add(k); c.best[k] = b[k]; }
  c.battles++; if (win) c.wins++; c.time += T.helm; c.dist += T.dist; c.shots += m.shots; c.hits += m.hits; c.iron += m.iron; c.men += m.men; c.masts += m.masts; c.holes += m.holes; c.sunk += m.sunk.length; c.allies += m.oops.sunk.length; c.oops += m.oops.hits; c.lost += m.lost.length; c.limbs += m.beast.cut; c.krakens += m.beast.slain; return won;
}
export function keep(c: Career) { kept = c; try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* stockage bloqué : la carrière dure le temps de la page */ } }

/** Le tableau de la honte : un verdict, d'irréprochable à traître. */
export function verdict(m: Rec): { rank: string; say: string } {
  const n = m.oops.sunk.length, h = m.oops.hits + m.oops.rams + m.oops.burnt * 9; if (n >= 5) return { rank: 'Meilleur atout du roi', say: 'La marine du roi vous propose une médaille. Votre flotte, une planche.' }; if (n >= 3) return { rank: 'Danger public', say: 'Les survivants demandent à naviguer dans l’autre camp, par sécurité.' }; if (n === 2) return { rank: 'Mauvais collègue', say: 'Une fois, c’est un accident. Deux fois, c’est une habitude.' }; if (n === 1) return { rank: 'Un collègue de moins', say: 'Il était devant. Tout le monde l’avait vu, sauf vous.' };
  if (h > 25) return { rank: 'Voisin redouté', say: 'Personne n’a coulé, mais plus personne ne veut naviguer à côté de vous.' }; if (h) return { rank: 'Quelques excuses à présenter', say: 'Des planches abîmées et des regards noirs, rien de plus.' }; return m.shots ? { rank: 'Irréprochable', say: 'Pas un seul boulet sur un allié. Vos collègues n’en reviennent pas.' } : { rank: 'Innocent', say: 'Aucun coup de canon tiré : difficile de vous accuser.' };
}
