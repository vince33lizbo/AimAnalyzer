// Mode pirate, îles des deux camps : maisons, port, salle des coffres, trophées et tombes, en un seul maillage de bois et de pierre.
import * as THREE from 'three';
import { Geo, type M, type V3, colr } from '../render/geo';
import { Rng, TAU } from '../sim/core';
import { type Haven, PIER, YARD } from './havre';
import { figurehead, lantern } from './looks';
import { banner } from './model';
import { W, woodMaterial } from './wood';
/** Matières par camp : pirates en bois sombre et chaume, roi en pierre blanche et ardoise bleue. */
interface Style { wall: M; base: M; roof: M; beam: M; trim: M; stone: M }
const STYLE: [Style, Style] = [
  { wall: colr(0.27, 0.15, 0.075, 0.85, 1), base: colr(0.2, 0.18, 0.16, 0.95, 3), roof: colr(0.5, 0.35, 0.14, 0.95, 1), beam: W.dark, trim: W.blood, stone: colr(0.3, 0.27, 0.23, 0.95, 3) },
  { wall: colr(0.66, 0.62, 0.53, 0.9, 1), base: colr(0.36, 0.35, 0.34, 0.95, 3), roof: colr(0.06, 0.13, 0.33, 0.7, 1), beam: colr(0.3, 0.2, 0.12, 0.85, 1), trim: W.royal, stone: colr(0.56, 0.53, 0.47, 0.95, 3) },
];
const shade = (m: M, k: number): M => ({ ...m, c: [m.c[0] * k, m.c[1] * k, m.c[2] * k] });
/** Toit à deux pans, faîtage le long de f, sur des murs de `w` par `l` et de hauteur `h`. */
function roof(g: Geo, w: number, l: number, h: number, rise: number, m: M, over = 0.8) { const z = l / 2 + over, x = w / 2 + over, y = h - (over * rise) / (w / 2); for (const a of [-1, 1]) for (let i = 0; i < 4; i++) { const p = i / 4, q = (i + 1) / 4 + 0.03, Y = (t: number) => h + rise + (y - h - rise) * t, up = 0.06 * (4 - i); g.quad([a * x * p, Y(p) + up, -z], [a * x * q, Y(q) + up, -z], [a * x * q, Y(q) + up, z], [a * x * p, Y(p) + up, z], shade(m, 0.86 + 0.09 * i)); } g.box(0, h + rise + 0.2, 0, 0.5, 0.3, z * 2 + 0.2, shade(m, 0.7)); }
/** Pignon : le triangle du mur sous le toit. */
const gable = (g: Geo, w: number, h: number, rise: number, z: number, m: M) => g.tri([-w / 2, h, z], [w / 2, h, z], [0, h + rise, z], m);
/** La façade regarde vers -f, donc vers la mer quand la maison n'est pas tournée. */
function house(g: Geo, st: Style, w: number, l: number, h: number, seed: number, lit: boolean) {
  const r = new Rng(seed), rise = w * 0.5, z = l / 2; g.box(0, 0, 0, w + 0.5, 1.2, l + 0.5, st.base); g.box(0, 0.6 + h / 2, 0, w, h, l, shade(st.wall, 0.85 + r.next() * 0.3)); g.push(0, 0.6, 0); for (const q of [-z, z]) gable(g, w, h, rise, q, st.wall); roof(g, w, l, h, rise, shade(st.roof, 0.85 + r.next() * 0.3)); g.pop();
  for (const a of [-1, 1]) for (const b of [-1, 1]) g.box((a * w) / 2, 0.6 + h / 2, b * z, 0.32, h, 0.32, st.beam); const pane = lit ? W.lamp : W.glass, win = (x: number, y: number, f: number, side: boolean) => { g.box(x, y, f, side ? 0.12 : 1.15, 1.25, side ? 1.15 : 0.12, st.beam); g.box(x + (side ? Math.sign(x) * 0.05 : 0), y, f - (side ? 0 : 0.05), side ? 0.1 : 0.85, 0.95, side ? 0.85 : 0.1, pane); for (const q of [-1, 1]) g.box(x + (side ? Math.sign(x) * 0.05 : q * 0.85), y, f + (side ? q * 0.85 : -0.04), side ? 0.1 : 0.5, 1.25, side ? 0.5 : 0.1, st.trim); };
  g.box(0, 1.65, -z - 0.05, 1.5, 2.5, 0.18, st.beam); g.box(0, 1.6, -z - 0.1, 1.15, 2.2, 0.16, st.trim); g.box(0, 0.4, -z - 0.7, 1.9, 0.4, 1.2, st.base); for (const a of [-1, 1]) { win(a * w * 0.31, 2, -z - 0.03, false); win(a * (w / 2 + 0.02), 2, 0.4, true); } win(0, h + 1.3, -z - 0.03, false); g.box(w * 0.27, h + rise * 0.8, z * 0.4, 0.9, rise + 1.2, 0.9, st.base);
}
const keg = (g: Geo) => { g.tube([0, 0, 0], [0, 0.45, 0], 0.3, 0.38, 8, W.oak, false); g.tube([0, 0.45, 0], [0, 0.9, 0], 0.38, 0.3, 8, W.oak); for (const y of [0.12, 0.7]) g.cyl(0, y, 0, 0.36, 0.36, 0.07, 8, W.iron); };
/** Coffre ; ouvert, il déborde d'or. */
function chest(g: Geo, open: boolean) { g.box(0, 0.32, 0, 1.1, 0.64, 0.7, W.oak); for (const x of [-0.42, 0, 0.42]) g.box(x, 0.33, 0, 0.1, 0.68, 0.75, W.iron); if (open) { g.sphere(0, 0.6, 0, 0.44, W.gold, 7, false, 0.45); g.push(0, 0.66, 0.36, 0, 0.9); g.box(0, 0.05, 0.3, 1.1, 0.12, 0.7, W.oak); g.pop(); } else { g.tube([-0.55, 0.62, 0], [0.55, 0.62, 0], 0.35, 0.35, 10, W.oak); for (const x of [-0.42, 0, 0.42]) g.tube([x - 0.05, 0.62, 0], [x + 0.05, 0.62, 0], 0.38, 0.38, 10, W.iron); g.box(0, 0.62, -0.38, 0.2, 0.26, 0.08, W.gold); } }
/** Coffres montrés au plus : au-delà, l'or s'entasse. */
const SHOWN = 54;
const FLESH = colr(0.36, 0.07, 0.13, 0.35, 0), PALE = colr(0.75, 0.5, 0.42, 0.5, 0);
/** Tentacule de Kraken : dressé, le bout enroulé, les ventouses à l'intérieur de la boucle. */
function tentacle(g: Geo, h: number, dir: number) {
  const n = 22; let x = 0, y = 0, a = 1.75, r = 0.42 * h * 0.4; const seg = h * 0.085; g.cyl(0, 0, 0, r * 1.5, r * 1.3, 0.18, 12, W.dark);
  for (let i = 0; i < n; i++) { const t = (i + 1) / n, r1 = (0.42 * (1 - t) ** 0.8 + 0.035) * h * 0.4, k = seg * (1 - t * 0.55), x1 = x + Math.cos(a) * k * dir, y1 = y + Math.sin(a) * k; g.tube([x, y, 0], [x1, y1, 0], r, r1, 9, FLESH, i === n - 1); if (i > 0 && i < n - 3) for (const q of [-1, 1]) g.sphere(x1 + Math.sin(a) * r1 * 0.85 * dir, y1 - Math.cos(a) * r1 * 0.85, q * r1 * 0.42, r1 * 0.3, PALE, 6); x = x1; y = y1; r = r1; a -= 0.02 + t * t * 0.75; }
}
/** Salle des coffres : un caveau de pierre, grand ouvert sur la place. */
function vault(g: Geo, st: Style, n: number, kraken: number) {
  const w = 15, l = 12, h = 6, S = st.stone; g.box(0, 0.1, 0, w + 1.6, 0.8, l + 2.6, st.base); for (const a of [-1, 1]) { g.box((a * w) / 2, h / 2, 0, 1, h, l, S); g.box(a * (w / 2 - 1.2), h / 2, -l / 2, 2.4, h, 1, S); g.cyl(a * (w / 2 - 2.1), 0.5, -l / 2 - 1, 0.55, 0.45, h - 1.2, 10, shade(S, 1.15)); g.box(a * (w / 2 - 2.1), h - 0.6, -l / 2 - 1, 1.5, 0.4, 1.5, st.trim); } g.box(0, h / 2, l / 2, w, h, 1, S); g.box(0, h - 0.4, -l / 2 - 0.4, w + 0.6, 1.1, 2.2, S); g.box(0, h - 0.4, -l / 2 - 1.56, w - 3, 0.5, 0.12, W.gold);
  g.push(0, h, 0); gable(g, w, 0, 3, -l / 2, S); gable(g, w, 0, 3, l / 2 + 1.4, S); roof(g, w, l + 2, 0, 3, st.roof, 0.7); g.pop(); g.box(0, 0.55, 0, w - 1, 0.12, l - 1, W.deck); for (const a of [-1, 1]) lantern(g, a * 5.6, 3.1, 4.9, 0.8, W.gold);
  /* rangées du fond vers l'entrée, empilées par trois */ g.push(0, 0.62, 0); const k = Math.min(n, SHOWN); for (let i = 0; i < k; i++) { const col = i % 6, lay = Math.floor(i / 6) % 3, row = Math.floor(i / 18); g.push((col - 2.5) * 1.75 + (lay % 2) * 0.2, lay * 0.98, 4.2 - row * 2, ((i * 37) % 11) * 0.03 - 0.15); chest(g, lay === 2 || i + 6 >= k); g.pop(); } if (n > 8) for (const a of [-1, 1]) g.sphere(a * 5.6, -0.1, -2.6, Math.min(1.5, 0.6 + n * 0.02), W.gold, 12, false, 0.55);
  /* trophées du Kraken, sur le devant */ const q = Math.min(kraken, 5); for (let i = 0; i < q; i++) { g.push((i - (q - 1) / 2) * 1.9, 0, -3.4 - (i % 2) * 0.5); tentacle(g, 2.5 + ((i * 3) % 4) * 0.2, i < q / 2 ? -1 : 1); g.pop(); } g.pop();
}
/** Pilier de trophée : la figure de proue arrachée à un navire vaincu. */
function trophy(g: Geo, st: Style, foe: number, k: number) { g.box(0, 0.4, 0, 2.2, 0.9, 2.2, st.stone); g.cyl(0, 0.8, 0, 0.62, 0.5, 1.9, 10, shade(st.stone, 1.1)); g.box(0, 2.8, 0, 1.6, 0.3, 1.6, st.trim); g.box(0, 1.6, -0.62, 0.8, 0.5, 0.1, W.gold); g.push(0, 2.95, 0, Math.PI); figurehead(g, k, foe, true); g.pop(); }
function pier(g: Geo, seed: number) {
  const r = new Rng(seed), { f0, f1, y, w } = PIER; for (let f = f0; f < f1; f += 0.62) g.box(r.range(-0.12, 0.12), y, -f, w * 2 + r.range(-0.1, 0.2), 0.16, 0.56, shade(W.deck, 0.75 + r.next() * 0.45)); for (const a of [-1, 1]) g.box(a * (w - 0.3), y - 0.3, -(f0 + f1) / 2, 0.35, 0.4, f1 - f0, W.dark);
  for (let f = f0 + 2; f < f1; f += 7) for (const a of [-1, 1]) { g.tube([a * w, -14, f], [a * w, y + 1, f], 0.32, 0.28, 7, W.sparD); if ((f | 0) % 2) g.tube([a * w, y + 0.75, f], [a * w, y + 0.95, f], 0.36, 0.36, 7, W.rope); } for (let f = f0 + 8; f < f1; f += 28) lantern(g, w - 0.5, y + 1.5, -f, 0.55, W.gold);
  for (let i = 0; i < 16; i++) { g.push(r.range(-1, 1) * 0.6 + (i % 2 ? 2 : -2), y + 0.08, -(f0 + 6 + r.next() * (f1 - f0 - 14)), r.range(0, 6)); if (i % 3) keg(g); else g.box(0, 0.45, 0, 0.95, 0.85, 0.95, W.oak); g.pop(); }
}
function crane(g: Geo) { g.box(0, 0.3, 0, 3.4, 0.7, 3.4, W.dark); g.tube([0, 0.5, 0], [0, 8, 0], 0.32, 0.24, 8, W.spar); g.tube([0, 5.2, 0], [0, 10, 7.5], 0.24, 0.16, 7, W.spar); g.tube([0, 8, 0], [0, 10, 7.5], 0.05, 0.05, 4, W.rope, false); g.tube([0, 10, 7.5], [0, 4.6, 7.5], 0.04, 0.04, 4, W.rope, false); g.box(0, 4, -7.5, 1.4, 1.2, 1.4, W.oak); }
function tower(g: Geo, st: Style, king: boolean) {
  if (king) { g.cyl(0, -1, 0, 3.6, 2.9, 14, 16, st.stone); g.cyl(0, 13, 0, 3.7, 3.7, 1.2, 16, shade(st.stone, 0.85)); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; g.box(Math.cos(a) * 3.3, 14.7, Math.sin(a) * 3.3, 0.9, 1.1, 0.9, st.stone); } g.cyl(0, 14.2, 0, 1.5, 1.5, 2.2, 10, W.lamp); g.cyl(0, 16.4, 0, 2.4, 0.1, 2.4, 10, st.roof); return; }
  for (const a of [-1, 1]) for (const b of [-1, 1]) g.tube([a * 2.6, -1.5, b * 2.6], [a * 1.6, 13, b * 1.6], 0.26, 0.2, 7, W.spar); for (let k = 0; k < 5; k++) for (const a of [-1, 1]) { const y = 1 + k * 2.3, q = 2.6 - (y / 13) * 1; g.tube([-q, y, a * q], [q, y + 2, a * q], 0.1, 0.1, 5, W.sparD, false); g.tube([a * q, y + 2, -q], [a * q, y, q], 0.1, 0.1, 5, W.sparD, false); } g.box(0, 12.6, 0, 4.8, 0.25, 4.8, W.deck); for (const a of [-1, 1]) { g.box(a * 2.3, 13.5, 0, 0.12, 0.12, 4.7, W.sparD); g.box(0, 13.5, a * 2.3, 4.7, 0.12, 0.12, W.sparD); } g.cyl(0, 12.8, 0, 0.6, 0.5, 1.2, 8, W.lamp); for (const a of [-1, 1]) for (const b of [-1, 1]) g.tube([a * 1.7, 12.7, b * 1.7], [a * 1.7, 15.4, b * 1.7], 0.1, 0.1, 5, W.spar); g.cyl(0, 15.3, 0, 3.5, 0.1, 2.2, 8, st.roof);
}
/** Tour de la place : un pilier par trophée, sur un arc ouvert vers la mer. */
export const spot = (i: number, n: number): [number, number, number] => { const a = (n < 2 ? 0 : i / (n - 1) - 0.5) * Math.min(3.9, 0.55 * n), R = 14; return [Math.sin(a) * R, 6 - Math.cos(a) * R, -a]; };
/** Construit l'île d'un camp. `lit` : fenêtres éclairées. Rend le groupe et les pavillons à orienter au vent. */
export function village(hv: Haven, lit: boolean) {
  const g = new Geo(), st = STYLE[hv.side], r = new Rng(31 + hv.side), y = YARD.h, put = (s: number, f: number, ry: number, q: () => void, h = y) => { g.push(s, h, -f, ry); q(); g.pop(); };
  hv.houses.forEach((o, i) => put(o.s, o.f, o.ry, () => house(g, st, o.w, o.l, 3.1 + (i % 3) * 0.35, 5 + i * 3, lit || i % 4 === 0)));
  put(-34, -14, 0, () => vault(g, st, hv.camp.chests, hv.kraken)); put(34, -16, 0.35, () => { house(g, st, 12, 14, 5.2, 77, true); /* taverne : enseigne et terrasse */ g.tube([-4.5, 5, 7], [-4.5, 5, 9.2], 0.08, 0.08, 5, W.iron); g.box(-4.5, 4.2, -8.5, 0.12, 1.1, 1.4, st.trim); for (const a of [-1, 1]) { g.cyl(a * 4.6, 0, -10, 1, 1, 1, 10, W.oak); for (let k = 0; k < 4; k++) g.cyl(a * 4.6 + Math.cos(k * 1.57 + 0.7) * 1.7, 0, -10 + Math.sin(k * 1.57 + 0.7) * 1.7, 0.35, 0.35, 0.6, 7, W.dark); } });
  /* place pavée, mât du pavillon */ put(0, 6, 0, () => { for (let k = 0; k < 4; k++) g.cyl(0, -0.4, 0, 11 - k * 2.6, 11 - k * 2.6, 0.5 + k * 0.05, 28, shade(st.stone, k % 2 ? 0.8 : 0.95)); g.cyl(0, 0, 0, 1.7, 1.5, 0.9, 12, st.stone); g.tube([0, 0.5, 0], [0, 21, 0], 0.3, 0.15, 9, W.sparW); g.sphere(0, 21.2, 0, 0.35, W.gold, 8); });
  const nT = Math.max(hv.trophies.length, 3); for (let i = 0; i < nT; i++) { const [s, f, a] = spot(i, nT), t = hv.trophies[i]; put(s, f, a, () => (t ? trophy(g, st, 1 - hv.side, 1 + (t.spec?.tier ?? 2) * 0.13) : (g.box(0, 0.4, 0, 2.2, 0.9, 2.2, st.stone), g.cyl(0, 0.8, 0, 0.62, 0.5, 1.9, 10, st.stone)))); }
  const nG = Math.min(24, hv.graves.length); put(52, 24, 0, () => { for (const a of [-1, 1]) for (let k = -4; k <= 4; k++) { if (a < 0 && Math.abs(k) < 1) continue; g.box(k * 2, 0.5, a * 8, 0.22, 1.2, 0.22, st.beam); if (k < 4 && !(a < 0 && Math.abs(k + 0.5) < 1.2)) g.box(k * 2 + 1, 0.75, a * 8, 2, 0.12, 0.1, st.beam); } for (let i = 0; i < nG; i++) { g.push(((i % 6) - 2.5) * 2.5, 0, 5 - Math.floor(i / 6) * 3.6, r.range(-0.12, 0.12), 0, r.range(-0.07, 0.07)); g.box(0, 0.1, -0.9, 1, 0.3, 1.9, colr(0.14, 0.09, 0.05, 0.95, 3)); if (hv.side) { g.box(0, 0.7, 0.1, 0.9, 1.3, 0.25, st.stone); g.cyl(0, 1.3, 0.1, 0.45, 0.45, 0.02, 10, st.stone); } else { g.box(0, 0.9, 0.1, 0.16, 1.8, 0.16, W.sparD); g.box(0, 1.25, 0.1, 0.95, 0.16, 0.16, W.sparD); } g.pop(); } });
  put(-58, 34, 0, () => tower(g, st, !!hv.side)); put(-17, 60, 0.8, () => crane(g)); put(18, 56, 0.2, () => house(g, st, 9, 13, 4.4, 91, false)); g.push(0, 0, 0); pier(g, 3); g.pop();
  for (let i = 0; i < 26; i++) { const s = r.range(-24, 24), f = r.range(46, 66); if (Math.abs(s) < 5) continue; put(s, f, r.range(0, 6), () => (i % 3 ? keg(g) : g.box(0, 0.45, 0, 0.95, 0.9, 0.95, W.oak))); }
  /* petites batteries tournées vers le large : elles serviront le jour où l'île sera attaquée */ for (const s of [-48, -34, 34, 48]) put(s, 58 - Math.abs(s) * 0.12, 0, () => { g.box(0, 0.5, -2, 6.5, 1.3, 0.9, st.stone); for (const a of [-1, 1]) g.box(a * 3, 0.5, 0, 0.9, 1.3, 4.5, st.stone); g.tube([0, 1.5, -1.2], [0, 1.8, 2.8], 0.4, 0.27, 9, W.iron); g.box(0, 0.8, 0, 1.1, 0.9, 2.2, W.red); });
  const root = new THREE.Group(), mesh = new THREE.Mesh(g.all(), woodMaterial()); root.position.set(hv.at.x, 0, hv.at.z); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
  const flags = ([[0, 6, 20.8, 7.5], [-58, 34, hv.side ? 21.5 : 20, 4.2], [-34, -14, 14.6, 4]] as [number, number, number, number][]).map(([s, f, h, w]) => { const m = banner(hv.side ? 'roi' : 'pirate', w, w * 0.62); m.position.set(s, y + h, f); root.add(m); return m; }); { const p = new Geo(); /* hampes */ for (const [s, f, h] of [[-58, 34, hv.side ? 21.5 : 20], [-34, -14, 14.6]] as V3[]) p.tube([s, y + (s === -34 ? 8.5 : 15), f], [s, y + h + 0.2, f], 0.12, 0.09, 6, W.sparW); const q = new THREE.Mesh(p.all(), mesh.material); root.add(q); }
  return { root, flags, dispose() { root.removeFromParent(); root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); } };
}
