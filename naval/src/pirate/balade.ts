// Mode pirate sur PC : se promener à pied sur son île. Marche, caméra, lieux et habitants qui répondent quand on s'approche.
// Ne connaît ni l'escale ni la bataille : on lui donne l'île, le terrain, la maquette et la liste des lieux.
import * as THREE from 'three';
import './balade.css';
import { h, txt } from '../ui/dom';
import { view } from '../ui/view';
import { TAU, clamp, damp, wrapPi } from '../sim/core';
import { type Haven, PIER, PIER2, YARD } from './havre';
import { ROLES } from './saga';
import { Ground } from './sol';
import { canon, label } from './touches';
import { has } from './travaux';
import { type Troupe, look } from './troupe';

/** Réglages : allures (m/s), portée de la parole, recul de la caméra. */
export const PAS = { walk: 3.4, run: 7.2, talk: 2.6, jump: 4.4, near: 1.8, far: 7 };
/** Un lieu où il se passe quelque chose. `s`, `f` : repère du village ; `who` : quelqu'un s'y tient, tourné vers `h`. */
export interface Lieu { id: string; name: string; /** ce que fait la touche */ label: string; s: number; f: number; r: number; who?: { n: number; h: number; role?: 'officier' | 'matelot' }; open(): void }
/** Un habitant qui a quelque chose à dire. */
interface Soul { name: string; s: number; f: number; h: number; n: number; lines: string[]; i: number }
export type But = 'mer' | 'port' | 'taverne' | 'coffres' | 'faits' | 'maisons' | 'travaux';
/** Les lieux de notre île. Pour en ajouter un : une ligne ici, et `open` ouvre sa fiche. */
export function lieux(hv: Haven, open: (b: But) => void): Lieu[] {
  const m = hv.ships[0], L = (id: But, name: string, label: string, s: number, f: number, r: number, who?: Lieu['who']): Lieu => ({ id, name, label, s, f, r, who, open: () => open(id) });
  return [L('mer', m.name, 'Monter à bord et prendre la mer', -2, m.f, 3.2), L('port', 'Charpentier', `Améliorer ${m.name}`, 7, 66, 3, { n: 41, h: 0 }), L('taverne', 'Taverne', 'Entrer à la taverne', 37, -7.6, 3, { n: 22, h: Math.PI }), L('coffres', 'Trésor', 'Compter l’or', -34, -8.5, 4), L('faits', 'Palmarès', 'Voir vos victoires', 0, 10, 3.2), L('maisons', 'Cimetière', 'Voir les morts en mer', 52, 24, 7), L('travaux', 'Contremaître', 'Bâtir l’île', -9, 54, 3, { n: 33, h: 0 })];
}
/** Où l'on marche sur cette île : terrain, quais, cale du chantier, puis tout ce que montre la maquette. */
export function terre(hv: Haven, mesh: THREE.BufferGeometry, height: (x: number, z: number) => number) {
  const two = has(hv.camp, 'quai'), cale = has(hv.camp, 'chantier'), on = (s: number, f: number, c: number, a: number, b: number) => Math.abs(s - c) < PIER.w && f > a - 2 && f < b;
  return new Ground(mesh, (s, f) => Math.max(height(hv.at.x + s, hv.at.z + f), on(s, f, 0, PIER.f0, PIER.f1) || (two && on(s, f, PIER2.s, PIER2.f0, PIER2.f1)) ? PIER.y + 0.08 : -99, cale && Math.abs(s - 34) < 6.4 && f > 57.5 && f < 86.5 ? YARD.h : -99));
}
const V = new THREE.Vector3(), D = new THREE.Vector3(), o3 = new THREE.Object3D(), M4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
/** Ce que disent les anciens, selon leur rôle à bord. */
const SAY: string[][] = [
  ['Les hommes sont prêts, capitaine. Ils attendent votre signal.', 'Je connais chaque visage à bord. C’est ça, un bon équipage.'], ['Mes canons sont propres. On repart quand ?', 'Visez la flottaison, capitaine. L’eau fait le reste.'], ['J’ai bouché plus de trous que vous n’avez bu de rhum.', 'Un mât, ça se remplace. Une coque, ça se respecte.'], ['Le vent dans le dos, et personne ne nous rattrape.', 'Je barre les yeux fermés. Enfin, presque.'], ['Montrez-moi cette main. Non ? Tant pis.', 'Revenez entier, ça me fera moins de travail.'], ['Vu d’en haut du mât, l’île paraît toute petite.', 'J’ai vu des voiles blanches au loin, ce matin.'], ['Ce soir, c’est ragoût. Ne demandez pas de quoi.', 'Un équipage qui mange bien tire mieux !'], ['Un jour, j’aurai mon bateau à moi !', 'C’est vrai que vous avez croisé le Kraken ?'],
];
/** Ce que lâchent les autres, au passage. */
const HAIL = ['Bien le bonjour, capitaine !', 'Beau temps pour prendre la mer.', 'On parle de vous jusqu’à la ville, à ce qu’il paraît.', 'La marine n’osera pas venir jusqu’ici.', 'Je répare des filets. Ça change des canons.', 'Attention aux caisses, on décharge !', 'Il paraît que le roi bâtit, lui aussi.', 'Un verre à la taverne, capitaine ?'];

