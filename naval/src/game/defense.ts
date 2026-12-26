// Défense du navire ou de l'appareil tenue par le joueur : menaces qui le visent, contre-missiles déclenchés à la main, leurres, bilan des interceptions.
import { bearing, clamp, dist2d, sat, wrapPi } from '../sim/core';
import type { Aircraft } from '../sim/air';
import type { Ship } from '../sim/ship';
import { type Missile, type SimEvent, type Torpedo, World } from '../sim/world';
import type { Game } from './game';

/** Moment du tir : trop loin (hors de portée), tôt (chance moyenne), parfait (réussite presque sûre), tard (dernière chance). */
export type Zone = 'loin' | 'tot' | 'parfait' | 'tard';
export interface Threat { id: number; kind: 'missile' | 'torpille'; m: Missile | Torpedo; d: number; tti: number; zone: Zone; /** contre-missile du joueur déjà en route */ engaged: boolean; from: string }
export interface Notice { text: string; tone: 'bon' | 'mal' | 'info'; t: number; big: boolean }

/** Bornes des zones, en secondes avant l'impact. */
export const REACH = 20, GREEN = 9, LATE = 2.8;
/** Les mêmes bornes en vol : les missiles antiaériens arrivent trois à quatre fois plus vite. */
export const FLY = { reach: 10, green: 5, late: 1.3 };
export const zoneOf = (tti: number, z = { reach: REACH, green: GREEN, late: LATE }): Zone => (tti > z.reach ? 'loin' : tti > z.green ? 'tot' : tti > z.late ? 'parfait' : 'tard');
export const chance = (z: Zone, supersonic: boolean) => ({ loin: 0, tot: 0.6, parfait: 1, tard: 0.5 })[z] * (supersonic ? 0.92 : 1);
export const capacity = (s: Ship) => clamp(3 + Math.round(s.spec.cost / 700), 3, 8);
/** Secondes pour recharger un contre-missile. */
export const RELOAD = 4;
/** Contre-missiles portés par un appareil, et secondes pour en retrouver un. */
export const FLY_CAP = 4, FLY_RELOAD = 3;

/** Missiles et torpilles qui visent réellement ce navire, le plus pressant d'abord. */
export function threatsOn(w: World, s: Ship): Threat[] {
  const L: Threat[] = [];
  if (!s.alive) return L;
  for (const m of w.missiles) {
    if (m.dead || m.side === s.side || m.w.kind !== 'ssm' || m.state === 'perdu' || (m.lock || m.target) !== s.id) continue;
    if (w.sim && !w.track(s.side, m.id)) continue;
    const d = m.pos.distanceTo(s.pos), v = s.vel;
    const close = ((s.pos.x - m.pos.x) * (m.vel.x - v.x) + (s.pos.z - m.pos.z) * (m.vel.z - v.z)) / Math.max(d, 1);
    // En montée, le missile n'a pas encore sa vitesse : on compte sur celle de croisière.
    const tti = Math.max(0, d - s.spec.L * 0.3) / Math.max(close, m.t < 8 ? m.w.speed! * 0.9 : 60);
    const engaged = w.missiles.some(x => x.cm !== undefined && !x.dead && x.target === m.id);
    L.push({ id: m.id, kind: 'missile', m, d, tti, zone: zoneOf(tti), engaged, from: w.ent(m.from)?.name ?? '' });
  }
  for (const t of w.torps) {
    if (t.dead || t.side === s.side || !w.track(s.side, t.id) || (t.lock || t.target) !== s.id) continue;
    const d = dist2d(t.pos, s.pos);
    if (d < 7000) L.push({ id: t.id, kind: 'torpille', m: t, d, tti: d / Math.max(t.speed, 5), zone: 'loin', engaged: false, from: '' });
  }
  return L.sort((a, b) => a.tti - b.tti);
}

/** Missiles qui visent cet appareil, le plus pressant d'abord. */
export function threatsInAir(w: World, a: Aircraft): Threat[] {
  const L: Threat[] = []; if (a.dead || !a.flying) return L;
  for (const m of w.missiles) { if (m.dead || m.side === a.side || m.w.kind !== 'sam' || m.target !== a.id) continue; const d = m.pos.distanceTo(a.pos), v = a.vel, p = m.pos, q = a.pos, close = ((q.x - p.x) * (m.vel.x - v.x) + (q.y - p.y) * (m.vel.y - v.y) + (q.z - p.z) * (m.vel.z - v.z)) / Math.max(d, 1), tti = d / Math.max(close, m.t < 3 ? m.w.speed! * 0.8 : 150); L.push({ id: m.id, kind: 'missile', m, d, tti, zone: zoneOf(tti, FLY), engaged: w.missiles.some(x => x.cm !== undefined && !x.dead && x.target === m.id), from: w.ent(m.from)?.name ?? '' }); }
  return L.sort((p, q) => p.tti - q.tti);
}

