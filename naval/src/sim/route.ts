// Navigation côtière : route la plus courte par eau libre, pour contourner une île au lieu d'y buter.
import { clamp } from './core';
import type { Terrain } from './terrain';

const CELL = 500, NEED = 20, KEEP = 48;
/** Voisins d'une case : décalages et coût du pas. */
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export class Router {
  private n: number; private half: number;
  /** Coût de traversée d'une case : 0 = terre ou haut-fond, plus cher près des côtes. */
  private cost: Float32Array;
  /** Distance au but, case par case, gardée pour les derniers buts demandés. */
  private fields = new Map<number, Float64Array>();

  constructor(private T: Terrain) {
    this.half = T.size / 2; this.n = Math.ceil(T.size / CELL);
    const n = this.n, water = new Uint8Array(n * n); this.cost = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = this.at(i), z = this.at(j), q = CELL * 0.35;
      water[j * n + i] = [[0, 0], [q, q], [-q, q], [q, -q], [-q, -q]].every(([a, b]) => T.depth(x + a, z + b) > NEED) ? 1 : 0;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!water[j * n + i]) continue;
      const shore = STEPS.some(([a, b]) => { const I = i + a, J = j + b; return I >= 0 && J >= 0 && I < n && J < n && !water[J * n + I]; });
      this.cost[j * n + i] = shore ? 2.2 : 1;
    }
  }
  private at(i: number) { return (i + 0.5) * CELL - this.half; }
  private cell(v: number) { return clamp(Math.floor((v + this.half) / CELL), 0, this.n - 1); }

  /** Vrai si la ligne droite reste en eau assez profonde. */
  clear(ax: number, az: number, bx: number, bz: number) {
    const k = Math.ceil(Math.hypot(bx - ax, bz - az) / 220);
    for (let i = 1; i < k; i++) if (this.T.depth(ax + ((bx - ax) * i) / k, az + ((bz - az) * i) / k) < NEED) return false;
    return true;
  }

  /** Case navigable la plus proche. */
  private wet(i: number, j: number) {
    const n = this.n; let best = -1, bd = 1e9;
    for (let r = 0; r < n && best < 0; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
      const I = i + a, J = j + b, d = a * a + b * b;
      if (I >= 0 && J >= 0 && I < n && J < n && this.cost[J * n + I] > 0 && d < bd) { bd = d; best = J * n + I; }
    }
    return best;
  }

  private field(goal: number) {
    const old = this.fields.get(goal); if (old) return old;
    const n = this.n, D = new Float64Array(n * n).fill(Infinity), heap: [number, number][] = [[0, goal]]; D[goal] = 0;
    const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], end = heap.pop()!; if (heap.length) { heap[0] = end; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [d, c] = pop(); if (d > D[c]) continue; const i = c % n, j = (c - i) / n;
      for (const [a, b, w] of STEPS) {
        const I = i + a, J = j + b; if (I < 0 || J < 0 || I >= n || J >= n) continue;
        const o = J * n + I, k = this.cost[o]; if (!k) continue;
        const e = d + w * k; if (e < D[o]) { D[o] = e; push([e, o]); }
      }
    }
    if (this.fields.size >= KEEP) this.fields.delete(this.fields.keys().next().value!);
    this.fields.set(goal, D); return D;
  }

  /** Prochain point à viser pour aller de A vers B, ou null si la voie directe est libre (ou s'il n'y a pas de passage). */
  next(ax: number, az: number, bx: number, bz: number): { x: number; z: number } | null {
    if (this.T.empty || this.clear(ax, az, bx, bz)) return null;
    const n = this.n, goal = this.wet(this.cell(bx) & ~1, this.cell(bz) & ~1); let c = this.wet(this.cell(ax), this.cell(az)); if (goal < 0 || c < 0) return null;
    const D = this.field(goal); if (!isFinite(D[c])) return null;
    let out: { x: number; z: number } | null = null;
    for (let k = 0; k < 14 && c !== goal; k++) {
      const i = c % n, j = (c - i) / n; let m = c;
      for (const [a, b] of STEPS) { const I = i + a, J = j + b; if (I >= 0 && J >= 0 && I < n && J < n && D[J * n + I] < D[m]) m = J * n + I; }
      if (m === c) break; c = m; const p = { x: this.at(c % n), z: this.at(Math.floor(c / n)) };
      if (out && !this.clear(ax, az, p.x, p.z)) break; out = p; // le plus loin possible en vue directe
    }
    return out;
  }
}
