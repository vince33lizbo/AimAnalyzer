// Mode pirate, image de la forteresse : rocher, muraille par pans, donjon, canons et pavillon en une seule maquette, refaite quand un pan s'écroule.
import * as THREE from 'three';
import { Geo, type M, type V3, colr } from '../render/geo';
import { DETAIL } from '../render/shipmodel';
import { Rng, TAU } from '../sim/core';
import { FORT, type Fort } from './fort';
import { W, woodMaterial } from './wood';
const at = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, -Math.cos(a) * r];
const stone = (r: Rng, k = 1): M => { const v = k * r.range(0.8, 1.18); return colr(0.66 * v, 0.56 * v, 0.42 * v, 0.95); }, earth = (r: Rng): M => { const v = r.range(0.8, 1.15); return colr(0.25 * v, 0.2 * v, 0.14 * v, 1); };
export function fortArt(f: Fort) {
  const g = new Geo(), r = new Rng(7), N = FORT.n, D = TAU / N, lower = FORT.y - 1, C: V3 = [0, 0, 0];
  // rocher : anneaux irréguliers, d'autant plus verts qu'on monte
  const K = 28, rings = [[66, -9], [58, 0.4], [52, 3.4], [45, FORT.y], [30, FORT.y + 0.3]].map(([R, y], j) => Array.from({ length: K }, (_, i) => at((i / K) * TAU, R * (1 + (j < 4 ? 0.07 * Math.sin(i * 2.7 + j) + 0.04 * Math.sin(i * 5.1) : 0)), y + (j > 0 && j < 4 ? Math.sin(i * 3.9 + j * 2) * 0.8 : 0)))); for (let j = 0; j < 4; j++) for (let i = 0; i < K; i++) { const k = (i + 1) % K; g.quad(rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i], j > 1 ? colr(0.12, 0.15 + 0.03 * r.next(), 0.05, 1) : earth(r), [0, -30, 0]); }
  const wall = (a0: number, a1: number, r0: number, r1: number, y0: number, y1: number, rows: number, cols: number, k = 1) => { for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const A = a0 + ((a1 - a0) * i) / cols, B = a0 + ((a1 - a0) * (i + 1)) / cols, p = j / rows, q = (j + 1) / rows, R0 = r0 + (r1 - r0) * p, R1 = r0 + (r1 - r0) * q, Y0 = y0 + (y1 - y0) * p, Y1 = y0 + (y1 - y0) * q; g.quad(at(A, R0, Y0), at(B, R0, Y0), at(B, R1, Y1), at(A, R1, Y1), stone(r, k), [0, (Y0 + Y1) / 2, 0]); } };
  const inner = FORT.r - 7;
  f.bays.forEach((b, i) => {
    const a0 = i * D, a1 = a0 + D, m = b.a, ruin = b.open || f.fallen;
    if (ruin) { /* éboulis : un mur tronqué et des blocs jusqu'au rocher */ const h = FORT.low - 1.5; wall(a0, a1, FORT.r + 1.5, FORT.r + 0.6, lower, h, 2, 3, 0.75); g.quad(at(a0, FORT.r + 0.6, h), at(a1, FORT.r + 0.6, h), at(a1, inner, h + 1.4), at(a0, inner, h + 1.4), stone(r, 0.5), C); for (let k = 0; k < 9; k++) { const s = r.range(0.5, 1.7), R = r.range(inner - 2, FORT.r + 9), A = r.range(a0, a1), y = R > FORT.r + 2 ? FORT.y - (R - FORT.r) * 0.12 : h + r.range(0, 1.6), t = r.range(0, 3); g.obox(at(A, R, y), [Math.cos(t) * s, 0.2 * s, Math.sin(t) * s], [0.1 * s, 0.7 * s, 0], [-Math.sin(t) * s * 0.8, 0, Math.cos(t) * s * 0.8], stone(r, 0.85)); } return; }
    wall(a0, a1, FORT.r + 1.5, FORT.r, lower, FORT.top - 1.6, 6, 3); /* bandeau, puis chemin de ronde */ wall(a0, a1, FORT.r + 0.5, FORT.r + 0.5, FORT.top - 2.1, FORT.top - 1.6, 1, 1, 1.25); g.quad(at(a0, FORT.r, FORT.top - 1.6), at(a1, FORT.r, FORT.top - 1.6), at(a1, inner, FORT.top - 1.6), at(a0, inner, FORT.top - 1.6), stone(r, 0.8), C); wall(a0, a1, inner, inner, FORT.y, FORT.top - 1.6, 1, 1, 0.6);
    /* créneaux de part et d'autre de l'embrasure */ for (const [u, v] of [[0.02, 0.34], [0.66, 0.98]]) { const A = a0 + D * u, B = a0 + D * v, mid = (A + B) / 2, w = ((B - A) / 2) * FORT.r, o = at(mid, FORT.r - 0.9, FORT.top - 0.4); g.obox(o, [Math.cos(mid) * w, 0, Math.sin(mid) * w], [0, 1.25, 0], [Math.sin(mid) * 0.9, 0, -Math.cos(mid) * 0.9], stone(r, 1.08)); }
    const y = FORT.top - 0.7, tilt = b.gun ? 0 : -1.1; g.tube(at(m, FORT.r - 2.6, y + (tilt ? 0.8 : 0)), at(m, FORT.r + 1.6, y + tilt * 0.6), 0.42, 0.27, 8, W.iron); g.obox(at(m, FORT.r - 2, y - 0.6), [Math.cos(m) * 0.6, 0, Math.sin(m) * 0.6], [0, 0.32, 0], [Math.sin(m) * 1.3, 0, -Math.cos(m) * 1.3], W.oak);
  });
  // cour et donjon
  const T = f.fallen ? FORT.low + 4 : FORT.keep, R = FORT.r2; for (let i = 0; i < N; i++) { const h = f.fallen ? T + Math.sin(i * 2.3) * 2.6 + Math.sin(i * 5) : T - 1.5; wall(i * D, (i + 1) * D, R + 0.8, R, FORT.y, h, f.fallen ? 3 : 8, 1, f.fallen ? 0.6 : 0.95); if (f.fallen) continue; const a = (i + 0.5) * D; if (i % 2) g.obox(at(a, R - 0.6, T - 0.5), [Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7], [0, 1.1, 0], [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7], stone(r, 1.1)); if (i % 4 === 1) g.obox(at(a, R + 0.05, T - 8), [Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45], [0, 1.1, 0], [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], W.lamp); }
  const Y = f.fallen ? FORT.low : T - 1.5; for (let i = 0; i < N; i++) g.tri([0, Y, 0], at(i * D, f.fallen ? inner : R, Y), at((i + 1) * D, f.fallen ? inner : R, Y), stone(r, 0.6), [0, Y - 5, 0]);
  if (!f.fallen) { g.tube([0, T - 1.5, 0], [0, T + 15, 0], 0.28, 0.14, 7, W.spar); }
  return g.all();
}
/** Pavillon du camp, en trois bandes claires ou sombres. */
function flagArt(side: number) { const g = new Geo(), n = 7, L = side ? [W.royal, W.white, W.royal] : [W.pitch, W.blood, W.pitch], p = (i: number, y: number): V3 => [0.2 + (i / n) * 8.5, y - (i / n) * 0.4, Math.sin(i * 1.1) * 0.5 * (i / n + 0.15)]; for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) g.quad(p(i, 4.8 - j * 1.6), p(i + 1, 4.8 - j * 1.6), p(i + 1, 3.2 - j * 1.6), p(i, 3.2 - j * 1.6), L[j]); return g.all(); }
export class FortView {
  private mesh: THREE.Mesh; private flag: THREE.Mesh; private rev = -1;
  constructor(private f: Fort, root: THREE.Object3D) { const mat = woodMaterial(); this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.flag = new THREE.Mesh(flagArt(f.side), mat); this.flag.position.set(f.x, FORT.keep + 9.5, f.z); this.mesh.position.set(f.x, 0, f.z); this.mesh.castShadow = this.mesh.receiveShadow = this.flag.castShadow = true; this.flag.layers.set(DETAIL); root.add(this.mesh, this.flag); this.update(0, 0); }
  update(t: number, windTo: number) { const f = this.f; if (this.rev !== f.rev) { this.rev = f.rev; this.mesh.geometry.dispose(); this.mesh.geometry = fortArt(f); this.mesh.geometry.computeBoundingSphere(); this.flag.visible = !f.fallen; } this.flag.rotation.set(0, Math.PI / 2 - windTo + Math.sin(t * 1.7) * 0.12, Math.sin(t * 2.3) * 0.04); }
  dispose() { for (const m of [this.mesh, this.flag]) { m.removeFromParent(); m.geometry.dispose(); } (this.mesh.material as THREE.Material).dispose(); }
}
