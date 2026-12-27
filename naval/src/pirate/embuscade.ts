// Mode pirate : l'embuscade. Un petit groupe quitte la ligne, se cache derrière une île, voiles serrées, et surgit quand une proie passe.
// Une fois par camp et par bataille au plus. Le joueur attentif voit le groupe partir ; ensuite sa carte ne le montre plus.
import { clamp } from '../sim/core';
import type { PShip, PWorld } from './sim';
import { drive } from './weather';

/** Réglages : premier essai et dernier (s), chance de tenter, distance de la proie qui déclenche, attente et route au plus (s). */
export const TRAP = { from: 2, to: 100, odds: 0.9, spring: 280, patience: 45, route: 80 };
type Phase = 'route' | 'guet';
interface Trap { side: number; crew: PShip[]; x: number; z: number; phase: Phase; t: number; /** avant de revoir la route (s) */ look: number }

export class Ambush {
  traps: Trap[] = []; private tried = new Set<number>(); private t = TRAP.from;
  constructor(private w: PWorld, private say: (msg: string, lvl: 0 | 1 | 2, wait?: number) => void) {}
  private of(s: PShip) { for (const q of this.traps) if (q.crew.includes(s)) return q; return null; }
  /** Fait partie d'une embuscade en cours. */ has(s: PShip) { return this.traps.length > 0 && !!this.of(s); }
  /** À l'affût : ni la carte, ni les capitaines d'en face ne savent où il est. */ unseen(s: PShip) { return this.traps.length > 0 && this.of(s)?.phase === 'guet'; }
  step(dt: number) {
    if (this.w.land.empty) return; for (const q of [...this.traps]) this.lead(q, dt); if ((this.t -= dt) > 0) return; this.t = 3; const w = this.w; if (w.time > TRAP.to || w.kraken) return;
    for (const side of [1, 0]) if (!this.tried.has(side)) this.plan(side);
  }
  /** Un navire libre : aucune consigne, pas encore au corps à corps, en état. */
  private free(s: PShip) { const o = s.ai?.order; return !!o && s.alive && !s.fuse && !s.gold && !o.to && !o.wait && !o.focus && !o.follow && !s.ai!.back && s.health > 0.75 && s.near > 120 && !this.w.linked(s).length; }
  private plan(side: number) {
    const w = this.w, mine = w.ships.filter(s => s.side === side && s.alive && !s.fuse), foes = w.ships.filter(s => s.side !== side && s.alive && !s.fuse); if (mine.length < 8 || foes.length < 4) return;
    const chiefs = mine.filter(s => this.free(s) && s.ai!.wit >= 0.7 && s.spec.L > 20 && s.spec.L < 45 && !s.spec.mortars).sort((a, b) => Math.abs(b.pos.x) - Math.abs(a.pos.x)).slice(0, 8); if (!chiefs.length) return;
    let mx = 0, mz = 0; for (const o of mine) { mx += o.pos.x / mine.length; mz += o.pos.z / mine.length; } let best: { s: PShip; x: number; z: number; v: number } | null = null; for (const s of chiefs) { const h = this.hideout(s, foes, mx, mz); if (h) { if (s.ai!.temper === 'ruse') h.v += 0.2; /* encadré par les siens, il ne pourrait pas quitter la ligne */ const dx = h.x - s.pos.x, dz = h.z - s.pos.z, d = Math.hypot(dx, dz) || 1; for (const o of mine) if (o !== s) { const ox = o.pos.x - s.pos.x, oz = o.pos.z - s.pos.z, al = (ox * dx + oz * dz) / d; if (al > 0 && al < 230 && Math.abs(ox * dz - oz * dx) / d < 45) h.v -= 0.4; } } if (h && (!best || h.v > best.v)) best = { s, ...h }; } if (!best) return; this.tried.add(side); if (!w.rng.chance(TRAP.odds)) return;
    const c = best.s, crew = [c, ...mine.filter(s => s !== c && this.free(s) && s.spec.L < 32 && !s.spec.mortars && s.pos.distanceTo(c.pos) < 260).sort((a, b) => Math.hypot(a.pos.x - best.x, a.pos.z - best.z) - Math.hypot(b.pos.x - best.x, b.pos.z - best.z)).slice(0, mine.length > 16 ? 3 : 2)]; if (crew.length < 2) return;
    const q: Trap = { side, crew, x: best.x, z: best.z, phase: 'route', t: 0, look: 0 }; this.traps.push(q); for (const s of crew) { s.ai!.order.to = { x: q.x, z: q.z }; s.ai!.order.pace = 1; } if (w.tally.me?.side === side) this.say(`${c.name} part tendre une embuscade derrière l’île`, 0);
  }
  /** Cherche une eau assez profonde que l'île cache au gros des ennemis, sans être trop loin d'eux. */
  private hideout(s: PShip, foes: PShip[], mx: number, mz: number) {
    const w = this.w, p = s.pos.clone(); let cx = 0, cz = 0; for (const o of foes) { cx += o.pos.x / foes.length; cz += o.pos.z / foes.length; } let best: { x: number; z: number; v: number } | null = null; const eyes = [...foes].sort((a, b) => a.id - b.id).filter((_, i) => i % Math.ceil(foes.length / 8) === 0);
    for (let r = 140; r <= 560; r += 60) for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2, x = s.pos.x + Math.sin(a) * r, z = s.pos.z - Math.cos(a) * r, far = Math.hypot(x - cx, z - cz); if (far < 240 || far > 900 || Math.hypot(x - w.hub.x, z - w.hub.z) > 720 || /* de notre côté de la bataille */ Math.hypot(x - mx, z - mz) > far) continue; if ([[0, 0], [45, 0], [-45, 0], [0, 45], [0, -45]].some(([u, v]) => w.land.depth(x + u, z + v) < 9)) continue;
      p.set(x, 0, z); let n = 0; for (const o of eyes) if (w.hidden(p, o.pos)) n++; if (n < eyes.length * 0.5) continue; const v = n / eyes.length - r / 380 - far / 1100 + 0.45 * drive(a - w.windTo); if (!best || v > best.v) best = { x, z, v };
    } return best;
  }
  /** Assez d'eau tout du long ? */
  private open(ax: number, az: number, bx: number, bz: number, /** mètres déjà franchis, à ne pas vérifier */ skip = 0) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 22); for (let i = 1 + Math.floor(skip / 22); i <= n; i++) if (this.w.land.depth(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n) < 9) return false; return true; }
  /** Prochain point de la route : tout droit si l'eau est libre, sinon le plus court contour de l'île. */
  private way(s: PShip, x: number, z: number) {
    const a = s.pos, dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz) || 1; if (this.open(a.x, a.z, x, z, 45)) return { x, z }; let best = s.ai!.order.to ?? { x, z }, bl = 1e9; for (const k of [0.1, 0.3, 0.5, 0.75]) for (let m = 80; m <= 480; m += 50) for (const g of [1, -1]) { const u = a.x + dx * k - (dz / d) * m * g, v = a.z + dz * k + (dx / d) * m * g, l = Math.hypot(u - a.x, v - a.z) + Math.hypot(x - u, z - v); if (l < bl && this.open(a.x, a.z, u, v, 45) && this.open(u, v, x, z)) { bl = l; best = { x: u, z: v }; } } return best;
  }
  private lead(q: Trap, dt: number) {
    const w = this.w; q.t += dt; q.crew = q.crew.filter(s => s.alive && s.ai && !s.ai.order.focus && !s.ai.order.follow && (s.ai.order.to || s.ai.order.wait)); if (!q.crew.length) { this.end(q); return; }
    const c = q.crew[0], hurt = q.crew.some(s => w.time - s.lastHit < 1.5 && s.near < 260);
    if (q.phase === 'route') { if ((q.look -= dt) < 0) { q.look = 2; for (const s of q.crew) { const o = s.ai!.order; if (o.to) o.to = this.way(s, q.x, q.z); } } for (const s of q.crew) if (s.ai!.order.to && Math.hypot(s.pos.x - q.x, s.pos.z - q.z) < 34 + 26 * q.crew.indexOf(s)) { s.ai!.order.to = null; s.ai!.order.wait = true; } if (c.ai!.order.wait) { q.phase = 'guet'; q.t = 0; } else if (q.t > TRAP.route || c.health < 0.5 || c.near < 30) { this.end(q); return; } return; }
    for (const s of q.crew) if (s.ai!.order.to && q.t > 15) { s.ai!.order.to = null; s.ai!.order.wait = true; }
    const prey = w.ships.filter(o => o.side !== q.side && o.alive && !o.fuse && !o.out).map(o => ({ o, d: Math.hypot(o.pos.x - q.x, o.pos.z - q.z) / clamp(o.spec.L / 26, 0.55, 1.4) / (o === w.tally.me ? 1.25 : 1) })).sort((a, b) => a.d - b.d)[0]; if (!prey) { this.end(q); return; }
    if (hurt || (q.t > 4 && prey.d < TRAP.spring) || (q.t > TRAP.patience && prey.d < 520)) { const T = prey.o, me = w.tally.me; w.note(c, 'surgit de derrière l’île !', 2); if (me?.alive && !me.ai && me.side !== q.side && me.pos.distanceTo(c.pos) < 700) this.say(T === me ? `Embuscade ! ${c.name} surgit de derrière l’île` : `Embuscade ! ${c.name} fond sur ${T.name}`, 2, 0); else if (me?.side === q.side) this.say(`${c.name} referme son piège sur ${T.name}`, 1, 0); for (const s of q.crew) { s.ai!.target = T; s.ai!.t = 16; } this.end(q); this.sprung++; }
    else if (q.t > TRAP.patience) this.end(q);
  }
  /** embuscades réussies, pour les essais */ sprung = 0;
  private end(q: Trap) { for (const s of q.crew) if (s.ai) { s.ai.order.to = null; s.ai.order.wait = false; s.ai.mull = 0; if (!s.ai.target) s.ai.t = 0; } this.traps = this.traps.filter(o => o !== q); }
}