export class Balade {
  on = false; s = 0; f = 0; y = 0; yaw = 0; private vy = 0; private pitch = -0.08; private h = 0; private v = 0; private walk = 0; private dist = 4.8; private want = 4.8; private keys = new Set<string>(); private ground!: Ground; private souls: Soul[] = []; private near: { l: Lieu } | { q: Soul } | { hail: number } | null = null; private bubble = 0; private tip = 0; private freed = 0; private mine = false; locked = false; private acts = 0; private dt = 0;
  readonly el = h('div.balade', { hidden: true }); private lay = h('div.noms'); private act = h('div.agir', { role: 'status' }); private say = h('div.parole', { role: 'status', 'aria-live': 'polite' }); private help = h('div.touches'); private marks: { e: HTMLElement; l: Lieu }[] = [];
  /** `pad` capte la souris ; `busy` : une fiche est ouverte, on ne marche pas ; `folk` : passants, repère du village. */
  constructor(private o: { hv: Haven; height(x: number, z: number): number; mesh: THREE.BufferGeometry; pad: HTMLElement; places: Lieu[]; busy(): 'fiche' | 'récit' | ''; /** ferme la fiche ouverte */ shut(): void; /** quitte la marche pour la vue d'en haut */ sky(): void; sens(): { k: number; inv: boolean }; click(): void; folk?: () => { s: number; f: number; n: number; hold(): void }[] }) {
    this.act.addEventListener('click', () => { if (o.busy()) o.shut(); }); this.el.append(this.lay, this.act, this.say, this.help); this.rebuild(o.hv, o.mesh); this.help.replaceChildren(...([[['KeyW', 'KeyA', 'KeyS', 'KeyD'].map(label).join(' '), 'marcher'], ['Maj', 'courir'], ['Espace', 'sauter'], [label('KeyE'), 'agir, parler'], [label('KeyO'), 'vue du ciel']] as const).map(([k, t]) => h('span', {}, h('b', {}, k), ` ${t}`)));
    addEventListener('keydown', this.down, true); addEventListener('keyup', this.up, true); addEventListener('blur', this.drop); addEventListener('mousemove', this.mouse, true); document.addEventListener('pointerlockchange', this.lock);
  }
  /** Le village a changé : murs, planchers, lieux et habitants sont refaits. */
  rebuild(hv: Haven, mesh: THREE.BufferGeometry, places = this.o.places) {
    this.o.hv = hv; this.o.places = places; this.ground = terre(hv, mesh, this.o.height); this.souls = hv.houses.filter(o => o.owner).slice(0, 12).map((o, i) => { const g = o.owner!.fig, d = o.l / 2 + 2, [s, f] = this.ground.free(o.s + Math.sin(o.ry) * d + Math.cos(o.ry) * 1.6, o.f + Math.cos(o.ry) * d - Math.sin(o.ry) * 1.6); return { name: `${g.n}, ${ROLES[g.r].toLowerCase()}`, s, f, h: Math.PI - o.ry, n: 3 + i, lines: [...SAY[g.r], g.b > 1 ? `Déjà ${g.b} batailles avec vous. On en verra d’autres !` : 'Ma première bataille… J’en tremble encore.'], i: i % 2 }; });
    this.marks = places.map(l => { const e = h('div', { hidden: true }, l.name); return { e, l }; }); this.lay.replaceChildren(...this.marks.map(m => m.e)); this.near = null;
  }
  /** Pose le personnage, regard vers `yaw` (0 : vers l'intérieur de l'île). */
  start(s: number, f: number, yaw: number) { [this.s, this.f] = this.ground.free(s, f); this.y = this.ground.y(this.s, this.f); this.yaw = this.h = yaw; this.vy = this.v = 0; this.enter(); }
  enter() { this.on = true; this.el.hidden = false; this.tip = 14; }
  leave() { this.on = false; this.el.hidden = true; this.keys.clear(); this.free(); }
  dispose() { this.leave(); this.el.remove(); removeEventListener('keydown', this.down, true); removeEventListener('keyup', this.up, true); removeEventListener('blur', this.drop); removeEventListener('mousemove', this.mouse, true); document.removeEventListener('pointerlockchange', this.lock); }
  // ------- Commandes -------
  /** Capture la souris ; un refus laisse le regard au glissé. */
  grab() { if (!this.on || this.locked || this.o.busy()) return; try { (this.o.pad.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* refusée */ } }
  free() { if (this.locked) { this.mine = true; document.exitPointerLock(); } }
  private lock = () => { const was = this.locked; this.locked = document.pointerLockElement === this.o.pad; if (was && !this.locked) { if (!this.mine) this.freed = performance.now(); this.mine = false; this.keys.clear(); } };
  /** Échap vient de rendre la souris : la même touche ne doit pas aussi quitter l'île. */ get justFreed() { return performance.now() - this.freed < 350; }
  private drop = () => this.keys.clear();
  private mouse = (e: MouseEvent) => { if (this.on && this.locked && !this.o.busy()) this.look(clamp(e.movementX, -260, 260), clamp(e.movementY, -260, 260)); };
  look(dx: number, dy: number) { const { k, inv } = this.o.sens(); this.yaw = (this.yaw + dx * 0.0023 * k + TAU) % TAU; this.pitch = clamp(this.pitch - dy * 0.0023 * k * (inv ? -1 : 1), -0.95, 0.6); }
  zoom(k: number) { this.want = clamp(this.want * k, PAS.near, PAS.far); }
  private down = (e: KeyboardEvent) => {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input')) return; const c = canon(e.code), eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (this.o.busy()) { if (c === 'KeyE' && !e.repeat) { eat(); this.o.shut(); } return; } if (!/^(Key[WASDEO]|Arrow\w+|Space|Shift\w+)$/.test(c)) return; eat(); if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); if (e.repeat) return; this.keys.add(c);
    if (c === 'KeyE') this.use(); else if (c === 'KeyO') this.o.sky(); else if (c === 'Space' && this.vy === 0) this.vy = PAS.jump;
  };
  private up = (e: KeyboardEvent) => { this.keys.delete(canon(e.code)); };
  /** Fait ce que propose l'écran. */
  use() { const n = this.near; if (!n) return; this.o.click(); if ('l' in n) { this.keys.clear(); this.free(); this.bubble = 0; n.l.open(); return; } const [who, t] = 'q' in n ? [n.q.name, n.q.lines[n.q.i++ % n.q.lines.length]] : ['Un habitant', HAIL[(n.hail + this.acts++) % HAIL.length]]; this.say.replaceChildren(h('b', {}, who), h('span', {}, t)); this.bubble = 5; }
  // ------- Boucle -------
  step(dt: number) {
    this.dt = dt; const K = this.keys, on = (...k: string[]) => +k.some(c => K.has(c)), go = this.o.busy() ? 0 : 1, a = (on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown')) * go, b = (on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')) * go, l = Math.hypot(a, b), run = K.has('ShiftLeft') || K.has('ShiftRight'), top = l ? (run ? PAS.run : PAS.walk) : 0; this.v = damp(this.v, top, l ? 9 : 14, dt);
    if (l) { /* yaw 0 regarde vers -f */ const s = (Math.sin(this.yaw) * a + Math.cos(this.yaw) * b) / l, f = (-Math.cos(this.yaw) * a + Math.sin(this.yaw) * b) / l, [x, z] = this.ground.move([this.s, this.f], s * this.v * dt, f * this.v * dt), d = Math.hypot(x - this.s, z - this.f); if (d < this.v * dt * 0.2) this.v *= 0.6; this.s = x; this.f = z; this.h += wrapPi(Math.atan2(s, -f) - this.h) * Math.min(1, dt * 11); } this.walk += this.v * dt;
    const y = this.ground.y(this.s, this.f); if (this.vy !== 0 || this.y > y + 0.9) { this.vy -= 13 * dt; this.y += this.vy * dt; if (this.y <= y && this.vy < 0) { this.y = y; this.vy = 0; } } else this.y = damp(this.y, y, 16, dt);
    this.seek(); if (this.bubble > 0) this.bubble -= dt; if (this.tip > 0) this.tip -= dt; this.show();
  }
  /** Ce qui est à portée : un lieu d'abord, puis quelqu'un. */
  private seek() {
    const d = (o: { s: number; f: number }) => Math.hypot(o.s - this.s, o.f - this.f); let b: Lieu | null = null, k = 1; for (const l of this.o.places) { const q = d(l) / l.r; if (q < k) { k = q; b = l; } } if (b) { this.near = { l: b }; this.bubble = 0; return; }
    let q: Soul | null = null, e = PAS.talk; for (const p of this.souls) if (d(p) < e) { e = d(p); q = p; } if (q) { this.near = { q }; return; } this.near = null; for (const p of this.o.folk?.() ?? []) if (d(p) < e) { e = d(p); this.near = { hail: p.n }; p.hold(); }
  }
  private show() {
    const n = this.near, busy = this.o.busy(), t = busy === 'fiche' ? 'Fermer' : !n || busy ? '' : 'l' in n ? n.l.label : 'q' in n ? `Parler à ${n.q.name}` : 'Saluer'; this.act.hidden = !t; this.act.classList.toggle('bas', !!busy); if (t) txt(this.act, `${label('KeyE')}   ${t}`); this.say.hidden = this.bubble <= 0 || !!busy; this.help.hidden = this.tip <= 0 || !!busy;
  }
  /** Noms des lieux au loin, posés sur l'image. */
  names(cam: THREE.PerspectiveCamera) { for (const { e, l } of this.marks) { const d = Math.hypot(l.s - this.s, l.f - this.f); V.set(this.o.hv.at.x + l.s, this.ground.y(l.s, l.f) + 3.4 + d * 0.03, this.o.hv.at.z + l.f).project(cam); const x = (V.x * 0.5 + 0.5) * view.W, y = (0.5 - V.y * 0.5) * view.H, on = !this.o.busy() && V.z < 1 && d > l.r && d < 130 && x > 40 && x < view.W - 40 && y > 60 && y < view.H - 60; if (e.hidden === on) e.hidden = !on; if (on) { e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; e.style.opacity = String(clamp(1.35 - d / 110, 0.35, 1)); } } }
  /** Dessine le personnage, les gens des lieux et les anciens. */
  draw(T: Troupe, t: number, eye: THREE.Vector3) {
    const at = this.o.hv.at, put = (s: number, f: number, y: number, h0: number, L: ReturnType<typeof look>, c: ReturnType<Troupe['step']>) => { o3.position.set(at.x + s, y, at.z + f); /* les modèles regardent vers -z */ o3.rotation.set(0, -h0, 0); o3.scale.setScalar(1); o3.updateMatrix(); T.add(o3.matrix, L, c, c, o3.position.distanceTo(eye)); }, me = look(0, 'chef', 0), fast = this.v > 5; put(this.s, this.f, this.y, this.h, me, this.vy !== 0 ? T.step(me.who, 'Jump_Idle', t, true) : this.v > 0.25 ? T.step(me.who, fast ? 'Run' : 'Walk', this.walk / (fast ? 3.4 : 1.7), true) : T.step(me.who, 'Idle', t * 0.5, true));
    const turn = (s: number, f: number, h0: number) => (Math.hypot(this.s - s, this.f - f) < 6 ? Math.atan2(this.s - s, f - this.f) : h0); for (const l of this.o.places) if (l.who) { const L = look(0, l.who.role ?? 'officier', l.who.n), d = Math.hypot(this.s - l.s, this.f - l.f); put(l.s, l.f, this.ground.y(l.s, l.f), turn(l.s, l.f, l.who.h), L, T.step(L.who, d < 12 && d > l.r ? 'Wave' : 'Idle', t * 0.5 + l.who.n * 0.3, true)); }
    for (const q of this.souls) { const L = look(0, 'matelot', q.n); put(q.s, q.f, this.ground.y(q.s, q.f), turn(q.s, q.f, q.h), L, T.step(L.who, 'Idle', t * 0.5 + q.n * 0.41, true)); }
  }
  /** Caméra derrière l'épaule ; se rapproche devant un mur. Rend la place du personnage. */
  camera(cam: THREE.PerspectiveCamera): THREE.Vector3 {
    const at = this.o.hv.at, cp = Math.cos(this.pitch); D.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); const x = this.s + Math.cos(this.yaw) * 0.85, z = this.f + Math.sin(this.yaw) * 0.85, y = this.y + 1.85; let d = this.want; for (let t = 0.3; t <= this.want; t += 0.15) { const s = x - D.x * t, f = z - D.z * t, q = y - D.y * t; if ((this.ground.solid(s, f) && q < this.ground.y(s, f) + 4.5) || q < this.ground.y(s, f) + 0.2) { d = Math.max(0.5, t - 0.3); break; } } this.dist = d < this.dist ? d : damp(this.dist, d, 4, this.dt || 0.016);
    cam.position.set(at.x + x, y, at.z + z).addScaledVector(D, -this.dist); M4.lookAt(cam.position, V.copy(cam.position).add(D), UP); cam.quaternion.setFromRotationMatrix(M4); cam.fov = 60; cam.near = 0.15; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return V.set(at.x + this.s, this.y, at.z + this.f);
  }
}
