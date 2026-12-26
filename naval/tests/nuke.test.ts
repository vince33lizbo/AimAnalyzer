import { describe, expect, it } from 'vitest';
import { type Config, Session } from '../src/game/session';
import '../src/game/campaign';
import { loadProfile } from '../src/game/profile';
import { NUKE, nukeDmg, nukeK } from '../src/sim/nuke';
import { SHIPS } from '../src/sim/specs';
import { Flight, LOADS } from '../src/sim/flight';
import type { Ship } from '../src/sim/ship';
import { World } from '../src/sim/world';
const cfg = (o: Partial<Config> = {}): Config => ({ mode: 'guerre', force: 'escadre', map: 'ocean', hour: 11, weather: 'nuageux', seed: 3, diff: 1, ship: 'destroyer', allies: [], enemies: [], ...o });
const run = (S: Session, t: number, dt = 1 / 30) => { const e = S.w.time + t; while (S.w.time < e) { S.step(dt); S.w.events.length = 0; } };
/** Mer plate : un tireur et des navires posés à des distances choisies du point zéro. */
const range = (L: [string, number, number][]) => { const w = new World({ sea: { wind: 5, windDir: 0, swell: 0.4, swellDir: 0, swellLen: 120 }, vis: 40000, seed: 2 }), me = w.addShip('destroyer', 0, 'Tireur', '1', 0, 9000, 0); w.playerId = me.id; const T = L.map(([id, side, d], i) => w.addShip(id, side, id + i, String(i), d, 0, 0)); for (const s of [me, ...T]) for (const W of s.weapons) W.ammo = 0; w.nukes.st = { on: true, used: 0 }; return { w, me, T }; };
const go = (w: World, t: number) => { for (let i = 0; i < t * 30; i++) w.step(1 / 30); };
/** Bombardier amené juste avant la verticale d'un point de l'axe x, puis largage. */
const drop = (w: World, me: Ship, x = 0, z = 0) => { const a = w.addAir('bombardier', me, x, 1000, z + 700, 0); a.ctl = new Flight(a, LOADS.bombardier[0]); w.pilot = a; const i = w.nukes.impact(a); a.pos.x += x - i.x; a.pos.z += z - i.z; return { a, e: w.nukes.drop(a) }; };
describe('Bombe nucléaire', () => {
  it('reste inactive tant que le mode ne l’autorise pas', () => { const { w, me } = range([['fregate', 1, 0]]); w.nukes.st.on = false; expect(drop(w, me).e).not.toBe(''); expect(w.nukes.shot).toBeNull(); });
  it('coule les petits, abîme les grands, ménage les amis et le bombardier', () => {
    const { w, me, T } = range([['fregate', 1, 0], ['cuirasse', 1, 500], ['corvette', 1, -800], ['destroyer', 1, NUKE.far + 700], ['fregate', 0, -900]]), { a, e } = drop(w, me); expect(e).toBe(''); expect(drop(w, me).e, 'une seule bombe à la fois').toMatch(/en cours/); w.pilot = a; go(w, w.nukes.shot!.T + 14);
    expect(Math.hypot(w.nukes.shot!.g.x, w.nukes.shot!.g.z)).toBeLessThan(60); expect(T[0].alive).toBe(false); expect(T[2].alive).toBe(false); expect(T[1].alive).toBe(true); expect(T[1].integrity).toBeLessThan(0.5); expect(T[3].integrity).toBeGreaterThan(0.99); expect(T[4].alive).toBe(true); expect(T[4].integrity).toBeLessThan(0.95); expect(me.integrity).toBeGreaterThan(0.99); expect(w.nukes.shot!.foes.length).toBe(3); expect(a.dead).toBe(false);
  });
  it('la vague secoue les navires au loin sans les faire chavirer', () => { const { w, me, T } = range([['cuirasse', 1, 0], ['patrouilleur', 1, 2700], ['corvette', 1, -2700], ['fregate', 1, 3200]]); expect(drop(w, me).e).toBe(''); go(w, w.nukes.shot!.T); let top = 0; for (let i = 0; i < 60 * 30; i++) { w.step(1 / 30); top = Math.max(top, T[1].pos.y); } expect(top).toBeGreaterThan(1); for (const s of T.slice(1)) expect(s.alive, s.name).toBe(true); expect(w.ocean.pulse).toBeNull(); });
  it('un seul largage par bombardier, et il faut un peu d’altitude', () => { const { w, me } = range([['fregate', 1, 0]]), a = w.addAir('bombardier', me, 0, 200, 5000, 0); a.ctl = new Flight(a, LOADS.bombardier[0]); w.pilot = a; expect(w.nukes.drop(a)).toMatch(/250/); a.pos.y = 1000; expect(a.ctl.shoot(w)).toBe(''); expect(a.ctl.arms.nuke).toBe(0); go(w, 60); expect(a.ctl.arms.nuke).toBe(0); expect(a.ctl.shoot(w)).not.toBe(''); });
  it('l’ennemi et les alliés n’en appellent jamais', () => { const S = new Session(cfg(), loadProfile()); S.w.autopilot = true; S.w.nukes.st.on = true; for (let i = 0; i < 8; i++) { run(S, 30, 0.1); expect(S.w.air.some(a => a.type === 'bombardier')).toBe(false); } expect(S.w.nukes.st.used).toBe(0); });
  it('dégâts décroissants avec la distance', () => { let p = 2; for (let d = 0; d <= 2400; d += 200) { expect(nukeK(d)).toBeLessThanOrEqual(p); p = nukeK(d); } expect(nukeDmg(SHIPS.cuirasse.hp, 1)).toBeLessThan(SHIPS.cuirasse.hp * 0.8); });
});
