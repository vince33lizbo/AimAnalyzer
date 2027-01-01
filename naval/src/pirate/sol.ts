// Mode pirate, à pied sur une île habitée : où l'on peut poser le pied. Aucun affichage.
// Murs et planchers sont lus dans la maquette du village : tout bâtiment qui s'y ajoute est solide sans rien déclarer.
import type { BufferGeometry } from 'three';

/** Pas de la grille, étendue (s vers l'est, f vers le large) ; marche montée au plus, descendue au plus ; hauteur du corps, au-dessus de laquelle on passe dessous ; rayon du marcheur ; pente. */
export const SOL = { cell: 0.25, s0: -95, s1: 95, f0: -95, f1: 215, up: 0.76, down: 1.5, body: 1.75, r: 0.32, slope: 1.35, /** on ne va pas dans l'eau plus loin */ shore: 0.12 };
type P2 = [number, number]; type P3 = [number, number, number];
const NS = Math.round((SOL.s1 - SOL.s0) / SOL.cell), NF = Math.round((SOL.f1 - SOL.f0) / SOL.cell);
const at = (s: number, f: number) => { const i = Math.floor((s - SOL.s0) / SOL.cell), j = Math.floor((f - SOL.f0) / SOL.cell); return i < 0 || j < 0 || i >= NS || j >= NF ? -1 : j * NS + i; };
/** Garde la partie d'un polygone au-dessus (k = 1) ou au-dessous (k = -1) d'une hauteur. */
function cut(L: P3[], y: number, k: number): P3[] { const o: P3[] = []; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], da = (a[1] - y) * k, db = (b[1] - y) * k; if (da >= 0) o.push(a); if (da * db < 0) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]); } } return o; }
/** Distance d'un point à un polygone convexe vu de dessus ; 0 dedans. */
function away(L: P3[], s: number, f: number) { let d = 1e9, pos = false, neg = false; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], ex = b[0] - a[0], ez = b[2] - a[2], px = s - a[0], pz = f - a[2], c = ex * pz - ez * px; if (c > 1e-9) pos = true; else if (c < -1e-9) neg = true; const l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, (px * ex + pz * ez) / l)) : 0; d = Math.min(d, Math.hypot(px - ex * t, pz - ez * t)); } return pos !== neg ? 0 : d; }

export class Ground {
  private wall = new Uint8Array(NS * NF); private floor = new Float32Array(NS * NF).fill(-1e3);
  /** `base` : le sol nu, quais compris (m). */
  constructor(geo: BufferGeometry, private base: (s: number, f: number) => number) {
    const p = geo.getAttribute('position'), I = geo.index, n = I ? I.count : p.count, v = (k: number): P3 => { const i = I ? I.getX(k) : k; return [p.getX(i), p.getY(i), p.getZ(i)]; };
    for (let k = 0; k + 2 < n; k += 3) {
      const T = [v(k), v(k + 1), v(k + 2)], lo = Math.min(T[0][1], T[1][1], T[2][1]), hi = Math.max(T[0][1], T[1][1], T[2][1]), b = base((T[0][0] + T[1][0] + T[2][0]) / 3, (T[0][2] + T[1][2] + T[2][2]) / 3); if (hi < b - 0.6 || lo > b + SOL.body) continue;
      const [a, c, d] = T, ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (hi <= b + SOL.up && Math.abs(ny) > 0.75 * Math.hypot(nx, ny, nz)) this.paint(T, 0.13, i => { if (hi > this.floor[i]) this.floor[i] = hi; });
      if (hi > b + SOL.up + 0.02) { const q = cut(cut(T, b + SOL.up + 0.02, 1), b + SOL.body, -1); if (q.length > 1) this.paint(q, 0.16, i => { this.wall[i] = 1; }); }
    }
  }
  private paint(L: P3[], r: number, f: (i: number) => void) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [s, , z] of L) { a = Math.min(a, s); b = Math.max(b, s); c = Math.min(c, z); d = Math.max(d, z); } const h = SOL.cell; for (let z = Math.floor((c - r) / h) * h + h / 2; z < d + r; z += h) for (let s = Math.floor((a - r) / h) * h + h / 2; s < b + r; s += h) { const i = at(s, z); if (i >= 0 && away(L, s, z) <= r) f(i); } }
  /** Hauteur où l'on marche. */
  y(s: number, f: number) { const b = this.base(s, f), i = at(s, f), q = i < 0 ? -1e3 : this.floor[i]; return q > b && q < b + SOL.up + 0.3 ? q : b; }
  /** Un mur à cet endroit ? */
  solid(s: number, f: number) { const i = at(s, f); return i < 0 || this.wall[i] > 0; }
  private hit(s: number, f: number) { for (let k = 0; k < 8; k++) if (this.solid(s + Math.cos(k * 0.785) * SOL.r, f + Math.sin(k * 0.785) * SOL.r)) return true; return this.solid(s, f); }
  /** Peut-on passer d'un point au suivant, tout proche ? */
  private pass(s: number, f: number, s1: number, f1: number) { const y = this.y(s, f), q = this.y(s1, f1), l = Math.hypot(s1 - s, f1 - f); if (q < SOL.shore || q - y > SOL.up + 0.05 || y - q > SOL.down) return false; /* raide : seulement sur le terrain nu, une marche reste une marche */ const b0 = this.base(s, f), b1 = this.base(s1, f1); if (b1 - b0 > l * SOL.slope && q === b1 && b1 - b0 < 0.9 && l > 0.01 && b1 > 5) return false; return !this.hit(s1, f1) || this.hit(s, f); }
  /** Avance en glissant le long des murs. */
  move(p: P2, ds: number, df: number): P2 { let [s, f] = p; const n = Math.max(1, Math.ceil(Math.hypot(ds, df) / 0.12)), a = ds / n, b = df / n; for (let i = 0; i < n; i++) { if (this.pass(s, f, s + a, f + b)) { s += a; f += b; } else if (Math.abs(a) > 1e-6 && this.pass(s, f, s + a, f)) s += a; else if (Math.abs(b) > 1e-6 && this.pass(s, f, s, f + b)) f += b; else { /* mur de biais : on essaie en tournant un peu */ let ok = false; for (const t of [0.6, -0.6, 1.1, -1.1]) { const c = Math.cos(t), q = Math.sin(t), x = (a * c - b * q) * c, z = (a * q + b * c) * c; if (this.pass(s, f, s + x, f + z)) { s += x; f += z; ok = true; break; } } if (!ok) break; } } return [s, f]; }
  /** Point libre le plus proche, pour ne jamais naître dans un mur. */
  free(s: number, f: number): P2 { for (let r = 0; r < 12; r += 0.4) for (let k = 0; k < 12; k++) { const x = s + Math.cos(k * 0.524) * r, z = f + Math.sin(k * 0.524) * r; if (!this.hit(x, z) && this.y(x, z) > SOL.shore) return [x, z]; } return [s, f]; }
}
