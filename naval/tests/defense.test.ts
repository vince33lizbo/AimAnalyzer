import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { World } from '../src/sim/world';
import { WEAPONS } from '../src/sim/specs';
import { GREEN, LATE, REACH, capacity, chance, threatsOn, zoneOf } from '../src/game/defense';
import { profileY } from '../src/game/shots';
const sea = { wind: 4, windDir: 1, swell: 0.4, swellDir: 0.4, swellLen: 120 }, DT = 1 / 30;
/** Un navire du joueur, un tireur lointain, et n missiles en phase finale. */
function scene(n: number, d: number, spec = 'destroyer', w0 = 'ssm', seed = 1) {
  const w = new World({ sea, vis: 30000, seed, skill: 0.6 }); w.oceanEvery = 10; const p = w.addShip(spec, 0, 'P', '1', 0, 0, 0), e = w.addShip('destroyer', 1, 'E', '2', 20000, -20000, 0); w.playerId = p.id; p.autoDefense = e.autoDefense = false; p.radarOn = true;
  const ms = Array.from({ length: n }, (_, i) => { const a = 1 + i * 0.12, o = new Vector3(Math.sin(a) * (d + i * 300), 8, -Math.cos(a) * (d + i * 300)), dir = o.clone().negate().setY(0).normalize(), m = w.spawnMissile(WEAPONS[w0], o, dir, 1, e.id, p.id, 0, 0); m.t = 9; m.state = 'terminal'; m.lock = p.id; m.speed = WEAPONS[w0].speed!; m.vel.copy(dir).multiplyScalar(m.speed); return m; });
  return { w, p, e, ms };
}
const run = (w: World, s: number, f?: () => void) => { const ev: any[] = []; for (let t = 0; t < s; t += DT) { w.step(DT); ev.push(...w.events); w.events.length = 0; f?.(); } return ev; };

test('menaces : seuls les missiles qui visent le navire comptent, le plus proche d’abord', () => {
  const { w, p, e, ms } = scene(3, 3000); ms[2].lock = e.id; const L = threatsOn(w, p); expect(L.map(t => t.id)).toEqual([ms[0].id, ms[1].id]); expect(L[0].tti).toBeGreaterThan(7); expect(L[0].tti).toBeLessThan(12); expect(L[0].from).toBe('E');
});
test('zones de tir : trop loin, tôt, parfait, tard', () => { expect([REACH + 1, GREEN + 1, GREEN - 1, LATE - 1].map(t => zoneOf(t))).toEqual(['loin', 'tot', 'parfait', 'tard']); expect(chance('parfait', false)).toBe(1); expect(chance('tot', false)).toBeLessThan(chance('parfait', false)); });
test('contre-missile au bon moment : la cible est détruite avant l’impact, sur tous les navires de surface', () => {
  for (const id of ['patrouilleur', 'corvette', 'destroyer', 'cuirasse', 'porteavions', 'transport']) for (const [k, d] of [['ssm', 2400], ['ssm', 1300], ['ssmh', 4200]] as [string, number][]) {
    const { w, p, ms } = scene(1, d + p0(id), id, k); expect(w.counter(p, ms[0].id, 1)).not.toBeNull(); const ev = run(w, 14); expect(ev.some(e => e.t === 'cm' && e.ok === true), `${id} ${k} ${d}`).toBe(true); expect(ev.some(e => e.t === 'missile-hit')).toBe(false); expect(w.missiles.length).toBe(0);
  }
});
const p0 = (id: string) => ({ cuirasse: 80, porteavions: 100 })[id as 'cuirasse'] ?? 0;
test('contre-missile raté : signalé, et le missile passe', () => { const { w, p, ms } = scene(1, 2400); w.counter(p, ms[0].id, 0); const ev = run(w, 14); expect(ev.some(e => e.t === 'cm' && e.ok === false)).toBe(true); expect(ev.some(e => e.t === 'missile-hit' && e.ship === p.id)).toBe(true); });
test('cible déjà détruite : le contre-missile est rendu', () => { const { w, p, ms } = scene(1, 3000); w.counter(p, ms[0].id, 1); w.step(DT); ms[0].dead = true; w.events.length = 0; const ev = run(w, 3); expect(ev.some(e => e.t === 'cm' && e.ok === null)).toBe(true); });
test('leurres largués par le joueur : nettement plus efficaces que l’automatisme', () => {
  const rate = (pull: number) => { let n = 0; for (let s = 1; s <= 60; s++) { const { w, p, ms } = scene(1, 2600, 'destroyer', 'ssm', s); w.chaff(p, pull); run(w, 1.5); if (ms[0].lock !== p.id) n++; } return n / 60; }; const a = rate(1), b = rate(2.4); expect(b).toBeGreaterThan(a + 0.12);
});
test('leurres : l’automatisme laisse la main au joueur jusqu’aux dernières secondes', () => { const { w, p } = scene(1, 5200); p.autoDefense = true; for (const W of p.weapons) if (W.w.kind === 'sam' || W.w.kind === 'ciws') W.ammo = 0; w.hands = true; const n = p.chaff; run(w, 6); expect(p.chaff).toBe(n); run(w, 11); expect(p.chaff).toBeLessThan(n); });
test('point d’impact choisi : le missile frappe la partie visée', () => {
  for (const f of [-45, 0, 45]) { const { w, p, ms } = scene(1, 3000); p.weapons.forEach(W => (W.ammo = 0)); ms[0].aim = { f, y: Math.max(4, profileY(p, f) - 3) }; const h = run(w, 14).find(e => e.t === 'missile-hit'); expect(h, String(f)).toBeTruthy(); expect(Math.abs(-h.local.z - f), `visé ${f}, touché ${-h.local.z}`).toBeLessThan(22); }
});
test('capacité : plus le navire est grand, plus il emporte de contre-missiles', () => { const { p } = scene(0, 1); expect(capacity(p)).toBeGreaterThanOrEqual(3); expect(capacity(scene(0, 1, 'cuirasse').p)).toBeGreaterThan(capacity(p)); });
