import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Terrain } from '../src/sim/terrain';
import { MAPS, type MapId } from '../src/game/maps';
import { type Config, Session } from '../src/game/session';
import { loadProfile } from '../src/game/profile';
import { Forest } from '../src/render/forest';
import { ShipModel } from '../src/render/shipmodel';
import { SHIPS } from '../src/sim/specs';
import { type Row, choose, summary } from '../src/game/bench';
import { Rng } from '../src/sim/core';
const war = (o: Partial<Config> = {}): Config => ({ mode: 'guerre', force: 'flotte', map: 'archipel', hour: 11, weather: 'nuageux', seed: 3, diff: 1, ship: 'destroyer', allies: [], enemies: [], ...o });
describe('Allègements sans effet sur le jeu', () => {
  it('la visée rapide donne partout la même réponse que la visée point par point', () => {
    const ref = (T: Terrain, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => { const n = Math.min(90, Math.max(4, Math.ceil(Math.hypot(bx - ax, bz - az) / 220))); for (let i = 1; i < n; i++) { const t = i / n; if (T.at(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t + 1) return false; } return true; };
    let hidden = 0; for (const map of Object.keys(MAPS) as MapId[]) { const T = new Session(war({ map }), loadProfile()).w.terrain; if (T.empty) continue; const r = new Rng(7), H = T.size * 0.55; for (let i = 0; i < 4000; i++) { const a: [number, number, number, number, number, number] = [r.range(-H, H), r.range(0, 60), r.range(-H, H), r.range(-H, H), r.range(0, 60), r.range(-H, H)], q = ref(T, ...a); if (!q) hidden++; expect(T.los(...a), `${map} ${a}`).toBe(q); } }
    expect(hidden).toBeGreaterThan(200);
  });
  it('en grande bataille, chaque bâtiment scrute exactement une fois par demi-seconde, sans pointe', () => {
    const S = new Session(war(), loadProfile()), w = S.w as any; for (let i = 0; i < 60; i++) S.step(1 / 30); const seen = new Map<number, number>(); let most = 0, now = 0; const f = w.observe; w.observe = function (s: any) { now++; seen.set(s.id, (seen.get(s.id) ?? 0) + 1); return f.call(this, s); };
    const ids = w.ships.map((s: any) => s.id); for (let i = 0; i < 150; i++) { now = 0; S.step(1 / 30); most = Math.max(most, now); } expect(most).toBeLessThan(ids.length / 4); for (const id of ids) { expect(seen.get(id)).toBeGreaterThanOrEqual(9); expect(seen.get(id)).toBeLessThanOrEqual(11); }
  });
  it('la forêt garde tous ses arbres, quel que soit le détail', () => {
    const M: THREE.Matrix4[] = [], r = new Rng(2); for (let i = 0; i < 900; i++) M.push(new THREE.Matrix4().makeTranslation(r.range(-900, 900), 5, r.range(-900, 900))); const g = [0, 1, 2].map(() => new THREE.BoxGeometry()), F = new Forest(g, new THREE.MeshBasicMaterial(), M), n = () => F.group.children.map(c => (c as THREE.InstancedMesh).count);
    for (const x of [0, 700, 2500, 20000]) { F.update(new THREE.Vector3(x, 20, 0), 1100); expect(n().reduce((a, b) => a + b, 0)).toBe(900); } expect(n()[2]).toBe(900); F.update(new THREE.Vector3(0, 10, 0), 1100); expect(n()[0]).toBeGreaterThan(0);
  });
  it('au loin, chaque navire tient en un ordre de dessin ; de près, tout redevient mobile', () => {
    for (const s of Object.values(SHIPS)) { const m = new ShipModel(s, 0, '1', 'Essai'), n = () => { let k = 0; m.root.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) k++; }); return k; }; m.lod(9000, 1, 1000); expect(m.far, s.id).toBe(true); expect(n(), s.id).toBe(1); m.lod(200, 1, 1000); expect(m.far).toBe(false); expect(n(), s.id).toBeGreaterThan(s.hull.sub ? 0 : 3); m.lod(9000, 1, 1000); m.split(); m.lod(9000, 1, 1000); expect(m.far, 'coque brisée').toBe(false); }
  });
  it('la mesure conseille la meilleure qualité fluide', () => {
    const r = (q: Row['q'], fps: number, low: number, gpu: number): Row => ({ q, fps, low, gpu, cpu: 5, w: 1, h: 1, calls: 1, tris: 1 });
    expect(choose([r('bas', 60, 58, 4), r('moyen', 60, 55, 8), r('haut', 60, 50, 13), r('ultra', 41, 30, 24)])).toEqual({ best: 'haut', smooth: true }); expect(choose([r('bas', 60, 54, 10.8), r('moyen', 54, 46, 21.3), r('haut', 24, 18, 52.7)]).best, 'iPhone de Vincent').toBe('moyen'); expect(choose([r('bas', 60, 50, 9), r('moyen', 56, 34, 16.5)]).best, 'moments lents trop lents').toBe('bas'); expect(choose([r('bas', 45, 30, 20), r('moyen', 28, 20, 33)])).toEqual({ best: 'bas', smooth: false }); expect(choose([r('bas', 12, 8, 80)])).toEqual({ best: 'bas', smooth: false });
    const s = summary([...Array(95).fill(10), ...Array(5).fill(50), 5000]); expect(s.low).toBeCloseTo(20); expect(s.fps).toBeCloseTo(1000 / 12); expect(summary([]).fps).toBe(0);
  });
});
