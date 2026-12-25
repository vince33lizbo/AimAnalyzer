import { expect, it } from 'vitest';
import { Router } from '../src/sim/route';
import { MAPS } from '../src/game/maps';

it('contourne la terre et arrive au but par eau profonde', () => {
  const T = MAPS.archipel.build(1).terrain, R = new Router(T), goal = { x: 500, z: -3500 }; let p = { x: -500, z: 3500 }, n = 0;
  expect(R.clear(p.x, p.z, goal.x, goal.z)).toBe(false);
  while (n++ < 40) { const q = R.next(p.x, p.z, goal.x, goal.z); if (!q) break; expect(T.depth(q.x, q.z)).toBeGreaterThan(20); p = q; }
  expect(n).toBeLessThan(12); expect(R.clear(p.x, p.z, goal.x, goal.z)).toBe(true);
});
it('ne détourne personne quand la voie est libre', () => {
  expect(new Router(MAPS.ocean.build(1).terrain).next(0, 9000, 0, -9000)).toBeNull();
  expect(new Router(MAPS.archipel.build(1).terrain).next(-8500, 9500, -8000, 9000)).toBeNull();
});
