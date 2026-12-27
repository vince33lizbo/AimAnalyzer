// Mode pirate : le capitaine de l'ordinateur, ennemi ou allié. Il imagine où chaque cap le mènerait, compare ce qu'il donnerait et ce
// qu'il recevrait, puis choisit. Sa précision vient de la difficulté ; son jugement, de `wit` ; ses goûts, de son caractère.
import { DEG, type Rng, clamp, lerp, wrapPi } from '../sim/core';
import { type Temper, type Trait, TRAITS, temper } from './caracteres';
import { REACH, gap } from './rope';
import { covered, might } from './ruses';
import { type Ammo, ARC, MORTAR, type Order, type PShip, type PWorld, SAFE, lure } from './sim';
import { pdeck } from './specs';
import { GALE, SURGE, drive, gage, lithe, tack } from './weather';

/** Caps essayés à chaque réflexion, en écart avec le cap actuel. */
const TURNS = [0, 0.25, -0.25, 0.6, -0.6, 1.05, -1.05, 1.6, -1.6, 2.3, -2.3, 3.1];
/** Instants imaginés (s) et leur poids. */
const LOOK: [number, number][] = [[4, 0.8], [9, 1], [15, 0.7]];
/** Poids du jugement : coups donnés, coups reçus, écart à la distance voulue (de loin, de trop près), place dans la tenaille (grand, petit), avantage du vent, enfilade, distance de combat, envie de se mettre à plusieurs. */
export const WEIGH = { give: 0.85, take: 0.35, far: 1, close: 0.9, berth: 0.3, swarm: 0.5, gage: 0.12, rake: 1.1, range: 0.75, focus: 2 };
/** Le faible contre le fort : rapport de force à partir duquel il ruse, attrait de la poupe, crainte des bordées. */
export const DAVID = { gap: 1.7, stern: 0.9, fear: 1.8, rudder: 1, grab: 0.85 };
/** Ennemis pesés en plus de la cible. */
const NEAR = 4;
/** Ce que le capitaine est en train de faire, dit au joueur. */
export type Plan = 'approche' | 'bordée' | 'poupe' | 'profite' | 'esquive' | 'achève' | 'défend' | 'coffres' | 'feinte' | 'repli' | 'rang' | 'contourne' | 'guet' | 'repêche' | 'chef' | 'mort' | 'emporte' | 'couvert';
/** Intention contre le joueur, puis contre un autre navire. */
const SAY: Record<Plan, [string, (t: string) => string]> = { approche: ['approche de vous', t => `approche ${of(t)}`], bordée: ['vous présente ses canons', t => `présente ses canons, cible ${t}`], poupe: ['cherche votre poupe', t => `cherche la poupe ${of(t)}`], profite: ['profite de votre rechargement', t => `attaque ${t} qui recharge`], esquive: ['évite votre bordée', t => `évite la bordée ${of(t)}`], achève: ['veut vous achever', t => `veut achever ${t}`], défend: ['défend un des siens', () => 'défend un des siens'], coffres: ['en veut à vos coffres', t => `en veut aux coffres ${of(t)}`], feinte: ['prend la fuite', () => 'prend la fuite'], repli: ['se replie pour réparer', () => 'se replie pour réparer'], rang: ['tient son rang', () => 'tient son rang'], contourne: ['s’éclipse vers l’île', () => 's’éclipse vers l’île'], guet: ['guette derrière l’île', () => 'guette derrière l’île'], repêche: ['va repêcher un équipage', () => 'va repêcher un équipage'], chef: ['vous protège', t => `vous protège contre ${t}`], mort: ['semble à la dérive', () => 'semble à la dérive'], emporte: ['emporte sa prise', t => `emporte ${t} et son or`], couvert: ['recharge à couvert', () => 'recharge à couvert'] };
const of = (t: string) => (/^[AEIOUYÉH]/.test(t) && !/^(HMS|Henry)/.test(t) ? `d’${t}` : /^Le /.test(t) ? `du ${t.slice(3)}` : `de ${t}`);

/** Part des pièces d'un bord chargées dans `t` secondes. */
function loaded(s: PShip, q: 0 | 1, t: number) { let n = 0, up = 0; const k = 0.35 + (0.65 * s.crew) / s.spec.crew; for (const g of s.guns) if (g.ok && !g.m && g.s === q) { n++; if (g.cd <= t * k) up++; } return n ? up / n : 0; }
/** Poids de fer d'une bordée intacte de ce bord. */
function iron(s: PShip, q: 0 | 1) { let n = 0; for (const g of s.guns) if (g.ok && !g.m && g.s === q) n += g.cal; return n; }
/** Efficacité d'un tir à cette distance, 0 à 1. */
const reach = (d: number) => clamp(1.15 - d / 330, 0, 1);
/** Combien un cap `h` présente le flanc à un relèvement `b` : 1 plein travers, 0 hors du secteur des pièces. */
const bearing = (b: number, h: number) => { const x = Math.abs(Math.abs(wrapPi(b - h)) - Math.PI / 2) / ARC; return x < 0.8 ? 1 : clamp((1.15 - x) / 0.35, 0, 1); };
/** Force d'une enfilade : tir venu de la poupe (1) ou de la proue (0,55) d'un navire au cap `h`, `from` étant le relèvement du tireur vu de lui. */
const raking = (from: number, h: number) => { const x = Math.abs(wrapPi(from - h)); return x > 2.62 ? 1 : x < 0.42 ? 0.55 : x > 2.2 ? (x - 2.2) / 0.42 : 0; };
/** Ce qu'on sait d'un ennemi pendant une réflexion. */
interface Eye { o: PShip; k: number; pow: [number, number]; up: [number, number][]; /** solidité */ hard: number }

