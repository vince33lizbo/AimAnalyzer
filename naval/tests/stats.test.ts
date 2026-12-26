// Statistiques du mode pirate : ce qui est compté, et à qui revient chaque navire perdu.
import { describe, expect, test } from 'vitest';
import { AI, type PShip, PWorld } from '../src/pirate/sim';
import { Tally, enlist, fresh, verdict } from '../src/pirate/stats';
const world = (seed = 1) => new PWorld({ height: () => 0 }, { depth: () => 200, empty: true }, seed);
const run = (w: PWorld, t: number) => { for (let i = 0; i < t * 60; i++) w.step(1 / 60); };
const still = (...L: PShip[]) => { for (const s of L) s.sail = s.set = 0; };
const salvo = (w: PWorld, a: PShip, b: PShip) => w.broadside(a, 1, { ship: b, x: 0, y: b.spec.D * 0.6, f: 0 }, 'boulet');
/** Le joueur, sur un gros navire, tire une bordée sur un voisin du camp `side`. */
const shoot = (side: number, id = 'fregate') => { const w = world(), a = w.add('soleil', 0, 'moi', 0, 0, 0), b = w.add(id, side, 'cible', 90, 0, 0); still(a, b); w.tally.me = a; run(w, 0.5); const n = salvo(w, a, b); run(w, 6); return { w, a, b, n, T: w.tally }; };
describe('statistiques pirates', () => {
  test('une bordée sur l’ennemi : tirs, coups au but, distance et dégâts', () => {
    const { T, b, n } = shoot(1), m = T.mine; expect(m.shots).toBe(n); expect(m.salvos).toBe(1); expect(m.hits).toBeGreaterThan(5); expect(m.hits).toBeLessThanOrEqual(n); expect(m.best).toBe(m.hits); expect(m.far).toBeGreaterThan(60); expect(m.far).toBeLessThan(110); expect(m.holes).toBe(b.holes.length); expect(m.men).toBe(b.spec.crew - b.crew); expect(m.oops.hits).toBe(0); expect(T.camp[1].got.hits).toBe(m.hits); expect(T.camp[0].shots).toBe(n);
  });
  test('la même sur un allié va au tableau de la honte, pas aux exploits', () => { const { T } = shoot(0), m = T.mine; expect(m.hits + m.holes + m.men).toBe(0); expect(m.oops.hits).toBeGreaterThan(5); expect(m.oops.holes).toBeGreaterThan(5); expect(verdict(m).rank).not.toBe('Irréprochable'); });
  test('un allié mis en pièces compte comme allié coulé', () => { const { T, b } = shoot(0, 'chaloupe'); expect(b.lost).toBe(true); expect(T.mine.oops.sunk.map(o => o.name)).toEqual(['cible']); expect(T.mine.sunk.length).toBe(0); expect(T.outs[0]).toMatchObject({ how: 'mis en pièces', by: 'moi', mine: true, side: 0 }); expect(verdict(T.mine).rank).toBe('Un collègue de moins'); });
  test('sans tenir la barre, rien n’est au compte du joueur', () => { const w = world(), a = w.add('soleil', 0, 'a', 0, 0, 0), b = w.add('chaloupe', 1, 'b', 90, 0, 0); still(a, b); run(w, 0.5); salvo(w, a, b); run(w, 6); expect(w.tally.mine.shots).toBe(0); expect(w.tally.rec(a).sunk.length).toBe(1); expect(w.tally.outs[0].mine).toBe(false); });
  test('le navire revient à qui l’a le plus abîmé, l’autre a aidé', () => { const w = world(), a = w.add('fregate', 0, 'a', 60, 0, 0), c = w.add('fregate', 0, 'c', -60, 0, 0), b = w.add('fregate', 1, 'b', 0, 0, 0), T = w.tally; T.by = a; for (let i = 0; i < 9; i++) b.hole(3, 2, i, 18, w); T.by = c; for (let i = 0; i < 4; i++) b.hole(-3, 2, i, 18, w); T.by = null; b.lose(w); expect(T.outs[0].by).toBe('a'); expect(T.rec(c).assists).toBe(1); expect(T.camp[0].sunk.length).toBe(1); });
  test('un navire rendu puis sabordé ne compte qu’une fois ; perdu sans coup reçu, il revient à la mer', () => { const w = world(), a = w.add('fregate', 1, 'a', 0, 0, 0), b = w.add('chaloupe', 1, 'b', 90, 0, 0); a.kill(a.spec.crew, w, true); expect(a.struck).toBe(true); a.lose(w); b.capsize(1, w, null); expect(w.tally.outs.map(o => [o.name, o.how, o.by])).toEqual([['a', 'rendu', null], ['b', 'renversé', null]]); });
  test('une longue bataille : comptes justes des deux côtés, courbe bornée', () => {
    const w = world(3); for (let i = 0; i < 4; i++) for (const k of [0, 1]) { const s = w.add(k ? 'rose' : 'whydah', k, `${k}${i}`, i * 70, k ? -120 : 120, k ? Math.PI : 0); s.ai = new AI(1.5, w.rng); } const T = w.tally, all = [...w.ships]; run(w, 240); w.tally.point(w.ships); const down = all.filter(s => !s.alive); expect(down.length).toBeGreaterThan(0); expect(T.outs.length).toBe(down.length); expect(T.start).toEqual([4, 4, 0]);
    for (const k of [0, 1]) { const R = [...T.ships].filter(([s]) => s.side === k).map(([, r]) => r), C = T.camp[k]; expect(C.lost.length).toBe(down.filter(s => s.side === k).length); expect(C.shots).toBe(R.reduce((a, r) => a + r.shots, 0)); expect(C.hits).toBeLessThanOrEqual(C.shots); expect(C.hits).toBe(T.camp[1 - k].got.hits); expect(T.curve.at(-1)!.n[k]).toBe(4 - C.lost.length); } for (let i = 0; i < 2000; i++) T.step(1, w.ships); expect(T.curve.length).toBeLessThanOrEqual(161);
  });
  test('carrière : elle s’additionne, et signale les records battus', () => { const c = fresh(), a = new Tally(); a.mine.shots = 100; a.mine.hits = 40; a.mine.men = 10; expect(enlist(c, a, true).size).toBe(0); const b = new Tally(); b.mine.shots = 10; b.mine.hits = 10; b.mine.men = 25; expect([...enlist(c, b, false)]).toEqual(['men']); expect(c).toMatchObject({ battles: 2, wins: 1, shots: 110, hits: 50, men: 35 }); expect(c.best.acc).toBe(0.4); });
});
