// Mode pirate sur PC : les hommes d'un navire qui coule se jettent à l'eau, et les navires de l'ordinateur viennent les repêcher.
// Les deux camps le font pour les leurs. Le joueur n'a rien à faire : son propre équipage est secouru aussi.
import * as THREE from 'three';
import { clamp, wrapPi } from '../sim/core';
import { TRAITS } from './caracteres';
import { SAGA } from './saga';
import type { Ball, PShip, PWorld } from './sim';

/** Réglages : secondes avant les premières noyades, puis durée pour perdre tout le monde ; détour au plus (m) ; portée des canots (m) ; vitesse au plus pour embarquer ; chargement d'un canot (s), sa vitesse vide puis plein (m/s) ; hommes par canot, canots au plus ; distance où un ennemi l'inquiète, puis lui fait faire demi-tour (m) ; part des hommes perdus quand un canot est touché ; temps laissé à un sauveteur ; ennemis qui rendent l'endroit trop dangereux. */
export const HELP = { calm: 90, drown: 150, far: 460, reach: 62, slow: 6.5, load: 4.5, out: 7.5, home: 6, seats: 40, boats: 3, fear: 130, turn: 60, lost: 0.5, patience: 85, hot: 1.5 };
/** Hommes à l'eau, comptés par navire d'origine : un sauveteur qui coule remet les siens et ses rescapés à la mer. */
type Souls = Map<PShip, number>;
export interface Raft { id: number; from: PShip; side: number; x: number; z: number; /** largeur du groupe (m) */ r: number; t: number; souls: Souls; /** hommes au départ */ n0: number; by: PShip | null; /** depuis l'envoi du sauveteur */ since: number; /** hommes embarqués par ce sauveteur */ got: number; /** canots mis à l'eau par ce sauveteur, en tout */ sent: number; /** canots perdus */ sunk: number; /** déjà essayé, en vain */ failed: PShip[] }
/** Un canot : au sauveteur, ou celui du naufragé (`by` nul), bondé et qui n'avance pas. C'est un vrai bateau : un boulet le coule. */
export interface Boat { id: number; k: number; raft: Raft; by: PShip | null; side: number; x: number; z: number; /** cap et vitesse */ h: number; u: number; phase: 'aller' | 'charge' | 'retour' | 'dérive'; /** secondes dans cette étape */ t: number; men: Souls; /** instant de la dernière frayeur */ scared: number }
const UP = new THREE.Vector3(0, 1, 0), sum = (m: Souls) => { let n = 0; for (const k of m.values()) n += k; return n; };
const put = (m: Souls, s: PShip, n: number) => m.set(s, (m.get(s) ?? 0) + n);

