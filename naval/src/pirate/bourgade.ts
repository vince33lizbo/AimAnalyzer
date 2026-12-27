// Aventure : les petits ports des autres îles, vus de la mer. Un seul maillage par port ; chacun a son allure.
import * as THREE from 'three';
import { Geo, colr } from '../render/geo';
import { Rng } from '../sim/core';
import { banner } from './model';
import { TOWN, type Town } from './monde';
import { affairs } from './negoce';
import { STYLE, chest, house, keg, tower } from './village';
import { W, woodMaterial } from './wood';
const BONE = colr(0.72, 0.67, 0.55, 0.8, 1);
/** Un ponton de bois, du terre-plein vers le large. */
function jetty(g: Geo, r: Rng, f1: number) { for (let f = 24; f < f1; f += 0.8) g.box(r.range(-0.1, 0.1), 2.6, -f, 4.2 + r.range(-0.1, 0.2), 0.16, 0.72, { ...W.deck, c: W.deck.c.map(v => v * r.range(0.75, 1.15)) as [number, number, number] }); for (let f = 26; f < f1; f += 7) for (const a of [-1, 1]) g.tube([a * 2, -12, f], [a * 2, 3.5, f], 0.26, 0.22, 6, W.sparD); }
/** Côtes d'un monstre plantées dans le sable. */
function ribs(g: Geo) { for (let i = 0; i < 6; i++) for (const a of [-1, 1]) { const f = 4 + i * 3.6, R = 5.4 - Math.abs(i - 2) * 0.7; for (let k = 0; k < 6; k++) { const p = (k / 6) * 1.35, q = ((k + 1) / 6) * 1.35; g.tube([a * R * Math.cos(p), R * 1.7 * Math.sin(p) - 0.4, f], [a * R * Math.cos(q), R * 1.7 * Math.sin(q) - 0.4, f], 0.42 - k * 0.05, 0.37 - k * 0.05, 6, BONE, k === 5); } } }
export class Bourgades {
  readonly root = new THREE.Group(); private L: { t: Town; g: THREE.Group; flag: THREE.Object3D | null }[] = [];
  constructor(towns: Town[], lit: boolean, private far: number) {
    const mat = woodMaterial(), own = affairs().isles as Record<string, { by: number } | undefined>;
    for (const t of towns) {
      const by = own[t.id]?.by ?? -1; if (t.id === 'mouettes' && by < 0) continue; const g = new Geo(), r = new Rng(t.id.length * 7 + 3), rich = t.id === 'bourg', st = STYLE[rich ? 1 : 0], put = (s: number, f: number, ry: number, q: () => void) => { g.push(s, TOWN.h, -f, ry); q(); g.pop(); };
      const lots: [number, number][] = { bourg: [[-22, 8], [-11, 11], [11, 11], [22, 8], [-17, -8], [-5, -10], [7, -10], [19, -8], [0, -22]], pecheurs: [[-19, 7], [-8, -7], [9, -6], [20, 6], [1, -20]], crique: [[-17, 4], [15, 6], [-3, -14]], os: [[-20, 4], [20, 2], [0, -20]], mouettes: [[-12, 2]] }[t.id as string] as [number, number][] ?? [];
      for (const [i, [s, f]] of lots.entries()) put(s, f, -s * 0.012, () => house(g, st, 6 + (i % 3) * (rich ? 0.9 : 0.5), 7 + (i % 2), rich ? 4.8 + (i % 3) : 2.8, 11 + i * 5, lit)); jetty(g, r, 62);
      if (rich) { put(-26, -8, 0, () => tower(g, st, true)); for (let i = 0; i < 5; i++) put(-9 + i * 4.5, 20, i, () => (i % 2 ? chest(g, i === 3) : keg(g))); } else if (t.id === 'crique') put(24, -8, 0, () => tower(g, st, false)); else if (t.id === 'os') put(0, -2, 0, () => ribs(g)); for (let i = 0; i < 9; i++) put(r.range(-20, 20), r.range(16, 24), r.range(0, 6), () => keg(g));
      const pole = by >= 0 || rich; if (pole) g.tube([0, TOWN.h - 1, 6], [0, TOWN.h + 17, 6], 0.26, 0.13, 8, W.sparW);
      const grp = new THREE.Group(), mesh = new THREE.Mesh(g.all(), mat); mesh.receiveShadow = true; grp.add(mesh); let flag: THREE.Object3D | null = null; if (pole) { flag = banner(by === 0 ? 'pirate' : 'roi', 7, 4.4); flag.position.set(0, TOWN.h + 16.6, 6); grp.add(flag); }
      grp.position.set(t.x, 0, t.z); /* le large du plan est -f, donc +z local : on tourne vers la mer */ grp.rotation.y = Math.atan2(t.ux, t.uz); this.root.add(grp); this.L.push({ t, g: grp, flag });
    }
  }
  /** `wind` : cap du vent ; au-delà de `far`, rien n'est dessiné. */
  update(p: { x: number; z: number }, wind: number, time: number) { for (const o of this.L) { o.g.visible = Math.hypot(o.t.x - p.x, o.t.z - p.z) < this.far; if (o.flag) o.flag.rotation.y = Math.PI - wind + Math.sin(time * 0.7) * 0.12 - o.g.rotation.y; } }
  dispose() { this.root.removeFromParent(); this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
}
