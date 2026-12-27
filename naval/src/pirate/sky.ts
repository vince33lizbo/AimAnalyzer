// Mode pirate, vue du ciel : regarder la bataille d'en haut, s'y déplacer, suivre un navire, ralentir ou accélérer, et lire ce qui se passe.
// Sert au spectateur (l'ordinateur joue les deux camps) comme au joueur, qui laisse alors la barre à son second. Les histoires sont dans tales.ts.
import './sky.css';
import * as THREE from 'three';
import { btn, h, keyName, txt } from '../ui/dom';
import { pt, view } from '../ui/view';
import { TAU, clamp, damp, lerp, smooth, wrapPi } from '../sim/core';
import { U } from '../render/glsl';
import type { Pirate } from './game';
import { condition } from './pc';
import { AI, type PShip } from './sim';
import { Chronicle, type Line, type Plan, captain, hasCaptain } from './tales';

/** Distance de l'œil au point regardé (m), et vitesses proposées. */
export const RANGE = { near: 42, far: 1500 }, SPEEDS = [0.25, 1, 2, 4] as const;
/** Temps de calcul de la simulation par image (ms) : au-delà, l'accéléré ralentit plutôt que l'image. */
const BUDGET = 11;
/** Angle de la caméra sous l'horizon : rasant de près, presque à la verticale de très haut. */
export const slope = (d: number) => lerp(0.36, 1.22, smooth(Math.log(RANGE.near), Math.log(1100), Math.log(d)));
/** Secondes d'affichage d'une phrase. */
export const reading = (l: Line) => 1.9 + l.t.length * 0.034 + l.lvl * 0.5;
/** Phrase suivante : le temps fort d'abord ; les détails trop vieux sont oubliés. */
export function nextLine(q: Line[], now: number): Line | null { for (let i = q.length - 1; i >= 0; i--) if (q[i].lvl < 2 && now - q[i].time > (q[i].lvl ? 16 : 7)) q.splice(i, 1); if (!q.length) return null; const i = q.findIndex(l => l.lvl === 2); return q.splice(i < 0 ? 0 : i, 1)[0]; }
const V = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
interface Tag { e: HTMLElement; n: HTMLElement; b: HTMLElement; s: PShip; x: number; y: number }
export class Sky {
  on = false; /** temps qui passe : 0 fige la scène, la caméra reste libre */ speed = 1; auto = false; follow: PShip | null = null; yaw = 0; dist = 400; chron: Chronicle | null = null;
  private x = 0; private z = 0; private gx = 0; private gz = 0; private gd = 400; private tilt = 0; private shot = 0; private wide = true; private now: Line | null = null; private left = 0; private queue: Line[] = []; private seen = 0; private tick = 0; private t = 0; private titleT = 0; private overT = 0; private done = false; private before = 1;
  private el: HTMLElement; private pad: HTMLElement; private E: Record<string, HTMLElement> = {}; private tags: Tag[] = []; private ptr = new Map<number, { x: number; y: number }>(); private moved = 0; private turn = false; private keys = new Set<string>();
  constructor(private g: Pirate) {
    const E = this.E, b = (l: string, f: () => void, cls = '') => h('button' + cls, { type: 'button', onclick: f }, l);
    this.el = h('div.ciel', { hidden: true }, (this.pad = h('div.cpad')), (E.tags = h('div.ctags')), h('div.cg', {}, (E.back = b('Reprendre la barre', () => this.leave(), '.cret')), (E.score = h('div.cscore', {}, (E.n0 = h('b.pi')), (E.n1 = h('b.ro')), (E.n2 = h('b.ha')))), (E.goal = h('div.cscore.cbut', { hidden: true }))), (E.pz = b('II', () => g.pause(true), '.cpz')),
      (E.card = h('div.cfiche', { hidden: true }, (E.cn = h('b')), (E.cc = h('span')), (E.cs = h('em')))), (E.cap = h('button.cdit', { type: 'button', hidden: true, onclick: () => { const s = this.now?.at; if (s && !s.gone) { this.auto = false; this.track(s); } } })),
      h('div.cbas', {}, (E.auto = b('Caméra auto', () => { this.auto = !this.auto; this.shot = 0; if (!this.auto) this.follow = null; })), h('div.cvit', {}, ...SPEEDS.map((v, i) => (E['v' + i] = b(['Ralenti', '×1', '×2', '×4'][i], () => { this.speed = v; }))))),
      (E.title = h('div.ctitre', { hidden: true }, (E.th = h('h2')), (E.tp = h('p')))), (E.end = h('div.pan.cfin', { hidden: true })));
    g.hud.el.append(this.el); const P = this.pad;
    P.addEventListener('pointerdown', e => { g.g.audio.start(); this.titleT = Math.min(this.titleT, 0.01); const q = pt(e); P.setPointerCapture(e.pointerId); if (!this.ptr.size) { this.moved = 0; this.turn = e.button === 2; } else this.moved = 99; this.ptr.set(e.pointerId, q); });
    P.addEventListener('pointermove', e => { const a = this.ptr.get(e.pointerId); if (!a) return; const q = pt(e), dx = q.x - a.x, dy = q.y - a.y, o = [...this.ptr].find(([id]) => id !== e.pointerId)?.[1]; this.moved += Math.abs(dx) + Math.abs(dy); if (this.moved < 7) return; if (o) { const l0 = Math.hypot(a.x - o.x, a.y - o.y), l1 = Math.hypot(q.x - o.x, q.y - o.y), r = wrapPi(Math.atan2(q.y - o.y, q.x - o.x) - Math.atan2(a.y - o.y, a.x - o.x)); this.yaw -= r; this.zoom(l0 / Math.max(20, l1), true); this.slide(dx / 2, dy / 2); } else if (this.turn) { this.auto = false; this.yaw += dx * 0.005; this.tilt = clamp(this.tilt + dy * 0.004, -0.7, 0.7); } else this.slide(dx, dy); a.x = q.x; a.y = q.y; });
    const up = (e: PointerEvent) => { const a = this.ptr.get(e.pointerId); this.ptr.delete(e.pointerId); if (a && this.moved < 7 && e.type === 'pointerup' && !this.ptr.size) this.tap(a.x, a.y); }; P.addEventListener('pointerup', up); P.addEventListener('pointercancel', up); P.addEventListener('contextmenu', e => e.preventDefault());
    this.el.addEventListener('wheel', e => { if (!this.on || g.paused) return; e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaMode ? e.deltaY * 33 : e.deltaY, -240, 240) * 0.0016)); }, { passive: false }); addEventListener('blur', () => this.keys.clear());
  }
  get tips() { return view.touch ? 'Glissez pour vous déplacer, pincez pour zoomer, tournez deux doigts pour pivoter. Touchez un navire pour le suivre.' : `Glissez pour vous déplacer, molette pour zoomer, clic droit pour pivoter, clic sur un navire pour le suivre. Espace fige la scène, 1 à 4 règlent la vitesse, ${keyName('KeyC')} rend la caméra à l’ordinateur, ${keyName('KeyT')} passe au navire suivant.`; }
  // ------- Entrer et sortir -------
  /** Spectateur (`plan` : histoire inventée, ou nul pour la grande bataille), ou joueur qui monte voir la bataille. */
  open(plan: Plan | null = null) {
    const g = this.g, p = g.p, alone = !!g.c.watch, E = this.E; if (this.on || g.result || g.foot?.on || (!alone && !p.alive)) return; this.on = true; this.speed = 1; this.auto = alone; this.follow = null; this.queue = []; this.now = null; this.left = 0; this.seen = 0; this.overT = 0; this.done = false; this.shot = 0; this.wide = false; this.tilt = 0; this.t = 0; this.keys.clear(); this.ptr.clear();
    g.zoom = false; g.helm.x = 0; g.helm.keyL = g.helm.keyR = false; g.lock = null; this.yaw = alone ? 0 : g.yaw; this.x = this.gx = p.pos.x; this.z = this.gz = p.pos.z; this.dist = alone ? 620 : 70; this.gd = 420;
    if (!alone) { /* le second prend la barre, sans changer la solidité du navire */ const { guard, lag } = p; if (g.war) g.war.crew(p); else p.ai = new AI(1.7, g.w.rng); p.guard = guard; p.lag = lag; }
    this.chron = g.tale ?? new Chronicle(g.w, g.c.seed, { venge: alone, duel: alone, traitor: alone && g.c.seed % 2 === 0 }); this.chron.onTurn = s => g.view.turned(s); g.view.all = true; g.g.engine.reflTop = 140;
    g.hud.el.classList.add('ciel-on'); this.el.hidden = false; E.back.hidden = alone; E.end.hidden = E.card.hidden = E.cap.hidden = true; this.titleT = 0; E.title.hidden = true; if (alone) { txt(E.th, plan?.title ?? g.quest?.title ?? 'La grande bataille'); txt(E.tp, plan?.intro ?? (g.quest ? `${g.quest.intro} ${g.quest.goal}.` : 'Deux flottes entières, aucun joueur.')); E.title.hidden = false; this.titleT = 8; } else this.heard('Votre second tient la barre.', 1); this.el.classList.toggle('fin', false);
  }
  /** Le joueur reprend la barre. */
  leave() { const g = this.g, p = g.p; if (!this.on || g.c.watch) return; this.close(); if (p.alive) { p.ai = null; p.repair = false; if (p.sail < 0.5) p.sail = 0.5; } g.yaw = p.heading + 0.4; g.pitch = 0.06; g.g.audio.ui('clic'); }
  /** Ferme la vue sans toucher aux navires. */
  close() { if (!this.on) return; this.on = false; this.chron = null; this.follow = null; this.g.view.all = false; this.g.g.engine.reflTop = 1500; this.g.g.engine.post.hit = 0; this.g.hud.el.classList.remove('ciel-on'); this.el.hidden = true; }
  /** Annonces du jeu (renforts, temps qu'il fait) : elles entrent dans le récit. */
  heard(m: string, lvl: number) { this.queue.push({ t: /[.!?]$/.test(m) ? m : m + '.', lvl: lvl > 1 ? 1 : (lvl as 0 | 1), at: null, time: this.chron?.time ?? 0 }); }
  // ------- Commandes -------
  /** Mètres au sol par pixel d'écran, au centre. */
  private get scale() { return (2 * this.dist * Math.tan((this.g.g.engine.cam.fov * Math.PI) / 360)) / view.H; }
  private get el0() { return clamp(slope(this.dist) + this.tilt, 0.2, 1.5); }
  private slide(dx: number, dy: number) { this.auto = false; this.follow = null; const k = this.scale, f = (dy * k) / Math.max(0.35, Math.sin(this.el0)), s = -dx * k, c = Math.cos(this.yaw), n = Math.sin(this.yaw); this.gx = clamp(this.gx + n * f + c * s, -2600, 2600); this.gz = clamp(this.gz - c * f + n * s, -2600, 2600); this.x = this.gx; this.z = this.gz; }
  private zoom(k: number, snap = false) { this.auto = false; this.gd = clamp(this.gd * k, RANGE.near, RANGE.far); if (snap) this.dist = this.gd; }
  private track(s: PShip) { this.follow = s; this.gd = Math.min(this.gd, 60 + s.spec.L * 3.4); this.g.g.audio.ui('clic'); }
  /** Navire sous le doigt, ou son nom, avec une bonne marge. */
  private tap(x: number, y: number) { const cam = this.g.g.engine.cam; let b: PShip | null = null, bd = view.touch ? 46 : 32; for (const s of this.g.w.ships) { if (s.lost) continue; V.copy(s.pos).setY(s.pos.y + s.spec.D + 4).project(cam); if (V.z > 1) continue; const px = (V.x * 0.5 + 0.5) * view.W, py = (0.5 - V.y * 0.5) * view.H, t = this.tags.find(t => !t.e.hidden && t.s === s), d = Math.min(Math.hypot(px - x, py - y) - Math.min(60, (s.spec.L * 0.4) / this.scale), t && Math.abs(t.x - x) < 60 && Math.abs(t.y + 9 - y) < 16 ? 0 : 99); if (d < bd) { bd = d; b = s; } } if (b) { this.auto = false; this.track(b); } }
  /** Rend vrai si la touche a servi. */
  key(c: string, down: boolean): boolean {
    if (this.g.paused) return false; if (/^(Arrow(Up|Down|Left|Right)|Key[WASDQE])$/.test(c)) { if (down) this.keys.add(c); else this.keys.delete(c); return true; } if (!down) return false; if (/^Digit[1-4]$/.test(c)) this.speed = SPEEDS[+c[5] - 1]; else if (c === 'Space') { if (this.speed) { this.before = this.speed; this.speed = 0; } else this.speed = this.before; } else if (c === 'KeyC') { this.auto = !this.auto; this.shot = 0; } else if (c === 'KeyO') this.leave(); else if (c === 'KeyT') { const L = this.g.w.ships.filter(s => s.alive && !s.out).sort((a, b) => (b.spec.tier ?? 0) - (a.spec.tier ?? 0) || a.id - b.id); if (L.length) { this.auto = false; this.track(L[(L.indexOf(this.follow!) + 1) % L.length]); } } else return false; return true;
  }
  // ------- Boucle -------
  frame(real: number, t0: number) {
    const g = this.g, w = g.w, C = this.chron!, e = g.g.engine, dt = g.paused ? 0 : Math.min(0.2, real * this.speed); this.t += real; g.foot?.before(); w.tally.me = null; /* le second commande : rien n'est au compte du joueur */
    if (dt) { g.env.step(dt); g.wx.step(dt); if (this.speed < 1) w.step(dt); /* au ralenti, petits pas : le mouvement reste coulé */ else { const s0 = performance.now(); for (let q = dt; q > 1e-5 && (q === dt || performance.now() - s0 < BUDGET); q -= 0.05) w.advance(Math.min(q, 0.05)); } }
    for (const q of g.wx.cues) this.heard(q.msg, q.lvl); g.wx.cues.length = 0; g.view.events(w.events); w.events.length = 0; for (const n of w.notes) C.hear(n); w.notes.length = w.oops.length = w.reaped.length = 0; g.foot?.step(dt); if (g.war || !g.tale) g.rules(dt); if (dt) C.step(dt); if (!this.on) return;
    for (; this.seen < C.lines.length; this.seen++) if (!this.done) this.queue.push(C.lines[this.seen]); this.tell(real); this.camera(real); const cam = e.cam, F = V.set(this.x, 0, this.z).clone();
    g.view.focus = this.follow; g.view.me = g.p; g.view.update(dt, cam.position); g.view.ropes.update(cam.position); g.foot?.draw(dt); g.rich?.frame(dt); g.storm?.update(dt, cam.position); g.g.view.update(dt, F); g.view.wakes(cam.position); cam.updateMatrixWorld();
    try { g.g.audio.update(cam, g.env, false, false, real); } catch { /* le son ne doit jamais bloquer l'image */ } e.post.hit = 0; e.render(g.env.time, Math.max(dt, 1e-4), F, clamp(this.dist * 1.6, 700, 1500)); this.draw(real); const T = g.tale; if (T?.over && !this.done && !g.paused && (this.overT += real) > 3.2) this.epilogue(); g.g.pulse(real, performance.now() - t0);
  }
  private tell(dt: number) {
    if (this.titleT > 0 && (this.titleT -= dt) <= 0) this.titleT = 0; const E = this.E; E.title.hidden = this.titleT <= 0; if (this.titleT > 0) return; const hot = !!this.now && this.now.lvl < 2 && this.queue.some(l => l.lvl === 2); if ((this.left -= dt) > (hot ? reading(this.now!) - 1.4 : 0)) return; const l = nextLine(this.queue, this.chron!.time); if (!l) { if (this.left < 0) { this.now = null; E.cap.hidden = true; } return; } this.now = l; this.left = reading(l); txt(E.cap, l.t); E.cap.className = 'cdit l' + l.lvl; E.cap.hidden = false; E.cap.style.animation = 'none'; void E.cap.offsetWidth; E.cap.style.animation = ''; if (this.auto && l.at && l.lvl) { this.follow = l.at; this.wide = false; this.gd = l.lvl > 1 ? 125 : 165; this.shot = reading(l) + 2.5; }
  }
  /** Plan suivant de la caméra automatique : vue d'ensemble, puis là où ça chauffe. */
  private direct(dt: number) {
    if ((this.shot -= dt) > 0) return; const L = this.g.w.ships.filter(s => s.alive && !s.out); if (!L.length) return; this.wide = !this.wide; this.shot = this.wide ? 8 : 11; if (this.wide) { this.follow = null; return; } const now = this.g.w.time, heat = (s: PShip) => (s.spec.L / 30) * (now - s.lastHit < 6 ? 2 : 0.6) * (s === this.chron!.star ? 1.6 : 1) * (s === this.follow ? 0.3 : 1) * (0.7 + Math.random() * 0.6); this.follow = L.reduce((a, b) => (heat(a) > heat(b) ? a : b)); this.gd = 110 + this.follow.spec.L * 1.6;
  }
  private camera(dt: number) {
    const g = this.g, e = g.g.engine, cam = e.cam, K = this.keys, on = (...k: string[]) => +k.some(c => K.has(c)); if (this.auto) { this.direct(dt); this.yaw += dt * 0.035; }
    if (this.auto && this.wide) { /* cadre tout le monde */ const L = g.w.ships.filter(s => s.alive && !s.out); if (L.length) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const s of L) { a = Math.min(a, s.pos.x); b = Math.max(b, s.pos.x); c = Math.min(c, s.pos.z); d = Math.max(d, s.pos.z); } this.gx = (a + b) / 2; this.gz = (c + d) / 2; this.gd = clamp(Math.max(b - a, d - c) * 1.12 + 70, 240, 1150); } }
    if (this.follow) { const s = this.follow; if (s.gone || (s.lost && s.lostT > 9)) this.follow = null; else { /* on garde un peu de son adversaire dans l'image */ const T = s.ai?.target, k = T?.alive && T.pos.distanceTo(s.pos) < 260 ? 0.3 : 0; this.gx = lerp(s.pos.x, T?.pos.x ?? 0, k); this.gz = lerp(s.pos.z, T?.pos.z ?? 0, k); } }
    const mx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), my = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), q = on('KeyE') - on('KeyQ'); if (mx || my) this.slide(-mx * dt * view.H * 0.8, my * dt * view.H * 0.8); if (q) { this.auto = false; this.yaw += q * dt * 1.3; } this.yaw = (this.yaw + TAU) % TAU;
    this.x = damp(this.x, this.gx, 2.4, dt); this.z = damp(this.z, this.gz, 2.4, dt); this.dist = Math.exp(damp(Math.log(this.dist), Math.log(this.gd), this.auto ? 1.5 : 6, dt)); const el = this.el0, d = this.dist, y0 = 3, P = D.set(this.x - Math.sin(this.yaw) * d * Math.cos(el), y0 + d * Math.sin(el), this.z + Math.cos(this.yaw) * d * Math.cos(el)); if (!g.w.land.empty) P.y = Math.max(P.y, -g.w.land.depth(P.x, P.z) + 12); P.y = Math.max(P.y, g.env.ocean.height(P.x, P.z, 1) + 3);
    cam.position.copy(P); M.lookAt(P, V.set(this.x, y0, this.z), UP); cam.quaternion.setFromRotationMatrix(M); cam.fov = 45; cam.near = clamp(d * 0.02, 0.35, 12); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); g.yaw = this.yaw;
    U.uUnder.value = 0; e.hs = g.env.ocean.hs; e.shadowAt.set(this.x, 0, this.z); e.shadowR = clamp(d * 0.6, 60, view.touch ? 190 : 330); e.post.view = 0; e.post.fade = 1;
  }
  // ------- Affichage -------
  private draw(dt: number) {
    this.names(); if ((this.tick -= dt) > 0) return; this.tick = 0.15; const g = this.g, E = this.E, C = this.chron!, n = (k: 0 | 1) => (g.war ? g.war.left(k) : C.up(k).length); txt(E.n0, `Pirates ${n(0)}`); txt(E.n1, `${n(1)} Roi`); txt(E.n2, g.c.hunt ? `${g.war!.left(2)} Harponneurs` : ''); E.goal.hidden = !g.quest; if (g.quest) txt(E.goal, `${g.quest.progress}, ${g.quest.clock}`); SPEEDS.forEach((v, i) => E['v' + i].classList.toggle('on', this.speed === v)); E.auto.classList.toggle('on', this.auto);
    const s = this.follow, on = !!s && this.titleT <= 0 && !this.done; E.card.hidden = !on; if (on && s) { txt(E.cn, s.name); E.card.className = 'cfiche ' + ['pi', 'ro', 'ha'][s.side]; txt(E.cc, [s.side < 2 && hasCaptain(s.spec.id) ? captain(s).replace(/^./, c => c.toUpperCase()) : '', `${s.gunsOk} canon${s.gunsOk > 1 ? 's' : ''}`, `${Math.max(0, Math.round(s.crew))} marins`].filter(Boolean).join(', ')); const [t, c] = condition(s); const say = s.alive && s.ai && !(s.health < 0.3) ? s.ai.intent(null) : ''; txt(E.cs, say ? say[0].toUpperCase() + say.slice(1) : t); E.cs.className = c; }
  }
  /** Noms des grands navires, sans chevauchement ; l'état se lit à la barre sous le nom. */
  private names() {
    const g = this.g, cam = g.g.engine.cam, S = g.w.ships.filter(s => s.alive && !s.out && ((s.spec.tier ?? 0) > 0 || s === this.follow || s === g.p || /^Marchand/.test(s.name))).sort((a, b) => +(b === g.p) - +(a === g.p) || +(b === this.follow) - +(a === this.follow) || +(b === this.chron!.star) - +(a === this.chron!.star) || b.spec.L - a.spec.L), max = view.touch ? 9 : 16, used: [number, number][] = []; let n = 0;
    if (this.dist < 1200) for (const s of S) { if (n >= max) break; V.set(s.pos.x, s.pos.y + s.spec.D, s.pos.z).project(cam); if (V.z > 1 || Math.abs(V.x) > 0.96 || Math.abs(V.y) > 0.9) continue; const x = (V.x * 0.5 + 0.5) * view.W, y = (0.5 - V.y * 0.5) * view.H + clamp((s.spec.L * 0.5) / this.scale, 9, 60); if (used.some(u => Math.abs(u[0] - x) < 118 && Math.abs(u[1] - y) < 24)) continue; used.push([x, y]); let t = this.tags[n]; if (!t) { const nm = h('b'), b = h('i'), e = h('div', {}, nm, b); this.tags.push((t = { e, n: nm, b, s, x, y })); this.E.tags.append(e); } t.s = s; t.x = x; t.y = y; t.e.hidden = false; t.e.className = ['pi', 'ro', 'ha'][s.side] + (s === this.follow ? ' on' : '') + (s === g.p && !g.c.watch ? ' moi' : ''); t.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateX(-50%)`; txt(t.n, s === g.p && !g.c.watch ? `${s.name}, votre navire` : s.name); const k = clamp(s.health, 0, 1); t.b.style.width = `${Math.round(k * 46)}px`; t.b.className = k < 0.35 ? 'bas' : ''; n++; }
    for (; n < this.tags.length; n++) this.tags[n].e.hidden = true;
  }
  /** Bilan : la fin de l'histoire et ses temps forts. */
  epilogue() {
    if (this.done) return; this.done = true; const g = this.g, C = this.chron!, P = this.E.end, o = C.over ?? g.quest?.over ?? { title: g.result?.win ? 'Les pirates l’emportent' : 'La marine du roi l’emporte', text: `La grande bataille a duré ${Math.max(1, Math.round(C.time / 60))} minutes.`, side: null }, T = C.best, L = T.length > 6 ? [...T.slice(0, 2), ...T.slice(-4)] : T; this.now = null; this.queue = []; this.E.cap.hidden = true;
    P.replaceChildren(h('h2', {}, o.title), h('p', {}, o.text), h('div.cmom', {}, ...L.map(l => h('div', {}, h('span', {}, `${Math.floor(l.time / 60)}:${String(Math.floor(l.time % 60)).padStart(2, '0')}`), h('span', {}, l.t)))), btn(g.tale ? 'Une autre histoire' : 'Une autre bataille', () => g.hud.again(), { className: 'go' }), h('div.cdeux', {}, btn('Statistiques', () => { P.hidden = true; g.hud.stats(() => { P.hidden = false; }); }), btn('Continuer à regarder', () => { P.hidden = true; this.el.classList.remove('fin'); }), btn('Quitter', () => g.onQuit()))); P.hidden = false; this.el.classList.add('fin');
  }
}
