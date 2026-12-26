// Saga pirate : ce qui survit à une bataille, et ce que l'expérience change.
import { describe, expect, test } from 'vitest';
import { PWorld } from '../src/pirate/sim';
import { ALL } from '../src/pirate/fleet';
import { Muster, SAGA, age, boarding, drill, embark, freshSaga, rank, recruit } from '../src/pirate/saga';
import { Rng } from '../src/sim/core';
const rand = (s: number) => { const r = new Rng(s); return () => r.next(); }, sum = (L: number[]) => L.reduce((a, b) => a + b, 0);
const world = () => new PWorld({ height: () => 0 }, { depth: () => 200, empty: true }, 1);
describe('saga pirate', () => {
  test('les survivants montent en grade, les morts sont remplacés par des novices', () => {
    const r = rand(1), u = recruit('qar', 'QAR', 0, 300, r); const f = age(u, 0, 200, false, r); expect(f.dead).toBe(100); expect(u.men[0]).toBe(100); expect(u.men[1]).toBe(200); expect(sum(u.men)).toBe(300); expect(u.fig.length).toBe(8); expect(f.fallen.length).toBe(f.fresh.length); expect(new Set(u.fig.map(q => q.n)).size).toBe(8); expect(u.fig.filter(q => q.b === 1).length).toBe(8 - f.fallen.length); expect(u.b).toBe(1);
  });
  test('l’équipage garde toujours le bon nombre d’hommes, sans dépasser le sommet', () => {
    for (let s = 0; s < 40; s++) { const r = rand(s), u = recruit('chaloupe', 'C', 1, 18, r); for (let i = 0; i < 12; i++) { const live = Math.floor(r() * 19); age(u, 1, live, r() < 0.3, r); expect(sum(u.men)).toBe(18); expect(Math.min(...u.men)).toBeGreaterThanOrEqual(0); expect(drill(u)).toBeLessThanOrEqual(1); for (let k = 0; k <= SAGA.top; k++) expect(u.fig.filter(f => Math.min(SAGA.top, f.b) === k).length).toBeLessThanOrEqual(u.men[k]); } }
    const r = rand(9), u = recruit('chaloupe', 'C', 1, 18, r); for (let i = 0; i < 8; i++) age(u, 1, 18, false, r); expect(drill(u)).toBe(1); expect(rank(u)).toBe(5); age(u, 1, 0, true, r); expect(drill(u)).toBe(0); expect(u.b).toBe(0); expect(u.fig.every(f => f.b === 0)).toBe(true);
  });
  test('une bataille est rangée une seule fois, et retrouvée à la suivante dans les deux camps', () => {
    const g = freshSaga(), go = () => { const w = world(), a = w.add('qar', 0, 'A', 0, 0, 0), b = w.add('rose', 1, 'B', 300, 0, 0), c = w.add('chaloupe', 1, 'C', 500, 0, 0), d = w.add('chaloupe', 1, 'C', 600, 0, 0); return { w, a, b, c, d, m: new Muster(g, w, rand(3)) }; };
    const x = go(); x.b.kill(50, x.w, true); x.c.shatter(x.w); const t = x.m.settle(x.w.tally, true, x.a); expect(x.m.settle(x.w.tally, true, x.a)).toBe(t); expect(g.n).toBe(1); expect(g.log.length).toBe(1); expect(t.deed.lost).toEqual([0, 1]); expect(t.fates.get(x.b)!.dead).toBe(30); expect(g.camps[0].chests).toBeGreaterThan(0); expect(g.camps[0].prizes).toEqual({}); expect(g.camps[1].graves).toEqual([]);
    const y = go(); expect(y.a.drill).toBeCloseTo(0.2); expect(y.a.stout).toBeCloseTo(0.2); expect(y.b.drill).toBeGreaterThan(0.1); expect(y.b.drill).toBeLessThan(0.2); expect(y.c.stout).toBe(0); expect(y.d.stout).toBeCloseTo(0.2); expect(JSON.parse(JSON.stringify(g))).toEqual(g);
  });
  test('les anciens tombés ont leur tombe, les grands navires vaincus vont aux trophées du vainqueur', () => { const g = freshSaga(); for (let i = 0; i < 2; i++) { const w = world(), a = w.add('qar', 0, 'A', 0, 0, 0), b = w.add('soleil', 1, 'Soleil', 300, 0, 0), m = new Muster(g, w, rand(3)); if (i) b.explode(w); m.settle(w.tally, true, a); } expect(g.camps[0].prizes).toEqual({ Soleil: 1 }); expect(g.camps[1].graves.length).toBeGreaterThan(3); expect(g.camps[1].graves[0]).toMatchObject({ s: 'Soleil', b: 1, at: 2 }); });
  test('un équipage de légende recharge plus vite', () => { const cd = (k: number) => { const w = world(), a = w.add('qar', 0, 'a', 0, 0, 0), b = w.add('rose', 1, 'b', 90, 0, 0); a.drill = k; w.broadside(a, 1, { ship: b, x: 0, y: 1, f: 0 }, 'boulet'); return Math.max(...a.guns.map(g => g.cd)); }; expect(cd(1)).toBeLessThan(cd(0) * 0.9); });
  test('une saga de toutes les flottes reste petite', () => { const r = rand(4), g = freshSaga(); for (const s of ALL) for (const k of [0, 1]) for (let i = 0; i < 6; i++) g.camps[k].u[`${s.name} ${i}`] = recruit(s.id, s.name, k, s.crew, r); expect(JSON.stringify(g).length).toBeLessThan(400_000); });
  test('l’équipage du joueur le suit d’un bateau à l’autre, les anciens d’abord', () => {
    const r = rand(5), g = freshSaga(), P = g.camps[0], a = embark(g, 'qar', 'A', 300, r); for (let i = 0; i < 3; i++) age(a, 0, 280, false, r); const names = a.fig.filter(f => f.b === 3).map(f => f.n), exp = a.men[3]; P.u.B = recruit('whydah', 'B', 0, 150, r); age(P.u.B, 0, 150, false, r);
    const seen = JSON.stringify(g); expect(boarding('whydah', 'B', 150, g).ashore).toBeGreaterThan(100); expect(JSON.stringify(g)).toBe(seen);
    const b = embark(g, 'whydah', 'B', 150, r); expect(sum(b.men)).toBe(150); expect(b.men[3]).toBeGreaterThan(140); expect(b.fig.some(f => names.includes(f.n))).toBe(true); expect(sum(P.u.A.men)).toBe(300); expect(P.u.A.men[1]).toBe(150); expect(b.b).toBe(1);
    const c = embark(g, 'qar', 'A', 300, r); expect(c.men[3]).toBe(exp); for (const n of names) expect(c.fig.some(f => f.n === n)).toBe(true); expect(P.aboard).toBe('A');
  });
  test('changer sans cesse de bateau n’invente aucun ancien et ne perd personne', () => {
    for (let seed = 1; seed < 30; seed++) { const r = rand(seed), g = freshSaga(), P = g.camps[0], S = [['a', 300], ['b', 18], ['c', 90], ['d', 700]] as const, vets = () => [...Object.values(P.u), P.shore ?? { men: [0] }].reduce((n, u) => n + sum(u.men.slice(1)), 0);
    for (let i = 0; i < 60; i++) { const [id, n] = S[Math.floor(r() * 4)], v = vets(), u = embark(g, id, id, n, r); expect(vets()).toBeLessThanOrEqual(v); for (const q of [...Object.values(P.u), P.shore ?? { men: [0], fig: [] }]) { expect(Math.min(...q.men)).toBeGreaterThanOrEqual(0); for (let k = 0; k <= SAGA.top; k++) expect(q.fig.filter(f => Math.min(SAGA.top, f.b) === k).length).toBeLessThanOrEqual(q.men[k] ?? 0); } for (const [k, m] of S) if (P.u[k]) expect(sum(P.u[k].men)).toBe(m); expect(new Set(u.fig.map(f => f.n)).size).toBe(u.fig.length); age(u, 0, n * (0.5 + r() * 0.5), r() < 0.3, r); } }
  });
});
