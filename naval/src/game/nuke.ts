// Arme nucléaire côté joueur : désignation, tir, mise en scène (ralenti, regard, secousse) et bilan.
import * as THREE from 'three';
import type { Game } from './game';
import type { Session } from './session';
import { canCommand } from './war';
import type { NukeAim } from '../sim/nuke';
import { NUKE } from '../sim/nuke';
import type { Ship } from '../sim/ship';
import type { SimEvent } from '../sim/world';
import { capAt } from '../render/nuke';
import { U } from '../render/glsl';
import { bearing, clamp, dist2d, sat, wrapPi } from '../sim/core';
/** Caméra de frappe : recul (m) et durée après l'explosion (s). */
const FAR = 3300, CINE = 11;
/** Nombre d'armes par partie. Absente de la campagne et de la simulation. */
const STOCK: Partial<Record<Session['c']['mode'], number>> = { guerre: 2, survie: 99, escarmouche: 1, bataille: 1, commandement: 1 };
export class NukeCtl {
  /** caméra de frappe en cours */ cine = false; private skipped = false; private ca = 0; private cd = 0; private cr = 0; private ct = 0; private at = new THREE.Vector3();
  /** désignation en cours */ aim: NukeAim | null = null; private list: NukeAim[] = []; private S: Session | null = null; private scan = 0; private t = 0; /** temps réel depuis l'explosion */ private b = -1; private hitAt = -1; private told = false; /** éclat à l'écran, 0 à 1 */ flash = 0; tempo = 1; private look = 0; private looked = 0; private sum = false;
  constructor(private g: Game) {}
  get N() { return this.g.world.nukes; } get on() { return this.N.st.max > 0 && this.g.session === this.S; }
  private bind(S: Session) { this.S = S; this.aim = null; this.b = this.hitAt = -1; this.flash = 0; this.tempo = 1; this.look = 0; this.sum = this.cine = false; const n = S.w.nukes, d = { ch: 0, used: 0, max: S.c.mode === 'guerre' && S.c.force === 'escadre' ? 1 : STOCK[S.c.mode] ?? 0 }; n.st = S.flags.nuke ??= d; this.told = n.ready; }
  /** Navire qui tire : celui du joueur, sinon le bâtiment ami le plus proche. */
  shooter(): Ship | undefined { const w = this.g.w, p = this.g.p; if (p?.alive) return p; return w.ships.filter(canCommand).sort((a, b) => (p ? dist2d(a.pos, p.pos) - dist2d(b.pos, p.pos) : 0))[0]; }
  /** Bouton : ouvre la désignation, ou la referme. */
  press() {
    const g = this.g, N = this.N; if (!this.on || g.paused) return; if (this.aim) { this.cancel(); return; } if (N.shot && N.shot.b < 0) return; if (N.left <= 0) { g.say('Plus d’arme nucléaire', true); return; } if (!N.ready) { g.say(`Arme nucléaire en charge : ${Math.floor(N.st.ch * 100)} %. Combattez pour aller plus vite`, true); return; }
    this.refresh(); if (!this.list.length) { g.say('Aucune cible à bonne distance (2 à 32 km)', true); return; } this.aim = this.list[0]; this.look = 1.6; g.fire(false); g.audio.nuke('arme');
  }
  cancel() { this.aim = null; this.look = 0; this.g.audio.ui('clic'); }
  next() { this.refresh(); if (!this.aim || !this.list.length) return; const i = this.list.findIndex(a => a.id === this.aim!.id); this.aim = this.list[(i + 1) % this.list.length]; this.look = 1.6; this.g.audio.ui('ok'); }
  private refresh() { const s = this.shooter(), id = this.aim?.id; this.list = s ? this.thin(this.N.aims(0, s.pos)) : []; if (id) { const a = this.list.find(x => x.id === id); if (a) this.aim = a; else this.aim = this.list[0] ?? null; } }
  /** Une seule proposition par groupe de navires ; la cible en cours est toujours gardée. */
  private thin(L: NukeAim[]) { const out: NukeAim[] = this.aim ? L.filter(a => a.id === this.aim!.id) : []; for (const a of L) if (out.length < 8 && out.every(o => dist2d(o, a) > 1100)) out.push(a); return out.sort((a, b) => b.score - a.score); }
  fire() {
    const g = this.g, a = this.aim, s = this.shooter(); if (!a || !s) return; const e = this.N.launch(s, a.id); if (e) { g.say(`Tir impossible : ${e}`, true); return; } this.aim = null; this.told = false; this.b = this.hitAt = -1; this.sum = false; this.look = 0; if (g.speed > 1) g.setSpeed(1);
    g.audio.nuke('alerte'); g.audio.say('Central', `Feu nucléaire. Impact dans ${Math.round(this.N.shot!.T)} secondes. Tout le monde à l’abri !`); g.onRadio?.('Central', `Feu nucléaire. Impact dans ${Math.round(this.N.shot!.T)} secondes. Tout le monde à l’abri !`);
  }
  /** À chaque image, avant que les événements soient effacés. */
  frame(real: number, ev: SimEvent[]) {
    const g = this.g, S = g.session; if (!S) { this.S = null; this.aim = null; this.cine = false; this.flash = 0; this.tempo = 1; return; } if (S !== this.S) this.bind(S); if (!this.on) return; const N = this.N, s = N.shot, cam = g.engine.cam.position; if (g.paused) return; this.t += real;
    if (N.ready && !this.told) { this.told = true; g.audio.nuke('prete'); g.audio.say('Central', 'Arme nucléaire prête.'); g.onRadio?.('Central', 'Arme nucléaire prête. Touchez le symbole nucléaire pour choisir la cible.'); }
    if (this.aim && (this.scan -= real) < 0) { this.scan = 0.4; this.refresh(); if (!this.aim) g.say('Cible perdue', true); } if (this.aim && S.result) this.aim = null;
    for (const e of ev) {
      if (e.t === 'nuke-tir') g.audio.nuke('tir', e.pos); else if (e.t === 'nuke') { this.b = 0; const f = g.engine.cam.getWorldDirection(e.pos.clone()), d = e.pos.clone().sub(cam).normalize(); this.flash = 0.72 + 0.28 * sat(f.dot(d) * 1.5); this.hitAt = Math.max(0.2, (e.pos.distanceTo(cam) - 200) / NUKE.shock); g.audio.nuke('eclair'); }
    }
    // Regard : pendant la visée puis avant l'impact, la caméra se tourne vers la cible, sauf si le joueur la tient.
    if (s && s.b < 0 && s.t > 2.2 && this.looked !== s.id) { this.looked = s.id; this.look = 3; } if (this.look > 0) { this.look -= real; const to = this.aim ?? (s ? s.g : null); if (g.dragging) this.look = 0; else if (to) this.turn(to, real); }
    if (this.b >= 0) {
      this.b += real; const f = this.flash; this.flash = Math.max(0, f - real * (this.b < 0.25 ? 0 : 0.35 + f * 1.1)); const pt = s ? s.b : 99;
      if (this.hitAt >= 0 && pt >= this.hitAt) { const k = Math.exp(-(this.hitAt * NUKE.shock) / 9000); this.hitAt = -1; g.view.fx.shake = Math.max(g.view.fx.shake, 5 * k); g.audio.nuke('boum'); if (g.profile.settings.shake) navigator.vibrate?.([160, 40, 320]); } else if (this.hitAt < 0 && pt < this.shockT(s) + 7) g.view.fx.shake = Math.max(g.view.fx.shake, 0.7);
      if (!this.sum && s && s.b > 9) { this.sum = true; const sk = s.foes.filter(q => !q.alive).length, h = s.foes.length - sk; g.say(sk || h ? `Frappe nucléaire : ${sk ? `${sk} navire${sk > 1 ? 's' : ''} hors de combat` : 'aucun navire coulé'}${h ? `, ${h} endommagé${h > 1 ? 's' : ''}` : ''}` : 'Frappe nucléaire : aucun navire touché', !(sk || h)); g.msg.t = 6; } if (!s) this.b = -1;
    }
    this.film(real);
    // Ralenti : pendant le choix de la cible, puis une seconde au moment de l'éclair.
    this.tempo = this.aim ? 0.25 : this.b >= 0 && this.b < 1.6 ? 0.3 + 0.7 * sat((this.b - 0.8) / 0.8) : 1;
  }
  skip() { this.cine = false; this.skipped = true; this.g.cam.cut(); }
  /** Caméra de frappe : de deux secondes avant l'impact jusqu'au passage du souffle. Jamais en vol, où le joueur doit garder ses yeux. */
  private film(real: number) {
    const g = this.g, s = this.N.shot, w = g.w, go = !!s && !this.skipped && !g.pilot.a && !g.session!.result && (s.b < 0 ? s.T - s.t < 2 : s.b < CINE); if (!s || s.b < 0 && s.T - s.t > 2) this.skipped = false; if (!go) { if (this.cine) { this.cine = false; g.cam.cut(); } return; }
    if (!this.cine) { // place dégagée : pas d'île devant ni dessous, plutôt du côté du joueur
      // de préférence juste derrière un navire ennemi pris dans le souffle, qui donne l'échelle
      this.cine = true; this.ct = 0; const D = (o: Ship) => dist2d(o.pos, s.g), F = w.ships.filter(o => o.side === 1 && o.alive && !o.submerged && D(o) > 900 && D(o) < 2400).sort((a, b) => Math.abs(D(a) - 1500) - Math.abs(D(b) - 1500))[0], p = F?.pos ?? g.p?.pos ?? { x: s.g.x, z: s.g.z + 1 }, a0 = bearing(s.g.x, s.g.z, p.x, p.z) + (F ? 0.09 : 0.55), DIST = (this.cr = F ? D(F) + 150 + F.spec.L * 1.5 : FAR); let best = 1e9; for (let i = 0; i < 12; i++) { const a = a0 + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 0.5; let top = 0; if (!w.terrain.empty) for (let q = 0.3; q <= 1.05; q += 0.075) top = Math.max(top, w.terrain.at(s.g.x + Math.sin(a) * DIST * q, s.g.z - Math.cos(a) * DIST * q)); const c = top + i * 4; if (c < best) { best = c; this.ca = a; this.cd = Math.max(0, top); } if (top <= 1) break; }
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
