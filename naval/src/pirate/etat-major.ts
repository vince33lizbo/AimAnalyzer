// Mode pirate, état-major : ce que les navires d'un même camp savent et décident ensemble. Qui vise qui, qui arrive par où,
// ce que la flotte a compris des habitudes du joueur, et ce qu'il faut lui dire pour que cette intelligence se voie.
import { DEG, clamp, wrapPi } from '../sim/core';
import { Ambush } from './embuscade';
import { Court } from './garde';
import { Tricks } from './ruses';
import type { PShip, PWorld } from './sim';

/** Placement des attaquants : écart entre deux voisins, ouverture au plus de part et d'autre du centre. */
const SPREAD = 42 * DEG, OPEN = 66 * DEG;
/** Bordées du joueur observées avant de conclure, et part d'un même bord qui trahit une habitude. */
const LEARN = { seen: 5, lean: 0.72 };
/** Secondes entre deux avertissements au joueur. */
const QUIET = 13;

export class Staff {
  /** navires qui visent chaque ennemi, remis à jour chaque seconde */ on = new Map<PShip, PShip[]>();
  /** cap voulu, vu de la cible, pour chaque attaquant */ berth = new Map<PShip, number>();
  /** messages pour le joueur */ cues: { msg: string; lvl: 0 | 1 | 2 }[] = [];
  /** bordées récentes du joueur : bâbord, tribord */ private fired = [0, 0]; private seen = 0; /** bord que sa flotte ennemie évite : 0, 1, ou rien */ learnt: 0 | 1 | null = null;
  /** navires qui feignent de fuir, et leur cible */ bait = new Map<PShip, { foe: PShip; until: number; near: number }>();
  private t = 0; private quiet = 6; private last = '';
  /** embuscades derrière les îles */ readonly ambush: Ambush; /** le joueur et sa garde */ readonly court: Court; /** ruses du plus faible */ readonly tricks: Tricks;
  constructor(private w: PWorld) { const say = (m: string, l: 0 | 1 | 2, q?: number) => this.say(m, l, q); this.ambush = new Ambush(w, say); this.court = new Court(w, say); this.tricks = new Tricks(w, say); }
  /** Une bordée part : on retient de quel bord le joueur aime tirer. */
  heard(s: PShip, side: 0 | 1, at: PShip | null = null) {
    if (s !== this.w.tally.me || s.ai) return; if (at && at.side !== s.side) this.court.point(at); this.fired[0] *= 0.88; this.fired[1] *= 0.88; this.fired[side]++; this.seen++;
    const a = this.fired[1] / (this.fired[0] + this.fired[1]), was = this.learnt; if (this.seen < LEARN.seen) return;
    this.learnt = a > LEARN.lean ? 1 : a < 1 - LEARN.lean ? 0 : null;
    if (this.learnt !== null && this.learnt !== was && this.w.ships.some(o => o.ai?.target === s && o.ai.wit > 0.6)) this.say(`Ils ont compris : vous tirez à ${this.learnt ? 'tribord' : 'bâbord'}, ils viendront de l’autre bord`, 1, 0);
  }
  say(msg: string, lvl: 0 | 1 | 2, wait = QUIET) { if (msg === this.last || (this.quiet > 0 && wait > 0)) return; this.last = msg; this.quiet = QUIET; this.cues.push({ msg, lvl }); }
  /** Un capitaine change de proie : les autres le savent tout de suite. */
  pick(s: PShip, T: PShip, old: PShip | null) { if (old === T) return; if (old) { const L = this.on.get(old), i = L ? L.indexOf(s) : -1; if (i >= 0) L!.splice(i, 1); } const L = this.on.get(T); if (!L) this.on.set(T, [s]); else if (!L.includes(s)) L.push(s); }
  attackers(o: PShip) { return this.on.get(o) ?? NONE; }
  step(dt: number) {
    this.quiet -= dt; this.ambush.step(dt); if ((this.t -= dt) > 0) return; this.t = 1; const w = this.w; this.on.clear(); this.berth.clear();
    for (const s of w.ships) { const T = s.alive ? s.ai?.target : null; if (T?.alive && !s.ai!.back) { const L = this.on.get(T); if (L) L.push(s); else this.on.set(T, [s]); } }
    for (const [T, L] of this.on) this.ring(T, L);
    for (const [s, b] of this.bait) if (!s.alive || !b.foe.alive || w.time > b.until + 25) this.bait.delete(s);
    this.tricks.step(); this.court.step(); this.warn();
  }
  /** Tenaille : les attaquants s'ouvrent en éventail autour d'une même proie, tournés vers sa poupe. Jamais face à face : ils se tireraient dessus. */
  private ring(T: PShip, L: PShip[]) {
    if (L.length < 2) return; const at = (s: PShip) => Math.atan2(s.pos.x - T.pos.x, -(s.pos.z - T.pos.z)), stern = T.heading + Math.PI; let x = 0, z = 0;
    for (const s of L) { const d = 1 / (60 + s.pos.distanceTo(T.pos)); x += Math.sin(at(s)) * d; z += Math.cos(at(s)) * d; } const mid = Math.atan2(x, z), c = mid + clamp(wrapPi(stern - mid), -0.6, 0.6);
    const R = L.map(s => ({ s, a: wrapPi(at(s) - c) })).sort((p, q) => p.a - q.a), gap = Math.min(SPREAD, (2 * OPEN) / (R.length - 1)); R.forEach((r, i) => this.berth.set(r.s, c + (i - (R.length - 1) / 2) * gap));
  }
  /** Prévient le joueur de ce qui se trame contre lui : il peut répondre, et il voit que ce n'est pas du hasard. */
  private warn() {
    const w = this.w, me = w.tally.me; if (!me?.alive || me.ai) return; const L = this.attackers(me); if (this.quiet > 0) return;
    for (const s of L) { const dx = s.pos.x - me.pos.x, dz = s.pos.z - me.pos.z, d = Math.hypot(dx, dz), b = Math.atan2(dx, -dz); if (d > 170 || s.spec.L < 20 || Math.abs(wrapPi(b - me.heading - Math.PI)) > 0.5 || !s.ai) continue; this.say(`${s.name} passe derrière vous, virez !`, 2); return; }
    const N = L.filter(s => s.pos.distanceTo(me.pos) < 260); if (N.length > 2) { const A = N.map(s => Math.atan2(s.pos.x - me.pos.x, -(s.pos.z - me.pos.z))); let wide = 0; for (const a of A) for (const b of A) wide = Math.max(wide, Math.abs(wrapPi(a - b))); if (wide > 1.7) this.say(`${N.length} navires vous prennent en tenaille !`, 2); }
  }
}
const NONE: PShip[] = [];
