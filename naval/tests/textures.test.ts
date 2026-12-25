import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'fs';
import { LAYERS, unpack } from '../src/render/tex';
describe('textures', () => {
  it('chaque couche a son fichier, sa source CC0, et le tout reste léger', () => { const lic = readFileSync('public/textures/LICENCE.txt', 'utf8'); let sum = 0; for (const n of LAYERS) { const f = `public/textures/${n}.webp`; expect(existsSync(f), n).toBe(true); expect(lic).toMatch(new RegExp(`^${n}\\s+https://polyhaven\\.com/a/`, 'm')); sum += statSync(f).size; } expect(sum).toBeLessThan(1.7e6); });
  it('range les 4 plans dans les 4 canaux, avec réduction', () => { const src = 4, px = new Uint8ClampedArray(src * 2 * src * 2 * 4); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[(y * 8 + x) * 4] = 10 + 50 * ((x >= 4 ? 1 : 0) + (y >= 4 ? 2 : 0)) + (x % 2 ? 2 : 0); const out = new Uint8Array(2 * 2 * 4 * 3); unpack(px, src, out, 2, 1); expect([...out.slice(16, 20)]).toEqual([11, 61, 111, 161]); expect([...out.slice(28, 32)]).toEqual([11, 61, 111, 161]); expect(out.slice(0, 16).every(v => v === 0) && out.slice(32).every(v => v === 0)).toBe(true); });
});
