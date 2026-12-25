import { expect, test } from 'vitest';
import { buildShip } from '../src/render/shipgeo';
import { SHIP_LIST } from '../src/sim/specs';
test.each(SHIP_LIST.map(s => [s.id, s] as const))('géométrie %s', (_id, s) => {
  const t = performance.now(), g = buildShip(s); const tr = g.g.tris.map(Math.round); console.log(s.id, tr.join('/'), (performance.now() - t).toFixed(0) + 'ms');
  for (const b of g.g.buf) for (let i = 0; i < b.p.length; i++) if (!Number.isFinite(b.p[i]) || !Number.isFinite(b.n[i])) throw new Error('NaN ' + i);
  expect(tr[0] + tr[1] + tr[2]).toBeGreaterThan(5000); expect(tr[0] + tr[1] + tr[2]).toBeLessThan(260000);
});
