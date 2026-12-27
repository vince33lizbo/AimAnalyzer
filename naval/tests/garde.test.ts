// La place du joueur dans sa flotte : gardes, secours, proie désignée, vengeance.
import { describe, expect, test } from 'vitest';
import { AI, type PShip, PWorld } from '../src/pirate/sim';
import { Rng } from '../src/sim/core';
const world = () => new PWorld({ height: () => 0 }, { depth: () => 200, empty: true }, 5);
const crew = (s: PShip, i = 1) => { s.ai = new AI(2, new Rng(i), 1); return s; };
const fleet = (n = 6) => { const w = world(), me = w.add('qar', 0, 'moi', 0, 0, 0); w.tally.me = me; const F = Array.from({ length: n }, (_, i) => crew(w.add(i % 2 ? 'ranger' : 'fancy', 0, 'ami' + i, (i - 2) * 70, 90, 0), i + 1)); return { w, me, F, court: w.staff.court }; };
describe('le chef et les siens', () => {
  test('des navires restent près de lui, et l’annoncent', () => { const { w, court, F } = fleet(10); court.step(); expect(court.guards.length).toBe(2); expect(court.guards.every(s => F.includes(s))).toBe(true); expect(w.staff.cues.some(c => /près de vous, chef/.test(c.msg))).toBe(true); });
  test('agrippé par un ennemi, il est secouru : les plus proches visent l’assaillant', () => { const { w, me, court } = fleet(), e = crew(w.add('rose', 1, 'Ennemi', 25, 0, 0), 9); e.ai!.target = me; w.staff.pick(e, me, null); w.linked = s => (s === me ? [e] : []); court.step(); const L = w.ships.filter(s => court.oath(s) === e); expect(L.length).toBeGreaterThan(1); expect(L.includes(me)).toBe(false); expect(w.staff.cues.some(c => /votre secours/.test(c.msg))).toBe(true); w.time += 60; expect(court.oath(L[0])).toBeNull(); });
  test('sa proie attire ses amis, pas les ennemis', () => { const { w, F, court } = fleet(), e = w.add('rose', 1, 'Proie', 200, -100, 0), x = w.add('rose', 1, 'Autre', -200, -100, 0); w.staff.heard(w.tally.me!, 1, e); expect(court.pull(F[5], e)).toBeLessThan(court.pull(F[5], x)); expect(court.pull(x, F[0])).toBe(1); });
  test('s’il coule, les siens foncent sur le coupable', () => { const { w, me, court } = fleet(), K = crew(w.add('rose', 1, 'Coupable', 100, -100, 0), 9); court.step(); me.sunkBy = K; me.lose(w); court.step(); expect(w.ships.filter(s => court.oath(s) === K).length).toBe(5); expect(w.staff.cues.some(c => /couler leur chef/.test(c.msg))).toBe(true); });
  test('l’ennemi voit le joueur venir sur son or, ou canonner un des siens, et choisit de le défendre', () => { const { w, me, court } = fleet(0), g = crew(w.add('goelette', 1, 'Coffres', 250, 0, 0), 2), x = w.add('rose', 1, 'Autre', -200, 0, 0); expect(court.threat(me)).toBeNull(); g.gold = 3; expect(court.threat(me)).toBe(g); g.pos.x = 600; expect(court.threat(me)).toBeNull(); w.staff.heard(me, 1, x); expect(court.threat(me)).toBe(x); });
  test('sans joueur aux commandes, rien ne change', () => { const { w, me, court, F } = fleet(); crew(me); const e = w.add('rose', 1, 'e', 60, 0, 0); court.step(); expect(court.guards.length).toBe(0); expect(court.pull(F[0], e)).toBe(1); });
});