export class Rescue {
  rafts: Raft[] = []; boats: Boat[] = []; /** canots coulés, par camp */ smashed: [number, number] = [0, 0]; /** rescapés à bord de chaque sauveteur */ aboard = new Map<PShip, Souls>(); /** repêchés par camp, pour le bilan */ saved: [number, number] = [0, 0];
  /** dernier navire du joueur à avoir sombré */ private own: PShip | null = null; private seen = new Set<PShip>(); private t = 0; private next = 1;
  constructor(private w: PWorld) {}
  left(r: Raft) { return sum(r.souls); }
  /** Ce navire est en train de porter secours. */ has(s: PShip) { return this.rafts.some(r => r.by === s); }
  /** Un navire sombre : son équipage, et ceux qu'il avait repêchés, se retrouvent à l'eau. */
  sink(s: PShip) {
    if (this.seen.has(s) || s.side > 1 || s.fuse) return; this.seen.add(s); if (s === this.w.tally.me) this.own = s; const k = s.broken ? SAGA.blast : 1, souls: Souls = new Map([[s, s.broken ? s.spec.crew * k : Math.min(s.spec.crew, s.crew + s.hurtMen)]]), held = this.aboard.get(s); if (held) { for (const [o, n] of held) put(souls, o, n * k); this.saved[s.side] -= sum(held); this.aboard.delete(s); }
    const n0 = sum(souls); if (n0 < 1) return; /* du bord opposé à l'ennemi le plus proche */ let foe: PShip | null = null, fd = 1e9; for (const o of this.w.ships) if (o.side !== s.side && o.alive) { const d = o.pos.distanceTo(s.pos); if (d < fd) { fd = d; foe = o; } } const q = foe && (foe.pos.x - s.pos.x) * -s.fz + (foe.pos.z - s.pos.z) * s.fx > 0 ? -1 : 1, off = q * (s.spec.B * 0.5 + 15);
    this.rafts.push({ id: this.next++, from: s, side: s.side, x: s.pos.x - s.fz * off, z: s.pos.z + s.fx * off, r: 5 + Math.sqrt(n0) * 0.6, t: 0, souls, n0, by: null, since: 0, got: 0, sent: 0, sunk: 0, failed: [] }); const r = this.rafts[this.rafts.length - 1]; if (n0 > 45 && !s.broken) this.boat(r, null, r.x + 4, r.z + 3, r.id * 2.1);
  }
  private boat(r: Raft, by: PShip | null, x: number, z: number, h: number, k = 0) { this.boats.push({ id: this.next++, k, raft: r, by, side: r.side, x, z, h, u: 0, phase: by ? 'aller' : 'dérive', t: 0, men: new Map(), scared: -99 }); }
  /** Marins de `s` qui rentreront : ceux qu'on a repêchés, et une partie de ceux qui flottent encore. Rien si le navire n'a pas sombré. */
  back(s: PShip): number | null { if (!this.seen.has(s)) return null; let n = 0; for (const m of this.aboard.values()) n += m.get(s) ?? 0; for (const r of this.rafts) n += (r.souls.get(s) ?? 0) * SAGA.rescue; for (const b of this.boats) n += (b.men.get(s) ?? 0) * SAGA.rescue; return Math.min(s.spec.crew, n); }
  step(dt: number) {
    const w = this.w; if (!this.rafts.length) return; for (const r of this.rafts) this.live(r, dt); for (const b of [...this.boats]) this.row(b, dt); this.rafts = this.rafts.filter(r => { if (this.left(r) >= 0.5 || this.out(r).length) return true; this.done(r); this.free(r); return false; }); this.boats = this.boats.filter(b => this.rafts.includes(b.raft));
    if ((this.t -= dt) > 0) return; this.t = 1; for (const side of [0, 1]) { const mine = w.ships.filter(s => s.side === side && s.alive && !s.fuse && !s.out), most = mine.length < 3 ? 1 : clamp(Math.round(mine.length / 6), 1, 3); let busy = this.rafts.filter(r => r.side === side && r.by).length; for (const r of this.rafts.filter(r => r.side === side && !r.by).sort((a, b) => this.left(b) - this.left(a))) { if (busy >= most) break; if (this.send(r, mine)) busy++; } }
  }
  /** Canots du sauveteur encore dehors pour ce groupe. */ out(r: Raft) { return this.boats.filter(b => b.raft === r && b.by); }
  /** Les hommes dérivent, fatiguent, et un des leurs vient mettre ses canots à l'eau. */
  private live(r: Raft, dt: number) {
    const w = this.w; r.t += dt; r.x += Math.sin(w.windTo) * 0.25 * dt; r.z -= Math.cos(w.windTo) * 0.25 * dt; const near0 = this.boats.some(b => b.raft === r && b.phase === 'charge'); if (r.t > HELP.calm && !near0) { const n = (r.n0 / HELP.drown) * dt, all = this.left(r); for (const [s, k] of r.souls) r.souls.set(s, Math.max(0, k - (n * k) / Math.max(all, 1e-6))); }
    const s = r.by; if (!s) return; r.since += dt; const o = s.ai?.order, B = this.out(r), late = r.since > HELP.patience + (r.sent ? 45 : 0); if (!o || !s.alive || s.side !== r.side || s.health < (r.sent ? 0.22 : 0.32) || late || (r.sunk > 1 && !B.length)) { r.failed.push(s); for (const b of B) this.spill(b, 1); this.free(r); return; }
    const d = Math.hypot(r.x - s.pos.x, r.z - s.pos.z), near = d < HELP.reach + s.spec.L * 0.5, all = this.left(r); o.to = { x: r.x, z: r.z }; /* on coupe les voiles assez tôt pour s'arrêter à côté d'eux, pas dessus ; canots dehors, on les attend */ o.pace = B.length || d < s.spec.L * 0.5 + 32 + s.u * 4 ? 0 : d < 130 ? 0.5 : 1;
    if (!near || s.u > HELP.slow || B.length || all < 0.5 || this.peril(r.x, r.z, r.side) < HELP.turn) return; const n = clamp(Math.ceil(all / HELP.seats), 1, HELP.boats); for (let k = 0; k < n; k++) { const [x, z] = this.ladder(s, r.x, r.z, k, n); this.boat(r, s, x, z, Math.atan2(r.x - x, -(r.z - z)), k); r.sent++; }
  }
  /** Pied de l'échelle : le long du sauveteur, du côté de (x, z). */
  private ladder(s: PShip, x: number, z: number, k: number, n: number) { const q = (x - s.pos.x) * -s.fz + (z - s.pos.z) * s.fx > 0 ? 1 : -1, a = q * (s.spec.B * 0.5 + 1.8), f = (k - (n - 1) / 2) * 8; return [s.pos.x - s.fz * a + s.fx * f, s.pos.z + s.fx * a + s.fz * f] as const; }
  /** Distance de l'ennemi valide le plus proche. */ private peril(x: number, z: number, side: number) { let m = 1e9; for (const o of this.w.ships) if (o.side !== side && o.alive && !o.out) m = Math.min(m, Math.hypot(o.pos.x - x, o.pos.z - z)); return m; }
  /** Un canot avance : aller, chargement, retour. Sous le feu il zigzague et force l'allure ; si l'ennemi barre la route, il rentre. */
  private row(b: Boat, dt: number) {
    const w = this.w, r = b.raft, s = b.by; b.t += dt; if (!s) { b.x += Math.sin(w.windTo) * 0.25 * dt; b.z -= Math.cos(w.windTo) * 0.25 * dt; if (this.left(r) < r.n0 * 0.12) this.drop(b); return; } if (r.by !== s) return;
    const foe = this.peril(b.x, b.z, b.side), fear = w.time - b.scared < 6 || foe < HELP.fear; if (b.phase === 'aller' && foe < HELP.turn) { b.phase = 'retour'; b.t = 0; }
    if (b.phase === 'charge') { b.u = 0; const all = this.left(r), N = Math.max(1, this.out(r).filter(q => q.phase === 'charge').length), n = Math.min(all, (r.n0 / HELP.load / Math.max(N, r.sent)) * dt * N); for (const [k, v] of r.souls) { const q = (n * v) / Math.max(all, 1e-6); r.souls.set(k, v - q); put(b.men, k, q); } if (all - n < 0.5 || sum(b.men) > HELP.seats * 1.6 || foe < HELP.turn * 0.6) { if (all - n < 0.5) { for (const [k, v] of r.souls) put(b.men, k, v); r.souls.clear(); } b.phase = 'retour'; b.t = 0; } return; }
    const n = Math.max(1, this.out(r).length), go = b.phase === 'aller', a = b.k * 2.4 + r.id, [x, z] = go ? [r.x + Math.sin(a) * r.r * 0.45, r.z + Math.cos(a) * r.r * 0.45] : this.ladder(s, b.x, b.z, Math.min(b.k, n - 1), n), dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), want = Math.atan2(dx, -dz) + (fear && d > 14 ? Math.sin(w.time * 1.6 + b.id) * 0.7 : 0);
    b.h += clamp(wrapPi(want - b.h), -2.2 * dt, 2.2 * dt); const top = (go ? HELP.out : HELP.home) * (fear ? 1.25 : 1) * clamp(d / 8, 0.35, 1); b.u += (top - b.u) * Math.min(1, dt * 1.5); const st = Math.cos(wrapPi(want - b.h)) > 0.2 ? 1 : 0.3; b.x += Math.sin(b.h) * b.u * st * dt; b.z -= Math.cos(b.h) * b.u * st * dt;
    if (go) { if (d < 3.5) { b.phase = 'charge'; b.t = 0; } } else if (d < 4.5) { const N = sum(b.men); let m = this.aboard.get(s); if (!m) this.aboard.set(s, (m = new Map())); for (const [k, v] of b.men) put(m, k, v); r.got += N; this.saved[r.side as 0 | 1] += N; this.drop(b); }
  }
  private drop(b: Boat) { this.boats = this.boats.filter(q => q !== b); }
  /** Le canot n'existe plus : la part `k` de ses hommes retourne à l'eau, le reste est perdu. */
  private spill(b: Boat, k: number) { for (const [s, n] of b.men) put(b.raft.souls, s, n * k); this.drop(b); }
  /** Un boulet passe : touche-t-il un canot ? Rend vrai s'il est arrêté. */
  stop(b: Ball, from: { x: number; y: number; z: number }): boolean {
    const w = this.w; for (const c of [...this.boats]) { const dx = b.p.x - from.x, dy = b.p.y - from.y, dz = b.p.z - from.z, l = dx * dx + dz * dz || 1, k = clamp(((c.x - from.x) * dx + (c.z - from.z) * dz) / l, 0, 1), px = from.x + dx * k - c.x, pz = from.z + dz * k - c.z, off = Math.hypot(px, pz); if (off > 16) continue; const y = from.y + dy * k - w.sea.height(c.x, c.z, 1); if (y > 9) continue; c.scared = w.time; const f = Math.abs(px * Math.sin(c.h) - pz * Math.cos(c.h)), q = Math.abs(px * Math.cos(c.h) + pz * Math.sin(c.h)); if (f > 3.6 || q > 1.5 || y > 1.7 || y < -0.7) continue; this.smash(c, b.from); return true; } return false;
  }
  /** Le canot vole en éclats. */
  smash(c: Boat, from: PShip) {
    const w = this.w, r = c.raft, y = w.sea.height(c.x, c.z, 1), at = new THREE.Vector3(c.x, y + 0.5, c.z); if (!this.boats.includes(c)) return; w.emit({ t: 'bois', p: at, d: UP, k: 1.6, ship: from }); w.emit({ t: 'gerbe', p: at.clone().setY(y), cal: 12 }); this.smashed[c.side as 0 | 1]++;
    let lost = 0; if (c.by) { lost = sum(c.men) * HELP.lost; r.sunk++; const by = c.by; this.spill(c, 1 - HELP.lost); w.note(by, 'perd un canot', 1); } else { const all = this.left(r); lost = Math.min(all, 14) * HELP.lost; for (const [s, n] of r.souls) r.souls.set(s, n * (1 - lost / Math.max(all, 1e-6))); this.drop(c); }
    const N = Math.round(lost), me = w.tally.me; if (from === me && !me.ai) w.staff.say(c.side === me.side ? 'Vous avez coulé un canot des nôtres !' : `Canot coulé${N ? `, ${N} marin${N > 1 ? 's' : ''} de moins` : ''}`, c.side === me.side ? 2 : 1, 0); else if (me && c.side === me.side && r.from === this.own) w.staff.say('Ils ont coulé un canot de vos hommes !', 2, 0);
  }
  /** Canot sous la croix du joueur : le plus près de la ligne de visée. */
  pick(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }) { let B: Boat | null = null, bt = 0, best = 1; for (const b of this.boats) { const x = b.x - o.x, y = this.w.sea.height(b.x, b.z, 1) + 0.5 - o.y, z = b.z - o.z, t = x * d.x + y * d.y + z * d.z; if (t < 5 || t > 340) continue; const off = Math.hypot(x - d.x * t, y - d.y * t, z - d.z * t) / (3.2 + t * 0.014); if (off < best) { best = off; B = b; bt = t; } } return B && { b: B, t: bt }; }
  private done(r: Raft) { const w = this.w, s = r.by, N = Math.round(r.got); if (!s || !N) return; w.note(s, `a repêché ${N} marin${N > 1 ? 's' : ''} ${de(r.from.name)}`, 0); const me = w.tally.me; if (r.from === this.own) w.staff.say(`${s.name} a repêché ${N} de vos marins`, 0, 0); else if (me?.side === r.side && N > 25) w.staff.say(`${s.name} a repêché ${N} marins ${de(r.from.name)}`, 0); }
  private free(r: Raft) { const s = r.by; r.by = null; r.since = r.got = r.sent = r.sunk = 0; if (!s?.ai) return; const o = s.ai.order; o.to = null; o.pace = undefined; s.ai.mull = 0; }
  /** Choisit qui y va : un navire proche, léger, en bon état, qui n'est pas pris dans un duel. Les capitaines loyaux y vont plus volontiers. */
  private send(r: Raft, mine: PShip[]) {
    const w = this.w; let hot = 0; for (const o of w.ships) if (o.side !== r.side && o.alive && !o.out && Math.hypot(o.pos.x - r.x, o.pos.z - r.z) < 170) hot += o.spec.L > 26 ? 1 : 0.5; if (hot >= HELP.hot) return false;
    let B: PShip | null = null, bv = 1e9; for (const s of mine) { const a = s.ai, o = a?.order; if (!a || !o || o.to || o.wait || o.follow || a.back || s.gold || r.failed.includes(s) || s.health < 0.45 || s.rig < 0.45 || s.steer < 0.5 || w.linked(s).length) continue; const d = Math.hypot(s.pos.x - r.x, s.pos.z - r.z); if (d > HELP.far) continue; /* un duel serré ne s'abandonne pas */ const duel = s.near < 90 && d > 110 ? 160 : 0, v = (d + 60 + duel + s.spec.L * 2.5) / Math.sqrt(TRAITS[a.temper ?? 'loyal'].care); if (v < bv) { bv = v; B = s; } }
    if (!B) return false; r.by = B; r.since = r.got = r.sent = r.sunk = 0; B.ai!.order.to = { x: r.x, z: r.z }; B.ai!.order.pace = 1; if (r.from === this.own) w.staff.say(`${B.name} vient chercher votre équipage`, 0, 0); return true;
  }
}
const de = (t: string) => (/^[AEIOUYÉH]/.test(t) && !/^(HMS|Henry)/.test(t) ? `d’${t}` : /^Le /.test(t) ? `du ${t.slice(3)}` : `de ${t}`);
