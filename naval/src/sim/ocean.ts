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
  /** Transformée 2D ; `rows` signale les lignes non nulles du spectre (les autres restent nulles). */
  run2(re: Float32Array, im: Float32Array, rows?: Uint8Array) { const N = this.N; for (let i = 0; i < N; i++) if (!rows || rows[i]) this.run(re, im, i * N, 1); for (let i = 0; i < N; i++) this.run(re, im, i, N); }
}

interface Field { ar: Float32Array; ai: Float32Array; br: Float32Array; bi: Float32Array; t: number; stage: number }
/** Champ de vagues CPU (cascade longue, λ > 21 m) pour la flottabilité. */
export class OceanSim {
  N = CASCADES[0].N; L = CASCADES[0].L; sea: SeaState; h0: Float32Array; private fft = new FFT(this.N); time = 0; version = 0; hs = 0;
  /** Trois états exacts : avant (A), après (B), en préparation (C). Entre A et B on interpole ; le plus court (λ = 21 m, 3,7 s) varie de moins de 0,7 % de son amplitude entre deux états. */
  private A: Field; private B: Field; private C: Field; private mix = 1; private H = 2 / 15; private bins = new Int32Array(0); private bx = new Float32Array(0); private bz = new Float32Array(0); private bw = new Float32Array(0); private rows = new Uint8Array(this.N);
  /** Profondeur du fond (m, positive sous l'eau) : atténue les vagues près des côtes. */
  depthAt: ((x: number, z: number) => number) | null = null;
  constructor(sea: SeaState) { const n = this.N * this.N, F = (): Field => ({ ar: new Float32Array(n), ai: new Float32Array(n), br: new Float32Array(n), bi: new Float32Array(n), t: 0, stage: 0 }); this.sea = { ...sea }; this.A = F(); this.B = F(); this.C = F(); this.h0 = buildH0(0, this.sea); this.stats(); this.update(0); }
  /** Hauteurs du dernier état calculé. */
  get ai() { return this.B.ai; }
  private stats() { const { N, h0 } = this, dk = TAU / this.L; let e = 0, n = 0; this.rows.fill(0); for (let i = 0; i < h0.length; i += 4) { e += 2 * (h0[i] ** 2 + h0[i + 1] ** 2); if (h0[i] || h0[i + 1] || h0[i + 2] || h0[i + 3]) n++; } this.hs = 4 * Math.sqrt(e); this.bins = new Int32Array(n); this.bx = new Float32Array(n); this.bz = new Float32Array(n); this.bw = new Float32Array(n);
    for (let o = 0, q = 0; o < N * N; o++) { const c = o * 4; if (!(h0[c] || h0[c + 1] || h0[c + 2] || h0[c + 3])) continue; const i = o % N, j = (o / N) | 0, kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk, k = Math.max(Math.hypot(kx, kz), 1e-6); this.bins[q] = o; this.bx[q] = kx / k; this.bz[q] = kz / k; this.bw[q] = Math.sqrt(G * k); this.rows[j] = 1; q++; } }
  setSea(s: SeaState) { this.calm = this.wild = null; this.sea = { ...s }; buildH0(0, s, this.h0); this.stats(); this.version++; this.C.stage = 0; }
  private calm: Float32Array | null = null; private wild: Float32Array | null = null;
  /** Prépare une seconde mer (tempête) : `blend` passe ensuite de l'une à l'autre sans rien reconstruire. */
  prepare(to: SeaState) { const { h0 } = this; this.calm ??= h0.slice(); /* image refaite en pleine tempête : le calme de départ reste le bon */ this.wild = buildH0(0, to); for (let i = 0; i < h0.length; i++) h0[i] = (this.calm[i] + this.wild[i]) / 2; this.stats(); this.blend(0); this.update(this.time); }
  blend(k: number) { const { h0, calm, wild } = this; if (!calm || !wild) return; let e = 0; for (let i = 0; i < h0.length; i++) { const v = calm[i] + (wild[i] - calm[i]) * k; h0[i] = v; if ((i & 3) < 2) e += v * v; } this.hs = 4 * Math.sqrt(2 * e); }
  private spectrum(F: Field) { const { ar, ai, br, bi, t } = F, { h0, bins, bx, bz, bw } = this; ar.fill(0); ai.fill(0); br.fill(0); bi.fill(0);
    for (let q = 0; q < bins.length; q++) { const o = bins[q], a = h0[o * 4], b = h0[o * 4 + 1], c = h0[o * 4 + 2], d = h0[o * 4 + 3], cs = Math.cos(bw[q] * t), sn = Math.sin(bw[q] * t), hr = (a + c) * cs + (d - b) * sn, hi = (a - c) * sn + (b + d) * cs, x = bx[q], z = bz[q];
      // Dx^ = i kx/k h ; paquet A = Dx + i H ; paquet B = Dz
      ar[o] = -hi * x - hi; ai[o] = hr * x + hr; br[o] = -hi * z; bi[o] = hr * z; } }
  /** Fait avancer un état d'une étape : spectre, puis deux transformées. */
  private work(F: Field) { if (F.stage === 0) this.spectrum(F); else if (F.stage === 1) this.fft.run2(F.ar, F.ai, this.rows); else if (F.stage === 2) this.fft.run2(F.br, F.bi, this.rows); F.stage++; }
  private full(F: Field, t: number) { F.t = t; F.stage = 0; while (F.stage < 3) this.work(F); }
  /** État exact à l'instant t. */
  update(t: number) { this.time = t; this.full(this.B, t); this.A.t = t - this.H; this.C.t = t + this.H; this.C.stage = 0; this.mix = 1; }
  /** Avance continue : le calcul d'un état est étalé sur plusieurs pas. */
  advance(t: number) { this.time = t; const { H } = this; if (t < this.A.t || t > this.B.t + H * 1.5 || this.mix === 1) { this.full(this.A, t); this.full(this.B, t + H); this.C.t = t + 2 * H; this.C.stage = 0; }
    while (t >= this.B.t) { while (this.C.stage < 3) this.work(this.C); const A = this.A; this.A = this.B; this.B = this.C; this.C = A; A.t = this.B.t + H; A.stage = 0; }
    const f = (t - this.A.t) / H; if (this.C.stage < 3 && f * 3.2 >= this.C.stage) this.work(this.C); this.mix = Math.min(0.9999, f); }
  private w: [number, number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0, 0];
  private at(x: number, z: number) { const N = this.N, u = (x / this.L) * N, v = (z / this.L) * N, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, m = N - 1, w = this.w, i0 = i & m, i1 = (i + 1) & m, j0 = (j & m) * N, j1 = ((j + 1) & m) * N; w[0] = j0 + i0; w[1] = j0 + i1; w[2] = j1 + i0; w[3] = j1 + i1; w[4] = (1 - fu) * (1 - fv); w[5] = fu * (1 - fv); w[6] = (1 - fu) * fv; w[7] = fu * fv; }
  private get(b: Float32Array, a: Float32Array) { const w = this.w, m = this.mix, B = b[w[0]] * w[4] + b[w[1]] * w[5] + b[w[2]] * w[6] + b[w[3]] * w[7]; return m === 1 ? B : B * m + (a[w[0]] * w[4] + a[w[1]] * w[5] + a[w[2]] * w[6] + a[w[3]] * w[7]) * (1 - m); }
  shoal(x: number, z: number) { if (!this.depthAt) return 1; const d = this.depthAt(x, z); return d <= 0 ? 0 : sat(d / 28) ** 0.7; }
  /** Raz de marée : anneau de rayon r, de demi-largeur w et de hauteur a (même forme dans oceanmesh.ts). */
  pulse: { x: number; z: number; r: number; w: number; a: number } | null = null;
  /** Hauteur de la surface en (x,z) en inversant le déplacement horizontal. */
  height(x: number, z: number, it = 2) {
    const a = this.shoal(x, z), { A, B } = this; if (a <= 0) return 0; let px = x, pz = z; const P = this.pulse, q = P ? (Math.hypot(x - P.x, z - P.z) - P.r) / P.w : 9, add = q * q < 9 ? P!.a * Math.exp(-q * q) * a : 0;
    for (let n = 0; n < it; n++) { this.at(px, pz); px = x - this.get(B.ar, A.ar) * CHOP * a; pz = z - this.get(B.br, A.br) * CHOP * a; }
    this.at(px, pz); return this.get(B.ai, A.ai) * a + add;
  }
}

/** Écart type de la pente d'une cascade : cale le seuil de déferlement sur l'état réel de la mer. */
export function slopeSigma(c: number, h0: Float32Array) { const { L, N } = CASCADES[c], dk = TAU / L; let m = 0; for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) { const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk; m += 2 * (h0[o] ** 2 + h0[o + 1] ** 2) * (kx * kx + kz * kz); } return Math.sqrt(m); }
