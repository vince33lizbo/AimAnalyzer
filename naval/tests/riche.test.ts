import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WAVE, dusk, waveR } from '../src/pirate/fracas';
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
  it('l’onde de choc s’étend toujours, et la nuit tombe avec le soleil', () => {
    for (let t = 0; t < WAVE.life; t += 0.05) expect(waveR(t + 0.05)).toBeGreaterThan(waveR(t));
    expect(dusk(0.4)).toBe(0); expect(dusk(-0.2)).toBe(1);
  });
});
