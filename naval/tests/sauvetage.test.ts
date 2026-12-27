// Repêchage des équipages (PC) : qui y va, combien sont sauvés, et ce qui revient dans la saga.
import { describe, expect, test } from 'vitest';
import { Muster, SAGA } from '../src/pirate/saga';
import { Rescue } from '../src/pirate/sauvetage';
import { AI, type PShip, PWorld } from '../src/pirate/sim';
import { Rng } from '../src/sim/core';
const world = (seed = 1) => { const w = new PWorld({ height: () => 0 }, { depth: () => 200, empty: true }, seed); w.rescue = new Rescue(w); return w; };
const run = (w: PWorld, t: number, f?: () => boolean | void) => { for (let i = 0; i < t * 60; i++) { w.step(1 / 60); w.events.length = 0; if (f?.()) break; } };
const crew = (s: PShip, i = 1) => { s.ai = new AI(2, new Rng(i), 1); return s; };
describe('repêchage', () => {
  for (const side of [0, 1]) test(`le camp ${side} vient chercher les siens et les ramène presque tous`, () => {
    const w = world(3), R = w.rescue!, a = w.add('rose', side, 'Perdu', 0, 0, 0), b = crew(w.add('ranger', side, 'Sauveteur', 160, 40, 0)), n = a.crew; a.lose(w); expect(R.rafts.length).toBe(1); run(w, 2); expect(b.ai!.plan === 'repêche' || R.has(b)).toBe(true); run(w, 110, () => !R.rafts.length);
    expect(R.saved[side]).toBeGreaterThan(n * 0.8); expect(b.ai!.order.to).toBeNull(); expect(R.back(a)).toBeGreaterThan(n * 0.8); expect(Muster.back(a, side, R)).toBe(R.back(a)); expect(w.notes.some(q => /repêché/.test(q.msg))).toBe(true); });
  test('sans personne pour les secourir, ils finissent par se noyer', () => { const w = world(), a = w.add('rose', 0, 'Perdu', 0, 0, 0); a.lose(w); run(w, 30); expect(w.rescue!.back(a)).toBeCloseTo(a.crew * SAGA.rescue, 0); run(w, 212); expect(w.rescue!.back(a)).toBe(0); });
  test('le navire du joueur n’est jamais envoyé, et son équipage est secouru', () => { const w = world(), me = w.add('qar', 0, 'moi', 0, 0, 0), o = w.add('rose', 0, 'autre', 60, 0, 0); w.tally.me = me; o.lose(w); run(w, 5); expect(w.rescue!.rafts[0].by).toBeNull(); const b = crew(w.add('ranger', 0, 'Ami', -150, 0, 0)); me.lose(w); run(w, 3); expect(w.rescue!.has(b)).toBe(true); });
  test('un sauveteur qui coule remet tout le monde à l’eau', () => { const w = world(3), R = w.rescue!, a = w.add('rose', 0, 'Perdu', 0, 0, 0), b = crew(w.add('ranger', 0, 'Sauveteur', 90, 0, 0)); a.lose(w); run(w, 110, () => !R.rafts.length); const n = R.back(a)!; expect(n).toBeGreaterThan(20); b.lose(w); expect(R.rafts.length).toBe(1); expect(R.left(R.rafts[0])).toBeCloseTo(n + b.crew + b.hurtMen, 0); expect(R.saved[0]).toBeCloseTo(0, 1); });
  test('un boulet coule un canot : une part des hommes est perdue, l’autre retourne à l’eau', () => {
    const w = world(3), R = w.rescue!, a = w.add('rose', 0, 'Perdu', 0, 0, 0), b = crew(w.add('ranger', 0, 'Sauveteur', 60, 0, 0)), e = w.add('qar', 1, 'Tireur', 600, 0, 0); a.lose(w); const boats = () => R.boats.filter(c => c.by && c.phase === 'retour'); run(w, 90, () => boats().length > 0); const c = boats()[0], n = [...c.men.values()].reduce((x, y) => x + y, 0), before = R.left(R.rafts[0]); expect(n).toBeGreaterThan(5);
    const hit = R.stop({ p: { x: c.x + 5, y: 0.4, z: c.z }, from: e } as any, { x: c.x - 5, y: 0.6, z: c.z }); expect(hit).toBe(true); expect(R.boats.includes(c)).toBe(false); expect(R.smashed[0]).toBe(1); expect(R.left(R.rafts[0])).toBeCloseTo(before + n / 2, 1); expect(w.notes.some(q => /perd un canot/.test(q.msg) && q.ship === b)).toBe(true); });
  test('un boulet trop haut effraie sans couler, et un ennemi tout près fait faire demi-tour', () => { const w = world(3), R = w.rescue!, a = w.add('rose', 0, 'Perdu', 0, 0, 0); crew(w.add('ranger', 0, 'Sauveteur', 75, 0, 0)); a.lose(w); run(w, 60, () => R.boats.some(c => c.phase === 'aller' && c.t > 0.5)); const c = R.boats.find(q => q.phase === 'aller')!; expect(R.stop({ p: { x: c.x + 5, y: 5, z: c.z }, from: a } as any, { x: c.x - 5, y: 5, z: c.z })).toBe(false); expect(w.time - c.scared).toBeLessThan(0.1); const e = w.add('qar', 1, 'Ennemi', c.x, c.z + 30, 0); e.sail = e.set = 0; w.step(1 / 60); expect(c.phase).toBe('retour'); });
  test('sans repêchage visible (téléphone), la part fixe reste', () => { const w = world(), a = w.add('rose', 0, 'Perdu', 0, 0, 0); a.lose(w); expect(Muster.back(a, 0)).toBeCloseTo((a.crew + a.hurtMen) * SAGA.rescue, 5); });
});