export class AI {
  aim: 'coque' | 'mât' | 'canons' = 'coque'; t = 0; side = 1; target: PShip | null = null; /** jugement, 0 à 1 : finesse des réflexions et ruses permises */ wit: number; private hush = 0; private grab = 14; /** cible cachée derrière une carcasse */ private shut: PShip | null = null;
  /** consignes du chef : même cible, ou place à tenir autour d'un navire */ order: Order = { focus: null, follow: null, slot: 1 };
  /** Repli en cours : secondes écoulées, 0 si le navire combat. */ back = 0; private trips = 0; private goal = 0; private wave = false;
  /** caractère, connu au premier pas */ temper: Temper | null = null; plan: Plan = 'approche'; /** cap retenu, et secondes avant d'y repenser */ private course = 0; mull = 0; private full = 1; private tricks = 1; private refuge = 0; private haven = 0; /** endroit de la coque où il s'acharne */ private spot: { on: PShip | null; f: number } = { on: null, f: 0 };
  constructor(public skill: number, r: Rng, wit = 0.8) { this.wit = wit; this.side = r.chance(0.5) ? 1 : -1; this.t = r.next() * 2; }
  get trait(): Trait { return TRAITS[this.temper ?? 'loyal']; }
  /** Intention, en quelques mots ; `me` est le navire du joueur. */
  intent(me: PShip | null) { const [you, other] = SAY[this.back ? 'repli' : this.plan]; return this.target === me ? you : other(this.target?.name ?? 'l’ennemi'); }

