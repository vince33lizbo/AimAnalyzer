import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { FORT, Fort, rock } from '../src/pirate/fort';
import { fortArt } from '../src/pirate/fortview';
import { PWorld } from '../src/pirate/sim';
import { Terrain } from '../src/sim/terrain';
const land = new Terrain(9000, [{ x: 3000, z: 0, r: 200, h: 50, seed: 1, kind: 'tropical' }], [rock(0, 0)], -60);
const world = (seed = 1) => new PWorld({ height: () => 0 }, land, seed), run = (w: PWorld, t: number, f?: () => void) => { for (let i = 0; i < t * 60; i++) { w.step(1 / 60); f?.(); } };
describe('forteresse', () => {
  test('elle tire sur ses ennemis à portée, jamais sur les siens ni trop loin', () => { const w = world(), f = new Fort(w, 0, 0), a = w.add('qar', 0, 'a', 200, 0, 0), b = w.add('rose', 1, 'b', -150, 0, 0), c = w.add('whydah', 0, 'c', 0, 420, 0); for (const s of [a, b, c]) s.sail = s.set = 0; run(w, 60); expect(a.hits).toBeGreaterThan(5); expect(b.hits + c.hits).toBe(0); expect(w.ships).not.toContain(f.crew); });
  test('des bordées ouvrent une brèche là où elles frappent, puis tout tombe', () => { const w = world(2), f = new Fort(w, 0, 0), a = w.add('fancy', 0, 'a', 150, 0, 0); a.sail = a.set = 0; a.guard = 0.1; w.tally.me = a; let first = -1, fell = -1; run(w, 240, () => { a.pos.set(150, a.pos.y, 0); a.heading = 0; if (f.fallen) { if (fell < 0) fell = w.time; return; } w.broadside(a, 0, { ship: null, x: FORT.r, y: 11, f: 0 }, 'boulet'); if (first < 0 && f.breaches) { first = w.time; expect(f.bays.findIndex(b => b.open)).toBeGreaterThan(1); expect(f.bays.findIndex(b => b.open)).toBeLessThan(6); } }); console.log(`brèche à ${first.toFixed(0)} s, chute à ${fell.toFixed(0)} s`); expect(first).toBeGreaterThan(0); expect(f.fallen).toBe(true); expect(f.guns).toBe(0); expect(w.tally.mine.forts).toBe(1); expect(w.tally.outs.length).toBe(0); });
  test('le regard la désigne et une maquette se dessine à chaque état', () => { const w = world(), f = new Fort(w, 0, 0), o = new THREE.Vector3(200, 10, 0), h = f.pick(o, new THREE.Vector3(-1, 0, 0)); expect(h!.part).toContain('muraille'); expect(h!.t).toBeGreaterThan(160); expect(f.pick(o, new THREE.Vector3(1, 0, 0))).toBe(null); for (const st of [() => {}, () => { f.bays[2].open = true; }, () => { f.fallen = true; }]) { st(); const n = fortArt(f).getAttribute('position').count / 3; console.log('triangles', n); expect(n).toBeLessThan(9000); } });
});
