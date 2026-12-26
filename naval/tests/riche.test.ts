import { describe, expect, it } from 'vitest';
import { STEPS, TOP, rate, snap } from '../src/pirate/riche';
describe('image enrichie du mode pirate (ordinateur)', () => {
  it('chaque palier en montre au moins autant que le précédent', () => {
    for (let i = 1; i < STEPS.length; i++) for (const k of ['models', 'reach', 'chips', 'burst', 'smoke'] as const) expect(STEPS[i][k]).toBeGreaterThanOrEqual(STEPS[i - 1][k]);
    for (const q of Object.keys(TOP) as (keyof typeof TOP)[]) expect(TOP[q]).toBeLessThan(STEPS.length);
    expect(TOP.bas).toBe(0);
  });
});