  step(s: PShip, w: PWorld, dt: number) {
    this.temper ??= temper(s); this.hush -= dt; const way = this.order.to; if (this.order.wait) { this.plan = 'guet'; s.helm = 0; s.sail = 0; return; } const foes = w.ships.filter(o => o.side !== s.side && o.alive && !o.out);
    if (!foes.length) { this.target = null; const h = w.away(s) ?? (way ? Math.atan2(way.x - s.pos.x, -(way.z - s.pos.z)) : s.heading); s.helm = clamp(wrapPi(h - s.heading) * 2.2, -1, 1); s.sail = way ? (this.order.pace ?? 1) : 0.5; return; }
    if ((this.t -= dt) < 0 || !this.target?.alive || this.target.side === s.side || this.target.out) this.choose(s, w, foes);
    if (!way && !this.order.follow && !this.order.focus && w.staff.tricks.corpse(s, foes, dt, this.wit, this.temper === 'ruse' ? 1.8 : this.temper === 'fonceur' ? 0.3 : 1)) { this.plan = 'mort'; s.helm = 0; s.sail = 0; s.repair = true; return; }
    if (!way && this.away(s, w, foes, dt)) return;
    const T = this.target!, d = s.pos.distanceTo(T.pos); let turn: number, sail: number;
    if (way) { this.plan = w.staff.ambush.has(s) ? 'contourne' : w.rescue?.has(s) ? 'repêche' : 'rang'; turn = Math.atan2(way.x - s.pos.x, -(way.z - s.pos.z)) - s.heading; sail = this.order.pace ?? 1; if (sail === 1) turn = tack(s.spec, s.heading, s.heading + turn, w.windTo) - s.heading; }
    else if (this.order.follow?.alive) { this.plan = 'rang'; const r = this.rank(s, this.order.follow); turn = r.turn; sail = r.sail; if (sail === 1) turn = tack(s.spec, s.heading, s.heading + turn, w.windTo) - s.heading; }
    else { if ((this.mull -= dt) < 0) { this.mull = lerp(1.5, 0.6, this.wit) * w.rng.range(0.85, 1.15); this.think(s, w, foes); } turn = this.course - s.heading; sail = this.full; }
    turn = this.steer(s, w, wrapPi(turn), T, d); s.sail = this.risk > 0.9 ? 0.5 : sail; s.repair = (s.leaking > 2 && s.flood > 0.15) || s.steer < 0.5; s.helm = clamp(turn * 2.2, -1, 1); this.salvo(s, w, foes);
  }
  /** Choix de l'adversaire : proche, vulnérable, chargé d'or, ou qui menace un ami. On se met à deux ou trois sur une proie, pas davantage. */
  private choose(s: PShip, w: PWorld, foes: PShip[]) {
    this.t = 4 + w.rng.next() * 3; const c = this.trait, me = w.tally.me, big = s.spec.L > 28; if (this.order.focus?.alive) { this.target = this.order.focus; return; }
    const sworn = w.staff.court.oath(s); if (sworn) { w.staff.pick(s, sworn, this.target); this.target = sworn; this.aim = this.wit > 0.6 && w.linked(sworn).length ? 'canons' : 'coque'; return; }
    const val = (o: PShip) => {
      let n = 0; for (const q of w.staff.attackers(o)) if (q !== s && q.side === s.side) n += q.spec.L > 28 ? 1 : 0.6; /* un grand navire occupe plus de monde ; le joueur n'est jamais submergé */ const room = o === me && !o.ai ? w.press : o.spec.L > 40 ? 4 : o.spec.L > 26 ? 2.6 : 1.6, crowd = (n > 0.5 && n < room ? 1 - 0.12 * WEIGH.focus : 1) * (1 + (o === me && !o.ai ? 1.8 : 0.8) * Math.max(0, n - room + 1));
      const d = s.pos.distanceTo(o.pos), weak = 1 - o.health, off = Math.max(0, Math.hypot(o.pos.x - w.hub.x, o.pos.z - w.hub.z) - 450), friend = o.ai?.target ?? null, help = friend && friend.side === s.side && friend !== s ? friend : null; let v = (d + off * 0.7 + 25) * crowd * w.staff.court.pull(s, o) * w.staff.tricks.screen(s, o) / lure(o) ** c.greed;
      v *= o === this.target ? 0.8 : 1; v *= o === this.shut ? 2.2 : 1; if (w.staff.ambush.unseen(o) && d > 130) v *= 6; v *= 1 - this.wit * 0.42 * clamp(weak * 1.5, 0, 1); /* estropié et tout près : on l'achève */ if (o.rig < 0.35 || o.steer < 0.3) v *= 0.85;
      if (big && o.spec.L < 26) v *= 1.45; if (o.ai?.back) v *= d < 90 ? 1 : 2.2; if (help) { if (help.ai?.back) v *= 1 - 0.33 * c.care ** 0.5; if (help.gold) v *= lure(help) ** (-0.5 * c.care); if (help.health < 0.45 && help.spec.L > 28) v *= 1 - 0.22 * c.care ** 0.5; } return v;
    };
    let B = foes[0], bv = 1e9; for (const o of foes) { const v = val(o); if (v < bv) { bv = v; B = o; } } w.staff.pick(s, B, this.target); this.target = B;
    /* où taper : selon l'état de la proie et ses propres goûts, pas au hasard */ const slow = B.rig < 0.45, r = w.rng.next(); this.aim = !slow && r < c.chain * (0.4 + 0.6 * this.wit) ? 'mât' : r > 0.86 ? 'canons' : 'coque'; if (!slow && this.wit > 0.4 && B.ai?.back) this.aim = 'mât'; if (this.spot.on !== B) this.spot = { on: B, f: w.rng.range(-0.3, 0.3) };
  }
  private sight(o: PShip, k: number): Eye { return { o, k, pow: [iron(o, 0), iron(o, 1)], up: LOOK.map(([t]) => [loaded(o, 0, t), loaded(o, 1, t)]), hard: o.spec.L ** 2 * 0.055 * (0.35 + 0.65 * o.health) }; }
  /** Imagine une dizaine de caps, et garde celui qui donne plus qu'il ne coûte. */
  private think(s: PShip, w: PWorld, foes: PShip[]) {
    const T = this.target!, c = this.trait, st = w.staff, me = w.tally.me, dT = s.pos.distanceTo(T.pos), dx = T.pos.x - s.pos.x, dz = T.pos.z - s.pos.z, b0 = Math.atan2(dx, -dz); this.full = 1;
    if (this.feint(s, w, T)) return; const tow = st.tricks.haul.size ? st.tricks.tow(s) : null; if (tow !== null) { this.course = tow; this.plan = 'emporte'; return; }
    const mine = this.sight(s, 1), E: Eye[] = [this.sight(T, 1)]; const near = foes.filter(o => o !== T && Math.abs(o.pos.x - s.pos.x) < 300 && Math.abs(o.pos.z - s.pos.z) < 300).map(o => ({ o, d: o.pos.distanceToSquared(s.pos) })).sort((p, q) => p.d - q.d); for (const { o } of near.slice(0, NEAR)) E.push(this.sight(o, 0.5));
    /* sa bordée vient de partir : on se rapproche avant qu'il ne recharge */ const face: 0 | 1 = Math.sin(b0 + Math.PI - T.heading) >= 0 ? 1 : 0, open = E[0].up[1][face] < 0.45 && dT < 260, base = s.spec.mortars ? 210 : 75 + s.spec.L * 0.9, want = Math.max((s.spec.L + T.spec.L) * 0.5 + 26, base * WEIGH.range * c.range * (open && this.wit > 0.5 ? 0.7 : 1)), berth = st.berth.get(s), nimble = s.spec.L < 26 && T.spec.L > 28;
    const rate = Math.max(2, s.spec.turn * (0.08 + 0.92 * s.steer)) * DEG * 0.85, L = lithe(s.spec), u0 = s.spec.v * (0.1 + 0.9 * s.rig ** 0.7) * (1 - 0.5 * Math.min(1, s.flood * 1.8)); /* bien plus faible que sa proie : il fuit ses bordées et ne quitte pas sa poupe */ const david = this.wit >= 0.7 && might(T) > might(s) * DAVID.gap; const chief = st.court.chief, prey = chief && chief.side === s.side && chief !== s ? st.court.mark : null, lane = prey && prey.pos.distanceTo(chief!.pos) < 300 ? prey : null, /* plus faible et déchargé : on se met à couvert le temps de recharger */ hide = this.wit >= 0.7 && dT < 260 && mine.up[1][0] + mine.up[1][1] < 1.1 && might(T) > might(s) * 1.3 ? st.tricks.shields(s, T) : [], snug = hide.length > 0; let shade = false; let best = -1e9, H = s.heading, why = [0, 0, 0, 0], idle = why; const far = dT > want + 190;
    for (const k of TURNS) {
      const h1 = far && !k ? tack(s.spec, s.heading, b0, w.windTo) : s.heading + k, dh = wrapPi(h1 - s.heading), u = u0 * drive(h1 - w.windTo, L); let v = 0, give = 0, take = 0, rk = 0, dark = 0, x = s.pos.x, z = s.pos.z, t0 = 0;
      for (let i = 0; i < LOOK.length; i++) {
        const [t, wt] = LOOK[i], tt = Math.min(t, Math.abs(dh) / rate), hm = s.heading + Math.sign(dh) * rate * Math.max(0, Math.min(tt, (t0 + tt) / 2)), h = s.heading + Math.sign(dh) * rate * tt, um = lerp(s.u, u, clamp(t / 12, 0, 1)); x += Math.sin(hm) * um * (t - t0); z -= Math.cos(hm) * um * (t - t0); t0 = t;
        for (let j = 0; j < E.length; j++) {
          const e = E[j], o = e.o, ho = o.heading + clamp(o.yaw * t, -1.2, 1.2), hq = o.heading + clamp(o.yaw * t * 0.5, -0.6, 0.6), ox = o.pos.x + Math.sin(hq) * o.u * t - x, oz = o.pos.z - Math.cos(hq) * o.u * t - z, d = Math.hypot(ox, oz) || 1, b = Math.atan2(ox, -oz), R = reach(d); if (R > 0) {
            const q: 0 | 1 = Math.sin(b - h) >= 0 ? 1 : 0, r = raking(b + Math.PI, ho) * c.rake * this.wit, g = bearing(b, h) * mine.up[i][q] * mine.pow[q] * R * (1 + WEIGH.rake * r); give += (wt * e.k * g) / e.hard; if (!j) rk += wt * r * bearing(b, h);
            const f = b + Math.PI, p: 0 | 1 = Math.sin(f - ho) >= 0 ? 1 : 0, shy = o === me && !o.ai && st.learnt !== null && this.wit > 0.6 ? (p === st.learnt ? 1.45 : 0.6) : 1; take += (wt * e.k * bearing(f, ho) * e.up[i][p] * e.pow[p] * R * (1 + WEIGH.rake * raking(b, h)) * shy) / mine.hard;
          }
          if (j) continue; if (snug && covered(x + ox, z + oz, x, z, hide, t)) { v += wt * 1.3; dark++; } /* distance voulue, place dans la tenaille, vent */ v -= wt * (d > want ? ((d - want) / 150) * WEIGH.far : ((want - d) / want) * WEIGH.close); if (berth !== undefined && d < 420) v += wt * (nimble ? WEIGH.swarm : WEIGH.berth) * (david ? 0.4 : 1) * Math.cos(b + Math.PI - berth); else if (nimble && !david && d < 330) v += wt * 0.45 * -Math.cos(b + Math.PI - ho); if (david && d < 330) v += wt * DAVID.stern * -Math.cos(b + Math.PI - ho); v += wt * WEIGH.gage * gage({ x, z }, { x: x + ox, z: z + oz }, w.windTo);
        }
        if (lane) { /* ne pas passer devant les canons du chef */ const lx = lane.pos.x - chief!.pos.x, lz = lane.pos.z - chief!.pos.z, ld = Math.hypot(lx, lz) || 1, ax = x - chief!.pos.x, az = z - chief!.pos.z, al = (ax * lx + az * lz) / ld; if (al > 0 && al < ld && Math.abs(ax * lz - az * lx) / ld < 34) v -= wt * 0.7; }
        const R = Math.hypot(x - w.hub.x, z - w.hub.z); if (R > 650) v -= (wt * (R - 650)) / 90; /* sous le feu d'un fort ennemi, on ne traîne pas */ for (const f of w.forts) if (!f.fallen && f.side !== s.side) v -= wt * 0.9 * this.wit * clamp(1.15 - Math.hypot(x - f.x, z - f.z) / 320, 0, 1); if (!w.land.empty && w.land.depth(x, z) < s.spec.T + 4) v -= 4;
      }
      v += clamp(give, 0, 6) * WEIGH.give - clamp(take, 0, 6) * WEIGH.take * (david ? DAVID.fear : 1) * c.fear * (0.35 + 0.65 * this.wit) - Math.abs(dh) * 0.08 - Math.abs(wrapPi(h1 - this.course)) * 0.1 + w.rng.gauss() * 0.35 * (1 - this.wit); if (!k) idle = [give, take, rk, 0]; if (v > best) { best = v; H = h1; why = [give, take, rk, dh]; shade = dark > 1; }
    }
    this.course = H; /* on ralentit pour ne pas dépasser sa proie, ou pour virer court */ const along = Math.cos(wrapPi(b0 - s.heading)); this.full = dT < want * 1.5 && (s.u > T.u + 2 || along < -0.3) && T.u > 1 ? 0.5 : 1;
    const hero = T.ai?.target, saves = hero && hero !== s && hero.side === s.side && (hero.ai?.back || hero.gold || hero.health < 0.45); this.plan = shade ? 'couvert' : chief && hero === chief && chief.side === s.side ? 'chef' : far ? (T.gold ? 'coffres' : saves ? 'défend' : 'approche') : T.health < 0.32 ? 'achève' : why[2] > 0.7 || (nimble && dT < 260) ? 'poupe' : idle[1] - why[1] > 0.45 && why[0] < 0.4 ? 'esquive' : open ? 'profite' : T.gold ? 'coffres' : saves ? 'défend' : 'bordée';
  }
  /** Ruse : poursuivi de près, un capitaine rusé feint de fuir vers les siens, puis se retourne avec eux. Une fois par bataille. */
  private feint(s: PShip, w: PWorld, T: PShip) {
    const B = w.staff.bait, b = B.get(s); if (b) { if (w.time < b.until) { const f = this.friends(s, w); if (f) { this.course = tack(s.spec, s.heading, Math.atan2(f.x - s.pos.x, -(f.z - s.pos.z)), w.windTo); this.plan = 'feinte'; if (Math.hypot(f.x - s.pos.x, f.z - s.pos.z) > 70 || w.time < b.until - 14) return true; } }
      if (b.near) { b.near = 0; b.until = w.time; if (T.alive && s.pos.distanceTo(T.pos) < 300) { w.note(s, 'se retourne : c’était un piège !', 2); if (T === w.tally.me && !T.ai) w.staff.say(`${s.name} vous a attiré dans un piège !`, 2, 0); for (const o of w.ships) if (o.side === s.side && o !== s && o.ai && !o.ai.back && !o.ai.order.to && !o.ai.order.focus && !o.ai.order.follow && o.pos.distanceTo(T.pos) < 260) { o.ai.target = T; o.ai.t = 12; o.ai.mull = 0; } } } return false; }
    const hunted = T.ai ? T.ai.target === s : T.pos.distanceTo(s.pos) < 200; if (!this.tricks || this.temper !== 'ruse' || this.wit < 0.7 || !hunted || s.spec.L < 20 || s.health > 0.85 || s.health < 0.45 || s.rig < 0.55 || s.steer < 0.7 || T.pos.distanceTo(s.pos) > 230) return false; const f = this.friends(s, w); if (!f || f.n < 2) return false;
    this.tricks = 0; B.set(s, { foe: T, until: w.time + 26, near: 1 }); w.note(s, 'prend la fuite', 1); this.plan = 'feinte'; return true;
  }
  /** Centre des amis valides les plus utiles, ni trop près ni trop loin. */
  private friends(s: PShip, w: PWorld) { let x = 0, z = 0, n = 0; for (const o of w.ships) if (o !== s && o.side === s.side && o.alive && !o.ai?.back && !o.ai?.order.to && o.health > 0.45 && o.spec.L > 18) { const d = o.pos.distanceTo(s.pos); if (d > 60 && d < 380) { x += o.pos.x; z += o.pos.z; n++; } } return n ? { x: x / n, z: z / n, n } : null; }
  /** Place dans la file du chef : loin on la rejoint, sur place on prend son cap. */
  private rank(s: PShip, L: PShip) { const k = this.order.slot, q = k % 2 ? 1 : -1, back = -5 - 40 * Math.floor((k - 1) / 2), wide = 62 * q, px = L.pos.x + L.fx * back - L.fz * wide, pz = L.pos.z + L.fz * back + L.fx * wide, r = Math.hypot(px - s.pos.x, pz - s.pos.z), go = Math.atan2(px - s.pos.x, -(pz - s.pos.z)); return { turn: wrapPi(L.heading + wrapPi(go - L.heading) * clamp((r - 12) / 60, 0, 1) - s.heading), sail: r > 45 ? 1 : L.u > 2 ? 0.5 : 0 }; }

