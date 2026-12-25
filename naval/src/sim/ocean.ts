// Océan spectral (JONSWAP + houle directionnelle). La même réalisation aléatoire alimente
// la FFT GPU (rendu) et la FFT CPU (physique) : ce que l'on voit est ce que les coques subissent.
import { G, Rng, TAU, clamp, sat } from './core';

export interface CascadeDef { L: number; N: number; kMin: number; kMax: number }
export const CASCADES: CascadeDef[] = [
  { L: 1024, N: 128, kMin: 0.0001, kMax: 0.3 },
  { L: 167, N: 256, kMin: 0.3, kMax: 3.2 },
  { L: 19, N: 256, kMin: 3.2, kMax: 42 },
];
export const CHOP = 1.05;

export interface SeaState { wind: number; windDir: number; swell: number; swellDir: number; swellLen: number }

/** Spectre directionnel S(kx,kz) en m^4. windDir = direction VERS laquelle souffle le vent (cap). */
export function spectrum(kx: number, kz: number, s: SeaState) {
  const k = Math.hypot(kx, kz); if (k < 1e-5) return 0;
  const w = Math.sqrt(G * k), dwdk = 0.5 * Math.sqrt(G / k);
  const U = Math.max(s.wind, 0.6), F = 160e3;
  const alpha = 0.076 * Math.pow((U * U) / (F * G), 0.22), wp = 22 * Math.cbrt((G * G) / (U * F));
  const sig = w <= wp ? 0.07 : 0.09, r = Math.exp(-((w - wp) ** 2) / (2 * sig * sig * wp * wp));
  let S = (alpha * G * G) / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, r);
  const dirx = Math.sin(s.windDir), dirz = -Math.cos(s.windDir), c = (kx * dirx + kz * dirz) / k;
  // Étalement cos^2s simplifié, plus large pour les hautes fréquences
  const p = clamp(6 * Math.pow(wp / w, 1.2), 0.6, 7), half = Math.sqrt(sat((1 + c) / 2));
  const D = Math.pow(half, 2 * p) * 0.2821 * Math.sqrt(p + 0.27);
  let e = S * D;
  if (s.swell > 0.01) { // houle : gaussienne étroite autour de la longueur d'onde choisie
    const ks = TAU / s.swellLen, ws = Math.sqrt(G * ks), bw = 0.09 * ws, m0 = (s.swell / 4) ** 2;
    const cs = (kx * Math.sin(s.swellDir) - kz * Math.cos(s.swellDir)) / k;
    if (cs > 0) e += (m0 / (bw * 2.5066)) * Math.exp(-((w - ws) ** 2) / (2 * bw * bw)) * Math.pow(cs, 24) * 1.97;
  }
  return (e * dwdk) / k;
}

/** Bruit gaussien figé par cascade : permet de faire évoluer la mer sans rupture. */
const gaussCache = new Map<number, Float32Array>();
function gaussField(N: number, id: number) {
  const key = N * 10 + id; let g = gaussCache.get(key);
  if (!g) { const r = new Rng(9176 + id * 77); g = new Float32Array(N * N * 2); for (let i = 0; i < g.length; i++) g[i] = r.gauss(); gaussCache.set(key, g); }
  return g;
}
/** h0(k) et conj(h0(-k)) en ordre FFT standard : RGBA = (re, im, re-, im-). */
export function buildH0(c: number, s: SeaState, out?: Float32Array) {
  const { L, N, kMin, kMax } = CASCADES[c], dk = TAU / L, g = gaussField(N, c), h = new Float32Array(N * N * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk, k = Math.hypot(kx, kz);
    if (k < kMin || k >= kMax || i === N / 2 || j === N / 2) continue;
    const a = Math.sqrt((spectrum(kx, kz, s) * dk * dk) / 4), o = (j * N + i) * 2;
    h[o] = g[o] * a; h[o + 1] = g[o + 1] * a;
  }
  const r = out ?? new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, m = ((N - j) % N) * N + ((N - i) % N);
    r[o * 4] = h[o * 2]; r[o * 4 + 1] = h[o * 2 + 1]; r[o * 4 + 2] = h[m * 2]; r[o * 4 + 3] = -h[m * 2 + 1];
  }
  return r;
}

/** FFT inverse 1D radix-2 en place sur lignes/colonnes. */
class FFT {
  rev: Uint16Array; cos: Float64Array; sin: Float64Array; tr: Float64Array; ti: Float64Array;
  constructor(public N: number) {
    const b = Math.log2(N); this.rev = new Uint16Array(N); this.tr = new Float64Array(N); this.ti = new Float64Array(N);
    for (let i = 0; i < N; i++) { let r = 0; for (let j = 0; j < b; j++) if (i & (1 << j)) r |= 1 << (b - 1 - j); this.rev[i] = r; }
    this.cos = new Float64Array(N / 2); this.sin = new Float64Array(N / 2);
    for (let i = 0; i < N / 2; i++) { this.cos[i] = Math.cos((TAU * i) / N); this.sin[i] = Math.sin((TAU * i) / N); }
  }
  run(re: Float32Array, im: Float32Array, off: number, stride: number) {
    const { N, rev, cos, sin, tr, ti } = this;
    for (let i = 0; i < N; i++) { const o = off + rev[i] * stride; tr[i] = re[o]; ti[i] = im[o]; }
    for (let len = 2; len <= N; len <<= 1) { const h = len >> 1, st = N / len;
      for (let i = 0; i < N; i += len) for (let j = 0, w = 0; j < h; j++, w += st) {
        const a = i + j, b = a + h, xr = tr[b] * cos[w] - ti[b] * sin[w], xi = tr[b] * sin[w] + ti[b] * cos[w];
        tr[b] = tr[a] - xr; ti[b] = ti[a] - xi; tr[a] += xr; ti[a] += xi;
      } }
    for (let i = 0; i < N; i++) { const o = off + i * stride; re[o] = tr[i]; im[o] = ti[i]; }
  }
  run2(re: Float32Array, im: Float32Array) { const N = this.N; for (let i = 0; i < N; i++) this.run(re, im, i * N, 1); for (let i = 0; i < N; i++) this.run(re, im, i, N); }
}

