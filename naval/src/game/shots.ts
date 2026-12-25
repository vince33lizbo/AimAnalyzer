// Tirs lointains du joueur : suivi des missiles jusqu'à l'impact, choix du point visé, lunette verrouillée sur la cible, comptes rendus.
import * as THREE from 'three';
import { clamp } from '../sim/core';
import { Ship } from '../sim/ship';
import { deckY } from '../sim/specs';
import type { Missile, SimEvent } from '../sim/world';
import type { CamMode } from './camera';
import type { Game } from './game';
import { buzz } from './defense';

export interface HitMark { pos: THREE.Vector3; t: number; big: boolean }
/** Hauteur de la silhouette du navire à f mètres du milieu. */
export function profileY(s: Ship, f: number) { let y = deckY(s.spec, f); for (const b of s.spec.blocks) if (f > b.f0 && f < b.f1) y = Math.max(y, b.y1); return y; }

export class Shots {
  /** Missiles antinavires du joueur encore en vol. */
  mine: Missile[] = []; marks: HitMark[] = [];
  private hp = new Map<number, number>(); private rest = 0; private slowed = 0; private back: CamMode = 'poursuite'; private on = 0; private run = { n: 0, t: 0, dmg: 0, name: '' };
  constructor(private g: Game) {}
  reset() { this.mine = []; this.marks = []; this.hp.clear(); this.rest = 0; this.on = 0; this.run.n = 0; }

  get watching() { return this.g.cam.mode === 'projectile'; }
  /** Navire vers lequel fonce un missile. */
  prey(m: Missile): Ship | null { const t = this.g.w.ent(m.lock || m.target); return t instanceof Ship ? t : null; }
  /** Missile du joueur suivi par la caméra, tant qu'il vole. */
  get ridden(): Missile | null { const m = this.g.cam.proj as Missile | null; return this.watching && m && !m.dead && this.mine.includes(m) ? m : null; }

  /** Suit le missile le plus proche de son but, ou revient au navire. */
  follow() {
    const c = this.g.cam; if (this.watching) { this.leave(); return; }
    const m = this.lead(); if (!m) { this.g.say('Aucun missile en vol', true); return; } this.watch(m);
  }
  private watch(m: Missile) { const c = this.g.cam; this.back = c.mode === 'projectile' || c.mode === 'viseur' ? 'poursuite' : c.mode; c.ride(m); c.after = this.back; c.set('projectile', this.g.p); this.on = m.id; }
  leave() { const c = this.g.cam; c.proj = null; c.set(this.back, this.g.p); this.rest = 9; }
  private togo(m: Missile) { const s = this.prey(m); return s ? m.pos.distanceTo(s.pos) / m.speed : 999; }
  private lead() { return [...this.mine].sort((a, b) => this.togo(a) - this.togo(b))[0]; }