  /** Envie de lancer les harpons : un navire chargé d'or, ou un gros sans voiles ni barre, ne doit pas filer. */
  private eager(T: PShip) { return T.gold ? Math.max(0.55 + 0.4 * this.wit, this.trait.grab) : this.wit >= 0.7 && T.spec.L > 26 && (T.rig < 0.35 || T.steer < 0.35) ? DAVID.grab : this.trait.grab; }
  /** Fin d'une ruse : il se jette sur `T`, tous canons dehors. */ strike(T: PShip) { this.target = T; this.t = 14; this.mull = 0; this.hush = 0; this.grab = 1; this.aim = 'coque'; }
  private clear(s: PShip, w: PWorld, h: number, far: number) { for (let d = 25; d <= far; d += 24) if (w.land.depth(s.pos.x + Math.sin(h) * d, s.pos.z - Math.cos(h) * d) < s.spec.T + 3) return false; return true; }
  private risk = 0;
  /** Sécurité : éviter les abordages, renverser un petit, tenir face aux vagues, contourner la terre. */
  private steer(s: PShip, w: PWorld, turn: number, T: PShip, d: number) {
    let risk = 0, dodge = 0, ram: PShip | null = null;
    for (const o of w.ships) if (o !== s && o.afloat) {
      const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, half = (o.spec.L + s.spec.L) * 0.5; if (Math.abs(ox) > half + 170 || Math.abs(oz) > half + 170) continue;
      /* un gros ne s'écarte pas devant un petit ennemi : il lui passe dessus */ if (o.side !== s.side && o.alive && !o.fuse && s.vol > 5 * o.vol) { const l = Math.hypot(ox, oz); if (l < 120 && (ox * s.fx + oz * s.fz) / l > 0.82 && (!ram || l < ram.pos.distanceTo(s.pos))) ram = o; continue; }
      const vx = o.fx * o.u - s.fx * s.u, vz = o.fz * o.u - s.fz * s.u, vv = vx * vx + vz * vz, tc = vv > 0.01 ? clamp(-(ox * vx + oz * vz) / vv, 0, 10) : 0, mx = ox + vx * tc, mz = oz + vz * tc, near = Math.hypot(mx, mz), room = half * (o.side === s.side ? 0.95 : 0.75) + 7 + (o.vol > 4 * s.vol ? 14 : 0) + (o.fuse ? 16 : 0); if (near > room) continue;
      const r = (1 - near / room) * 0.6 + 1 - tc / 11; if (r > risk) { risk = r; const m = Math.abs(mx) + Math.abs(mz) > 4; dodge = s.fx * (m ? mz : oz) - s.fz * (m ? mx : ox) > 0 ? -1 : 1; }
    }
    const tied = w.ropes.length ? w.linked(s) : []; if (tied.length && w.snug < 10) risk = 0; const dt = 0.05; if ((this.grab -= dt) < 0) { this.grab = 9 + w.rng.next() * 9; /* de près, certains capitaines tentent l'accrochage */ if (d < 70 && !tied.length && w.ropes.length < 18 && w.rng.chance(this.eager(T)) && gap(s, T) < REACH * 0.55) w.hook(s, T); }
    if (risk > 0.15) turn = clamp(turn + dodge * 2.2 * risk, -1.6, 1.6);
    if (ram && !this.order.to && risk < 0.3 && !tied.length && s.health > 0.45) { const t = clamp(ram.pos.distanceTo(s.pos) / Math.max(4, s.u), 0, 12), x = ram.pos.x + ram.fx * ram.u * t - s.pos.x, z = ram.pos.z + ram.fz * ram.u * t - s.pos.z; turn = clamp(wrapPi(Math.atan2(x, -z) - s.heading), -0.6, 0.6); risk = 0; }
    this.risk = risk; turn = this.brave(s, turn); let land = w.away(s); /* le cap voulu contourne déjà la terre, et elle n'est pas sous l'étrave : inutile d'en changer */ if (land !== null && this.clear(s, w, s.heading, 50) && this.clear(s, w, s.heading + turn, 170)) land = null; land ??= w.spouts.flee(s); return land !== null ? wrapPi(land - s.heading) : turn;
  }
  /** Vagues dangereuses de côté : on tourne la proue ou la poupe vers elles, au plus court. */
  private brave(s: PShip, turn: number) { if (this.wave ? s.heel < 0.08 : s.heel < SURGE.dodge) { this.wave = false; return turn; } this.wave = true; return s.dodge; }

