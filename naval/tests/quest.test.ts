// Objectifs de la guerre totale pirate : tirage, mise en place, victoire, défaite, temps limité.
import { describe, expect, test } from 'vitest';
import { place } from '../src/pirate/bout';
import { QUESTS, Quest, type QuestId, draw, shores } from '../src/pirate/quest';
import { AI } from '../src/pirate/sim';
import { Armada } from '../src/pirate/war';
const IDS = Object.keys(QUESTS) as QuestId[];
function setup(id: QuestId, seed = 3, more: object = {}) {
  const c = { ship: 'qar', fight: 'guerre', diff: 1, hour: 10, weather: 'clair', isles: true, seed, line: 24, ...more } as any, P = place(c, shores(id, seed)), w = P.w, me = w.add('qar', 0, 'Moi', 0, 190, 0); me.ai = new AI(1.7, w.rng);
  const host = { c, w, p: me, lock: null, foot: null, hud: { say() {}, choose() {} }, board() {} } as any, war = new Armada(host, 'qar', id === 'tenir' ? 0.88 : 1); return { P, w, me, war, q: new Quest(id, w, war, () => me, seed, c.diff) };
}
const sink = (s: any, w: any) => { s.lose(w); };
describe('objectifs de la guerre totale', () => {
  test('tirage : le choix du joueur passe, sinon tous sortent et jamais deux fois de suite', () => { expect(draw({ seed: 1, quest: 'tenir' })).toBe('tenir'); const got = new Set<QuestId>(); let last: QuestId | null = null; for (let i = 0; i < 80; i++) { const q = draw({ seed: i }, last); expect(q).not.toBe(last); got.add((last = q)); } expect(got.size).toBe(IDS.length); });
  test.each(IDS)('%s : mise en place, textes et eau libre, petites et grandes flottes', id => { for (const more of [{}, { giants: true }, { line: 8 }]) for (const seed of [1, 6, 11]) { const { q, w } = setup(id, seed, more); for (const t of [q.title, q.intro, q.goal, q.progress, q.clock]) { expect(t.length).toBeGreaterThan(2); expect(t).not.toMatch(/undefined|null|NaN| {2}/); } expect(q.limit).toBeLessThanOrEqual(360); for (const s of w.ships) expect(w.land.depth(s.pos.x, s.pos.z)).toBeGreaterThan(5); expect(q.step(0.05)).toBe(0); } });
  test('convoi : gagné quand assez de marchands sont coulés, perdu quand trop s’échappent', () => { const a = setup('convoi'); sink(a.q.marks[0], a.w); expect(a.q.step(0.05)).toBe(0); sink(a.q.marks[1], a.w); expect(a.q.step(0.05)).toBe(1); expect(a.q.reward).toBeGreaterThanOrEqual(0.6); const b = setup('convoi'), way = Math.sign(b.q.marks[0].ai!.order.to!.x); for (const s of b.q.marks.slice(0, 4)) s.pos.x = 700 * way; expect(b.q.step(0.05)).toBe(-1); expect(b.q.reward).toBe(0); expect(b.q.marks[0].out).toBe(true); });
  test('butin : trois navires à l’abri suffisent, trois perdus condamnent', () => { const a = setup('butin'), way = Math.sign(a.q.marks[0].ai!.order.to!.x); for (const s of a.q.marks.slice(0, 3)) s.pos.x = 700 * way; expect(a.q.step(0.05)).toBe(1); const b = setup('butin'); for (const s of b.q.marks.slice(0, 3)) sink(s, b.w); expect(b.q.step(0.05)).toBe(-1); });
  test('amiral et sauvetage : le sort d’un seul navire décide', () => { const a = setup('amiral'); expect(a.q.marks[0].side).toBe(1); sink(a.q.marks[0], a.w); expect(a.q.step(0.05)).toBe(1); const b = setup('sauvetage'); expect(b.q.marks[0].side).toBe(0); expect(b.q.marks[0]).not.toBe(b.me); expect(b.war.choices()).not.toContain(b.q.marks[0]); sink(b.q.marks[0], b.w); expect(b.q.step(0.05)).toBe(-1); });
  test('la bataille s’arrête toujours au bout du temps, avec un verdict', () => { const want: Record<QuestId, number> = { convoi: -1, butin: 1, amiral: -1, sauvetage: 1, blocus: -1, tenir: 1 }; for (const id of IDS) { const { q } = setup(id); q.time = q.limit; expect(q.step(0.05), id).toBe(want[id]); expect(q.over!.text).not.toMatch(/undefined|NaN/); } });
  test('flotte perdue : défaite, même si l’objectif courait encore', () => { for (const id of IDS) { const { q, w } = setup(id); for (const s of w.ships) if (!s.side) sink(s, w); expect(q.step(0.05), id).toBe(-1); } });
});