export class Defense {
  threats: Threat[] = []; notices: Notice[] = []; streak = 0; best = 0; kills = 0;
  private stock = new Map<number, { n: number; t: number }>(); private held = new Map<number, string>(); private beep = 0; private ship = 0; private taught = false; private taughtAir = false;
  constructor(private g: Game) {}
  reset() { this.threats = []; this.notices = []; this.streak = this.best = this.kills = 0; this.stock.clear(); this.held.clear(); this.ship = 0; this.taught = this.taughtAir = false; }

  /** Contre-missiles prêts, capacité et avancement de la recharge (0 à 1). */
  charges() { const p = this.me; if (!p) return { n: 0, max: 0, k: 0 }; const c = this.bin(p), max = this.cap(p); return { n: c.n, max, k: c.n >= max ? 1 : c.t / this.reload }; }
  /** Appareil piloté, sinon navire du joueur : celui que les missiles visent et qui tire les contre-missiles. */
  private get plane() { const a = this.g.pilot?.a; return a?.ctl && !a.dead && !a.gone ? a : null; }
  private get me(): Ship | Aircraft | undefined { return this.plane ?? this.g.p; }
  private get reload() { return this.plane ? FLY_RELOAD : RELOAD; }
  private cap(p: Ship | Aircraft) { return 'home' in p ? FLY_CAP : capacity(p); }
  private bin(p: Ship | Aircraft) { let c = this.stock.get(p.id); if (!c) this.stock.set(p.id, (c = { n: this.cap(p), t: 0 })); return c; }
  get missiles() { return this.threats.filter(t => t.kind === 'missile'); }
  /** Prochain missile que le bouton prendrait. */
  next(): Threat | undefined { return this.missiles.find(t => !t.engaged && t.zone !== 'loin'); }

  say(text: string, tone: Notice['tone'], big = false) { this.notices = this.notices.filter(n => n.text !== text && !(big && n.big)).slice(-2); this.notices.push({ text, tone, big, t: big ? 1.9 : 2.6 }); }

  /** Tire un contre-missile sur la menace donnée, sinon sur la plus pressante. */
  counter(id = 0): boolean {
    const g = this.g, a = this.plane, p = a ?? g.p; if (!p || g.paused) return false; if (!('home' in p) && (!p.alive || g.w.away || p.submerged)) return false;
    const T = id ? this.missiles.find(t => t.id === id) : this.next();
    if (!T || T.zone === 'loin') { this.say(this.missiles.length ? (T || !this.missiles.some(t => t.engaged) ? 'Encore trop loin' : 'Déjà pris en chasse') : 'Aucun missile sur vous', 'info'); return false; }
    if (T.engaged) { this.say('Déjà pris en chasse', 'info'); return false; }
    const c = this.bin(p); if (c.n <= 0) { this.say('Contre-missiles en recharge', 'mal'); g.audio.ui('non'); return false; }
    if (!g.w.counter(p, T.id, chance(T.zone, T.m.w.speed! > 500))) return false;
    c.n--; T.engaged = true; this.held.set(T.id, T.zone); g.audio.ui('ok'); if (!a) this.face(T); return true;
  }
  /** Leurres contre les missiles, bruiteur contre une torpille plus pressante. */
  decoy(): boolean {
    const g = this.g, p = g.p; if (!p?.alive || g.paused) return false;
    const m = this.missiles[0], t = this.threats.find(x => x.kind === 'torpille'), torp = p.submerged || (!!t && !m);
    const ok = torp ? g.w.noisemaker(p) : g.w.chaff(p, m && m.d < 4500 ? 2.4 : 1.4);
    if (!ok) g.say((torp ? p.noisemakers : p.chaff) ? 'Lance-leurres en recharge' : 'Plus de leurres', true);
    return ok;
  }
  /** Tourne la caméra vers la menace si elle est hors du champ. */
  face(T: Threat | undefined = this.threats[0], force = false) {
    const g = this.g, p = g.p; if (!T || !p) return; const b = bearing(p.pos.x, p.pos.z, T.m.pos.x, T.m.pos.z);
    if (force || Math.abs(wrapPi(b - g.cam.azimuth)) > 0.6) g.cam.face(b);
  }

