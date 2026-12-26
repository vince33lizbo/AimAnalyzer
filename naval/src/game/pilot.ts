// Le joueur aux commandes d'un aéronef : choix de l'appareil, décollage, reprise en main, commandes, retour à bord.
import type { Game } from './game';
import type { Aircraft } from '../sim/air';
import { type Arm, Flight, LOADS, type Load, type Trick } from '../sim/flight';
import { AIR, type AirType } from '../sim/specs';
import type { Ship } from '../sim/ship';
import type { SimEvent } from '../sim/world';
import { approach, bearing, clamp, dist2d, sat } from '../sim/core';
import { flyFx } from './flyfx';
import { FlyCam, type FlyView, VIEWS } from './flycam';
/** Appareil prêt sur un pont : type, emport, bâtiment et nombre disponible dans toute la flotte. */
export interface Offer { type: AirType; load: Load; ship: Ship; n: number }
export interface Bilan { ok: boolean; title: string; text: string; type: AirType; load: string }
export const TYPES: AirType[] = ['chasseur', 'dronec', 'helico', 'drone'];
/** Le bombardier arrive en vol, derrière la flotte : distance (m) et altitude. */
const COME = 4200, HIGH = 1000;
type Btn = 'g' | 'd' | 'h' | 'b' | 'plus' | 'moins';
export class Pilot {
  /** Appareil piloté, tant que le vol dure (chute comprise). */
  a: Aircraft | null = null; load = ''; cam = new FlyCam(); /** affiché après un vol, jusqu'au retour à la passerelle */ bilan: Bilan | null = null; keys = new Set<Btn>(); /** manche à l'écran : x à droite, y vers le haut ; `sight` : la souris montre où aller */ stick = { x: 0, y: 0, sight: false }; private kx = 0; private ky = 0; private downT = 0; private lockT = 0; hitT = -99; hitWhat = '';
  constructor(private g: Game) {}
  get c(): Flight | null { return this.a?.ctl ?? null; } get flying() { return !!this.a; }
  // ------- Choix de l'appareil -------
  offers(): Offer[] {
    const g = this.g, S = g.session; if (!S) return []; const p = g.p, out: Offer[] = [];
    for (const type of TYPES) { const L = S.w.ships.filter(s => s.side === 0 && s.alive && !s.submerged && (s.air[type] ?? 0) > 0 && s.mod('hangar') >= 0.25); if (!L.length) continue; const best = L.reduce((a, b) => (this.rank(a, p) <= this.rank(b, p) ? a : b)), n = L.reduce((a, s) => a + s.air[type]!, 0); for (const load of LOADS[type]) out.push({ type, load, ship: best, n }); } const h = this.host(); if (g.nuke.on && h) out.push({ type: 'bombardier', load: LOADS.bombardier[0], ship: h, n: g.w.nukes.busy ? 0 : 1 }); return out;
  }
  /** Navire dont dépend le bombardier : celui du joueur, sinon un autre de la flotte. */
  private host() { const p = this.g.p; return p?.alive ? p : this.g.w.ships.find(s => s.side === 0 && s.alive); }
  private rank(s: Ship, p?: Ship) { return s === p ? -1 : p ? dist2d(s.pos, p.pos) : 0; }
  /** Appareils amis déjà en vol que le joueur peut reprendre. */
  airborne(): Aircraft[] { const S = this.g.session; if (!S) return []; return S.w.air.filter(a => a.side === 0 && a.flying && !a.gone && a.state !== 'chute' && a.type !== 'bombardier' && !a.ctl).sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type)).slice(0, 12); }
  available() { return this.offers().length + this.airborne().length > 0; }
  // ------- Début et fin de vol -------
  /** Prend les commandes d'un bombardier nucléaire qui arrive derrière la flotte, face à l'ennemi. */
  bomber(): boolean {
    const g = this.g, w = g.w, s = this.host(); if (!s || !g.nuke.on) return false; if (w.nukes.busy) { g.say('Attendez la fin de l’explosion', true); return false; } if (this.a) this.release();
    const E = w.ships.filter(o => o.side === 1 && o.alive && !o.submerged && w.track(0, o.id)), h = E.length ? bearing(s.pos.x, s.pos.z, E.reduce((a, o) => a + o.pos.x / E.length, 0), E.reduce((a, o) => a + o.pos.z / E.length, 0)) : s.heading;
    const a = w.addAir('bombardier', s, s.pos.x - Math.sin(h) * COME, HIGH, s.pos.z + Math.cos(h) * COME, h); a.ctl = new Flight(a, LOADS.bombardier[0]); a.ctl.thr = 0.8; this.load = 'nuke'; this.begin(a); a.ctl.pick(w); g.audio.nuke('arme'); g.audio.say('Bombardier', 'Bombe armée. En route vers leur flotte.'); return true;
  }
  fly(o: Offer): boolean {
    if (o.type === 'bombardier') return this.bomber(); const g = this.g, w = g.w; o.ship.airCd = 0; const e = w.launchAir(o.ship, o.type, 'patrouille', o.ship.pos.x + o.ship.fwd.x * 9000, o.ship.pos.z + o.ship.fwd.z * 9000); if (e) { g.say(`Décollage refusé : ${e}`, true); return false; }
    if (this.a) this.release(); const a = w.air[w.air.length - 1]; a.ctl = new Flight(a, o.load); a.ctl.thr = 1; this.load = o.load.id; this.begin(a); g.audio.say('Pont d’envol', a.vtol ? `Paré à décoller de ${o.ship.name}.` : `${o.load.name}, paré au catapultage.`); return true;
  }
  take(a: Aircraft) { if (a.dead || a.gone || a.ctl) return; if (this.a) this.release(); const k = clamp(a.hp / a.spec.hp, 0.1, 1); a.ctl = new Flight(a); a.hp = 100 * k; a.ctl.fuel = clamp(1 - a.t / a.spec.endu, 0.25, 1); this.load = ''; this.begin(a); this.g.say(`Vous pilotez : ${a.spec.name.toLowerCase()} de ${a.home.name}`); }
  private begin(a: Aircraft) {
    const g = this.g, w = g.w, p = g.p; this.a = a; this.bilan = null; this.keys.clear(); this.stick.x = this.stick.y = this.kx = this.ky = 0; this.downT = 0; w.pilot = a; w.fireHeld = false; g.route = null; if (g.speed !== 1) g.setSpeed(1); 
    if (p?.alive && p.brain && !w.away) { p.brain.order = g.session!.mission ? 'tenir' : 'libre'; p.brain.x = p.pos.x; p.brain.z = p.pos.z; p.brain.desired = p.heading; } w.away = true; if (g.cam.interior(p)) { g.view.setInterior(null); g.cam.mode = 'poursuite'; } this.cam.reset(a);
  }
  /** Relâche manche, touches et détente (pause, carte, perte du focus). */
  neutral() { this.keys.clear(); this.stick.x = this.stick.y = 0; if (this.c) this.c.trigger = false; }
  /** Rend l'appareil à son équipage, qui rentre se poser. */
  private release() { const a = this.a; if (a?.ctl && !a.dead && !a.gone) { a.hp = (a.hp / 100) * a.spec.hp; a.mission = 'retour'; a.ctl = null; } this.a = null; this.g.w.pilot = null; }
  /** Quitte l'appareil et revient à la passerelle. */
  leave() { if (!this.a) return; const dead = this.a.dead; this.release(); this.g.world.away = false; this.g.cam.cut(); this.bridge(); if (!dead) this.g.say(this.load === 'nuke' ? 'Le bombardier quitte la zone' : 'L’équipage ramène l’appareil'); }
  /** Reprise de la passerelle (ou du bâtiment d'accueil si le sien a coulé). */
  bridge(on?: Ship | null) { const g = this.g, w = g.w; this.bilan = null; w.away = false; if (!g.p?.alive && on?.alive && on.brain) g.takeCommand(on); else if (g.p?.alive) { const p = g.p; p.autoHeading = p.heading; p.rudder = 0; } g.cam.cut(); }
  /** Fin de partie ou nouvelle partie : on oublie tout. */
  reset() { this.a = null; this.bilan = null; this.keys.clear(); }
  // ------- Chaque image -------
  /** Avant la simulation : transmet les commandes. */
  input(dt: number) {
    const a = this.a, c = this.c; if (!a || !c) return; c.assist = this.g.profile.settings.flyAssist; c.arcade = this.g.profile.settings.fly !== 'realiste'; const K = this.keys, r = 4.2 * dt, heli = c.heli, direct = this.g.profile.settings.stick === 'direct'; this.kx = approach(this.kx, (K.has('d') ? 1 : 0) - (K.has('g') ? 1 : 0), r); this.ky = approach(this.ky, (K.has('h') ? 1 : 0) - (K.has('b') ? 1 : 0), r); const s = this.stick, inv = heli || direct ? 1 : -1;
    const x = clamp(s.x + this.kx, -1, 1), y = clamp(s.y * (s.sight ? 1 : inv) + this.ky * inv, -1, 1), tch = Math.abs(x) > 0.12 || Math.abs(y) > 0.12, v = (K.has('plus') ? 1 : 0) - (K.has('moins') ? 1 : 0); if (c.auto && a.state !== 'pont' && (tch || v)) { c.auto = false; c.sync(); this.g.say('Vous reprenez les commandes'); }
    if (this.g.nuke.cine) { c.x = c.y = 0; return; } c.x = x; c.y = y; if (heli) c.climb = v; else if (v) c.thr = clamp(c.thr + v * 0.75 * dt, 0, 1);
  }
  fire(b: boolean) { const a = this.a, c = this.c, g = this.g; if (!a || !c) return; c.trigger = b && c.arm === 'canon'; if (!b || g.paused) return; if (c.arm === 'canon' && !(c.arms.canon! > 0)) { g.say('Plus d’obus', true); return; } if (c.arm === 'canon') return; if (!c.list.length) { g.say('Appareil sans arme', true); return; } if (!c.target && c.arm !== 'bombe' && c.arm !== 'nuke') c.pick(g.w); const nk = c.arm === 'nuke', e = c.shoot(g.w); if (e && nk && !c.arms.nuke && !g.w.nukes.busy) this.bomber(); else if (e) g.say(nk && !c.arms.nuke ? 'Attendez la fin de l’explosion pour en rappeler un' : `Tir impossible : ${e}`, true); else if (nk) g.nuke.dropped(); else g.audio.ui('clic'); }
  flare() { const c = this.c, g = this.g; if (!c) return; if (!c.flare(g.w)) { if (c.flares <= 0) g.say(c.a.type === 'chasseur' || c.a.type === 'helico' ? 'Plus de leurres' : 'Pas de leurres sur cet appareil', true); } }
  select(k: Arm) { const c = this.c; if (!c || c.arm === k) return; c.trigger = false; c.select(k, this.g.w); this.g.audio.ui('clic'); }
  next(d = 1) { const c = this.c; if (!c) return; if (!c.cycle(this.g.w, d)) this.g.say('Aucune cible pour cette arme', true); else this.g.audio.ui('ok'); }
  auto(b?: boolean) { const c = this.c, a = this.a; if (!c || !a || a.state === 'pont') return; if (a.type === 'bombardier') { this.g.say('Le bombardier ne se pose pas : quittez-le quand vous voulez', true); return; } b ??= !c.auto; c.auto = b; c.trigger = false; if (b) { this.neutral(); this.g.say('Pilote automatique : retour et appontage'); a.state = 'vol'; } else { c.sync(); this.g.say('Vous reprenez les commandes'); } }
  /** Looping ou tonneau ; `dir` : côté du tonneau (0 : celui du manche). */
  stunt(k: Trick, dir = 0) { const a = this.a, c = this.c, g = this.g; if (!a || !c || g.paused) return; if (c.auto) this.auto(false); const e = c.stunt(k, dir || (c.x < -0.1 ? -1 : 1), g.w); if (e) { if (e !== 'figure en cours') g.say(`Figure impossible : ${e}`, true); } else g.audio.ui('clic'); }
  dip() { const c = this.c, a = this.a; if (!c || a?.type !== 'helico') return; if (!c.dip && (a.speed > 5 || a.pos.y > 45)) { this.g.say('Sonar : stationnaire sous 45 mètres', true); return; } c.dip = !c.dip; this.g.say(c.dip ? 'Sonar à l’eau' : 'Sonar remonté'); }
  view(v?: FlyView) { const c = this.cam, i = VIEWS.indexOf(c.view); c.set(v ?? VIEWS[(i + 1) % VIEWS.length]); }
  /** Après la simulation : suites du vol. */
  after(dt: number, ev: SimEvent[]) {
    const a = this.a, c = this.c, g = this.g; if (!a || !c) return; for (const e of ev) { flyFx(g.view.fx, e); g.audio.fly(e); if (e.t === 'pilote-touche') g.engine.post.hit = Math.min(0.8, g.engine.post.hit + sat(0.15 + (e.size ?? 10) / 90)); if (e.t === 'sink' && c.sunk(e.ship!, g.w)) this.mark('Navire coulé'); } if (c.markT > this.hitT) this.mark(c.markWhat);
    this.cues(dt); if (c.result === 'pose') { this.end(true); return; } if (a.dead || a.gone) { this.downT += dt; if (this.downT > (a.gone ? 2.6 : 9)) this.end(false); }
  }
  private cueT = 0;
  /** Signaux sonores : autodirecteur qui cherche ou accroche, missile en approche, remontée ou décrochage. */
  private cues(dt: number) {
    const c = this.c!, g = this.g; if (this.a!.dead || (this.cueT -= dt) > 0) return; const th = c.threats(g.w)[0], d = th ? th.pos.distanceTo(this.a!.pos) : 0, L = this.lock();
    if (th) { this.cueT = clamp(d / 9000, 0.12, 0.7); g.audio.cue('menace'); } else if (c.pull || (c.stall && !c.heli && this.a!.state !== 'pont')) { this.cueT = 0.45; g.audio.cue('sol'); } else if (L) { this.cueT = L === 2 ? 0.16 : 0.7; g.audio.cue(L === 2 ? 'accroche' : 'cherche'); } else this.cueT = 0.1;
  }
  private mark(t: string) { this.hitT = this.g.w.time; this.hitWhat = t; this.g.audio.ui('contact'); }
  private end(ok: boolean) {
    const a = this.a!, c = this.c!, g = this.g, d = c.deck, s = [c.ships ? `${c.ships} navire${c.ships > 1 ? 's' : ''} coulé${c.ships > 1 ? 's' : ''}` : '', c.planes ? `${c.planes} appareil${c.planes > 1 ? 's' : ''} abattu${c.planes > 1 ? 's' : ''}` : '', c.hits ? `${c.hits} coup${c.hits > 1 ? 's' : ''} au but` : ''].filter(Boolean).join(', '), type = a.type; this.a = null; g.w.pilot = null; const lost = !g.p?.alive; g.cam.cut();
    if (lost) { if (ok && d?.alive) this.bridge(d); else g.w.away = false; return; } this.bridge(); this.bilan = { ok, title: ok ? `Posé sur ${d?.name ?? a.home.name}` : 'Appareil perdu', text: `${ok ? '' : 'Pilote récupéré. '}${s ? s[0].toUpperCase() + s.slice(1) + '.' : ok ? 'Appareil réarmé et ravitaillé.' : ''}`, type, load: this.load };
  }
  /** Suivi du verrouillage pour le son : 0 rien, 1 recherche, 2 verrouillé. */
  lock(): 0 | 1 | 2 { const c = this.c, w = this.g.world; if (!c || c.auto || !['asm', 'leger', 'aam'].includes(c.arm) || !c.target) return 0; if (w.time - this.lockT > 0.15 || w.time < this.lockT) { this.lockT = w.time; const b = c.block(w); this.lk = b === '' || b === 'rechargement' ? 2 : 1; } return this.lk; } private lk: 0 | 1 | 2 = 0;
}
export { AIR };
