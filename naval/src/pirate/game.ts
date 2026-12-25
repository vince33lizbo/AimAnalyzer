// Mode pirate : partie, caméra, visée, commandes. Emprunte au jeu son moteur d'image, sa mer, son ciel et ses sons.
import * as THREE from 'three';
import './pirate.css';
import type { Game } from '../game/game';
import { WEATHER, type WeatherId } from '../game/session';
import { World } from '../sim/world';
import { Terrain } from '../sim/terrain';
import { Rng, TAU, clamp, damp, smooth, wrapPi } from '../sim/core';
import { U } from '../render/glsl';
import { AI, AMMO, type Aim, type Ammo, PShip, PWorld, pick } from './sim';
import { pdeck } from './specs';
import { PView } from './view';
import { PHud } from './hud';
export type Fight = 'duel' | 'embuscade' | 'bataille' | 'vagues';
export const FIGHTS: Record<Fight, { name: string; desc: string }> = { duel: { name: 'Duel', desc: 'Un contre un, à armes égales.' }, embuscade: { name: 'Embuscade', desc: 'Seul contre deux navires du roi.' }, bataille: { name: 'Bataille rangée', desc: 'Trois pirates contre quatre navires du roi.' }, vagues: { name: 'Vagues', desc: 'Ils reviennent, toujours plus gros. Réparations entre deux vagues.' } };
export interface PConfig { ship: string; fight: Fight; diff: number; hour: number; weather: WeatherId; isles: boolean; seed: number }
const ORDER = ['cotre', 'brick', 'fregate', 'galion'], ROYAL = ['Royal-Louis', 'Intrépide', 'Sainte-Anne', 'Vigilante', 'Conquérant', 'Fleur de Lys', 'Dauphin', 'Triomphant', 'Aurore', 'Résolu'], CREW = ['Vengeance', 'Corbeau', 'Sans-Pitié'];
const SKILL = [2.1, 1.45, 1.05]; const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
export class Pirate {
  active = false; /** mise en place en cours : rien ne se dessine */ loading = false; paused = false; c!: PConfig; env!: World; w!: PWorld; view!: PView; p!: PShip; hud: PHud; ammo: Ammo = 'boulet'; yaw = 0; pitch = 0.05; zoom = false; wave = 0; result: { win: boolean; t: number; taken: number } | null = null; endT = 0; helm = { x: 0, keyL: false, keyR: false };
  /** ce que désigne la croix : navire, point, nom de la partie visée */ aim: Aim & { part: string; d: number } = { ship: null, x: 0, y: 0, f: 0, part: '', d: 0 }; lock: PShip | null = null; private lockB = 0; private lockE = 0; private touchT = 0; private last = 0; private foc = new THREE.Vector3(); private mix = 0; private fov = 55; private nextWave = 0; private taken = new Set<number>();
  constructor(public g: Game, public onQuit: () => void) { this.hud = new PHud(this); addEventListener('keydown', e => this.key(e, true), true); addEventListener('keyup', e => this.key(e, false), true); addEventListener('blur', () => { this.helm.keyL = this.helm.keyR = false; }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.active && !this.result) this.pause(true); }); }
  // ------- Mise en place -------
  async start(c: PConfig, progress: (p: number, t: string) => void) { this.loading = true; try { await this.setup(c, progress); } finally { this.loading = false; } }
  private async setup(c: PConfig, progress: (p: number, t: string) => void) {
    const tick = () => new Promise(r => setTimeout(r, 30)), g = this.g; this.c = c; progress(0.2, 'On hisse les voiles'); await tick(); const r = new Rng(c.seed), W = WEATHER[c.weather], windDir = r.range(0, TAU), wind = Math.min(W.wind, 15), swell = Math.min(W.swell, 2.1);
    const sea = { wind, windDir, swell, swellDir: windDir + 0.4, swellLen: 90 + swell * 34 }; const isles = c.isles ? [{ x: 620, z: -150, r: 330, h: 105, seed: 3 + (c.seed % 5), kind: 'tropical' as const }, { x: -780, z: 260, r: 400, h: 140, seed: 11 + (c.seed % 7), kind: 'tropical' as const }, { x: 80, z: -1250, r: 520, h: 190, seed: 17, kind: 'tropical' as const }] : [];
    const terrain = new Terrain(isles.length ? 9000 : 40000, isles, [], isles.length ? -60 : -180); this.env = new World({ seed: c.seed, sea, vis: W.vis, rain: W.rain, storm: W.storm, terrain, hour: c.hour }); this.env.dayRate = 6; this.w = new PWorld(this.env.ocean, terrain, c.seed); this.w.windTo = windDir; this.w.rain = W.rain;
    progress(0.5, 'On charge les canons'); await tick(); this.wave = 0; this.result = null; this.endT = 0; this.taken.clear(); this.ammo = 'boulet'; this.zoom = false; this.lock = null; this.helm = { x: 0, keyL: false, keyR: false }; this.p = this.w.add(c.ship, 0, 'La Murène', 0, 190, 0); this.p.u = 5; const i = ORDER.indexOf(c.ship), foe = (id: number, x: number, z: number) => this.foe(ORDER[clamp(id, 0, 3)], x, z);
    if (c.fight === 'duel') foe(i, 90, -160); else if (c.fight === 'embuscade') { foe(i, 130, -170); foe(i - 1, -140, -200); } else if (c.fight === 'bataille') { for (const [k, x] of [[0, -110], [1, 110]] as const) { const a = this.w.add(ORDER[clamp(i - k, 0, 3)], 0, CREW[k], x, 230, 0); a.ai = new AI(1.5, this.w.rng); a.u = 5; } foe(i, 0, -230); foe(i, 130, -260); foe(i - 1, -130, -260); foe(i - 1, 250, -230); } else this.spawn();
    this.yaw = this.p.heading + 0.5; this.pitch = 0.06; this.mix = 0; this.foc.copy(this.p.pos); g.audio.hush(); g.audio.alarm(null); g.stage(this.env, { cover: W.cover, storm: W.storm, vis: W.vis, cirrus: W.cirrus }, sea); this.view = new PView(g.view, this.w, g.audio, (x, z) => this.env.ocean.height(x, z, 1)); progress(0.85, 'Pavillon noir en tête de mât'); await tick(); this.active = true; this.paused = false; g.audio.paused = false; g.audio.timeScale = 1; g.audio.apply(); this.last = performance.now(); this.camera(0.016); g.engine.r.compile(g.engine.scene, g.engine.cam); progress(1, 'Sus à l’ennemi'); await tick(); this.last = performance.now(); this.hud.show(true); this.hud.say(c.fight === 'vagues' ? 'Première vague !' : 'Navire en vue !', 1);
  }
  private foe(id: string, x: number, z: number) { const n = this.w.ships.filter(s => s.side === 1).length + this.taken.size, h = Math.atan2(this.p.pos.x - x, -(this.p.pos.z - z)), s = this.w.add(id, 1, ROYAL[(n + this.c.seed) % ROYAL.length], x, z, h + 0.5); s.u = 5; s.ai = new AI(SKILL[this.c.diff], this.w.rng); return s; }
  private spawn() { const k = ++this.wave, L = [[0], [1], [1, 0], [2], [2, 1], [3], [3, 1], [3, 2]], l = k <= L.length ? L[k - 1] : [3, 3, 2].slice(0, 2 + (k % 2)); const a = this.w.rng.range(0, TAU); l.forEach((id, i) => { let x = 0, z = 0; for (let q = 0; q < 14; q++) { const b = a + q * 0.45 + i * 0.35; x = this.p.pos.x + Math.sin(b) * 330; z = this.p.pos.z - Math.cos(b) * 330; if (this.w.land.empty || this.w.land.depth(x, z) > 9) break; } this.foe(ORDER[id], x, z); }); }
  stop() { this.active = false; this.hud.show(false); this.view?.dispose(); U.uUnder.value = 0; this.g.engine.post.hit = 0; }
  pause(b: boolean) { if (!this.active) return; this.paused = b; this.g.audio.paused = b; this.g.audio.apply(); this.hud.menu(b); this.helm.x = 0; }
  // ------- Commandes -------
  /** Bord vers lequel on regarde : 1 tribord, 0 bâbord. */ get beam(): 0 | 1 { return Math.sin(this.yaw - this.p.heading) >= 0 ? 1 : 0; }
  fire() {
    const p = this.p, w = this.w; if (this.paused || !p.alive) return; const q = this.beam, n = w.broadside(p, q, { ...this.aim }, this.ammo, this.zoom ? 0.75 : 1); if (n) return; const bord = q ? 'tribord' : 'bâbord'; if (!p.guns.some(g => g.ok && g.s === q)) this.hud.say(`Plus un canon à ${bord}`, 2); else if (!p.ready(q)) this.hud.say(`On recharge à ${bord}`, 0); else this.hud.say('Hors de l’axe des canons : virez pour présenter le flanc', 0);
  }
  /** Pièces du bord regardé : prêtes et portant sur le point visé. */
  battery() { const p = this.p, q = this.beam; this.w.where(this.aim, v1); let ok = 0, all = 0, bear = 0, cd = 0; for (const g of p.guns) if (g.s === q && g.ok) { all++; const b = this.w.bears(p, g, v1); if (b) bear++; if (g.cd <= 0) { if (b) ok++; } else cd = Math.max(cd, g.cd); } return { q, ok, all, bear, cd: cd / p.spec.reload }; }
  sails(d: number) { const L = [0, 0.5, 1], i = L.indexOf(this.p.sail); this.p.sail = L[clamp(i + d, 0, 2)]; this.g.audio.ui('clic'); }
  look(dx: number, dy: number) { const S = this.g.profile.settings, k = 0.0036 * S.sens * (this.fov / 55); this.yaw = (this.yaw + dx * k + TAU) % TAU; this.pitch = clamp(this.pitch - dy * k * (S.invertY ? -1 : 1), -0.42, 0.45); this.touchT = 0.25; }
  private key(e: KeyboardEvent, down: boolean) {
    if (!this.active) return; const K = this.g.profile.settings.keys, c = e.code; const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); }; if (c === 'Escape' || (c === 'KeyP' && down)) { eat(); if (down && !e.repeat && !this.result) this.pause(!this.paused); return; } if (this.paused || this.result) return; if (c === K.gauche || c === 'ArrowLeft') this.helm.keyL = down; else if (c === K.droite || c === 'ArrowRight') this.helm.keyR = down; else if (c === K.feu) { if (down && !e.repeat) this.fire(); } else if (down && !e.repeat) { if (c === K.plus || c === 'ArrowUp') this.sails(1); else if (c === K.moins || c === 'ArrowDown') this.sails(-1); else if (/^Digit[1-3]$/.test(c)) this.ammo = (Object.keys(AMMO) as Ammo[])[+c[5] - 1]; else if (c === K.viseur) this.zoom = !this.zoom; else if (c === K.secu) this.p.repair = !this.p.repair; else return; } eat();
  }
  // ------- Boucle -------
  frame(now: number) {
    const real = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000)); this.last = now; if (document.hidden) return; const g = this.g, w = this.w, p = this.p, t0 = performance.now(), dt = this.paused ? 0 : real;
    p.helm = clamp(this.helm.x + (this.helm.keyR ? 1 : 0) - (this.helm.keyL ? 1 : 0), -1, 1); if (dt) { this.env.step(dt); w.advance(dt); } for (const e of w.events) { if (e.t === 'bois' && e.ship === p) g.engine.post.hit = Math.min(0.5, g.engine.post.hit + 0.1 * e.k); } this.view.events(w.events); w.events.length = 0; g.engine.post.hit *= Math.exp(-real * 2.4);
    for (const n of w.notes) this.hud.note(n.ship, n.msg, n.lvl); w.notes.length = 0; this.rules(dt); this.camera(real); this.target(real); const cam = g.engine.cam; this.view.update(dt, cam.position); g.view.update(dt, p.pos); this.view.wakes(cam.position); cam.updateMatrixWorld();
    try { g.audio.update(cam, this.env, false, false, real); } catch { /* le son ne doit jamais bloquer l'image */ } g.engine.render(this.env.time, Math.max(dt, 1e-4), p.pos, 700); this.hud.update(real); g.pulse(real, performance.now() - t0);
  }
  private rules(dt: number) {
    const w = this.w; for (const s of w.ships) if (s.side === 1 && !s.alive && !this.taken.has(s.id)) this.taken.add(s.id); if (this.result) { this.endT += dt; if (this.endT > (this.result.win ? 5 : 6.5) && !this.hud.ended) this.hud.end(); return; } if (!this.p.alive) { this.result = { win: false, t: w.time, taken: this.taken.size }; return; } if (w.ships.some(s => s.side === 1 && s.alive)) return;
    if (this.c.fight !== 'vagues') { this.result = { win: true, t: w.time, taken: this.taken.size }; return; } if (!this.nextWave) { this.nextWave = 9; this.hud.say('Vague repoussée, réparations !', 1); } if ((this.nextWave -= dt) <= 0) { this.nextWave = 0; this.refit(); this.spawn(); this.hud.say(`Vague ${this.wave} !`, 1); }
  }
  /** Entre deux vagues : trous bouchés, eau pompée, mâture de fortune, une partie de l'équipage soigné. Un trou bouché laisse sa trace. */
  private refit() { const s = this.p; for (const h of s.holes) h.plug = 1; s.water.fill(0); s.fire.fill(0); s.steer = 1; s.crew = Math.min(s.spec.crew, s.crew + Math.round(s.spec.crew * 0.35)); s.masts.forEach(m => { m.top = m.h; m.crack = false; for (const q of m.sails) { q.ok = true; q.k = Math.max(q.k, 0.75); q.holes.length = Math.min(q.holes.length, 3); } }); for (const g of s.guns) g.ok = true; this.view.models.get(s.id)?.refit(); }
  // ------- Caméra : au large derrière le bateau quand on regarde devant, au-dessus du bastingage quand on regarde par le travers -------
  private camera(dt: number) {
    const s = this.p, e = this.g.engine, cam = e.cam, sp = s.spec, rel = wrapPi(this.yaw - s.heading), side = Math.sin(rel) >= 0 ? 1 : -1, want = s.lost ? 0 : smooth(0.52, 0.84, Math.abs(Math.sin(rel))); this.mix = damp(this.mix, want, 3.2, dt || 0.016); const k = this.mix * this.mix * (3 - 2 * this.mix);
    this.foc.x = s.pos.x; this.foc.z = s.pos.z; this.foc.y = damp(this.foc.y, s.lost ? Math.max(s.pos.y * 0.2, -2) : s.pos.y * 0.6, 3, dt || 0.016); const d = sp.L * 0.95 + 9, el = 0.2 + Math.max(0, -this.pitch) * 0.5; const F = v1.set(this.foc.x - Math.sin(this.yaw) * d * Math.cos(el), this.foc.y + sp.D + 5 + d * Math.sin(el), this.foc.z + Math.cos(this.yaw) * d * Math.cos(el));
    const mf = sp.masts.length > 1 ? (sp.masts[0].f + sp.masts[1].f) / 2 : sp.masts[0].f - 4.5, R = v2.set(side * (sp.B * 0.5 - 4.4), pdeck(sp, mf) + 3.7, -mf).applyQuaternion(s.quat).add(s.pos); R.y = Math.max(R.y, 3); const P = F.lerp(R, k); const wv = this.env.ocean.height(P.x, P.z, 1); P.y = Math.max(P.y, wv + 1.7); if (!this.w.land.empty) P.y = Math.max(P.y, -this.w.land.depth(P.x, P.z) + 3);
    const sh = this.g.profile.settings.shake ? this.g.view.fx.shake : 0, pt = this.pitch - (1 - k) * 0.17, D = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(pt), Math.sin(pt), -Math.cos(this.yaw) * Math.cos(pt)); cam.position.copy(P); M.lookAt(P, D.add(P), UP); cam.quaternion.setFromRotationMatrix(M); if (sh > 0.01) { const t = performance.now() / 1000; cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(t * 41) * sh * 0.012, Math.sin(t * 37 + 1) * sh * 0.01, Math.sin(t * 29) * sh * 0.014))); }
    this.fov = damp(this.fov, this.zoom ? 20 : 55, 9, dt || 0.016); cam.fov = this.fov; cam.near = 0.35; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uUnder.value = 0; e.hs = this.env.ocean.hs; e.shadowAt.copy(s.pos); e.shadowR = sp.L * 1.15; e.post.view = 0; e.post.fade = 1;
  }
  /** Ce que la croix désigne, et accompagnement doux de la cible : la visée reste dessus quand les deux navires bougent. */
  private target(dt: number) {
    const cam = this.g.engine.cam, o = cam.position, d = cam.getWorldDirection(new THREE.Vector3()), foes = this.w.ships.filter(s => s.side === 1 && s.pos.y > -3 && !s.broken), foesA = foes.filter(s => s.alive); let best: { x: number; y: number; f: number; t: number; part: string } | null = null, B: PShip | null = null;
    for (const s of foes) { const D = s.pos.distanceTo(o); if (D > 900) continue; const h = pick(s, o, d, 0.35 + D * 0.0035); if (h && (!best || h.t < best.t)) { best = h; B = s; } }
    let near: PShip | null = B, na = 0.17; if (!near) for (const s of foesA) { const a = Math.abs(wrapPi(Math.atan2(s.pos.x - o.x, -(s.pos.z - o.z)) - this.yaw)); if (a < na + s.spec.L * 0.4 / Math.max(40, s.pos.distanceTo(o)) && a < na + 0.12) { na = a; near = s; } }
    if (near !== this.lock) { this.lock = near; if (near) { this.lockB = this.bear(near, o); this.lockE = this.elev(near, o); } } else if (near && !this.paused) { const b = this.bear(near, o), e = this.elev(near, o); if (near.alive) { this.yaw = (this.yaw + clamp(wrapPi(b - this.lockB), -0.1, 0.1) + TAU) % TAU; if (this.mix > 0.6) this.pitch = clamp(this.pitch + clamp(e - this.lockE, -0.03, 0.03), -0.42, 0.45); } this.lockB = b; this.lockE = e; } this.touchT -= dt;
    if (best && B) { this.aim = { ship: B, x: best.x, y: best.y, f: best.f, part: best.part, d: best.t }; return; } let r = near ? near.pos.distanceTo(o) : 260; if (d.y < -0.004) r = Math.min(r * 1.3, o.y / -d.y); r = clamp(r, 25, 700); const P = v1.copy(o).addScaledVector(d, r); this.aim = { ship: null, x: P.x, y: Math.max(P.y, -0.5), f: -P.z, part: '', d: r };
  }
  private bear(s: PShip, o: THREE.Vector3) { return Math.atan2(s.pos.x - o.x, -(s.pos.z - o.z)); } private elev(s: PShip, o: THREE.Vector3) { return Math.atan2(s.pos.y * 0.3 - o.y, Math.hypot(s.pos.x - o.x, s.pos.z - o.z)); }
}