  after(real: number, dt: number, ev: SimEvent[]) {
    const g = this.g, w = g.w, p = g.p; for (const n of this.notices) n.t -= real; this.notices = this.notices.filter(n => n.t > 0);
    w.hands = !!p && p.alive && !w.away && !w.autopilot && !g.nuke.cine; /* pendant la caméra de frappe nucléaire, l'équipage et l'escorte défendent seuls le navire */ const a = this.plane; if (a) { this.score(a, ev, dt); this.threats = threatsInAir(w, a); this.alarm(real); return; } if (!p || w.away) { this.threats = []; return; }
    if (this.ship !== p.id) { this.ship = p.id; this.streak = 0; this.held.clear(); }
    const c = this.bin(p), max = capacity(p); if (c.n < max && (c.t += dt) >= RELOAD) { c.t = 0; c.n++; }
    for (const e of ev) {
      if (e.t === 'cm' && e.ship === p.id) {
        if (e.ok === null) { c.n = Math.min(max, c.n + 1); continue; }
        if (!e.ok) { this.say('Manqué !', 'mal', true); this.streak = 0; g.audio.ui('non'); continue; }
        this.kills++; this.streak++; this.best = Math.max(this.best, this.streak); const near = e.pos.distanceTo(p.pos) < 1100;
        this.say((near ? 'Sauvé de justesse !' : 'Intercepté !') + (this.streak > 1 ? ` ×${this.streak}` : ''), 'bon', true); g.audio.ui('objectif'); buzz(30); if (near) g.slowmo = Math.max(g.slowmo, 0.55);
      } else if (e.t === 'missile-hit' && e.ship === p.id) { this.streak = 0; const f = -(e.local?.z ?? 0), L = p.spec.L; this.say(`Touché ${f > L * 0.17 ? 'à l’avant' : f < -L * 0.17 ? 'à l’arrière' : 'au milieu'} !`, 'mal', true); buzz([120, 60, 180]); }
    }
    const old = this.threats; this.threats = threatsOn(w, p);
    for (const t of old) if (t.kind === 'missile' && !(t.m as Missile).dead && !this.threats.some(x => x.id === t.id)) { const L = w.ent((t.m as Missile).lock); if (L && 'kind' in L && L.kind === 'chaff') { this.say('Missile leurré !', 'bon', true); g.audio.ui('ok'); } }
    this.alarm(real);
  }
  /** En vol : recharge et résultats des contre-missiles. */
  private score(a: Aircraft, ev: SimEvent[], dt: number) {
    const g = this.g, c = this.bin(a); if (this.ship !== a.id) { this.ship = a.id; this.streak = 0; this.held.clear(); } if (c.n < FLY_CAP && (c.t += dt) >= FLY_RELOAD) { c.t = 0; c.n++; }
    for (const e of ev) { if (e.t !== 'cm' || e.ship !== a.id) continue; if (e.ok === null) { c.n = Math.min(FLY_CAP, c.n + 1); continue; } if (!e.ok) { this.say('Manqué !', 'mal', true); this.streak = 0; g.audio.ui('non'); continue; } this.kills++; this.streak++; this.best = Math.max(this.best, this.streak); const near = e.pos.distanceTo(a.pos) < 900; this.say((near ? 'Sauvé de justesse !' : 'Intercepté !') + (this.streak > 1 ? ` ×${this.streak}` : ''), 'bon', true); g.audio.ui('objectif'); buzz(30); }
  }
  private alarm(real: number) {
    const g = this.g, T = this.missiles.find(t => !t.engaged), t = T ?? this.threats[0]; if (!t || g.paused) { this.beep = 0; return; }
    if (this.plane) { /* le vol a ses propres signaux d'approche */ if (!this.taughtAir && T && T.tti < 12) { this.taughtAir = true; g.onRadio?.('Central', 'Missile sur votre appareil ! Touchez « Contre-missile » quand le cercle passe au vert.'); } return; }
    if (!this.taught && T && T.tti < 28) { this.taught = true; g.onRadio?.('Central', 'Missile sur nous ! Touchez « Contre-missile » quand le cercle passe au vert.'); }
    if (t.tti < 17 && (this.beep -= real) <= 0) { this.beep = 0.13 + 0.85 * sat((t.tti - 2) / 20); g.audio.cue(T?.zone === 'parfait' ? 'accroche' : 'cherche'); }
  }
}
/** Vibration du téléphone, là où elle existe. */
export const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* sans vibreur */ } };
