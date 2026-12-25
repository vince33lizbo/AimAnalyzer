import { expect, test } from 'vitest';
import { OceanSim } from '../src/sim/ocean';
const mk = (wind: number, swell = 0) => new OceanSim({ wind, windDir: 1, swell, swellDir: 0.4, swellLen: 180 });
test('hauteur significative cohérente avec le vent', () => {
  const hs = [5, 10, 15, 22].map(w => mk(w).hs); console.log('Hs(5,10,15,22 m/s)=', hs.map(h => h.toFixed(2)).join(' '));
  for (let i = 1; i < 4; i++) expect(hs[i]).toBeGreaterThan(hs[i - 1]);
  expect(hs[1]).toBeGreaterThan(1); expect(hs[1]).toBeLessThan(3.2); expect(hs[3]).toBeGreaterThan(4); expect(hs[3]).toBeLessThan(9);
});
test('la variance spatiale correspond au spectre et la moyenne est nulle', () => {
  const o = mk(14); o.update(37.2); let s = 0, s2 = 0, n = 0;
  for (let i = 0; i < 128; i++) for (let j = 0; j < 128; j++) { const h = o['ai'][j * 128 + i]; s += h; s2 += h * h; n++; }
  expect(Math.abs(s / n)).toBeLessThan(0.02); const hs = 4 * Math.sqrt(s2 / n); console.log('Hs mesurée', hs, 'théorique', o.hs); expect(Math.abs(hs / o.hs - 1)).toBeLessThan(0.25);
});
test('la houle demandée est obtenue', () => { const o = mk(1, 3); expect(o.hs).toBeGreaterThan(2.2); expect(o.hs).toBeLessThan(3.8); });
test('coût CPU de la mise à jour', () => { const o = mk(14); for (let i = 0; i < 20; i++) o.update(i); const t = performance.now(); for (let i = 0; i < 50; i++) o.update(i); const ms = (performance.now() - t) / 50; console.log('FFT CPU', ms.toFixed(2), 'ms'); expect(ms).toBeLessThan(25); });
test('l’avance étalée suit l’état exact', () => {
  const a = mk(16, 2), b = mk(16, 2); let e2 = 0, h2 = 0, n = 0;
  for (let i = 1; i < 90; i++) { const t = 10 + i / 30; a.advance(t); if (i % 7) continue; b.update(t); for (let k = 0; k < 60; k++) { const x = k * 37.3, z = k * 91.7, h = b.height(x, z); e2 += (a.height(x, z) - h) ** 2; h2 += h * h; n++; } }
  console.log('écart relatif', Math.sqrt(e2 / h2).toFixed(4)); expect(Math.sqrt(e2 / h2)).toBeLessThan(0.02);
});
