// Outils mathématiques communs. Unités SI. Repère monde : x = est, y = haut, z = sud.
// Cap (heading) en radians : 0 = nord (-z), sens horaire. Avant = (sin h, 0, -cos h).
export const TAU = Math.PI * 2, DEG = Math.PI / 180, G = 9.81, RHO = 1025, KN = 0.514444;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const wrapPi = (a: number) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const wrap360 = (a: number) => ((a / DEG) % 360 + 360) % 360;
export const approach = (v: number, target: number, step: number) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));
export const damp = (v: number, target: number, rate: number, dt: number) => target + (v - target) * Math.exp(-rate * dt);
/** Cap pour aller de (ax,az) vers (bx,bz). */
export const bearing = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, -(bz - az));
export const dist2d = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
export class Rng {
  constructor(public s = 1) {}
  next() { let t = (this.s = (this.s + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  gauss() { return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(TAU * this.next()); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  chance(p: number) { return this.next() < p; }
}
const hash2 = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974711); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Bruit de valeur 2D lissé [0,1]. */
export function noise2(x: number, y: number, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  return lerp(lerp(hash2(xi, yi, seed), hash2(xi + 1, yi, seed), u), lerp(hash2(xi, yi + 1, seed), hash2(xi + 1, yi + 1, seed), u), v);
}
export function fbm(x: number, y: number, oct: number, seed = 0) { let a = 0.5, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * noise2(x, y, seed + i * 17); n += a; const t = x; x = x * 1.6 + y * 1.2 + 3.1; y = y * 1.6 - t * 1.2 + 7.7; a *= 0.5; } return s / n; }
export function ridged(x: number, y: number, oct: number, seed = 0) { let a = 0.5, s = 0, n = 0, w = 1; for (let i = 0; i < oct; i++) { let r = 1 - Math.abs(noise2(x, y, seed + i * 31) * 2 - 1); r = r * r * w; w = sat(r * 2); s += a * r; n += a; const t = x; x = x * 1.6 + y * 1.2 + 9.2; y = y * 1.6 - t * 1.2 + 1.7; a *= 0.5; } return s / n; }
