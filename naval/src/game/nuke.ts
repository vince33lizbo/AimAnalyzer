// Bombe nucléaire côté joueur : appel du bombardier, largage, mise en scène (ralenti, regard, secousse) et bilan.
import * as THREE from 'three';
import type { Game } from './game';
import type { Session } from './session';
import { NUKE } from '../sim/nuke';
import type { SimEvent } from '../sim/world';
import type { Ship } from '../sim/ship';
import { capAt } from '../render/nuke';
import { U } from '../render/glsl';
import { bearing, clamp, dist2d, sat, wrapPi } from '../sim/core';
/** Caméra de frappe : recul (m) et durée après l'explosion (s). */
const FAR = 3300, CINE = 11;
/** Modes sans bombe nucléaire. */
const NONE: Session['c']['mode'][] = ['campagne', 'simulation'];
export class NukeCtl {
  /** caméra de frappe en cours */ cine = false; private skipped = false; private ca = 0; private cd = 0; private cr = 0; private ct = 0; private at = new THREE.Vector3();
  private S: Session | null = null; /** temps réel depuis l'explosion */ private b = -1; private hitAt = -1; private told = false; /** éclat à l'écran, 0 à 1 */ flash = 0; tempo = 1; private look = 0; private looked = 0; private sum = false;
  constructor(private g: Game) {}
  get N() { return this.g.world.nukes; } get on() { return this.N.st.on && this.g.session === this.S; }
  /** Bombardier du joueur en vol, bombe à bord ou non. */
  get bomber() { const a = this.g.pilot.a; return a?.type === 'bombardier' && !a.dead && !a.gone ? a : null; }
  get armed() { return !!this.bomber && this.bomber.ctl!.arms.nuke! > 0; }
  private bind(S: Session) { this.S = S; this.b = this.hitAt = -1; this.flash = 0; this.tempo = 1; this.look = 0; this.sum = this.cine = false; S.w.nukes.st = { on: !NONE.includes(S.c.mode), used: S.flags.nuke?.used ?? 0 }; S.flags.nuke = S.w.nukes.st; this.told = S.w.nukes.st.used > 0; }
  /** Bouton : appelle un bombardier, ou largue la bombe s'il est déjà piloté. */
  press() { const g = this.g; if (!this.on || g.paused || g.session!.result) return; if (this.armed) g.pilot.fire(true); else if (this.N.busy) g.say('Attendez la fin de l’explosion', true); else g.pilot.bomber(); }
  /** La bombe vient de partir. */
  dropped() { const g = this.g, T = Math.round(this.N.shot!.T); this.b = this.hitAt = -1; this.sum = false; this.look = 0; if (g.speed > 1) g.setSpeed(1); g.audio.nuke('alerte'); g.audio.say('Central', `Bombe larguée. Impact dans ${T} secondes. Tout le monde à l’abri !`); g.onRadio?.('Central', `Bombe larguée. Impact dans ${T} secondes. Tout le monde à l’abri !`); }
  /** À chaque image, avant que les événements soient effacés. */
  frame(real: number, ev: SimEvent[]) {
    const g = this.g, S = g.session; if (!S) { this.S = null; this.cine = false; this.flash = 0; this.tempo = 1; return; } if (S !== this.S) this.bind(S); if (!this.on) return; const N = this.N, s = N.shot, cam = g.engine.cam.position; if (g.paused) return;
    if (!this.told && g.w.time > 25) { this.told = true; g.onRadio?.('Central', 'Un bombardier nucléaire vous attend. Touchez le symbole nucléaire pour en prendre les commandes.'); } if (g.pilot.c) g.pilot.c.safe = this.cine;
    for (const e of ev) {
      if (e.t === 'nuke-tir') g.audio.nuke('tir', e.pos); else if (e.t === 'nuke') { this.b = 0; const f = g.engine.cam.getWorldDirection(e.pos.clone()), d = e.pos.clone().sub(cam).normalize(); this.flash = 0.72 + 0.28 * sat(f.dot(d) * 1.5); this.hitAt = Math.max(0.2, (e.pos.distanceTo(cam) - 200) / NUKE.shock); g.audio.nuke('eclair'); }
    }
    // Regard : avant l'impact, si le joueur a déjà quitté le bombardier, la caméra se tourne vers la cible, sauf si le joueur la tient.
    if (s && s.b < 0 && s.t > 2.2 && this.looked !== s.id) { this.looked = s.id; this.look = 3; } if (this.look > 0) { this.look -= real; const to = s?.g; if (g.dragging) this.look = 0; else if (to) this.turn(to, real); }
    if (this.b >= 0) {
      this.b += real; const f = this.flash; this.flash = Math.max(0, f - real * (this.b < 0.25 ? 0 : 0.35 + f * 1.1)); const pt = s ? s.b : 99;
      if (this.hitAt >= 0 && pt >= this.hitAt) { const k = Math.exp(-(this.hitAt * NUKE.shock) / 9000); this.hitAt = -1; g.view.fx.shake = Math.max(g.view.fx.shake, 5 * k); g.audio.nuke('boum'); if (g.profile.settings.shake) navigator.vibrate?.([160, 40, 320]); } else if (this.hitAt < 0 && pt < this.shockT(s) + 7) g.view.fx.shake = Math.max(g.view.fx.shake, 0.7);
      if (!this.sum && s && s.b > 9) { this.sum = true; const sk = s.foes.filter(q => !q.alive).length, h = s.foes.length - sk; g.say(sk || h ? `Frappe nucléaire : ${sk ? `${sk} navire${sk > 1 ? 's' : ''} hors de combat` : 'aucun navire coulé'}${h ? `, ${h} endommagé${h > 1 ? 's' : ''}` : ''}` : 'Frappe nucléaire : aucun navire touché', !(sk || h)); g.msg.t = 6; } if (!s) this.b = -1;
    }
    this.film(real);
    // Ralenti : une seconde au moment de l'éclair.
    this.tempo = this.b >= 0 && this.b < 1.6 ? 0.3 + 0.7 * sat((this.b - 0.8) / 0.8) : 1;
  }
  skip() { this.cine = false; this.skipped = true; this.g.cam.cut(); }
  /** Caméra de frappe : de deux secondes avant l'impact jusqu'au passage du souffle. En vol, seulement depuis le bombardier, qui file alors tout droit et ne risque rien. */
  private film(real: number) {
    const g = this.g, s = this.N.shot, w = g.w, go = !!s && !this.skipped && (!g.pilot.a || !!this.bomber) && !g.session!.result && (s.b < 0 ? s.T - s.t < 2 : s.b < CINE); if (!s || s.b < 0 && s.T - s.t > 2) this.skipped = false; if (!go) { if (this.cine) { this.cine = false; g.cam.cut(); } return; }
    if (!this.cine) { // place dégagée : pas d'île devant ni dessous, plutôt du côté du joueur
      // de préférence juste derrière un navire ennemi pris dans le souffle, qui donne l'échelle
      this.cine = true; this.ct = 0; g.pilot.neutral(); const D = (o: Ship) => dist2d(o.pos, s.g), F = w.ships.filter(o => o.side === 1 && o.alive && !o.submerged && D(o) > 900 && D(o) < 2400).sort((a, b) => Math.abs(D(a) - 1500) - Math.abs(D(b) - 1500))[0], p = F?.pos ?? g.p?.pos ?? { x: s.g.x, z: s.g.z + 1 }, a0 = bearing(s.g.x, s.g.z, p.x, p.z) + (F ? 0.09 : 0.55), DIST = (this.cr = F ? D(F) + 150 + F.spec.L * 1.5 : FAR); let best = 1e9; for (let i = 0; i < 12; i++) { const a = a0 + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 0.5; let top = 0; if (!w.terrain.empty) for (let q = 0.3; q <= 1.05; q += 0.075) top = Math.max(top, w.terrain.at(s.g.x + Math.sin(a) * DIST * q, s.g.z - Math.cos(a) * DIST * q)); const c = top + i * 4; if (c < best) { best = c; this.ca = a; this.cd = Math.max(0, top); } if (top <= 1) break; }
    }
    this.ct += real;
  }
  /** Après le calcul de la caméra ordinaire : pose celle de la frappe. Renvoie le point à détailler. */
  view(cam: THREE.PerspectiveCamera): THREE.Vector3 | null {
    const s = this.N.shot; if (!this.cine || !s) return null; const g = this.g, b = Math.max(0, s.b), a = this.ca + this.ct * 0.006, DIST = this.cr, c = capAt(b), k = g.profile.settings.shake ? g.view.fx.shake * 0.007 : 0, t = this.ct; cam.position.set(s.g.x + Math.sin(a) * DIST, 36 + this.cd * 1.3 + this.ct * 4, s.g.z - Math.cos(a) * DIST);
    this.at.set(s.g.x, DIST * 0.17 + (s.b < 0 ? 0 : clamp(c.h * 0.5 - DIST * 0.17, 0, DIST * 0.26) * (1 - Math.exp(-b / 2.5))), s.g.z); cam.fov = 66; cam.near = 4; cam.lookAt(this.at); cam.rotateX(Math.sin(t * 43) * k); cam.rotateY(Math.sin(t * 37 + 1) * k); cam.updateProjectionMatrix(); const P = g.engine.post; P.view = 0; P.fade = Math.min(1, this.ct * 5); U.uUnder.value = 0; g.engine.shadowAt.set(s.g.x, 0, s.g.z); return this.at;
  }
  private shockT(s: { g: { x: number; z: number } } | null) { const c = this.g.engine.cam.position; return s ? Math.hypot(s.g.x - c.x, s.g.z - c.z) / NUKE.shock : 0; }
  private turn(to: { x: number; z: number }, dt: number) { const g = this.g, c = g.cam, p = g.p; if (!p || g.pilot.a || (c.mode !== 'poursuite' && c.mode !== 'tactique')) return; const k = 1 - Math.exp(-dt * 3.2), a = bearing(p.pos.x, p.pos.z, to.x, to.z) + 0.2 + Math.PI; c.yaw += wrapPi(a - c.yaw) * k; if (c.mode === 'poursuite') c.pitch += (clamp(c.pitch, 0.02, 0.07) - c.pitch) * k; }
}
