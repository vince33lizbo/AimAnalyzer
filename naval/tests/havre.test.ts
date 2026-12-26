// Îles des deux camps : le plan se tire de la saga, et tient debout avec une saga neuve comme avec une longue.
import { describe, expect, test } from 'vitest';
import { PWorld } from '../src/pirate/sim';
import { PIER, YARD, haven } from '../src/pirate/havre';
import { Muster, freshSaga } from '../src/pirate/saga';
import { Terrain } from '../src/sim/terrain';
import { Rng } from '../src/sim/core';
const world = () => new PWorld({ height: () => 0 }, { depth: () => 200, empty: true }, 1);
describe('îles pirates', () => {
  test('le village est à plat au sec, les navires sont à flot sans se toucher', () => {
    for (const side of [0, 1] as const) { const v = haven(side, 8, freshSaga()), T = new Terrain(3200, [v.isle], v.flats, -60);
      expect(v.houses.length).toBe(5); expect(v.houses.every(o => !o.owner)).toBe(true); for (const o of v.houses) expect(Math.abs(T.exact(v.at.x + o.s, v.at.z + o.f) - YARD.h)).toBeLessThan(0.6);
      expect(v.ships.length).toBeGreaterThan(2); for (const m of v.ships) for (const k of [-0.5, 0, 0.5]) expect(-T.exact(v.at.x + m.s + Math.sin(m.h) * m.spec.L * k, v.at.z + m.f + Math.cos(m.h) * m.spec.L * k)).toBeGreaterThan(m.spec.D * 0.5);
      for (const a of v.ships) for (const b of v.ships) if (a !== b) expect(Math.hypot(a.s - b.s, a.f - b.f)).toBeGreaterThan(5); expect(T.exact(v.at.x, v.at.z + PIER.f1)).toBeLessThan(-1); }
  });
  test('les survivants ont leur maison, les grands navires vaincus leur trophée ; les chasseurs rivaux ne laissent rien', () => {
    const g = freshSaga(), r = new Rng(3); for (let i = 0; i < 3; i++) { const w = world(), a = w.add('qar', 0, 'A', 0, 0, 0), b = w.add('soleil', 1, 'Le Soleil Royal', 300, 0, 0), c = w.add('rose', 2 as never, 'Rival', 600, 0, 0), m = new Muster(g, w, () => r.next()); expect(m.of(c)).toBe(null); b.explode(w); m.settle(w.tally, true, a); }
    const v = haven(0, 8, g); expect(Object.keys(g.camps[0].u)).toEqual(['A']); expect(v.houses.filter(o => o.owner).length).toBe(8); expect(v.trophies[0]).toMatchObject({ n: 3 }); expect(v.ships[0].name).toBe('A'); expect(haven(1, 8, g).graves.length).toBeGreaterThan(0);
  });
});
