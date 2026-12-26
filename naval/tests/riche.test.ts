import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STEPS, TOP, rate, snap } from '../src/pirate/riche';
describe('image enrichie du mode pirate (ordinateur)', () => {
  it('chaque palier en montre au moins autant que le précédent', () => {
    for (let i = 1; i < STEPS.length; i++) for (const k of ['models', 'reach', 'chips', 'burst', 'smoke'] as const) expect(STEPS[i][k]).toBeGreaterThanOrEqual(STEPS[i - 1][k]);
    for (const q of Object.keys(TOP) as (keyof typeof TOP)[]) expect(TOP[q]).toBeLessThan(STEPS.length);
    expect(TOP.bas).toBe(0);
  });
  it('choisit la qualité selon la puissance mesurée', () => {
    expect(rate(50)).toBe('bas'); expect(rate(2000)).toBe('moyen'); expect(rate(8000)).toBe('haut'); /* RTX 4060 Ti, mesurée */ expect(rate(21475)).toBe('ultra');
  });
  it('déplace les ombres par pas entiers, sans jamais les écarter de plus d’un pas', () => {
    const sun = new THREE.Vector3(0.5, 0.6, 0.3).normalize(), c = new THREE.Vector3(123.4, 5, -77.7), s = snap(c.clone(), sun, 0.25);
    expect(s.distanceTo(c)).toBeLessThan(0.25); expect(snap(s.clone(), sun, 0.25).distanceTo(s)).toBeLessThan(1e-6);
  });
});
