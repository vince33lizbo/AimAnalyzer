import { describe, expect, test } from 'vitest';
import { type Ammo, type PShip, PWorld } from '../src/pirate/sim';
import { pdeck } from '../src/pirate/specs';
import { MOW, type Post, place, stations } from '../src/pirate/posts';
import { CORSAIRS, ROYALS, SMALL } from '../src/pirate/fleet';
import { Crews } from '../src/pirate/crew';
import * as THREE from 'three';
const set = (seed = 1) => { const w = new PWorld({ height: () => 0 }, { depth: () => 200, empty: true }, seed), a = w.add('qar', 0, 'nous', 0, 0, 0), b = w.add('rose', 1, 'eux', 400, 0, 0); a.sail = b.sail = 0; for (let i = 0; i < 60; i++) w.step(1 / 60); return { w, a, b }; };
/** Un projectile qui passe à hauteur de poitrine, d'un bord à l'autre, au point donné. */
const shot = (w: PWorld, from: PShip, to: PShip, x: number, y: number, f: number, ammo: Ammo = 'boulet') => { const p = to.world(x + 4, y, f, new THREE.Vector3()), q = to.world(x, y, f, new THREE.Vector3()); w.balls.push({ p, v: q.clone().sub(p).normalize().multiplyScalar(150), cal: ammo === 'mitraille' ? 1 : 18, ammo, from, t: 0, in: to, wet: 0, skip: 0, dead: false, done: new Set(), id: 1 }); if (ammo === 'mitraille') { w.balls[w.balls.length - 1].in = null; w.balls[w.balls.length - 1].thru = to; } };
const run = (w: PWorld, t: number, f?: () => void) => { for (let i = 0; i < t * 60; i++) { w.step(1 / 60); f?.(); } };
const P: Post = { x: 0, y: 0, f: 0 };
describe('marins fauchés par les boulets', () => {
  test('chaque navire a ses postes, sur le pont', () => { for (const s of [...CORSAIRS, ...ROYALS, ...SMALL]) { const L = stations(s); expect(L.length).toBeGreaterThan(5); expect(L.length).toBeLessThanOrEqual(26); for (const p of L) expect(Number.isFinite(p.x + p.y + p.f)).toBe(true); } });
  for (const ammo of ['boulet', 'mitraille'] as Ammo[]) test(`${ammo} : l'homme sur le trajet tombe, son poste reste vide, puis la relève arrive`, () => { const { w, a, b } = set(), c = b.crew; place(b, 1, w.time, P); shot(w, a, b, P.x, P.y + 1.2, P.f, ammo); run(w, 0.1); expect(b.posts[1]).toBeGreaterThan(0); run(w, MOW.relief - 3); expect(b.posts[1]).toBeGreaterThan(0); expect(b.crew).toBeLessThan(c); run(w, 40); expect(b.posts.filter(t => t).length).toBeLessThan(3); });
  test('un boulet au-dessus des têtes ne tue personne', () => { const { w, a, b } = set(); place(b, 1, w.time, P); shot(w, a, b, P.x, P.y + 3, P.f); run(w, 0.1); expect(b.posts.every(t => !t)).toBe(true); });
  test('sur ordinateur, le boulet fauche les pirates à pied ; le chef est épargné à la barre, pas sur le pont', () => { for (const foot of [false, true]) { const { w, a, b } = set(), k = new Crews(w, () => a), chief = k.chief(a); chief.me = true; k.afoot = foot; run(w, 1, () => k.step(1 / 60)); shot(w, b, a, chief.x, chief.y + 1.2, chief.f); run(w, 0.1, () => k.step(1 / 60)); expect(chief.down > 0).toBe(foot); const m = k.aboard(a).find(m => m.role === 'matelot')!; shot(w, b, a, m.x, m.y + 1.2, m.f); run(w, 0.1, () => k.step(1 / 60)); expect(m.down).toBeGreaterThan(0); } });
  test('une bordée de mitraille balaie le pont et se compte', () => { for (const D of [50, 110, 160]) { let men = 0, lost = 0; for (const seed of [1, 2, 3, 4]) { const { w, a, b } = set(seed); b.pos.x = D; b.crew = b.spec.crew; w.reaped.length = 0; w.broadside(a, 1, { ship: b, x: 0, y: pdeck(b.spec, 0) + 1.15, f: 0 }, 'mitraille'); run(w, 4); men += b.posts.filter(t => t).length / 4; const n = w.reaped.filter(o => o.from === a && o.to === b).reduce((q, o) => q + o.n, 0); expect(n).toBe(b.spec.crew - b.crew); lost += n / b.spec.crew / 4; } expect(men).toBeGreaterThan(5); expect(lost).toBeGreaterThan(0.12); expect(lost).toBeLessThan(0.4); } });
});
