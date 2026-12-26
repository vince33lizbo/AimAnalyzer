import { describe, expect, test } from 'vitest';
import { Finish, LEGEND } from '../src/pirate/legend';
import { PWorld } from '../src/pirate/sim';
const setup = (id = 'soleil', d = 120) => { const w = new PWorld({ height: () => 0 }, { depth: () => 200, empty: true }, 5), a = w.add('fancy', 0, 'a', 0, 0, 0), b = w.add(id, 1, 'b', d, 0, 0); a.sail = b.sail = a.set = b.set = 0; w.tally.me = a; for (let i = 0; i < 60; i++) w.step(1 / 60); return { w, a, b, F: new Finish(w) }; };
const tired = (b: any) => { b.strain = b.spec.L * 6; b.crew = Math.round(b.spec.crew * 0.35); };
const shoot = (o: ReturnType<typeof setup>, y = 3) => { const n = o.w.broadside(o.a, 1, { ship: o.b, x: 0, y, f: 0 }, 'boulet', 1); const armed = o.F.arm(o.a, o.b, n); let r = null; for (let i = 0; i < 360 && !r; i++) { o.w.step(1 / 60); r = o.F.step(); } return { armed, r }; };
describe('ralenti de légende', () => {
  test('une bordée au but achève un géant à bout de forces, et c’est la prise du joueur', () => { const o = setup(); tired(o.b); expect(o.b.health).toBeLessThan(LEGEND.weak); expect(o.b.alive).toBe(true); expect(shoot(o)).toEqual({ armed: true, r: 'coup' }); expect(o.b.broken).toBe(true); expect(o.w.tally.mine.sunk.map(s => s.how)).toEqual(['explosé']); });
  test('un géant en bon état, un petit navire ou un ami ne le déclenchent pas', () => { expect(shoot(setup()).armed).toBe(false); const o = setup('rose'); tired(o.b); expect(shoot(o).armed).toBe(false); const c = setup(); tired(c.b); c.b.side = 0; expect(shoot(c).armed).toBe(false); });
  test('une bordée ratée ne l’achève pas, et il reste rare', () => { const o = setup(); tired(o.b); const s = shoot(o, 60); expect(s.armed).toBe(true); expect(s.r).not.toBe('coup'); expect(o.b.broken).toBe(false); expect(o.F.arm(o.a, o.b, 20)).toBe(false); });
});
