// Mode pirate sur PC, à terre : le chef et ses hommes se battent dans le camp du roi, et portent les coffres jusqu'à la chaloupe. Aucun affichage ici.
// La terre est un « navire » immobile dont le pont est le terre-plein (`Sol`, specs.ts) : tout le combat à pied de crew.ts y marche tel quel.
// Le compte des soldats et des coffres reste dans razzia.ts, qui sait aussi mener l'attaque sans le joueur.
import * as THREE from 'three';
import { TAU, clamp } from '../sim/core';
import { type Crews, FOOT, type Man, floorY, settle } from './crew';
import { SMALL } from './fleet';
import { CAMP, type Chest, type Razzia, hold } from './razzia';
import { PShip } from './sim';
import type { PSpec, Sol } from './specs';
/** Un homme debout représente un peu plus de deux soldats ; hommes qui suivent le chef ; allure avec un coffre ; distance pour en prendre un ; secondes avant que la cloche rassemble tout le camp. */
export const LAND = { each: 2.4, crew: [5, 9], /** porteurs envoyés du bord quand le camp est pris */ help: 5, carry: 0.52, grab: 2.2, calm: 9, bell: 14 };
/** Tentes, cabane, caisses et feu : placés aussi par campview.ts. */
export const PROPS: { k: 'tente' | 'cabane' | 'caisses' | 'feu' | 'mât'; x: number; f: number; ry: number; r: number; h: number }[] = [
  { k: 'cabane', x: 0, f: 25.5, ry: 0, r: 4.6, h: 5 }, { k: 'tente', x: -20, f: 15, ry: 0.9, r: 3, h: 3.4 }, { k: 'tente', x: -23, f: 3, ry: 1.5, r: 3, h: 3.4 }, { k: 'tente', x: 21, f: 17, ry: -0.9, r: 3, h: 3.4 }, { k: 'tente', x: 24, f: 4, ry: -1.5, r: 3, h: 3.4 },
  { k: 'feu', x: 0, f: 6, ry: 0, r: 1.3, h: 0.6 }, { k: 'mât', x: -5, f: 13, ry: 0, r: 0.6, h: 14 }, { k: 'caisses', x: 7, f: 14, ry: 0.4, r: 1.6, h: 1.8 }, { k: 'caisses', x: -12, f: 0, ry: 1.1, r: 1.6, h: 1.8 }, { k: 'caisses', x: 9, f: -2, ry: 2, r: 1.6, h: 1.8 }, { k: 'caisses', x: -4, f: -15, ry: 0.2, r: 1.6, h: 1.8 },
];
const sol: Sol = { r: CAMP.r, h: CAMP.h, tip: CAMP.tip, w: CAMP.w, blocks: PROPS.map(p => ({ x: p.x, f: p.f, r: p.r, h: p.h })) };
const GROUND: PSpec = { ...SMALL[0], id: 'terre', name: 'Le camp', L: CAMP.r * 2, B: CAMP.r * 2, D: CAMP.h, masts: [], guns: [], mortars: undefined, crew: 60, sol };
/** Chaloupe, au bout du ponton. */ export const BOAT = { x: 0, f: CAMP.tip + 3.5 };
const P = new THREE.Vector3();
export class Descente {
  /** le camp, tenu pour un navire du roi */ shore: PShip; on = false; private bell = 0; private look = new Map<Man, number>(); private regroup = 0;
  constructor(private crews: Crews, public raid: Razzia, private chief: Man) { this.shore = new PShip(GROUND, 1 - raid.raiders, 'Le camp', raid.at.x, raid.at.z, 0); this.shore.crew = 60; }
  private where(c: Chest) { return { x: c.x - this.shore.pos.x, f: this.shore.pos.z - c.z }; }
  /** Gardes debout, et les nôtres. */ get foes() { return this.crews.aboard(this.shore, this.shore.side).length; } get mates() { return this.crews.aboard(this.shore, this.raid.raiders).length; }
  /** Débarque avec le chef. Faux si c'est impossible. */
  land(s: PShip): boolean {
    const R = this.raid, c = this.crews, r = c.w.rng; if (this.on || !R.send(s, true)) return false; this.on = true; this.bell = 0; this.look.clear(); const n = Math.ceil(R.guard / LAND.each), boss = Math.min(1 + R.diff, Math.ceil(n / 4));
    /* des gardes près de chaque coffre, le reste autour du feu ; un officier devant la cabane */ const L = R.chests.filter(q => q.at === 'île').map(q => this.where(q)); for (let i = 0; i < n; i++) { const at = i < boss ? { x: -3 + i * 3, f: 19 } : L.length && i % 3 ? L[i % L.length] : { x: 0, f: 6 }, a = r.range(0, TAU), d = i < boss ? 0 : r.range(2.4, 5); c.post(this.shore, i < boss ? 0 : i, i < boss ? 'officier' : 'matelot', at.x + Math.sin(a) * d, Math.max(-24, at.f + Math.cos(a) * d), r.range(0, TAU)); }
    const own = c.men.filter(m => m.home === s && m.ship === s && m.role === 'matelot' && !m.down && !m.leap && !m.yield), k = clamp(Math.round(s.crew * 0.06), LAND.crew[0], LAND.crew[1]); own.slice(0, k).forEach((m, i) => this.put(m, ((i % 3) - 1) * 0.9, CAMP.tip + 7 + Math.floor(i / 3) * 1.3)); this.put(this.chief, 0, CAMP.tip + 14); return true;
  }
  private put(m: Man, x: number, f: number) { Object.assign(m, { ship: this.shore, x, f, h: 0, foe: null, wind: 0, aim: 0, guard: false, goal: null, follow: false, box: undefined, leap: null, v: 0 }); m.y = floorY(GROUND, x, f); }
  /** Nombre de coffres que la chaloupe peut encore prendre. */ get room() { const R = this.raid; return hold(R.party!.ship) - R.cargo(R.party!.ship) - R.count('canot'); }
  /** Coffre libre à portée de main. */
  near(m: Man, d = LAND.grab) { const L = this.raid.chests; for (let i = 0; i < L.length; i++) if (L[i].at === 'île') { const q = this.where(L[i]); if (Math.hypot(q.x - m.x, q.f - m.f) < d && !this.taken(i)) return i; } return -1; }
  private taken(i: number) { return this.crews.men.some(m => m.box === i && !m.down); }
  /** Le joueur, ou un homme, prend un coffre. */ lift(m: Man, i: number) { this.raid.chests[i].at = 'porté'; m.box = i; this.raid.ring(); }
  /** Pose ce qu'il porte : dans la chaloupe s'il y est, sinon par terre. */
  drop(m: Man) { const i = m.box; if (i === undefined) return; m.box = undefined; const c = this.raid.chests[i]; if (c.at !== 'porté') return; if (this.byBoat(m)) { c.at = 'canot'; this.raid.events.push({ t: 'coffre', ship: this.raid.party!.ship, n: this.raid.count('canot') }); return; } const p = this.crews.at(m, P); c.at = 'île'; c.x = p.x; c.z = p.z; }
  byBoat(m: Man) { return Math.hypot(m.x - BOAT.x, m.f - BOAT.f) < 3.4; }
  /** « Avec moi ! » : tout le monde lâche son adversaire et revient vers le chef. */ call() { this.regroup = 4; return this.mates - 1; }
  /** Un homme est tombé : il lâche son coffre, et le camp perd ses soldats. */
  fell(m: Man) { if (m.ship !== this.shore) return; const i = m.box; if (i !== undefined) { m.box = undefined; const c = this.raid.chests[i]; if (c.at === 'porté') { const p = this.crews.at(m, P); c.at = 'île'; c.x = p.x; c.z = p.z; } } if (m.side === this.shore.side && this.on) { this.raid.slay(LAND.each); if (!this.crews.men.some(o => o !== m && o.home === this.shore && !o.down)) { this.raid.guard = 0; const s = this.raid.party!.ship; this.raid.events.push({ t: 'reddition', ship: s, n: 1 }); this.crews.men.filter(o => o.home === s && o.ship === s && o.role === 'matelot' && !o.down && !o.leap && !o.yield).slice(0, Math.max(0, LAND.help - this.mates + 1)).forEach((o, i) => this.put(o, ((i % 3) - 1) * 0.9, CAMP.tip + 5 + Math.floor(i / 3) * 1.3)); } } }
  step(dt: number) {
    if (!this.on) return; const R = this.raid; this.regroup = Math.max(0, this.regroup - dt); if (R.alert) this.bell += dt; else if (this.crews.men.some(m => m.ship === this.shore && m.side === this.shore.side && m.foe && m.hp < m.max)) R.ring();
    for (const m of this.crews.men) if (m.ship === this.shore && m.box !== undefined && R.chests[m.box].at === 'porté') { const p = this.crews.at(m, P); R.chests[m.box].x = p.x; R.chests[m.box].z = p.z; }
    /* boulets tombés sur le camp depuis la mer : des soldats tombent aussi sous nos yeux */ const want = Math.ceil(R.guard / LAND.each), L = this.crews.men.filter(m => m.home === this.shore && !m.down); if (L.length > want + 1) { const v = L.find(m => m.role === 'matelot'); if (v) { const g = R.guard; v.hp = 0; v.down = 0.001; this.fell(v); R.guard = g; } }
    /* le chef n'est plus à terre : c'est fini */ if (this.chief.ship !== this.shore && !this.chief.leap) this.end();
  }
  /** Celui que les hommes suivent : le pirate du joueur. */ private get head() { return this.crews.men.find(m => m.me && m.ship === this.shore) ?? this.chief; }
  /** Ce que fait un homme à terre quand il ne se bat pas. */
  task(m: Man, dt: number): boolean {
    if (m.ship !== this.shore) return false; const c = this.crews, R = this.raid, me = this.head, ours = m.side === R.raiders; let t = (this.look.get(m) ?? 0) - dt; const see = t <= 0; if (see) t = 0.4; this.look.set(m, t);
    if (!ours) { if (see && !m.foe) m.foe = c.pickFoe(m); if (m.foe || this.bell < LAND.bell * ((m.seed * 7) % 1) + 3) return false; /* la cloche : ils accourent, chacun à son moment */ const d = Math.hypot(me.x - m.x, me.f - m.f); if (me.ship !== this.shore || d < 11) return false; c.walk(m, me.x, me.f, FOOT.run * 0.72, dt); return true; }
    if (m.box !== undefined) { const i = m.box, q = R.chests[i]; if (q.at === 'porté') { c.walk(m, BOAT.x, BOAT.f, FOOT.run * 0.62, dt); m.foe = null; if (this.byBoat(m)) this.drop(m); return true; } const w = this.where(q); if (q.at !== 'île' || this.threat(w.x, w.f)) { m.box = undefined; return false; } if (Math.hypot(w.x - m.x, w.f - m.f) < 1.3) this.lift(m, i); else c.walk(m, w.x, w.f, FOOT.run * 0.8, dt); m.foe = null; return true; }
    if (this.regroup > 0) { m.foe = null; if (Math.hypot(me.x - m.x, me.f - m.f) > 3) c.walk(m, me.x, me.f, FOOT.run, dt); return true; }
    if (see) { m.foe = c.pickFoe(m); if (!m.foe && this.room > c.men.filter(o => o.box !== undefined && !o.down).length) { let b = -1, bd = 30; R.chests.forEach((q, i) => { if (q.at !== 'île' || this.taken(i)) return; const w = this.where(q), d = Math.hypot(w.x - me.x, w.f - me.f); if (d < bd && !this.threat(w.x, w.f)) { bd = d; b = i; } }); /* la moitié des hommes au plus porte, les autres couvrent */ if (b >= 0 && c.men.filter(o => o.box !== undefined && !o.me && !o.down).length < Math.max(1, this.mates / 2)) { m.box = b; return true; } } } if (m.foe) return false;
    const k = m.id % 7, a = me.h + Math.PI + (k - 3) * 0.42, d = 2.6 + (k % 3) * 1.3, x = me.x + Math.sin(a) * d, f = me.f + Math.cos(a) * d, l = Math.hypot(x - m.x, f - m.f); if (l > 1.2) c.walk(m, x, f, l > 6 ? FOOT.run : FOOT.walk, dt); return true;
  }
  private threat(x: number, f: number) { return this.crews.men.some(m => m.ship === this.shore && m.side === this.shore.side && !m.down && !m.yield && Math.hypot(m.x - x, m.f - f) < LAND.calm); }
  /** Tout le monde rentre à bord, avec la chaloupe. */
  end() {
    if (!this.on) return; this.on = false; const R = this.raid, s = R.party?.ship, c = this.crews; for (const m of c.men) { if (m.ship !== this.shore) continue; m.box = undefined; if (m.home === this.shore || m === this.chief || !s) continue; m.ship = s; m.foe = null; m.goal = null; m.follow = false; m.x = m.post.x; m.f = m.post.f; settle(m, s.spec); m.y = floorY(s.spec, m.x, m.f); } c.men = c.men.filter(m => m.home !== this.shore); this.look.clear(); if (this.chief.ship === this.shore && s) c.seat(this.chief, s); for (const q of R.chests) if (q.at === 'porté') q.at = 'île'; R.home();
  }
}
