// Vue du ciel et histoires inventées : départ, déroulement, récit et fin, sans affichage.
import { beforeAll, describe, expect, test } from 'vitest';
import { place } from '../src/pirate/bout';
import { AI } from '../src/pirate/sim';
import { RANGE, nextLine, reading, slope } from '../src/pirate/sky';
import { Chronicle, type Line, THEMES, Tale, type Theme, invent } from '../src/pirate/tales';

const T = Object.keys(THEMES) as Theme[];
const world = (seed: number, weather = 'clair', isles?: any) => place({ ship: 'qar', fight: 'guerre', diff: 1, hour: 10, weather, isles: true, seed } as any, isles);
function play(seed: number, theme: Theme, max = 600) {
  const plan = invent(seed, theme), P = world(seed, plan.weather, plan.isles), w = P.w, tale = new Tale(w, plan), turned: string[] = []; tale.onTurn = s => turned.push(s.name); const first = w.ships.map(s => s.side), n0 = w.ships.length;
  while (!tale.over && tale.time < max) { P.env.step(0.05); w.advance(0.05); for (const n of w.notes) tale.hear(n); w.notes.length = w.events.length = w.oops.length = w.reaped.length = 0; tale.step(0.05); }
  return { plan, w, tale, turned, first, n0 };
}

describe('histoires inventées', () => {
  test('la même graine donne la même histoire, les graines en donnent de toutes sortes', () => {
    expect(invent(41)).toEqual(invent(41)); const L = Array.from({ length: 120 }, (_, i) => invent(i)); expect(new Set(L.map(p => p.theme)).size).toBe(5); expect(new Set(L.map(p => p.title)).size).toBeGreaterThan(25); expect(new Set(L.map(p => p.lead)).size).toBeGreaterThan(8);
    for (const p of L) { expect(p.lead).not.toBe(p.rival); expect(p.intro).not.toMatch(/undefined|de le |de Le | {2}/); expect(p.title).not.toMatch(/undefined|de le /); }
  });
  test('chaque histoire met ses navires à l’eau, dans les deux camps', () => { for (const th of T) for (let s = 1; s < 9; s++) { const plan = invent(s, th), { w } = world(s, plan.weather, plan.isles); const t = new Tale(w, plan); expect(t.lead.side).toBe(plan.side); expect(t.up(0).length).toBeGreaterThan(0); expect(t.up(1).length).toBeGreaterThan(0); for (const q of w.ships) { expect(q.ai).toBeTruthy(); if (!w.land.empty) expect(w.land.depth(q.pos.x, q.pos.z)).toBeGreaterThan(8); } } });
  describe.each(T)('%s', th => {
    let R: ReturnType<typeof play>[]; beforeAll(() => { R = [th === 'trahison' ? 8 : 3].map(s => play(s, th)); }, 120000);
    test('se termine seule et se raconte', () => { for (const { tale } of R) { expect(tale.over).toBeTruthy(); expect(tale.time).toBeLessThan(560); expect(tale.over!.title.length).toBeGreaterThan(5); expect(tale.lines.length).toBeGreaterThan(3); expect(tale.best.length).toBeGreaterThan(0); for (const l of tale.lines) expect(l.t).not.toMatch(/undefined|null|NaN|de le | {2}/); expect(tale.over!.text).not.toMatch(/undefined|null|NaN|de le /); } });
  });
  test('un traître change vraiment de camp et se retourne contre les siens', () => {
    const { w } = world(5), t = new Tale(w, invent(5, 'trahison')); const s = t.up(0).filter(q => (q.spec.tier ?? 0) > 0)[1], got: number[] = []; t.onTurn = q => got.push(q.id); s.name = 'HMS Essai'; t.betray(s); t.step(0.05); expect(s.side).toBe(1); expect(s.name).toBe('Essai'); expect(got).toEqual([s.id]); expect(s.ai!.order.focus?.side).toBe(0); expect(t.lines.at(-1)!.t).toMatch(/^Trahison/); expect(t.lines.at(-1)!.lvl).toBe(2);
  });
});

describe('ordres des histoires', () => {
  const duo = () => { const { w } = world(2, 'clair', []); const a = w.add('qar', 0, 'A', 0, 0, 0), b = w.add('lyme', 1, 'B', 900, 0, 0); for (const s of [a, b]) s.ai = new AI(1.6, w.rng); return { w, a, b }; };
  test('« attends » : le navire reste sur place, prêt à bondir', () => { const { w, a } = duo(); a.u = 0; a.sail = a.set = 0; a.ai!.order.wait = true; for (let i = 0; i < 400; i++) w.advance(0.05); expect(Math.hypot(a.pos.x, a.pos.z)).toBeLessThan(40); });
  test('« va là-bas » : le navire fait route vers le point donné', () => { const { w, a } = duo(); a.ai!.order.to = { x: 0, z: -1500 }; for (let i = 0; i < 1200; i++) w.advance(0.05); expect(a.pos.z).toBeLessThan(-120); expect(Math.abs(a.pos.x)).toBeLessThan(160); });
  test('un navire sorti de la bataille n’est plus une cible', () => { const { w, a, b } = duo(); b.pos.x = 200; for (let i = 0; i < 40; i++) w.advance(0.05); expect(a.ai!.target).toBe(b); b.out = true; for (let i = 0; i < 100; i++) w.advance(0.05); expect(a.ai!.target).not.toBe(b); });
});

describe('vue du ciel', () => {
  const L = (t: string, lvl: 0 | 1 | 2, time: number): Line => ({ t, lvl, at: null, time });
  test('le temps fort passe devant, les vieux détails sont oubliés', () => { const q = [L('vieux', 0, 0), L('récent', 0, 18), L('fort', 2, 1)]; expect(nextLine(q, 20)!.t).toBe('fort'); expect(nextLine(q, 20)!.t).toBe('récent'); expect(nextLine(q, 20)).toBeNull(); });
  test('une phrase reste assez longtemps pour être lue', () => { expect(reading(L('Le Ranger sombre sous les coups du Lyme.', 1, 0))).toBeGreaterThan(3); });
  test('plus on monte, plus la caméra plonge', () => { let a = 0; for (let d = RANGE.near; d <= RANGE.far; d += 60) { const s = slope(d); expect(s).toBeGreaterThanOrEqual(a); a = s; } expect(a).toBeLessThan(Math.PI / 2); });
  test('en pleine partie, le conteur ne fait trahir personne s’il n’en a pas le droit', () => { const { w } = world(6, 'clair', []); w.add('qar', 0, 'A', 0, 0, 0); w.add('lyme', 1, 'B', 300, 0, 0); const c = new Chronicle(w, 6, { venge: false, duel: false, traitor: false }); for (let i = 0; i < 3000; i++) c.step(0.1); expect(w.ships.map(s => s.side)).toEqual([0, 1]); });
});
