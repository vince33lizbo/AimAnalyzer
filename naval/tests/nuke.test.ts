import { describe, expect, it } from 'vitest';
import { type Config, Session } from '../src/game/session';
import '../src/game/campaign';
import { loadProfile } from '../src/game/profile';
import { NUKE, nukeDmg, nukeK } from '../src/sim/nuke';
import { SHIPS } from '../src/sim/specs';
import { World } from '../src/sim/world';
const cfg = (o: Partial<Config> = {}): Config => ({ mode: 'guerre', force: 'escadre', map: 'ocean', hour: 11, weather: 'nuageux', seed: 3, diff: 1, ship: 'destroyer', allies: [], enemies: [], ...o });
const run = (S: Session, t: number, dt = 1 / 30) => { const e = S.w.time + t; while (S.w.time < e) { S.step(dt); S.w.events.length = 0; } };
/** Mer plate : un tireur et des navires posés à des distances choisies du point zéro. */
const range = (L: [string, number, number][]) => { const w = new World({ sea: { wind: 5, windDir: 0, swell: 0.4, swellDir: 0, swellLen: 120 }, vis: 40000, seed: 2 }), me = w.addShip('destroyer', 0, 'Tireur', '1', 0, 9000, 0); w.playerId = me.id; const T = L.map(([id, side, d], i) => w.addShip(id, side, id + i, String(i), d, 0, 0)); for (const s of [me, ...T]) for (const W of s.weapons) W.ammo = 0; w.nukes.st = { ch: 1, used: 0, max: 2 }; return { w, me, T }; };
const go = (w: World, t: number) => { for (let i = 0; i < t * 30; i++) w.step(1 / 30); };
describe('Arme nucléaire', () => {
  it('reste inactive tant qu’aucune arme n’est donnée', () => { const { w, me, T } = range([['fregate', 1, 0]]); w.nukes.st = { ch: 1, used: 0, max: 0 }; expect(w.nukes.launch(me, T[0].id)).not.toBe(''); expect(w.nukes.shot).toBeNull(); });
  it('coule les petits, abîme les grands, épargne au loin', () => {
    const { w, me, T } = range([['fregate', 1, 0], ['cuirasse', 1, 500], ['corvette', 1, -800], ['destroyer', 1, NUKE.far + 700], ['fregate', 0, -400]]); expect(w.nukes.launch(me, T[0].id)).toBe(''); go(w, w.nukes.shot!.T + 14);
    expect(T[0].alive).toBe(false); expect(T[2].alive).toBe(false); expect(T[1].alive).toBe(true); expect(T[1].integrity).toBeLessThan(0.5); expect(T[3].integrity).toBeGreaterThan(0.99); expect(T[4].alive, 'un allié trop proche est touché aussi').toBe(false); expect(me.integrity).toBeGreaterThan(0.99); expect(w.nukes.shot!.foes.length).toBe(3); expect(w.stats.lost).toEqual([1, 2]);
  });
  it('la vague secoue les navires au loin sans les faire chavirer', () => { const { w, me, T } = range([['cuirasse', 1, 0], ['patrouilleur', 1, 2700], ['corvette', 1, -2700], ['fregate', 1, 3200]]); w.nukes.launch(me, T[0].id); go(w, w.nukes.shot!.T); let top = 0; for (let i = 0; i < 60 * 30; i++) { w.step(1 / 30); top = Math.max(top, T[1].pos.y); } expect(top).toBeGreaterThan(1); for (const s of T.slice(1)) expect(s.alive, s.name).toBe(true); expect(w.ocean.pulse).toBeNull(); });
  it('refuse les tirs trop proches, sans charge ou au-delà du stock', () => { const { w, me, T } = range([['fregate', 1, 0]]); me.pos.z = 1500; expect(w.nukes.launch(me, T[0].id)).toMatch(/trop près/); me.pos.z = 9000; w.nukes.st.ch = 0.5; expect(w.nukes.launch(me, T[0].id)).toMatch(/charge/); w.nukes.st = { ch: 1, used: 2, max: 2 }; expect(w.nukes.launch(me, T[0].id)).toMatch(/plus/); });
  it('propose d’abord le groupe le plus rentable et compte les alliés pris dedans', () => { const S = new Session(cfg(), loadProfile()); S.w.nukes.st = { ch: 0, used: 0, max: 2 }; run(S, 25); const L = S.w.nukes.aims(0, S.player.pos); expect(L.length).toBeGreaterThan(3); expect(L[0].n).toBeGreaterThan(1); for (const a of L) expect(a.score).toBeLessThanOrEqual(L[0].score); });
  it('se charge en quelques minutes de combat et suit la sauvegarde', () => { const S = new Session(cfg(), loadProfile()); S.w.autopilot = true; S.w.nukes.st = S.flags.nuke = { ch: 0, used: 0, max: 2 }; run(S, 120, 0.1); const a = S.w.nukes.st.ch; expect(a).toBeGreaterThan(0.15); expect(a).toBeLessThan(0.8); expect(JSON.parse(JSON.stringify(S.serialize())).flags.nuke.ch).toBeCloseTo(a); });
  it('dégâts décroissants avec la distance', () => { let p = 2; for (let d = 0; d <= 2400; d += 200) { expect(nukeK(d)).toBeLessThanOrEqual(p); p = nukeK(d); } expect(nukeDmg(SHIPS.cuirasse.hp, 1)).toBeLessThan(SHIPS.cuirasse.hp * 0.8); });
});
