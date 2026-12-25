import * as THREE from 'three';
export type V3 = [number, number, number];
export interface M { c: V3; r: number; m: number; k: number }
const mt = (c: V3, r = 0.6, m = 0.0, k = 0): M => ({ c, r, m, k });
/** k : 0 peinture vieillie, 1 pont antidérapant, 2 vitrage, 3 métal nu, 4 feu, 5 coque, 6 pont bois, 7 radôme, 8 uni, 9 sous-marin, 10 béton et maçonnerie, 11 cellule d'aéronef */
export const MAT = {
  paint: mt([0.33, 0.36, 0.385], 0.55, 0.12), paintD: mt([0.22, 0.245, 0.265], 0.6, 0.12), paintL: mt([0.42, 0.45, 0.47], 0.5, 0.1), hull: mt([0.33, 0.36, 0.385], 0.5, 0.15, 5), deck: mt([0.105, 0.115, 0.125], 0.88, 0.0, 1), fdeck: mt([0.062, 0.066, 0.072], 0.92, 0, 1),
  glass: mt([0.012, 0.018, 0.024], 0.06, 0.2, 2), metal: mt([0.42, 0.42, 0.42], 0.32, 0.95, 3), gun: mt([0.13, 0.14, 0.15], 0.38, 0.75, 3), black: mt([0.018, 0.018, 0.02], 0.75, 0, 8), wood: mt([0.33, 0.235, 0.14], 0.8, 0, 6), white: mt([0.72, 0.73, 0.72], 0.4, 0, 7), radome: mt([0.6, 0.62, 0.62], 0.42, 0, 7),
  mark: mt([0.68, 0.68, 0.66], 0.75, 0, 8), yellow: mt([0.62, 0.42, 0.03], 0.7, 0, 8), red: mt([0.5, 0.03, 0.025], 0.55, 0, 8), orange: mt([0.75, 0.18, 0.02], 0.6, 0, 8), rubber: mt([0.03, 0.032, 0.035], 0.85, 0, 8), lampW: mt([1, 0.92, 0.75], 0.5, 0, 4), lampR: mt([1, 0.05, 0.03], 0.5, 0, 4), lampG: mt([0.05, 1, 0.25], 0.5, 0, 4), sub: mt([0.028, 0.031, 0.034], 0.62, 0.0, 9), air: mt([0.3, 0.325, 0.345], 0.5, 0.15, 11), airD: mt([0.17, 0.185, 0.2], 0.55, 0.15, 11), array: mt([0.27, 0.285, 0.27], 0.45, 0.1, 7), concrete: mt([0.36, 0.35, 0.33], 0.9, 0, 10), brass: mt([0.6, 0.42, 0.15], 0.35, 0.9, 3),
};
export const tint = (m: M, f: number): M => ({ ...m, c: [m.c[0] * f, m.c[1] * f, m.c[2] * f] });
export const colr = (r: number, g: number, b: number, rough = 0.65, k = 0): M => mt([r, g, b], rough, 0, k);
class Buf { p: number[] = []; n: number[] = []; c: number[] = []; a: number[] = []; }
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const v3 = { sub, add, cross, dot, nrm };
/** Constructeur de maillages par niveaux de détail. Coordonnées locales : (x tribord, y haut, f avant) → z = -f. */
export class Geo {
  buf = [new Buf(), new Buf(), new Buf(), new Buf()]; /** 0 grandes formes, 1 équipements, 2 micro-détails, 3 marquages */ tier = 0;
  private stack: THREE.Matrix4[] = []; private mx: THREE.Matrix4 | null = null; private nm = new THREE.Matrix3(); private tv = new THREE.Vector3();
  push(x: number, y: number, f: number, ry = 0, rx = 0, rz = 0, s = 1) { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, -f), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)); if (this.mx) m.premultiply(this.mx); this.stack.push(this.mx as any); this.mx = m; this.nm.getNormalMatrix(m); return this; }
  pop() { this.mx = this.stack.pop() ?? null; if (this.mx) this.nm.getNormalMatrix(this.mx); return this; }
  vert(p: V3, n: V3, m: M) {
    const b = this.buf[this.tier], t = this.tv; if (this.mx) { t.set(...p).applyMatrix4(this.mx); b.p.push(t.x, t.y, t.z); t.set(...n).applyMatrix3(this.nm).normalize(); b.n.push(t.x, t.y, t.z); } else { b.p.push(...p); b.n.push(...n); }
    b.c.push(...m.c); b.a.push(m.r, m.m, m.k);
  }
  tri(a: V3, b: V3, c: V3, m: M, out?: V3) { let n = nrm(cross(sub(b, a), sub(c, a))); if (out && dot(n, sub(a, out)) < 0) { n = [-n[0], -n[1], -n[2]];[b, c] = [c, b]; } this.vert(a, n, m); this.vert(b, n, m); this.vert(c, n, m); }
  /** Quadrilatère a-b-c-d ; `out` = point intérieur pour orienter la normale. */
  quad(a: V3, b: V3, c: V3, d: V3, m: M, out?: V3) { let n = nrm(cross(sub(c, a), sub(d, b))); if (out && dot(n, sub(add(a, c), [out[0] * 2, out[1] * 2, out[2] * 2])) < 0) { n = [-n[0], -n[1], -n[2]];[b, d] = [d, b]; } for (const p of [a, b, c, a, c, d]) this.vert(p, n, m); }
  /** Boîte orientée : centre o, demi-axes. */
  obox(o: V3, u: V3, v: V3, w: V3, m: M) { const P = (a: number, b: number, c: number): V3 => add(add(add(o, u, a), v, b), w, c); for (const s of [-1, 1]) { this.quad(P(s, -1, -1), P(s, 1, -1), P(s, 1, 1), P(s, -1, 1), m, o); this.quad(P(-1, s, -1), P(1, s, -1), P(1, s, 1), P(-1, s, 1), m, o); this.quad(P(-1, -1, s), P(1, -1, s), P(1, 1, s), P(-1, 1, s), m, o); } }
  /** Boîte : centre (x,y,f), dimensions (largeur, hauteur, longueur). */
  box(x: number, y: number, f: number, w: number, h: number, l: number, m: M) { this.obox([x, y, -f], [w / 2, 0, 0], [0, h / 2, 0], [0, 0, l / 2], m); }
  /** Tronc de pyramide à base rectangulaire. */
  frus(x: number, f0: number, f1: number, w: number, y0: number, y1: number, s: number, sf: number, sa: number, m: M, top: M | null = m) {
    const h = w / 2, B: V3[] = [[x - h, y0, -f0], [x + h, y0, -f0], [x + h, y0, -f1], [x - h, y0, -f1]], T: V3[] = [[x - h + s, y1, -(f0 + sa)], [x + h - s, y1, -(f0 + sa)], [x + h - s, y1, -(f1 - sf)], [x - h + s, y1, -(f1 - sf)]], o: V3 = [x, (y0 + y1) / 2, -(f0 + f1) / 2];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(B[i], B[j], T[j], T[i], m, o); } if (top) this.quad(T[0], T[1], T[2], T[3], top, o); return { B, T };
  }
  /** Tube entre deux points (rayons r0→r1). */
  tube(a: V3, b: V3, r0: number, r1: number, n: number, m: M, caps = true) {
    const d = nrm(sub(b, a)), u = nrm(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u); let pr: V3 | null = null, pn: V3 | null = null; const at = (o: V3, q: V3, r: number) => add(o, q, r), sl = (r0 - r1) / (Math.hypot(...sub(b, a)) || 1);
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, q: V3 = add([u[0] * Math.cos(t), u[1] * Math.cos(t), u[2] * Math.cos(t)], v, Math.sin(t)), nn = nrm(add(q, d, sl)); if (pr && pn) { const A = at(a, pr, r0), B = at(a, q, r0), C = at(b, q, r1), D = at(b, pr, r1); this.vert(A, pn, m); this.vert(B, nn, m); this.vert(C, nn, m); this.vert(A, pn, m); this.vert(C, nn, m); this.vert(D, pn, m); if (caps) { if (r1 > 0.001) { this.vert(b, d, m); this.vert(D, d, m); this.vert(C, d, m); } if (r0 > 0.001) { const e: V3 = [-d[0], -d[1], -d[2]]; this.vert(a, e, m); this.vert(B, e, m); this.vert(A, e, m); } } } pr = q; pn = nn; }
  }
  cyl(x: number, y0: number, f: number, r0: number, r1: number, h: number, n: number, m: M) { this.tube([x, y0, -f], [x, y0 + h, -f], r0, r1, n, m); }
  sphere(x: number, y: number, f: number, r: number, m: M, n = 12, half = false, sy = 1) {
    const k = half ? n >> 2 : n >> 1; for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const P = (a: number, b: number): V3 => { const t = (a / n) * Math.PI * 2, p = Math.PI / 2 - (b / (n >> 1)) * Math.PI; return [Math.cos(p) * Math.cos(t), Math.sin(p), Math.cos(p) * Math.sin(t)]; }; const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], w = q.map(e => [x + e[0] * r, y + e[1] * r * sy, -f + e[2] * r] as V3); for (const e of [0, 1, 2, 0, 2, 3]) this.vert(w[e], q[e], m); }
  }
  /** Surface de révolution / loft : anneaux de points identiques en nombre, normales lissées. */
  loft(rings: V3[][], m: M | ((i: number, j: number) => M), closed = false, flip = false) {
    const R = rings.length, C = rings[0].length, N: V3[][] = rings.map((r, i) => r.map((_, j) => { const a = rings[Math.max(0, i - 1)][j], b = rings[Math.min(R - 1, i + 1)][j], c = closed ? r[(j - 1 + C) % C] : r[Math.max(0, j - 1)], d = closed ? r[(j + 1) % C] : r[Math.min(C - 1, j + 1)]; const n = nrm(cross(sub(b, a), sub(d, c))); return flip ? [-n[0], -n[1], -n[2]] : n; }));
    for (let i = 0; i + 1 < R; i++) for (let j = 0; j < (closed ? C : C - 1); j++) { const k = (j + 1) % C, q: [number, number][] = flip ? [[i, j], [i, k], [i + 1, k], [i, j], [i + 1, k], [i + 1, j]] : [[i, j], [i + 1, j], [i + 1, k], [i, j], [i + 1, k], [i, k]]; const mm = typeof m === 'function' ? m(i, j) : m; for (const [a, b] of q) this.vert(rings[a][b], N[a][b], mm); }
  }
  /** Polygone horizontal convexe/étoilé autour de son centre. */
  poly(pts: [number, number][], y: number, m: M, up = true) { const c: V3 = [0, y, 0]; pts.forEach(p => { c[0] += p[0] / pts.length; c[2] -= p[1] / pts.length; }); pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; this.tri(c, [p[0], y, -p[1]], [q[0], y, -q[1]], m, [c[0], y + (up ? -1 : 1), c[2]]); }); }
  ring(x: number, y: number, f: number, r0: number, r1: number, n: number, m: M) { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, P = (r: number, t: number): V3 => [x + Math.cos(t) * r, y, -f + Math.sin(t) * r]; this.quad(P(r0, a), P(r1, a), P(r1, b), P(r0, b), m, [x, y - 1, -f]); } }
  /** Bande peinte au sol entre deux points (x,f). */
  line(x0: number, f0: number, x1: number, f1: number, w: number, y: number, m: M) { const dx = x1 - x0, df = f1 - f0, l = Math.hypot(dx, df), px = (-df / l) * w / 2, pf = (dx / l) * w / 2; this.quad([x0 + px, y, -(f0 + pf)], [x1 + px, y, -(f1 + pf)], [x1 - px, y, -(f1 - pf)], [x0 - px, y, -(f0 - pf)], m, [x0, y - 1, -f0]); }
  /** Garde-corps le long d'une polyligne 3D. */
  rail(pts: V3[], m: M, h = 1.05, step = 1.6, wires = 3) { const t = this.tier; this.tier = 2; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(...sub(b, a)); if (l < 0.05) continue; const n = Math.max(1, Math.round(l / step)); for (let k = 0; k < n; k++) { const p = add(a, sub(b, a), k / n); this.tube(p, [p[0], p[1] + h, p[2]], 0.028, 0.022, 3, m, false); } for (let w = 1; w <= wires; w++) { const y = (h * w) / wires; this.tube([a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], 0.014, 0.014, 3, m, false); } } this.tier = t; }
  build(tier: number): THREE.BufferGeometry | null { const b = this.buf[tier]; if (!b.p.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.n.map(x => Math.round(x * 127))), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(b.c.map(x => Math.round(Math.sqrt(Math.min(1, x)) * 255))), 3, true)); g.setAttribute('aM', new THREE.BufferAttribute(new Uint8Array(b.a.map((x, i) => (i % 3 === 2 ? x * 16 : Math.round(x * 255)))), 3, true)); g.computeBoundingSphere(); return g; }
  /** Fusion de tous les niveaux en une seule géométrie (petits objets). */
  all() { const o = new Geo(); for (const b of this.buf) for (const k of ['p', 'n', 'c', 'a'] as const) { const d = o.buf[0][k]; for (let i = 0; i < b[k].length; i++) d.push(b[k][i]); } return o.build(0) ?? new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([], 3)); }
  get tris() { return this.buf.map(b => b.p.length / 9); }
}
