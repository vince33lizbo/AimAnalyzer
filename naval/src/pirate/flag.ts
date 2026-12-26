// Mode pirate sur PC : navires de commandement. Chaque flotte a le sien, reconnaissable à sa longue flamme en tête de mât.
// Tant qu'il tient, sa flotte recharge plus vite et vise mieux. S'il est perdu, ou son chef battu, elle se désorganise un moment.
import * as THREE from 'three';
import type { Pirate } from './game';
import type { AI, PShip } from './sim';
import { sailMaterial, sailU } from './wood';
/** Effets sur la flotte : rechargement et dispersion multipliés ; durée du désordre en secondes. */
export const COMMAND = { lead: 0.82, lost: 1.5, sunk: 45, beaten: 25 };
export const paint = (side: number) => { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d')!; x.fillStyle = side ? '#23479c' : '#b01b14'; x.fillRect(0, 0, 256, 32); x.fillStyle = '#f0c469'; x.fillRect(0, 13, 256, 6); x.beginPath(); x.arc(22, 16, 12, 0, 7); x.fill(); return new THREE.CanvasTexture(c); };
/** Flamme : longue, effilée ; mêmes attributs que les voiles. */
export function streamer(w: number, h: number) { const N = 16, pos: number[] = [], uv: number[] = [], b: number[] = [], n: number[] = [], idx: number[] = []; for (let i = 0; i <= N; i++) for (const v of [0, 1]) { const u = i / N; pos.push(0, -h * (0.5 + (v - 0.5) * (1 - u * 0.85)), u * w); uv.push(u, v); b.push(1, 0, 0); n.push(1, 0, 0); if (i < N && !v) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere!.radius *= 1.3; return g; }
export class Flags {
  ship: [PShip | null, PShip | null] = [null, null]; /** désordre restant, par camp */ shock = [0, 0]; private base = new WeakMap<AI, { lag: number; skill: number }>(); private mesh: [THREE.Mesh | null, THREE.Mesh | null] = [null, null];
  constructor(private g: Pirate) { this.ship = [g.p, this.best()]; for (const i of [0, 1] as const) { const m = new THREE.Mesh(streamer(9, 1), sailMaterial(sailU(9, 1, new THREE.Color(1, 1, 1), paint(i), 1))); m.visible = false; this.mesh[i] = m; g.view.v.root.add(m); } }
  /** Le plus fort navire du roi en ligne. */
  private best() { return this.g.w.ships.filter(s => s.side === 1 && s.alive).sort((a, b) => (b.spec.tier ?? 2) - (a.spec.tier ?? 2) || b.guns.length - a.guns.length)[0] ?? null; }
  private fleet(side: number) { return this.g.w.ships.filter(s => s.side === side && s.alive).length; }
  mark(s: PShip) { return s === this.ship[1] || s === this.ship[0] ? '⚑ ' : ''; }
  /** Raison qui empêche de donner un ordre, ou null. */
  mute(): string | null { const f = this.g.foot; if (this.shock[0] > 0) return `La flotte est désorganisée, ordres dans ${Math.ceil(this.shock[0])} s`; if (f?.on && f.chief.ship !== this.g.p) return 'Revenez sur votre navire pour commander la flotte'; return null; }
  /** Un chef est battu à l'arme blanche. */
  beaten(side: 0 | 1) { this.shock[side] = Math.max(this.shock[side], COMMAND.beaten); if (this.fleet(side) > 1) this.g.hud.say(side ? 'Leur commandant est battu, la flotte du roi se désorganise !' : 'Le chef est à terre, la flotte se désorganise !', side ? 1 : 2); }
  step(dt: number) {
    const g = this.g; for (const i of [0, 1] as const) { this.shock[i] = Math.max(0, this.shock[i] - dt); const s = this.ship[i]; if (s && s.alive && s.side === i) { if (i === 0 && g.p !== s && g.p.alive) this.ship[0] = g.p; continue; }
      if (s) { this.ship[i] = null; this.shock[i] = COMMAND.sunk; if (this.fleet(i) > 1) g.hud.say(i ? `${s.name}, navire de commandement du roi, est hors de combat !` : 'Navire du chef perdu, la flotte se désorganise !', i ? 1 : 2); } else if (this.shock[i] <= 0) { const n = i ? this.best() : g.p.alive ? g.p : null; this.ship[i] = n; if (n && this.fleet(i) > 1) g.hud.say(i ? `Le roi commande maintenant depuis ${n.name}` : `${n.name} est le nouveau navire du chef`, i ? 2 : 1); } }
    for (const s of g.w.ships) { if (!s.ai || s === g.p || !s.alive) continue; let b = this.base.get(s.ai); if (!b) this.base.set(s.ai, (b = { lag: s.lag, skill: s.ai.skill })); const i = s.side as 0 | 1, k = this.shock[i] > 0 ? COMMAND.lost : this.ship[i] ? COMMAND.lead : 1; s.lag = b.lag * k; s.ai.skill = b.skill * k; }
  }
  draw() { const g = this.g; for (const i of [0, 1] as const) { const s = this.ship[i], m = this.mesh[i]!, pm = s && g.view.models.get(s.id); m.visible = false; if (!s || !pm) continue; const k = s.masts.map((q, j) => ({ q, j })).filter(o => s.masts.length === 1 || !pm.masts[o.j].flag).sort((a, b) => b.q.h - a.q.h)[0]; if (!k || k.q.top < k.q.h - 0.1) continue; const o = pm.masts[k.j].g; if (m.parent !== o) o.add(m); m.visible = true; m.position.set(0, k.q.h - (s.masts.length === 1 ? 2.2 : 0), 0.08); m.rotation.y = -(g.w.windTo - s.heading) + Math.PI; const z = s.spec.L / 32; m.scale.set(1, z, z); } }
  dispose() { for (const m of this.mesh) if (m) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
