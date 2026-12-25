// Mode pirate : partie, caméra, visée, commandes. Emprunte au jeu son moteur d'image, sa mer, son ciel et ses sons.
import { view } from '../ui/view'; import * as THREE from 'three';
import './pirate.css';
import type { Game } from '../game/game';
import type { WeatherId } from '../game/session';
import type { World } from '../sim/world';
import { TAU, clamp, damp, smooth, wrapPi } from '../sim/core';
import { U } from '../render/glsl';
import { AI, AMMO, type Aim, type Ammo, MORTAR, PShip, PWorld, pick } from './sim';
import { pdeck } from './specs';
import { CORSAIRS, ROYALS } from './fleet';
import { REACH, gap } from './rope';
import { Armada } from './war';
import { place } from './bout';
import { PView } from './view';
import { PHud } from './hud';
import { paint } from './style';
import { Foot } from './foot';
export type Fight = 'guerre' | 'duel' | 'embuscade' | 'bataille' | 'vagues';
export const FIGHTS: Record<Fight, { name: string; desc: string }> = { guerre: { name: 'Guerre totale', desc: 'Les grands navires de l’histoire au milieu d’une nuée de petits bateaux. Donnez les ordres, et prenez un autre navire si le vôtre coule.' }, duel: { name: 'Duel', desc: 'Un contre un, à armes égales.' }, embuscade: { name: 'Embuscade', desc: 'Seul contre deux navires du roi.' }, bataille: { name: 'Bataille rangée', desc: 'Trois pirates contre quatre navires du roi.' }, vagues: { name: 'Vagues', desc: 'Ils reviennent, toujours plus gros. Réparations entre deux vagues.' } };
export interface PConfig { ship: string; fight: Fight; diff: number; hour: number; weather: WeatherId; isles: boolean; seed: number; /** navires en ligne par camp, guerre totale seulement */ line?: number }
/** Par difficulté : dispersion des tirs du roi, lenteur à recharger, part des dégâts subie par le joueur. */
const SKILL = [2.6, 1.7, 1.05], LAG = [1.7, 1.3, 1], GUARD = [0.35, 0.5, 0.8]; const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
export class Pirate {
  /** réglages de caméra tenus par le mode ordinateur (pc.ts) : angle normal et de la longue-vue, recul, rayon d'ombre au moins, vue à la roue de 0 à 1 */ lens = { base: 55, fov: 20, far: 1, shadow: 0, helm: 0 }; /** après la mise à jour des maquettes, avant l'image */ onView: (() => void) | null = null;
  /** guerre totale en cours */ war: Armada | null = null; /** pirates à pied : ordinateur seulement, nul sur téléphone */ foot: Foot | null = null;
  active = false; /** mise en place en cours : rien ne se dessine */ loading = false; paused = false; c!: PConfig; env!: World; w!: PWorld; view!: PView; p!: PShip; hud: PHud; ammo: Ammo = 'boulet'; yaw = 0; pitch = 0.05; zoom = false; wave = 0; result: { win: boolean; t: number; taken: number } | null = null; endT = 0; helm = { x: 0, keyL: false, keyR: false };
  /** ce que désigne la croix : navire, point, nom de la partie visée */ aim: Aim & { part: string; d: number } = { ship: null, x: 0, y: 0, f: 0, part: '', d: 0 }; lock: PShip | null = null; private lockB = 0; private lockE = 0; private touchT = 0; private last = 0; private foc = new THREE.Vector3(); private mix = 0; private fov = 55; private nextWave = 0; private taken = new Set<number>(); private oopsT = 0; private safe = true; private wallT = 0; /** carcasse qui barre l'angle de tir */ shut: PShip | null = null; /** vue dégagée pour viser, 0 à 1 */ private sight = 0;
  constructor(public g: Game, public onQuit: () => void) { this.hud = new PHud(this); addEventListener('keydown', e => this.key(e, true), true); addEventListener('keyup', e => this.key(e, false), true); addEventListener('blur', () => { this.helm.keyL = this.helm.keyR = false; }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.active && !this.result) this.pause(true); }); }
  // ------- Mise en place -------
  async start(c: PConfig, progress: (p: number, t: string) => void) { this.loading = true; try { await this.setup(c, progress); } finally { this.loading = false; } }
  private async setup(c: PConfig, progress: (p: number, t: string) => void) {
    const tick = () => new Promise(r => setTimeout(r, 30)), g = this.g; this.c = c; progress(0.2, 'On hisse les voiles'); await tick(); const P = place(c); this.env = P.env; this.w = P.w;
    progress(0.5, 'On charge les canons'); await tick(); this.wave = 0; this.result = null; this.endT = 0; this.taken.clear(); this.ammo = 'boulet'; this.zoom = false; this.lock = null; this.helm = { x: 0, keyL: false, keyR: false }; this.p = this.w.add(c.ship, 0, CORSAIRS.find(s => s.id === c.ship)?.name ?? 'La Murène', 0, 190, 0); this.war = null; this.p.guard = GUARD[c.diff] * (c.fight === 'duel' ? 1 : 0.75); this.p.u = 5; const i = this.p.spec.tier ?? 2, foe = (t: number, x: number, z: number) => this.foe(t, x, z);
    if (c.fight === 'guerre') this.war = new Armada(this, c.ship); else if (c.fight === 'duel') foe(i, 90, -160); else if (c.fight === 'embuscade') { foe(i, 130, -170); foe(i - 1, -140, -200); } else if (c.fight === 'bataille') { for (const [k, x] of [[0, -110], [1, 110]] as const) { const L = CORSAIRS.filter(s => s.id !== c.ship && Math.abs(s.tier! - clamp(i - k, 0, 3)) < 1), S = L[k % L.length] ?? CORSAIRS[k + 1], a = this.w.add(S.id, 0, S.name, x, 230, 0); a.ai = new AI(1.5, this.w.rng); a.u = 5; } foe(i, 0, -230); foe(i, 130, -260); foe(i - 1, -130, -260); foe(i - 1, 250, -230); } else this.spawn();
    this.yaw = this.p.heading + 0.5; this.pitch = 0.06; this.mix = 0; this.foc.copy(this.p.pos); g.audio.hush(); g.audio.alarm(null); paint(true); g.stage(P.env, P.sky, P.sea); this.own = new Set(g.view.root.children); g.guest = this; this.view = new PView(g.view, this.w, g.audio, (x, z) => this.env.ocean.height(x, z, 1)); this.foot?.dispose(); this.foot = view.touch ? null : new Foot(this); progress(0.85, 'Pavillon noir en tête de mât'); await tick(); this.paused = false; g.audio.paused = false; g.audio.timeScale = 1; g.audio.apply(); this.last = performance.now(); this.camera(0.016); /* mâts brisés, éclats et boulets partagent les matériaux déjà en scène : tout est prêt avant le premier tir */ await g.engine.prepare(); progress(1, 'Sus à l’ennemi'); await tick(); this.active = true; this.last = performance.now(); this.hud.show(true); this.hud.say(this.war ? 'Guerre totale !' : c.fight === 'vagues' ? 'Première vague !' : 'Navire en vue !', 1);
  }
  /** Un navire du roi de la force voulue, 0 à 4. */
  private foe(tier: number, x: number, z: number) { const n = this.w.ships.filter(s => s.side === 1).length + this.taken.size, T = ROYALS.filter(s => s.tier === clamp(tier, 0, 4)), S = T[(n + this.c.seed) % T.length], h = Math.atan2(this.p.pos.x - x, -(this.p.pos.z - z)), s = this.w.add(S.id, 1, S.name, x, z, h + 0.5); s.u = 5; s.lag = LAG[this.c.diff]; s.ai = new AI(SKILL[this.c.diff], this.w.rng); return s; }
  private spawn() { const k = ++this.wave, L = [[0], [1], [1, 0], [2], [2, 1], [3], [3, 1], [3, 2]], l = k <= L.length ? L[k - 1] : k % 3 ? [3, 3, 2].slice(0, 2 + (k % 2)) : [4]; const a = this.w.rng.range(0, TAU); l.forEach((id, i) => { let x = 0, z = 0; for (let q = 0; q < 14; q++) { const b = a + q * 0.45 + i * 0.35; x = this.p.pos.x + Math.sin(b) * 330; z = this.p.pos.z - Math.cos(b) * 330; if (this.w.land.empty || this.w.land.depth(x, z) > 9) break; } this.foe(id, x, z); }); }
  /** Prend la barre d'un autre navire de la flotte. */
  board(s: PShip) { s.ai = null; s.repair = false; s.lag = 1; s.guard = GUARD[this.c.diff] * 0.75; if (s.sail < 0.5) s.sail = 0.5; this.p = s; this.lock = null; this.zoom = false; this.yaw = s.heading + 0.5; this.pitch = 0.06; this.mix = 0; this.foc.copy(s.pos); this.g.audio.ui('clic'); this.foot?.moved(); }
  /** Le moteur d'image change de qualité en pleine partie : les maquettes quittent l'ancienne scène, puis rejoignent la nouvelle. */
  leave() { this.held = this.g.view.root.children.filter(o => !this.own.has(o)); for (const o of this.held) o.removeFromParent(); }
  async enter() { const v = this.g.view; paint(true); this.own = new Set(v.root.children); this.view.move(v); v.root.add(...this.held); this.held = []; this.camera(0.016); await this.g.engine.prepare(); this.last = performance.now(); }
  private own = new Set<THREE.Object3D>(); private held: THREE.Object3D[] = [];
  stop() { this.g.guest = null; paint(false); this.foot?.dispose(); this.foot = null; this.war = null; this.active = false; this.hud.show(false); this.view?.dispose(); U.uUnder.value = 0; this.g.engine.post.hit = 0; }
  pause(b: boolean) { if (!this.active) return; this.paused = b; this.g.audio.paused = b; this.g.audio.apply(); this.hud.menu(b); this.helm.x = 0; }
  // ------- Commandes -------
  /** Bord vers lequel on regarde : 1 tribord, 0 bâbord. */ get beam(): 0 | 1 { return Math.sin(this.yaw - this.p.heading) >= 0 ? 1 : 0; }
  fire() {
    if (this.foot?.on) { this.foot.strike(); return; }
    const p = this.p, w = this.w; if (this.paused || !p.alive) return; const q = this.beam, n = w.broadside(p, q, { ...this.aim }, this.ammo, this.zoom ? 0.75 : 1); if (n) return; const bord = q ? 'tribord' : 'bâbord'; if (!p.guns.some(g => g.ok && (g.s === q || g.m))) this.hud.say(`Plus un canon à ${bord}`, 2); else if (!p.ready(q)) this.hud.say(`On recharge à ${bord}`, 0); else if (p.mortars && this.aim.ship && this.aim.ship.pos.distanceTo(p.pos) < MORTAR.min) this.hud.say(`Trop près pour les mortiers : reculez à ${MORTAR.min} m`, 0); else if (p.mortars && this.aim.ship && this.aim.ship.pos.distanceTo(p.pos) > MORTAR.max) this.hud.say(`Trop loin : les mortiers portent à ${MORTAR.max} m`, 0); else this.hud.say('Hors de l’axe des canons : virez pour présenter le flanc', 0);
  }
  /** Pièces du bord regardé : prêtes et portant sur le point visé. */
  battery() { const p = this.p, q = this.beam; this.w.where(this.aim, v1); let ok = 0, all = 0, bear = 0, cd = 0; for (const g of p.guns) if ((g.s === q || g.m) && g.ok) { all++; const b = this.w.bears(p, g, v1); if (b) bear++; if (g.cd <= 0) { if (b) ok++; } else cd = Math.max(cd, g.cd); } return { q, ok, all, bear, cd: cd / p.spec.reload }; }
  sails(d: number) { const L = [0, 0.5, 1], i = L.indexOf(this.p.sail); this.p.sail = L[clamp(i + d, 0, 2)]; this.g.audio.ui('clic'); }
  look(dx: number, dy: number) { const S = this.g.profile.settings, k = 0.0036 * S.sens * (this.fov / 55); if (this.foot?.on) { this.foot.look(dx, dy, 0.0036 * S.sens, S.invertY); return; } this.yaw = (this.yaw + dx * k + TAU) % TAU; this.pitch = clamp(this.pitch - dy * k * (S.invertY ? -1 : 1), -0.42, 0.45); this.touchT = 0.25; }
  private key(e: KeyboardEvent, down: boolean) {
    if (!this.active || this.g.bench) return; const K = this.g.profile.settings.keys, c = e.code; const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); }; if (c === 'Escape' || (c === 'KeyP' && down)) { eat(); if (down && !e.repeat && !this.result) this.pause(!this.paused); return; } if (this.paused || this.result) return; if (this.foot && !e.ctrlKey && !e.metaKey && (!e.repeat || this.foot.on) && this.foot.key(c, down)) { eat(); return; } if (c === K.gauche || c === 'ArrowLeft') this.helm.keyL = down; else if (c === K.droite || c === 'ArrowRight') this.helm.keyR = down; else if (c === K.feu) { if (down && !e.repeat) this.fire(); } else if (down && !e.repeat) { if (c === K.plus || c === 'ArrowUp') this.sails(1); else if (c === K.moins || c === 'ArrowDown') this.sails(-1); else if (/^Digit[1-3]$/.test(c)) this.ammo = (Object.keys(AMMO) as Ammo[])[+c[5] - 1]; else if (this.war && /^Digit[4-6]$/.test(c)) this.war.set((['attaque', 'suivre', 'cible'] as const)[+c[5] - 4]); else if (this.war && c === 'Digit7') this.hud.choose(this.war.choices().slice(0, 4)); else if (c === 'KeyG') { if (!this.w.linked(this.p).length) this.hook(); } else if (c === 'KeyX') { this.w.cut(this.p); this.foot?.loose(); } else if (c === K.viseur) this.zoom = !this.zoom; else if (c === K.secu) this.mend(); else return; } eat();
  }
  // ------- Boucle -------
  frame(now: number) {
    if (this.g.bench) return;
    if (view.touch && now - this.last < 12.4) return; /* écran à 120 Hz : cadence régulière de 60 */
    const real = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000)); this.last = now; if (document.hidden) return; const g = this.g, w = this.w, p = this.p, t0 = performance.now(), dt = this.paused ? 0 : real;
    p.helm = clamp(this.helm.x + (this.helm.keyR ? 1 : 0) - (this.helm.keyL ? 1 : 0), -1, 1); this.foot?.before(); if (dt) { this.env.step(dt); w.advance(dt); } for (const e of w.events) { if (e.t === 'bois' && e.ship === p) g.engine.post.hit = Math.min(this.war ? 0.28 : 0.5, g.engine.post.hit + 0.1 * e.k); } this.friends(w.events); this.view.events(w.events); w.events.length = 0; g.engine.post.hit *= Math.exp(-real * 2.4);
    for (const n of w.notes) this.hud.note(n.ship, n.msg, n.lvl); w.notes.length = 0; this.foot?.step(dt); this.rules(dt); this.camera(real); this.target(real); const cam = g.engine.cam; this.view.update(dt, cam.position); this.view.ropes.update(cam.position); this.sight = damp(this.sight, p.alive && !this.result && !this.foot?.on ? Math.max(this.zoom ? 1 : 0, smooth(0.22, 0.5, Math.abs(Math.sin(this.yaw - p.heading)))) : 0, 7, real); this.view.models.get(p.id)?.clear(this.sight); this.foot?.draw(dt); this.onView?.(); g.view.update(dt, p.pos); this.view.wakes(cam.position); cam.updateMatrixWorld();
    try { g.audio.update(cam, this.env, false, false, real); } catch { /* le son ne doit jamais bloquer l'image */ } g.engine.render(this.env.time, Math.max(dt, 1e-4), p.pos, 700); this.hud.update(real); g.pulse(real, performance.now() - t0);
  }
  /** Cordes et tirs alliés : ce que le joueur doit savoir. */
  private friends(E: PWorld['events']) {
    const p = this.p, w = this.w, hud = this.hud; for (const e of E) { if (e.t === 'grappin' && e.rope.to === p) hud.say(`${e.rope.from.name} vous agrippe ! Coupez la corde.`, 2); else if (e.t === 'grappin' && e.rope.from === p) hud.say(`${e.rope.to.name} est accroché !`, 1); else if (e.t === 'corde' && (e.rope.from === p || e.rope.to === p) && !w.linked(p).length) hud.say(e.why === 'coupe' ? 'Corde coupée' : 'La corde a cassé', 0); }
    if (p.alive && p.calm !== this.safe) { this.safe = p.calm; if (p.health < 0.8 && w.time > 5) hud.say(p.calm ? 'À l’abri : l’équipage peut tout remettre en état' : 'Ennemi proche : on ne fait plus que colmater', p.calm ? 1 : 0); }
    this.oopsT -= 1 / 60; for (const o of w.oops) if (this.oopsT < 0 && (o.from === p || o.to === p)) { this.oopsT = 4; hud.say(o.from === p ? `Vous tirez sur un allié : ${o.to.name} !` : `Tir allié : ${o.from.name} vous touche !`, 2); } w.oops.length = 0;
  }
  /** Navire à portée de harpon : la cible regardée, sinon l'ennemi le plus proche. */
  get prey(): PShip | null { const p = this.p, ok = (s: PShip | null): s is PShip => !!s && s !== p && !s.lost && s.pos.distanceTo(p.pos) < REACH + 50 && gap(p, s) < REACH; if (ok(this.lock)) return this.lock; let b: PShip | null = null; for (const s of this.w.ships) if (s.side === 1 && ok(s) && (!b || s.pos.distanceTo(p.pos) < b.pos.distanceTo(p.pos))) b = s; return b; }
  /** Équipage aux réparations, ou retour aux canons. */
  mend() { const p = this.p; if (!p.alive) return; p.repair = !p.repair; this.hud.say(!p.repair ? 'Équipage aux canons' : p.calm ? 'Radoub à l’abri : trous, canons, voiles, blessés' : 'On colmate, canons ralentis. Éloignez-vous pour mieux réparer', 0); }
  /** Lance les harpons, ou coupe les cordes si le bateau est déjà accroché. */
  hook() { const p = this.p, w = this.w; if (this.paused || !p.alive) return; if (w.linked(p).length) { w.cut(p); this.foot?.loose(); return; } const T = this.prey; if (p.hookCd > 0) this.hud.say('On remonte les harpons', 0); else if (!T) this.hud.say('Trop loin pour le harpon : moins de 80 m', 0); else w.hook(p, T); }
  private rules(dt: number) {
    const w = this.w; for (const s of w.ships) if (s.side === 1 && !s.alive && !this.taken.has(s.id)) this.taken.add(s.id); if (this.result) { this.endT += dt; if (this.endT > (this.result.win ? 5 : 6.5) && !this.hud.ended) this.hud.end(); return; } if (this.war) { const r = this.war.step(dt); if (r) { this.hud.choose(null); this.result = { win: r > 0, t: w.time, taken: this.taken.size }; } return; } if (!this.p.alive) { this.result = { win: false, t: w.time, taken: this.taken.size }; return; } if (w.ships.some(s => s.side === 1 && s.alive)) return;
    if (this.c.fight !== 'vagues') { this.result = { win: true, t: w.time, taken: this.taken.size }; return; } if (!this.nextWave) { this.nextWave = 9; this.hud.say('Vague repoussée, réparations !', 1); } if ((this.nextWave -= dt) <= 0) { this.nextWave = 0; this.refit(); this.spawn(); this.hud.say(`Vague ${this.wave} !`, 1); }
  }
  /** Entre deux vagues : trous bouchés, eau pompée, mâture de fortune, une partie de l'équipage soigné. Un trou bouché laisse sa trace. */
  private refit() { const s = this.p; for (const h of s.holes) h.plug = 1; s.water.fill(0); s.fire.fill(0); s.steer = 1; s.crew = Math.min(s.spec.crew, s.crew + Math.round(s.spec.crew * 0.35)); s.masts.forEach(m => { m.top = m.h; m.crack = false; for (const q of m.sails) { q.ok = true; q.k = Math.max(q.k, 0.75); q.holes.length = Math.min(q.holes.length, 3); } }); for (const g of s.guns) g.ok = true; this.view.models.get(s.id)?.refit(); }
  // ------- Caméra : au large derrière le bateau quand on regarde devant, au-dessus du bastingage quand on regarde par le travers -------
  private camera(dt: number) {
    if (this.foot?.camera(dt)) { U.uUnder.value = 0; return; }
    const s = this.p, e = this.g.engine, cam = e.cam, sp = s.spec, rel = wrapPi(this.yaw - s.heading), side = Math.sin(rel) >= 0 ? 1 : -1, want = s.lost ? 0 : smooth(0.52, 0.84, Math.abs(Math.sin(rel))); this.mix = damp(this.mix, want, 3.2, dt || 0.016); const k = this.mix * this.mix * (3 - 2 * this.mix);
    this.foc.x = s.pos.x; this.foc.z = s.pos.z; this.foc.y = damp(this.foc.y, s.lost ? Math.max(s.pos.y * 0.2, -2) : s.pos.y * 0.6, 3, dt || 0.016); const d = (sp.L * 0.95 + 9) * this.lens.far, el = 0.2 + Math.max(0, -this.pitch) * 0.5; const F = v1.set(this.foc.x - Math.sin(this.yaw) * d * Math.cos(el), this.foc.y + sp.D + 5 + d * Math.sin(el), this.foc.z + Math.cos(this.yaw) * d * Math.cos(el));
    const mf = sp.masts.length > 1 ? (sp.masts[0].f + sp.masts[1].f) / 2 : sp.masts[0].f - 4.5, R = v2.set(side * (sp.B * 0.5 - 4.4), pdeck(sp, mf) + 3.7, -mf).applyQuaternion(s.quat).add(s.pos); R.y = Math.max(R.y, 3); if (this.lens.helm > 0) F.lerp(this.helmEye(), this.lens.helm); const P = F.lerp(R, k); const wv = this.env.ocean.height(P.x, P.z, 1); P.y = Math.max(P.y, wv + 1.7); if (!this.w.land.empty) P.y = Math.max(P.y, -this.w.land.depth(P.x, P.z) + 3);
    const sh = this.g.profile.settings.shake ? this.g.view.fx.shake : 0, pt = this.pitch - (1 - k) * 0.17 * (1 - this.lens.helm), D = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(pt), Math.sin(pt), -Math.cos(this.yaw) * Math.cos(pt)); cam.position.copy(P); M.lookAt(P, D.add(P), UP); cam.quaternion.setFromRotationMatrix(M); if (this.lens.helm > 0) { /* à bord, l'horizon penche un peu avec le pont */ const up = v3.set(0, 1, 0).applyQuaternion(s.quat); cam.rotateZ(-0.45 * this.lens.helm * (1 - k) * (up.x * Math.cos(this.yaw) + up.z * Math.sin(this.yaw))); } if (sh > 0.01) { const t = performance.now() / 1000; cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(t * 41) * sh * 0.012, Math.sin(t * 37 + 1) * sh * 0.01, Math.sin(t * 29) * sh * 0.014))); }
    this.fov = damp(this.fov, this.zoom ? this.lens.fov : this.lens.base, 9, dt || 0.016); cam.fov = this.fov; cam.near = 0.35; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uUnder.value = 0; e.hs = this.env.ocean.hs; e.shadowAt.copy(s.pos); e.shadowR = Math.max(sp.L * 1.15, this.lens.shadow); e.post.view = 0; e.post.fade = 1;
  }
  /** Œil du capitaine : derrière la roue, à côté du mât s'il y en a un juste là. */
  private helmEye() { const s = this.p, sp = s.spec, f = -sp.L * 0.28 - 1.35, x = sp.masts.some(m => Math.abs(m.f - f) < 2.2) ? 0.8 : 0; return v3.set(x, pdeck(sp, f) + 1.95, -f).applyQuaternion(s.quat).add(s.pos); }
  /** Ce que la croix désigne, et accompagnement doux de la cible : la visée reste dessus quand les deux navires bougent. */
  private target(dt: number) {
    if (this.foot?.on) return;
    const cam = this.g.engine.cam, o = cam.position, d = cam.getWorldDirection(new THREE.Vector3()), foes = this.w.ships.filter(s => s.side === 1 && !s.lost), foesA = foes.filter(s => s.alive); let best: { x: number; y: number; f: number; t: number; part: string } | null = null, B: PShip | null = null;
    for (const s of foes) { const D = s.pos.distanceTo(o); if (D > 900) continue; const h = pick(s, o, d, 0.35 + D * 0.0035); if (h && (!best || h.t < best.t)) { best = h; B = s; } }
    let ally: PShip | null = null; for (const s of this.w.ships) { if (s.side || s === this.p || s.lost) continue; const D = s.pos.distanceTo(o); if (D > 500) continue; const h = pick(s, o, d, 0.2); if (h && (!best || h.t < best.t)) { best = h; ally = s; } }
    let near: PShip | null = B, na = 0.17; if (!near) for (const s of foesA) { const a = Math.abs(wrapPi(Math.atan2(s.pos.x - o.x, -(s.pos.z - o.z)) - this.yaw)); if (a < na + s.spec.L * 0.4 / Math.max(40, s.pos.distanceTo(o)) && a < na + 0.12) { na = a; near = s; } }
    this.wall(dt, o, d, best?.t ?? 1e9);
    if (near !== this.lock) { this.lock = near; if (near) { this.lockB = this.bear(near, o); this.lockE = this.elev(near, o); } } else if (near && !this.paused) { const b = this.bear(near, o), e = this.elev(near, o); if (near.alive) { this.yaw = (this.yaw + clamp(wrapPi(b - this.lockB), -0.1, 0.1) + TAU) % TAU; if (this.mix > 0.6) this.pitch = clamp(this.pitch + clamp(e - this.lockE, -0.03, 0.03), -0.42, 0.45); } this.lockB = b; this.lockE = e; } this.touchT -= dt;
    if (best && ally) { this.aim = { ship: ally, x: best.x, y: best.y, f: best.f, part: `Allié : ${ally.name}`, d: best.t }; return; }
    if (best && B) { this.aim = { ship: B, x: best.x, y: best.y, f: best.f, part: best.part, d: best.t }; return; } let r = near ? near.pos.distanceTo(o) : 260; if (d.y < -0.004) r = Math.min(r * 1.3, o.y / -d.y); r = clamp(r, 25, 700); const P = v1.copy(o).addScaledVector(d, r); this.aim = { ship: null, x: P.x, y: Math.max(P.y, -0.5), f: -P.z, part: '', d: r };
  }
  /** Une carcasse arrête-t-elle le tir ? Soit la croix est dessus, soit elle est sur la route des boulets. Dix fois par seconde suffisent. */
  private wall(dt: number, o: THREE.Vector3, d: THREE.Vector3, T: number) {
    if ((this.wallT -= dt) > 0) return; this.wallT = 0.1; const w = this.w, p = this.p, L = w.ships.filter(s => s.lost && s !== p && s.afloat); this.shut = null; if (!L.length) return; let best = Math.min(T, 700); const q = new THREE.Vector3(), l = new THREE.Vector3();
    for (const s of L) { const mid = q.copy(s.pos).sub(o).dot(d), R = s.spec.L * 0.5 + 8; if (mid < -R || s.pos.distanceToSquared(o) - mid * mid > R * R) continue; for (let t = Math.max(0, mid - R); t < Math.min(best, mid + R); t += 0.5) if (s.solid(s.local(q.copy(o).addScaledVector(d, t), l)) !== null) { best = t; this.shut = s; break; } }
    if (!this.shut && p.alive) { const rel = wrapPi(this.yaw - p.heading); this.shut = w.blocked(p, rel > 0 ? 1 : 0, this.aim, this.ammo); }
  }
  private bear(s: PShip, o: THREE.Vector3) { return Math.atan2(s.pos.x - o.x, -(s.pos.z - o.z)); } private elev(s: PShip, o: THREE.Vector3) { return Math.atan2(s.pos.y * 0.3 - o.y, Math.hypot(s.pos.x - o.x, s.pos.z - o.z)); }
}
