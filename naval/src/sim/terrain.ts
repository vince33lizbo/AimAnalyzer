// Relief : îles analytiques (fbm + crêtes) échantillonnées dans une carte de hauteur partagée sim/rendu.
import { clamp, fbm, noise2, ridged, sat, smooth } from './core';
export interface Isle { x: number; z: number; r: number; h: number; seed: number; ex?: number; rot?: number; kind?: 'roche' | 'tropical' | 'plat' }
export interface Flat { x: number; z: number; r: number; h: number }
export class Terrain {
  N = 1024; data: Float32Array; readonly empty: boolean; /** cercles hors desquels le fond est plat */ private zones: { x: number; z: number; r: number }[];
  constructor(public size: number, public isles: Isle[], public flats: Flat[] = [], public floor = -180) {
    this.empty = !isles.length; const pad = (size / (this.N - 1)) * 3; this.zones = [...isles.map(s => ({ x: s.x, z: s.z, r: s.r * 1.9 * Math.max(1, s.ex ?? 1) + pad })), ...flats.map(f => ({ x: f.x, z: f.z, r: f.r * 1.5 + pad }))]; this.data = new Float32Array(this.N * this.N).fill(floor); if (this.empty) return; const N = this.N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.data[j * N + i] = this.exact((i / (N - 1) - 0.5) * size, (j / (N - 1) - 0.5) * size);
  }
  /** Altitude exacte (m, négative sous l'eau). */
  exact(x: number, z: number) {
    let h = this.floor;
    for (const s of this.isles) {
      const dx = x - s.x, dz = z - s.z, R = s.r * 1.9 * Math.max(1, s.ex ?? 1); if (dx * dx + dz * dz > R * R) continue; const c = Math.cos(s.rot ?? 0), q = Math.sin(s.rot ?? 0), a = (dx * c + dz * q) / (s.ex ?? 1), b = -dx * q + dz * c, k = s.r;
      const w = (fbm(a / k * 1.7 + s.seed, b / k * 1.7, 4, s.seed) - 0.5) * 0.85 + (fbm(a / k * 6 + s.seed, b / k * 6, 3, s.seed + 5) - 0.5) * 0.16; const d = Math.hypot(a, b) / k + w; const t = 1 - d;
      let y: number; if (t > 0) { const m = ridged(a / k * 2.3 + s.seed * 3, b / k * 2.3, 5, s.seed + 9), flat = s.kind === 'plat' ? 0.22 : 1; y = 1.6 * smooth(0, 0.035, t) + smooth(0.02, 0.75, t) * s.h * flat * (0.28 + 1.15 * m) + (fbm(a / 90, b / 90, 3, 3) - 0.5) * 14 * smooth(0.05, 0.3, t) * flat; } else y = Math.max(this.floor, t * k * 0.16 + t * t * k * -0.35);
      h = Math.max(h, y);
    }
    for (const f of this.flats) { const d = Math.hypot(x - f.x, z - f.z); if (d < f.r * 1.5) { const k = smooth(f.r * 1.5, f.r, d); h = h * (1 - k) + f.h * k; } }
    return h;
  }
  at(x: number, z: number) { if (this.empty) return this.floor; const N = this.N, u = (x / this.size + 0.5) * (N - 1), v = (z / this.size + 0.5) * (N - 1); if (u < 0 || v < 0 || u >= N - 1 || v >= N - 1) return this.floor; const i = u | 0, j = v | 0, a = u - i, b = v - j, d = this.data, o = j * N + i; return (d[o] * (1 - a) + d[o + 1] * a) * (1 - b) + (d[o + N] * (1 - a) + d[o + N + 1] * a) * b; }
  depth = (x: number, z: number) => -this.at(x, z);
  /** Visée dégagée entre deux points (relief). */
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number) { if (this.empty) return true; const d = Math.hypot(bx - ax, bz - az), n = clamp(Math.ceil(d / 220), 4, 90);
    // Seuls les points au-dessus d'une île peuvent masquer : hors de leurs cercles, le fond est plat et loin sous la visée.
    let lo = 1, hi = n - 1; if (Math.min(ay, by) > this.floor) { const dx = bx - ax, dz = bz - az, A = dx * dx + dz * dz || 1; lo = n; hi = 0; for (const c of this.zones) { const fx = ax - c.x, fz = az - c.z, B = fx * dx + fz * dz, D = B * B - A * (fx * fx + fz * fz - c.r * c.r); if (D <= 0) continue; const q = Math.sqrt(D); lo = Math.min(lo, Math.floor(((-B - q) / A) * n)); hi = Math.max(hi, Math.ceil(((q - B) / A) * n)); } lo = Math.max(1, lo); hi = Math.min(n - 1, hi); }
    for (let i = lo; i <= hi; i++) { const t = i / n; if (this.at(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t + 1) return false; } return true; }
}
void noise2; void sat;
