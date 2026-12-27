// Îles des deux camps : le plan se tire de la saga, et tient debout avec une saga neuve comme avec une longue.
import { describe, expect, test } from 'vitest';
import { PWorld } from '../src/pirate/sim';
import { PIER, YARD, haven } from '../src/pirate/havre';
import { Muster, PRICE, bounty, freshSaga, saga, sell } from '../src/pirate/saga';
import { Terrain } from '../src/sim/terrain';
import { Rng } from '../src/sim/core';
import { WORKS, build, has, raise, reign } from '../src/pirate/travaux';
import { plan, reap, works } from '../src/pirate/royaume';
import { stash, stow } from '../src/pirate/tresor';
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
  test('un tentacule se vend contre de l’or, jamais plus qu’on n’en a', () => {
    const m = new Map<string, string>(); Object.assign(globalThis, { localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } });
    expect(sell(1)).toBe(false); stow('tentacule', 3); expect(haven(0, 5).kraken).toBe(3); expect(haven(1, 5).kraken).toBe(0); expect(sell(2)).toBe(true); expect(sell(2)).toBe(false); expect(stash().tentacule).toBe(1); expect(saga().camps[0].gold).toBe(2 * PRICE); expect(JSON.parse(m.get('merdefer.pirate.aventure.saga')!).camps[0].gold).toBe(2 * PRICE);
  });
  test('l’or bâtit chaque ouvrage une seule fois ; le roi dépense le sien tout seul', () => {
    const c = freshSaga().camps[0]; expect(build(c, 'marche')).toBe(false); c.gold = 1000; expect(build(c, 'marche')).toBe(true); expect(build(c, 'marche')).toBe(false); expect(c.gold).toBe(600); reign(c); expect(has(c, 'quai')).toBe(true); expect(c.gold).toBe(0); c.gold = 1e5; reign(c); expect(c.built.length).toBe(WORKS.length);
    saga().camps[0].gold = 700; expect(raise('phare')).toBe(false); expect(raise('quai')).toBe(true); expect(haven(0, 5).ships.length).toBe(4); const g = freshSaga(); g.camps[0].built = WORKS.map(w => w.id); const v = haven(0, 8, g), T = new Terrain(3200, [v.isle], v.flats, -60), m = v.ships[2]; for (const k of [-0.5, 0.5]) expect(-T.exact(m.s, v.at.z + m.f + k * m.spec.L)).toBeGreaterThan(m.spec.D * 0.6);
  });
  test('un objectif rempli rapporte deux ou trois coffres, un objectif perdu aucun', () => { expect([0, 0.6, 1].map(bounty)).toEqual([0, 2, 3]); });
  test('le roi gagne de l’or même battu, et bâtit au fur et à mesure', () => {
    const c = freshSaga().camps[1], w = world(), a = w.add('qar', 0, 'A', 0, 0, 0), m = w.add('goelette', 1, 'Marchand 1', 300, 0, 0), p = w.add('goelette', 0, 'Porteur d’or 1', 600, 0, 0); m.gold = 3; p.gold = 2; p.lose(w);
    expect(reap(c, [m, p], 1, 0).gains.map(q => q.n)).toEqual([150, 120, 120, 10]); expect(a.alive).toBe(true); expect(c.built).toEqual(['marche']); expect(c.gold).toBe(0); expect(c.last!.built).toEqual(['marche']); expect(works(c)).toBe(null);
    let n = 0; while (plan(c) && n < 99) { reap(c, [], 0, 0); n++; } expect(n).toBeGreaterThan(15); expect(n).toBeLessThan(60); expect(c.built.length).toBe(WORKS.length); const g = freshSaga().camps[1]; g.built = ['marche', 'quai']; g.gold = 400; expect(works(g)).toMatchObject({ k: 0.5 });
  });
});