  /** Se replier pour réparer, puis revenir. Vrai tant que le navire s'éloigne ou se répare. */
  private away(s: PShip, w: PWorld, foes: PShip[], dt: number): boolean {
    if (!this.back) {
      if (this.trips > 2 || (w.time + s.id) % 2 > dt || s.health > this.trait.nerve + /* débordé, sans ami pour l'aider : on n'attend pas la fin */ (this.wit > 0.4 && w.staff.attackers(s).length > 2 ? 0.1 : 0) || s.flood > 0.36 || /* sans mâts ni barre, on n'échappe à personne : autant se battre */ s.rig < 0.4 || s.steer < 0.5 || w.staff.bait.has(s) || w.linked(s).length) return false; const L = w.ships.filter(o => o.side === s.side && o.alive); if (L.length < 4 || L.filter(o => o.ai?.back).length >= Math.max(1, L.length * 0.32)) return false;
      this.trips++; this.back = 0.01; this.goal = Math.min(0.78, s.health + 0.18); this.refuge = 0; w.note(s, 'se replie pour réparer', 1);
    }
    if ((this.back += dt) > (s.health < 0.35 ? 130 : 105) || (s.calm && this.back > 20 && s.health > this.goal && s.leaking < 2)) { this.back = 0; this.t = 0; s.repair = false; w.note(s, 'revient au combat', 1); return false; }
    if ((this.refuge -= dt) < 0) { this.refuge = 1.6; this.haven = this.shelter(s, w, foes); } this.salvo(s, w, foes);
    let turn = wrapPi(tack(s.spec, s.heading, this.haven, w.windTo) - s.heading); for (const o of w.ships) if (o !== s && o.afloat) { const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, room = (o.spec.L + s.spec.L) * 0.5 + 25; if (Math.hypot(ox, oz) < room && ox * s.fx + oz * s.fz > 0) turn = (s.fx * oz - s.fz * ox > 0 ? -1 : 1) * 1.2; }
    turn = this.brave(s, turn); const land = w.away(s) ?? w.spouts.flee(s); if (land !== null) turn = wrapPi(land - s.heading); s.helm = clamp(turn * 2.2, -1, 1); s.sail = s.near > SAFE * 1.2 ? 0 : 1; s.repair = s.calm || s.near > 170 || (s.leaking > 2 && s.near > 100); return true;
  }
  /** Où s'abriter : loin des canons, derrière une île ou derrière les siens, sans filer au bout de la mer. */
  private shelter(s: PShip, w: PWorld, foes: PShip[]) {
    const N = foes.map(o => ({ o, d: o.pos.distanceTo(s.pos) })).sort((p, q) => p.d - q.d).slice(0, 6).map(q => q.o), F = w.ships.filter(o => o !== s && o.side === s.side && o.alive && !o.ai?.back && o.pos.distanceTo(s.pos) < 420); let best = -1e9, H = s.heading; const to = s.pos.clone();
    for (let i = 0; i < 14; i++) { const h = (i / 14) * Math.PI * 2; let v = Math.cos(h - s.heading) * 0.35 + 0.4 * drive(h - w.windTo, lithe(s.spec)); for (const [r, k] of [[110, 0.7], [260, 1]] as const) { to.set(s.pos.x + Math.sin(h) * r, 0, s.pos.z - Math.cos(h) * r); if (!w.land.empty && w.land.depth(to.x, to.z) < s.spec.T + 4) v -= 3; for (const o of N) { const d = o.pos.distanceTo(to), hide = d < 420 && w.hidden(to, o.pos); v -= hide ? 0 : k * clamp(1.5 - d / 260, 0, 1.4); /* un ami valide entre lui et nous fait écran */ if (!hide && this.wit > 0.4) for (const f of F) if (f.pos.distanceTo(to) < d * 0.8 && f.pos.distanceTo(o.pos) < d * 0.9) { v += 0.16 * k; break; } } const R = Math.hypot(to.x - w.hub.x, to.z - w.hub.z); if (R > 600) v -= (k * (R - 600)) / 160; } if (v > best) { best = v; H = h; } }
    return H;
  }

