// Mode pirate, trombes marines, sans affichage : en pleine tempête, elles traversent la bataille, arrachent les mâts et font tourner les navires pris dedans. L'image est dans trombeview.ts.
import { Rng, TAU, clamp, sat, smooth, wrapPi } from '../sim/core';
import type { PShip, PWorld } from './sim';
import { Rec } from './stats';
/** Force de tempête qu'il faut, et sous laquelle elles meurent ; combien à la fois ; attentes et durée (s) ; vitesse (m/s) ; rayon du tourbillon et portée de l'aspiration (m) ; secondes pendant lesquelles un navire reste pris ; secondes entre deux coups sur la mâture. */
export const SPOUT = { gale: 0.8, end: 0.45, max: 3, first: [5, 11], pause: [13, 24], life: [48, 66], speed: 8, R: 14, reach: 72, grip: 6.5, tear: 1.1 } as const;
export interface Spout { id: number; x: number; z: number; vx: number; vz: number; /** force, 0 à 1 */ k: number; t: number; life: number; /** sens : 1 comme les aiguilles d'une montre */ way: 1 | -1; seed: number; /** navires pris : temps passé dedans ; au-delà de `grip`, rejetés */ held: Map<PShip, number> }
export class Spouts {
  list: Spout[] = []; /** annonces ; la partie peut fournir sa propre liste */ cues: { msg: string; lvl: 0 | 1 | 2 }[] = [];
  private r: Rng; private wait = -1; private ids = 0; private warned = new Set<number>(); private rec = new Rec('une trombe marine', 2);
  constructor(private w: PWorld, seed: number) { this.r = new Rng(seed * 7 + 19); this.r.next(); }
  private say(msg: string, lvl: 0 | 1 | 2) { this.cues.push({ msg, lvl }); if (this.cues.length > 20) this.cues.shift(); }
  private deep(x: number, z: number, d = 14) { return this.w.land.empty || this.w.land.depth(x, z) > d; }
  step(dt: number) {
    const w = this.w; if (w.gale < SPOUT.gale) this.wait = -1; else { if (this.wait < 0) this.wait = this.r.range(...SPOUT.first); if ((this.wait -= dt) <= 0) { this.wait = this.r.range(...SPOUT.pause); if (this.list.length < SPOUT.max) this.rise(); } } if (!this.list.length) return;
    for (const o of this.list) {
      o.t += dt; const wild = w.gale > SPOUT.end; if (!wild) o.life = Math.min(o.life, o.t + 4); o.k = smooth(0, 5, o.t) * smooth(0, 4, o.life - o.t); const a = 0.35 * Math.sin(o.t * 0.31 + o.seed), c = Math.cos(a), s = Math.sin(a), x = o.x + (o.vx * c - o.vz * s) * dt, z = o.z + (o.vx * s + o.vz * c) * dt; if (this.deep(x, z)) { o.x = x; o.z = z; } else o.life = Math.min(o.life, o.t + 4); /* elle meurt en touchant terre */
      for (const p of w.ships) if (p.afloat && !p.out) this.pull(o, p, dt); this.warn(o);
    }
    this.list = this.list.filter(o => o.t < o.life);
  }
  /** Une trombe descend du ciel, au large d'un navire, et vient vers lui. */
  private rise() {
    const w = this.w, r = this.r, L = w.ships.filter(s => s.alive && !s.out); if (!L.length) return; const me = w.tally.me, T = me?.alive && r.chance(0.4) ? me : r.pick(L);
    for (let i = 0; i < 10; i++) { const a = r.range(0, TAU), d = r.range(150, 230), x = T.pos.x + Math.sin(a) * d, z = T.pos.z - Math.cos(a) * d; if (!this.deep(x, z, 20) || w.ships.some(s => s.afloat && Math.hypot(s.pos.x - x, s.pos.z - z) < 85)) continue; const b = a + Math.PI + r.range(-0.3, 0.3); this.add(x, z, Math.sin(b) * SPOUT.speed, -Math.cos(b) * SPOUT.speed, r.range(...SPOUT.life)); return; }
  }
  add(x: number, z: number, vx: number, vz: number, life: number) { const o: Spout = { id: ++this.ids, x, z, vx, vz, k: 0, t: 0, life, way: this.r.chance(0.5) ? 1 : -1, seed: this.r.range(0, TAU), held: new Map() }; this.list.push(o); this.w.tally.spout.seen++; return o; }
  private warn(o: Spout) { const me = this.w.tally.me; if (!me?.alive || this.warned.has(o.id)) return; const dx = o.x - me.pos.x, dz = o.z - me.pos.z; if (Math.hypot(dx, dz) > 240 || o.t < 1.5) return; this.warned.add(o.id); const b = wrapPi(Math.atan2(dx, -dz) - me.heading), q = Math.abs(b) < 0.6 ? 'droit devant' : Math.abs(b) > 2.5 ? 'derrière vous' : b > 0 ? 'à tribord' : 'à bâbord'; this.say(`Trombe marine ${q} ! Écartez-vous`, 2); }
  private pull(o: Spout, s: PShip, dt: number) {
    const w = this.w, dx = s.pos.x - o.x, dz = s.pos.z - o.z, d = Math.hypot(dx, dz) || 0.01, reach = SPOUT.reach + s.spec.L * 0.3; if (d > reach || o.k < 0.05) return; const ux = dx / d, uz = dz / d, light = clamp(30 / s.spec.L, 0.4, 1.25), near = sat(1 - (d - SPOUT.R) / (reach - SPOUT.R)), T = o.held.get(s) ?? 0, flung = T >= SPOUT.grip;
    /* loin : elle attire et fait dériver en rond ; dedans : elle garde le navire sur son bord ; à la fin, elle le rejette */ const spin = o.k * light * (1.5 + 8 * near * near), pull = flung ? -10 * near : d > SPOUT.R * 0.8 ? 5.5 * near : -3, vx = -uz * o.way * spin - ux * pull * o.k * light, vz = ux * o.way * spin - uz * pull * o.k * light;
    const x = s.pos.x + vx * dt, z = s.pos.z + vz * dt; if (this.deep(x, z, s.spec.T + 2)) { s.pos.x = x; s.pos.z = z; } s.heading = wrapPi(s.heading + o.way * o.k * light * (flung ? 0.35 : 1.15) * near ** 3 * dt);
    if (flung || s.eaten || d > SPOUT.R + s.spec.B * 0.5 + 4 || o.k < 0.5) return;
    /* prise */ const me = s === w.tally.me; if (!T) { w.tally.whirl(s); if (me) this.say('Prise dans la trombe ! Tenez bon', 2); else w.note(s, 'est pris dans une trombe marine', 2); } o.held.set(s, T + dt); s.wr += Math.sin(o.t * 2.6 + o.seed) * 0.5 * light * dt; s.u *= 1 - 0.5 * dt; for (const m of s.masts) for (const q of m.sails) q.k = Math.max(0, q.k - 0.09 * light * dt);
    if (Math.floor((T + dt) / SPOUT.tear) > Math.floor(T / SPOUT.tear)) this.tear(o, s, light); if (me && T + dt >= SPOUT.grip) this.say('La trombe vous recrache !', 1);
  }
  /** Un mât s'en va, avec quelques hommes. Tout va au compte de la trombe. */
  private tear(o: Spout, s: PShip, light: number) {
    const w = this.w, r = this.r, L = s.masts.map((m, i) => ({ m, i })).filter(q => q.m.top > q.m.h * 0.45), A = w.tally, by = A.by, wild = A.wild; A.by = null; A.wild = this.rec; if (L.length && r.chance(0.35 + 0.3 * light)) { const { m, i } = r.pick(L); s.fell(i, m.h * r.range(0.12, 0.42), r.range(0, TAU), w); A.torn(); } s.kill(s.spec.crew * r.range(0.008, 0.02), w); s.lastHit = w.time; A.by = by; A.wild = wild; void o;
  }
  /** Cap pour s'écarter d'une trombe toute proche ; nul si la voie est libre. Un navire sur deux la voit trop tard. */
  flee(s: PShip): number | null { for (const o of this.list) { if (s.id % 2 === 0 || o.t > o.life - 4) continue; const dx = s.pos.x - o.x, dz = s.pos.z - o.z, d = Math.hypot(dx, dz); if (d > 105 + s.spec.L * 0.5 || (dx * o.vx + dz * o.vz) / (d || 1) < -SPOUT.speed * 0.5) continue; const out = Math.atan2(dx, -dz), go = Math.atan2(o.vx, -o.vz), side = Math.sign(wrapPi(out - go)) || 1; /* de côté, hors de son chemin */ return wrapPi(go + side * 1.45); } return null; }
}
