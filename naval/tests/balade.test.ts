import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/sim/terrain';
import { lieux, terre } from '../src/pirate/balade';
import { PIER, YARD, haven } from '../src/pirate/havre';
import { freshSaga } from '../src/pirate/saga';
import { mould } from '../src/pirate/village';
import { WORKS } from '../src/pirate/travaux';

/** L'île du joueur, avec ou sans tous ses ouvrages, et tout ce qu'on peut atteindre depuis le quai. */
function isle(full: boolean) {
  const S = freshSaga(); if (full) S.camps[0].built = WORKS.map(w => w.id);
  const hv = haven(0, 8, S), ter = new Terrain(3200, [hv.isle], hv.flats, -60), g = terre(hv, mould(hv, false), (x, z) => ter.exact(x, z));
  const seen = new Set<string>(), Q: [number, number][] = [[0, 130]], key = (s: number, f: number) => `${Math.round(s)},${Math.round(f)}`; seen.add('0,130');
  while (Q.length) { const p = Q.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = g.move(p, a, b); if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.6) continue; const k = key(...q); if (!seen.has(k)) { seen.add(k); Q.push(q); } } }
  return { hv, g, seen: [...seen].map(k => k.split(',').map(Number) as [number, number]) };
}
describe('se promener sur son île', () => {
  for (const full of [false, true]) it(`tous les lieux s'atteignent à pied depuis le quai${full ? ', île entièrement bâtie' : ''}`, () => {
    const { hv, seen } = isle(full); for (const l of lieux(hv, () => {})) expect(Math.min(...seen.map(([s, f]) => Math.hypot(s - l.s, f - l.f))), l.name).toBeLessThan(l.r - 0.5);
  });
  it('les murs arrêtent, le quai ne lâche pas, et l’eau reste interdite', () => {
    const { hv, g, seen } = isle(false); for (const o of hv.houses) { const d = seen.filter(([s, f]) => Math.hypot(s - o.s, f - o.f) < Math.min(o.w, o.l) / 2 - 1.2); expect(d.length, `${o.s},${o.f}`).toBe(0); }
    let p: [number, number] = [0, 130]; for (let i = 0; i < 60; i++) p = g.move(p, 0.5, 0); expect(p[0]).toBeLessThan(PIER.w + 0.3); p = [0, 180]; for (let i = 0; i < 60; i++) p = g.move(p, 0, 0.5); expect(p[1]).toBeLessThan(PIER.f1 + 0.5);
    expect(g.y(10, 20)).toBeCloseTo(YARD.h, 0); expect(seen.length).toBeGreaterThan(3000);
  });
});