  /** Tire de chaque bord chargé sur ce qui s'y présente : la cible choisie d'abord, sinon tout ennemi bien placé. Jamais à travers un ami ; une épave devant fait chercher un autre angle. */
  private salvo(s: PShip, w: PWorld, foes: PShip[]) {
    if (this.hush > 0) return; const R = 330 * (1 - GALE.range * w.gale), T = this.target;
    for (const q of [1, 0] as const) {
      let all = 0, up = 0, mort = false; for (const g of s.guns) if (g.ok) { if (g.m) mort ||= g.cd <= 0; else if (g.s === q) { all++; if (g.cd <= 0) up++; } } const guns = up >= Math.max(1, all * 0.6); if (!guns && !mort) continue; let B: PShip | null = null, bv = 1e9, bd = 0;
      for (const o of foes) { const dx = o.pos.x - s.pos.x, dz = o.pos.z - s.pos.z, d = Math.hypot(dx, dz); if (d > R) continue; const b = Math.atan2(dx, -dz), off = Math.abs(wrapPi(b - s.heading - ((q ? 1 : -1) * Math.PI) / 2)), bomb = mort && d > MORTAR.min + 10 && d < MORTAR.max - 10 && off < ARC * 1.2; if (!bomb && (!guns || off > ARC * 0.85)) continue; const v = (d * (o === T ? 0.5 : 1) * (1 + off * 0.5)) / (1 + 0.6 * this.wit * raking(b + Math.PI, o.heading)); if (v >= bv) continue; if (!bomb && this.friend(s, o, w, dx, dz, d)) { if (o === T && !this.back) { this.shut = T; this.t = Math.min(this.t, 1.5); } continue; } B = o; bv = v; bd = d; }
      if (!B) continue; if (!mort && w.blocked(s, q, { ship: B, x: 0, y: B.spec.D * 0.7, f: 0 })) { this.hush = 0.5; if (B === T) { this.shut = T; this.t = Math.min(this.t, 1.5); } continue; } if (B === T) this.shut = null;
      const L = B.spec.L, p = this.mark(s, B, bd, w); this.hush = 0.25; w.broadside(s, q, { ship: B, x: 0, y: p.y, f: p.f }, p.ammo, this.skill * (1 + 0.9 * clamp((26 - L) / 14, 0, 1) * clamp(bd / 160, 0.3, 1)));
    }
  }
  /** Où pointer, et avec quoi : enfilade par la poupe, mitraille sur un équipage affaibli, chaînes sur qui s'enfuit, acharnement au même endroit de la coque. */
  private mark(s: PShip, B: PShip, d: number, w: PWorld): { y: number; f: number; ammo: Ammo } {
    const r = w.rng, D = B.spec.D, L = B.spec.L, smart = r.chance(this.wit), from = Math.atan2(s.pos.x - B.pos.x, -(s.pos.z - B.pos.z)), rake = raking(from, B.heading), men = B.crew / B.spec.crew, m = B.masts.filter(m => m.top > 6);
    /* contre bien plus fort que soi : le gouvernail d'abord, puis rester derrière */ if (this.wit >= 0.7 && B.steer > 0.3 && might(B) > might(s) * DAVID.gap && d < 190 && rake > 0.3 && r.chance(DAVID.rudder)) return { y: 0.6, f: -L / 2 + 1, ammo: 'boulet' };
    if (smart && rake > 0.8) { if (d < 100 && men < 0.6) return { y: pdeck(B.spec, 0) + 1.15, f: -L * 0.2, ammo: 'mitraille' }; return B.steer > 0.5 && r.chance(0.3) ? { y: 0.6, f: -L / 2 + 1, ammo: 'boulet' } : { y: D * r.range(0.4, 0.7), f: -L * 0.42, ammo: 'boulet' }; }
    if (L > 28 && s.spec.L < 28 && B.steer > 0.5 && r.chance(0.25)) return { y: 0.6, f: -L / 2 + 1, ammo: 'boulet' };
    if (this.aim === 'mât' && m.length && (d < 220 || !smart)) return { y: pdeck(B.spec, 0) + 5, f: r.pick(m).f, ammo: 'ramé' };
    if (d < 90 && r.chance(smart && men < 0.45 ? 0.65 : 0.22)) return { y: D * r.range(0.45, 0.95), f: r.range(-0.35, 0.35) * L, ammo: 'mitraille' };
    if (this.aim === 'canons') return { y: B.spec.guns[0].y, f: r.range(-0.3, 0.3) * L, ammo: 'boulet' };
    /* il s'acharne au même endroit : la coque finit par céder */ if (smart && this.spot.on === B && d < 150) return { y: r.chance(0.4) ? 0.5 : D * 0.5, f: this.spot.f * L + r.range(-1.2, 1.2), ammo: 'boulet' };
    return { y: r.chance(0.3) ? 0.5 : D * r.range(0.45, 0.95), f: r.range(-0.35, 0.35) * L, ammo: 'boulet' };
  }
  /** Un ami est-il sur la route des boulets ? */
  private friend(s: PShip, T: PShip, w: PWorld, dx: number, dz: number, d: number) { for (const o of w.ships) if (o !== s && o !== T && o.side === s.side && !o.lost) { const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, al = (ox * dx + oz * dz) / d; if (al > -o.spec.L * 0.6 && al < d + 130 && Math.abs(ox * dz - oz * dx) / d < o.spec.L * 0.5 + s.spec.L * 0.4 + 6 + al * 0.03) return true; } return false; }
}
