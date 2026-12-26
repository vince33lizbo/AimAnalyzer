// La chasse au Kraken : trois équipages, la bête, puis l'amiral du roi ; ce qu'on y gagne.
import { beforeEach, describe, expect, test } from 'vitest';
import { DAWN, DUEL, Hunt, TIME } from '../src/pirate/chasse';
import { AI, PWorld } from '../src/pirate/sim';
import { spend, stash, stow } from '../src/pirate/tresor';
import { Armada } from '../src/pirate/war';
const flat = { height: () => 0 }, open = { depth: () => 200, empty: true }, mem = new Map<string, string>(); (globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) }; beforeEach(() => mem.clear());
function hunt(diff = 1, seed = 3) { const w = new PWorld(flat, open, seed), g: any = { w, c: { hunt: true, diff, seed }, hud: { say() {}, choose() {} }, lock: null }; g.p = w.add('qar', 0, 'moi', 0, 190, 0); const war = (g.war = new Armada(g, 'qar')), H = new Hunt(w, war, () => g.p, seed, diff); w.tally.me = g.p; return { w, g, war, H, me: g.p }; }
/** La bête meurt sous les coups de `by`. */
const slay = (w: PWorld, by: any) => (w.kraken as any).die(by, w.ships[0].pos), sink = (w: PWorld, s: any) => s.lose(w);
describe('La chasse au Kraken', () => {
  test('trois équipages ennemis, assez loin les uns des autres, autour de la bête', () => { const { w, war } = hunt(); for (const k of [0, 1, 2] as const) expect(war.left(k)).toBeGreaterThanOrEqual(6); const R = w.ships.filter(s => s.side === 2); expect(new Set(R.map(s => s.name)).size).toBe(R.length); for (const a of w.ships) for (const b of w.ships) if (a.id < b.id) expect(a.pos.distanceTo(b.pos)).toBeGreaterThan(a.side === b.side ? 28 : 150); });
  test('la bête remonte au milieu, vite', () => { const { w } = hunt(), k = w.kraken!; for (let i = 0; i < 60 * (DAWN + 1); i++) w.step(1 / 60); expect(k.mode).toBe('monte'); expect(Math.hypot(k.x, k.z)).toBeLessThan(120); });
  test('battre le roi avant la mort du Kraken ne suffit pas', () => { const { w, H } = hunt(); for (const s of w.ships) if (s.side) sink(w, s); expect(H.step(0.1)).toBe(0); expect(H.progress).toContain('Kraken'); });
  test('la bête morte, l’amiral du roi arrive ; le couler rapporte les tentacules', () => { const { w, H, me } = hunt(); slay(w, me); w.tally.mine.beast.cut = 6; expect(H.step(0.1)).toBe(0); expect(H.phase).toBe('roi'); expect(H.chief!.side).toBe(1); expect(H.chief!.pos.distanceTo(me.pos)).toBeGreaterThan(300); expect(H.left).toBeGreaterThan(DUEL - 1); sink(w, H.chief); expect(H.step(0.1)).toBe(1); expect(H.limbs).toBe(3); expect(stash().tentacule).toBe(3); expect(H.step(0.1)).toBe(1); expect(stash().tentacule).toBe(3); });
  test('achevée par un autre, elle rapporte moins', () => { const { w, H } = hunt(); slay(w, w.ships.find(s => s.side === 2)); H.step(0.1); sink(w, H.chief); H.step(0.1); expect(H.limbs).toBe(1); });
  test('le temps passé ou plus un pirate à flot : rien', () => { const A = hunt(); A.H.time = TIME; expect(A.H.step(0.1)).toBe(-1); const B = hunt(); for (const s of B.w.ships) if (!s.side) sink(B.w, s); expect(B.H.step(0.1)).toBe(-1); expect(stash().tentacule).toBe(0); });
  test('les trois camps se tirent dessus', () => { const { w, me } = hunt(); w.kraken = null; me.ai = new AI(2, w.rng); for (let i = 0; i < 60 * 50; i++) w.step(1 / 60); for (const c of w.tally.camp) expect(c.hits).toBeGreaterThan(0); });
  test('la réserve ne vend que ce qu’elle a', () => { expect(spend('tentacule')).toBe(false); stow('tentacule', 2); expect(spend('tentacule', 3)).toBe(false); expect(spend('tentacule', 2)).toBe(true); expect(stash().tentacule).toBe(0); mem.set('merdefer.pirate.tresor', 'cassé'); expect(stash().tentacule).toBe(0); });
});