  /** Glissement du doigt pendant le suivi : déplace le point d'impact sur la coque. */
  steer(dx: number, dy: number) {
    const m = this.ridden, s = m && this.prey(m); if (!m || !s) return; const a = (m.aim ??= { f: 0, y: 6 }), r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.g.engine.cam.quaternion), side = r.x * s.fwd.x + r.z * s.fwd.z;
    a.f = clamp(a.f + dx * (s.spec.L / 260) * side, -s.spec.L * 0.4, s.spec.L * 0.4); a.y = clamp(a.y - dy * 0.11, 3, Math.max(4, profileY(s, a.f) - 1.5));
  }
  /** Point visé par un missile, dans le monde. */
  aimAt(m: Missile, out: THREE.Vector3) { const s = this.prey(m); return s ? s.toWorld(0, m.aim?.y ?? 6, m.aim?.f ?? 0, out) : null; }
  /** Partie du navire sous le point visé. */
  part(m: Missile) { const s = this.prey(m); if (!s) return ''; const f = m.aim?.f ?? 0, y = m.aim?.y ?? 6; let b = 24, n = 'coque'; for (const q of s.mods) if (!q.gone) { const d = Math.hypot(q.f - f, (q.y - y) * 1.3); if (d < b) { b = d; n = q.name; } } return n; }

  /** Lunette verrouillée sur la cible désignée, ou retour au navire. */
  sight() {
    const g = this.g, p = g.p; if (!p) return; if (g.cam.mode === 'viseur') { g.cam.set('poursuite', p); return; }
    if (!g.cam.available('viseur', p)) { g.say('Périscope : remontez à 14 mètres', true); return; }
    const L = g.targets(), now = L.find(t => t.id === p.targetId); if (!now || this.hidden(now)) { const v = L.find(t => t.kind === 'surface' && !this.hidden(t)); if (v) g.setTarget(v.id); else if (!now) g.cycleTarget(); } g.cam.off.x = g.cam.off.y = 0; g.cam.set('viseur', p);
  }
  /** Une île masque-t-elle ce point ? */
  hidden(t: { x: number; z: number }) { const p = this.g.p!; return !this.g.w.terrain.los(p.pos.x, 25, p.pos.z, t.x, 14, t.z); }
  /** But de la lunette ; nul si aucune cible n'est désignée. */
  locked() {
    const g = this.g, p = g.p; if (!p || !p.targetId) return null; const t = g.targets().find(x => x.id === p.targetId); if (!t) return null;
    const s = g.w.ship(t.id), seen = s && (t.t?.known || (t.t?.q ?? 0) > 0.7); return { x: seen ? s.pos.x : t.x, y: s ? s.spec.D * 0.8 : 12, z: seen ? s.pos.z : t.z, L: s?.spec.L ?? 160 };
  }

  after(real: number, ev: SimEvent[]) {
    const g = this.g, w = g.w, p = g.p; for (const m of this.marks) m.t -= real; this.marks = this.marks.filter(m => m.t > 0); this.rest -= real; if (!p) return; if (this.watching && w.away) this.leave();
    const flew = this.mine; this.mine = w.missiles.filter(m => m.w.kind === 'ssm' && m.from === p.id && !m.dead);
    for (const m of flew) if (m.dead) this.report(m, ev);
    for (const m of this.mine) { const s = this.prey(m); if (s) this.hp.set(s.id, s.integrity); }
    for (const e of ev) if (e.t === 'but') { this.marks.push({ pos: e.pos.clone(), t: 0.7, big: e.dmg > 400 }); if (this.marks.length > 14) this.marks.shift(); if (e.gun) { const r = this.run; r.n = r.t > 0 && r.name === e.name ? r.n + 1 : 1; r.t = 5; r.name = e.name; g.defense.notices = g.defense.notices.filter(n => !n.text.startsWith('Au but')); g.defense.say(`Au but : ${e.name}${r.n > 1 ? ` ×${r.n}` : ''}`, 'info'); if (g.cam.mode === 'viseur') g.audio.ui('clic'); } }
    this.run.t -= real; this.direct();
  }
  private report(m: Missile, ev: SimEvent[]) {
    const g = this.g, hit = ev.find(e => e.t === 'missile-hit' && e.by === m.id), s = hit?.ship ? g.w.ship(hit.ship) : null, D = g.defense;
    if (s) { const lost = Math.round(((this.hp.get(s.id) ?? s.integrity) - s.integrity) * 100), n = g.w.track(0, s.id)?.known ? s.name : 'Cible'; D.say(!s.alive ? `${n} coulé !` : `${n} touché${lost > 0 ? ` : −${lost} %` : ''}`, 'bon', true); g.audio.ui('objectif'); buzz(60); }
    else if (hit) D.say('Objectif touché !', 'bon', true);
    else if (ev.some(e => e.t === 'air-burst' && e.frag && e.pos.distanceTo(m.pos) < 60)) D.say('Votre missile a été abattu', 'mal');
    else D.say('Votre missile s’est perdu', 'mal');
  }
  /** Passage automatique sur le missile pour les dernières secondes, et ralenti à l'impact. */
  private direct() {
    const g = this.g, c = g.cam, m = this.ridden; if (m && this.slowed !== m.id && m.state === 'terminal' && this.togo(m) < 0.55) { this.slowed = m.id; g.slowmo = 1.1; }
    if (this.watching) { this.rest = 9; return; }
    if (!g.profile.settings.impactCam || this.rest > 0 || g.speed > 1 || g.w.away || g.dragging || g.w.fireHeld || g.uiOpen?.() || c.interior(g.p) || (c.mode !== 'poursuite' && c.mode !== 'tactique')) return;
    if (g.defense.threats.some(t => t.tti < 16)) return;
    const n = this.mine.find(m => m.state === 'terminal' && this.prey(m) && this.togo(m) < 6.5 && this.togo(m) > 2.5); if (n) this.watch(n);
  }
}