/** Champ de vagues CPU (cascade longue, λ > 21 m) pour la flottabilité. */
export class OceanSim {
  N = CASCADES[0].N; L = CASCADES[0].L; sea: SeaState; h0: Float32Array; private fft = new FFT(this.N);
  private ar: Float32Array; private ai: Float32Array; private br: Float32Array; private bi: Float32Array;
  private om: Float32Array; time = 0; version = 0; hs = 0;
  /** Profondeur du fond (m, positive sous l'eau) : atténue les vagues près des côtes. */
  depthAt: ((x: number, z: number) => number) | null = null;
  constructor(sea: SeaState) {
    const n = this.N * this.N; this.sea = { ...sea }; this.ar = new Float32Array(n); this.ai = new Float32Array(n); this.br = new Float32Array(n); this.bi = new Float32Array(n);
    this.om = new Float32Array(n); const dk = TAU / this.L, N = this.N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.om[j * N + i] = Math.sqrt(G * Math.hypot((i < N / 2 ? i : i - N) * dk, (j < N / 2 ? j : j - N) * dk));
    this.h0 = buildH0(0, this.sea); this.stats(); this.update(0);
  }
  private stats() { let e = 0; for (let i = 0; i < this.h0.length; i += 4) e += 2 * (this.h0[i] ** 2 + this.h0[i + 1] ** 2); this.hs = 4 * Math.sqrt(e); }
  setSea(s: SeaState) { this.sea = { ...s }; buildH0(0, s, this.h0); this.stats(); this.version++; }
  update(t: number) {
    this.time = t; const { N, h0, ar, ai, br, bi, om } = this, dk = TAU / this.L;
    for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o++) {
      const a = h0[o * 4], b = h0[o * 4 + 1], c = h0[o * 4 + 2], d = h0[o * 4 + 3];
      if (a === 0 && b === 0 && c === 0 && d === 0) { ar[o] = ai[o] = br[o] = bi[o] = 0; continue; }
      const cs = Math.cos(om[o] * t), sn = Math.sin(om[o] * t);
      const hr = a * cs - b * sn + c * cs + d * sn, hi = a * sn + b * cs - c * sn + d * cs;
      const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk, ik = 1 / Math.max(Math.hypot(kx, kz), 1e-6);
      // Dx^ = i kx/k h ; paquet A = Dx + i H ; paquet B = Dz
      const dxr = -hi * kx * ik, dxi = hr * kx * ik, dzr = -hi * kz * ik, dzi = hr * kz * ik;
      ar[o] = dxr - hi; ai[o] = dxi + hr; br[o] = dzr; bi[o] = dzi;
    }
    this.fft.run2(ar, ai); this.fft.run2(br, bi);
  }
  private smp(a: Float32Array, x: number, z: number) {
    const N = this.N, u = (x / this.L) * N, v = (z / this.L) * N, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, m = N - 1;
    const i0 = i & m, i1 = (i + 1) & m, j0 = (j & m) * N, j1 = ((j + 1) & m) * N;
    return (a[j0 + i0] * (1 - fu) + a[j0 + i1] * fu) * (1 - fv) + (a[j1 + i0] * (1 - fu) + a[j1 + i1] * fu) * fv;
  }
  shoal(x: number, z: number) { if (!this.depthAt) return 1; const d = this.depthAt(x, z); return d <= 0 ? 0 : sat(d / 28) ** 0.7; }
  /** Hauteur de la surface en (x,z) en inversant le déplacement horizontal. */
  height(x: number, z: number, it = 2) {
    const a = this.shoal(x, z); if (a <= 0) return 0; let px = x, pz = z;
    for (let n = 0; n < it; n++) { const dx = this.smp(this.ar, px, pz), dz = this.smp(this.br, px, pz); px = x - dx * CHOP * a; pz = z - dz * CHOP * a; }
    return this.smp(this.ai, px, pz) * a;
  }
}

/** Écart type de la pente d'une cascade : cale le seuil de déferlement sur l'état réel de la mer. */
export function slopeSigma(c: number, h0: Float32Array) { const { L, N } = CASCADES[c], dk = TAU / L; let m = 0; for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) { const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk; m += 2 * (h0[o] ** 2 + h0[o + 1] ** 2) * (kx * kx + kz * kz); } return Math.sqrt(m); }
