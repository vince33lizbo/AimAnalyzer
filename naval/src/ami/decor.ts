// Jeu avec un ami : ce qui s'ajoute à l'image. Flammes des navires amiraux, coffres, mouillages, plage, et la ligne d'objectif.
import * as THREE from 'three';
import { clamp, wrapPi } from '../sim/core';
import { CAMP } from '../pirate/camp';
import { streamer } from '../pirate/flag';
import { ILE, hold } from '../pirate/ile';
import { sailMaterial, sailU } from '../pirate/wood';
import { h, txt } from '../ui/dom';
import { view } from '../ui/view';
import type { Duel } from './duel';
const GOLD = 0xf0c469, MINE = 0xff6b4a, FOE = 0x86c5ff, P = new THREE.Vector3();
const mat = (c: number, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o === 1, side: THREE.DoubleSide, toneMapped: false });
const flame = (col: string) => { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d')!; x.fillStyle = col; x.fillRect(0, 0, 256, 32); x.fillStyle = '#f0c469'; x.fillRect(0, 13, 256, 6); x.beginPath(); x.arc(22, 16, 12, 0, 7); x.fill(); return new THREE.CanvasTexture(c); };
interface Mark { e: HTMLElement; x: number; z: number; y: number; t: string; cls: string; on: boolean }
export class Decor {
  private root = new THREE.Group(); private pen: THREE.Mesh[] = []; private chests: THREE.Group[] = []; private buoys: { m: THREE.Object3D; x: number; z: number }[] = []; private box = h('div.obj', { hidden: true }); private a = h('b'); private b = h('span'); private bar = h('i'); private marks: Mark[] = []; private t = 0;
  constructor(private d: Duel) {
    const g = d.g, I = d.ile; g.view.v.root.add(this.root); this.box.append(this.a, this.b, this.bar); g.hud.el.append(this.box); for (let i = 0; i < 9; i++) { const e = h('div.but', { hidden: true }); g.hud.el.append(e); this.marks.push({ e, x: 0, z: 0, y: 0, t: '', cls: '', on: false }); }
    for (const i of [0, 1] as const) { const m = new THREE.Mesh(streamer(10, 1.2), sailMaterial(sailU(10, 1.2, new THREE.Color(1, 1, 1), flame(i ? '#2a5fb8' : '#c8321c'), 1))); m.visible = false; this.pen.push(m); this.root.add(m); }
    if (!I) return; const buoy = (x: number, z: number, c: number) => { const G = new THREE.Group(), A = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 1.6, 10), mat(c)), B = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.4, 6), mat(0x3a2412)), F = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), mat(c)); B.position.y = 2.6; F.position.set(1.25, 4.1, 0); G.add(A, B, F); this.root.add(G); this.buoys.push({ m: G, x, z }); };
    const ring = (x: number, z: number, r: number, c: number, n: number) => { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; buoy(x + Math.cos(a) * r, z + Math.sin(a) * r, c); } }; ring(I.isle.x, I.isle.z, I.ring, GOLD, 14); if (I.goal === 'trésor') I.homes.forEach((q, i) => ring(q.x, q.z, q.r, i ? FOE : MINE, 10));
    for (let i = 0; i < I.chests.length; i++) { const G = new THREE.Group(), A = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 2), mat(0x7a4a22)), B = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3.02, 12, 1, false, 0, Math.PI), mat(0x8f5a2a)), C = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.7, 2.1), mat(GOLD)), L = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.5, 46, 10, 1, true), mat(GOLD, 0.2)); B.rotation.z = Math.PI / 2; B.rotation.y = Math.PI / 2; B.rotation.order = 'YXZ'; B.position.y = 0.8; B.scale.set(1, 1, 1); C.position.y = 0.4; L.position.y = 23; G.add(A, B, C, L); G.visible = false; this.root.add(G); this.chests.push(G); }
  }
  /** Coffres, bouées et flammes à leur place. */
  draw(dt: number) {
    const d = this.d, g = d.g, w = d.w, I = d.ile, o = g.env.ocean, st = d.state; this.t += dt;
    for (const i of [0, 1] as const) { const m = this.pen[i], id = st ? (i ? st.b : st.a)[1] : 0, s = id ? w.ships.find(q => q.id === id) : null, pm = s && g.view.models.get(s.id); m.visible = false; if (!s || !pm) continue; const k = s.masts.map((q, j) => ({ q, j })).filter(q => s.masts.length === 1 || !pm.masts[q.j].flag).sort((a, b) => b.q.h - a.q.h)[0]; if (!k || k.q.top < k.q.h - 0.1) continue; const p = pm.masts[k.j].g; if (m.parent !== p) p.add(m); m.visible = true; m.position.set(0, k.q.h - (s.masts.length === 1 ? 2.2 : 0), 0.08); m.rotation.y = -(w.windTo - s.heading) + Math.PI; const z = Math.max(0.8, s.spec.L / 32); m.scale.set(1, z, z); }
    if (I) { for (const q of this.buoys) { q.m.position.set(q.x, Math.max(o.height(q.x, q.z, 1), -w.land.depth(q.x, q.z)), q.z); q.m.rotation.z = Math.sin(this.t * 1.3 + q.x) * 0.12; }
      I.chests.forEach((c, i) => { const G = this.chests[i]; G.visible = c.at !== 'abri'; if (c.at === 'île') { const a = (i / I.chests.length) * 6.28 + 0.5, r = I.isle.r * 0.45, x = I.isle.x + Math.cos(a) * r, z = I.isle.z + Math.sin(a) * r; G.position.set(x, -w.land.depth(x, z) + 0.8, z); G.rotation.set(0, a, 0); G.scale.setScalar(1.6); } else if (c.at === 'mer') { G.position.set(c.x, o.height(c.x, c.z, 1) + 0.3, c.z); G.rotation.set(Math.sin(this.t) * 0.15, i, Math.cos(this.t * 1.2) * 0.15); G.scale.setScalar(1.2); } else if (c.at === 'bord') { const s = w.ships.find(q => q.id === c.ship); if (!s) { G.visible = false; return; } const n = I.chests.slice(0, i).filter(q => q.at === 'bord' && q.ship === c.ship).length; s.world(0, s.spec.D + 0.7, -s.spec.L * 0.12 - n * 2.2, G.position); G.quaternion.copy(s.quat); G.scale.setScalar(0.62); } }); }
    this.show();
  }
  /** Repères d'objectif à l'écran, ramenés au bord quand ils sont hors du champ. */
  private show() {
    const g = this.d.g, cam = g.g.engine.cam, hf = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect); for (const m of this.marks) { m.e.hidden = !m.on || !!g.result || g.zoom; if (m.e.hidden) continue; const rel = wrapPi(Math.atan2(m.x - cam.position.x, -(m.z - cam.position.z)) - g.yaw), out = Math.abs(rel) > hf * 0.9; let x = rel > 0 ? view.W - 34 : 34, y = view.H * 0.34; if (!out) { P.set(m.x, m.y, m.z).project(cam); x = clamp((P.x * 0.5 + 0.5) * view.W, 34, view.W - 34); y = clamp((-P.y * 0.5 + 0.5) * view.H, 74, view.H * 0.5 - 40); } m.e.className = 'but ' + m.cls + (x > view.W - 130 ? ' fin' : ''); m.e.style.transform = `translate(${x}px,${y}px)`; txt(m.e, `${m.t} ${Math.round(Math.hypot(m.x - g.p.pos.x, m.z - g.p.pos.z) / 10) * 10} m`); }
  }
  /** Quatre fois par seconde : ce qu'il faut faire, en une ligne. */
  line() {
    const d = this.d, g = d.g, I = d.ile, st = d.state, p = g.p; let a = '', b = '', k = -1; const M: [string, string, number, number, number][] = [];
    if (I?.goal === 'trésor') {
      const n = I.cargo(p), H = I.homes[0], near = I.ashore(p), room = n < hold(p), wk = I.work.get(p.id); a = `Coffres à l’abri : vous ${I.won[0]}, ennemi ${I.won[1]} (il en faut ${I.need})`;
      if (wk !== undefined) { b = 'Chargement du coffre, restez sur place'; k = wk; } else if (near && I.onIsle && room) b = Math.abs(p.u) < ILE.slow ? 'Chargement du coffre' : 'Serrez les voiles pour charger un coffre'; else if (n) b = `${n} coffre${n > 1 ? 's' : ''} à bord, ramenez-le${n > 1 ? 's' : ''} à votre mouillage`; else b = I.onIsle ? `${I.onIsle} coffre${I.onIsle > 1 ? 's' : ''} sur l’île` : 'L’île est vide : prenez les coffres des autres';
      if (n) M.push(['Mouillage', 'moi', H.x, 5, H.z]); else if (I.onIsle) M.push(['Île', 'or', I.isle.x, 40, I.isle.z]); const seen = new Set<number>(); for (const c of I.chests) { if (c.at === 'mer') M.push(['Coffre', 'or', c.x, 4, c.z]); else if (c.at === 'bord' && c.ship !== p.id && !seen.has(c.ship)) { seen.add(c.ship); const s = d.w.ships.find(q => q.id === c.ship); if (s) M.push([c.side ? 'Voleur' : 'Coffre allié', c.side ? 'en' : 'moi', s.pos.x, 26, s.pos.z]); } }
    } else if (I) {
      const T = Math.max(0, Math.round(I.left)), near = I.ashore(p); a = `${d.attack ? 'Débarquement' : 'Ils débarquent'} : ${Math.round(I.taken * 100)} %, reste ${Math.floor(T / 60)} min ${String(T % 60).padStart(2, '0')}`; k = I.taken; b = d.attack ? (near ? (Math.abs(p.u) < ILE.slow ? 'Vos hommes débarquent, tenez bon' : 'Serrez les voiles pour débarquer') : 'Entrez dans le cercle de bouées autour de l’île') : near ? 'Votre présence freine le débarquement' : 'Empêchez-les d’approcher de l’île'; M.push([d.attack ? 'À prendre' : 'À défendre', 'or', I.isle.x, 40, I.isle.z]);
    } if (st && st.a[2] > 0) b = `Flotte désorganisée, encore ${st.a[2]} s`; else if (!I && st && st.b[2] > 0) b = `Flotte ennemie désorganisée, encore ${st.b[2]} s`;
    this.box.hidden = !(a || b) || !!g.result; txt(this.a, a); this.a.hidden = !a; txt(this.b, b); this.bar.hidden = k < 0; this.bar.style.setProperty('--k', String(Math.max(0, k))); this.marks.forEach((m, i) => { const q = M[i]; m.on = !!q; if (q) [m.t, m.cls, m.x, m.y, m.z] = q; });
  }
  map(x: CanvasRenderingContext2D, to: (x: number, z: number) => [number, number], k: number) {
    const I = this.d.ile, R = x.canvas.width / 2, dot = (X: number, Z: number, r: number, c: string, fill = false) => { let [a, b] = to(X, Z); const q = Math.hypot(a - R, b - R); if (q > R - 8 && fill) { a = R + ((a - R) * (R - 8)) / q; b = R + ((b - R) * (R - 8)) / q; } x.beginPath(); x.arc(a, b, r, 0, 7); if (fill) { x.fillStyle = c; x.fill(); } else { x.strokeStyle = c; x.lineWidth = 2; x.stroke(); } };
    x.save(); x.beginPath(); x.arc(R, R, R - 2, 0, 7); x.clip(); for (const q of this.d.land) { const [a, b] = to(q.x, q.z); x.fillStyle = 'rgba(214,190,120,.55)'; x.beginPath(); x.arc(a, b, q.r * k, 0, 7); x.fill(); } if (I) { dot(I.isle.x, I.isle.z, I.ring * k, 'rgba(240,196,105,.8)'); if (I.goal === 'trésor') { dot(I.homes[0].x, I.homes[0].z, I.homes[0].r * k, CAMP[0]); dot(I.homes[1].x, I.homes[1].z, I.homes[1].r * k, CAMP[1]); dot(I.homes[0].x, I.homes[0].z, 5, CAMP[0], true); for (const c of I.chests) if (c.at !== 'abri' && c.at !== 'île') dot(c.x, c.z, 5, '#ffe08a', true); } } x.restore();
  }
  dispose() { this.box.remove(); for (const m of this.marks) m.e.remove(); for (const m of this.pen) m.removeFromParent(); for (const o of [this.root, ...this.pen]) o.traverse(q => { const m = q as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); (m.material as THREE.Material).dispose(); }); this.root.removeFromParent(); }
}
