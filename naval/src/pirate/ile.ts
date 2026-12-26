// Mode pirate : l'île au milieu de la bataille, sans affichage. Deux objectifs sur le même lieu :
// « trésor » : charger les coffres de l'île et les ramener à son mouillage ; « assaut » : un camp débarque, l'autre l'en empêche.
// Ne connaît que des coffres : ni or, ni bourse (voir butin.ts). Sert contre un ami, et peut servir contre l'ordinateur.
import { clamp } from '../sim/core';
import type { PShip } from './sim';
export type Goal = 'trésor' | 'assaut';
/** Réglages. Distances en mètres, durées en secondes. */
export const ILE = {
  /** eau où l'on accoste, comptée depuis le bord théorique de l'île */ reach: 150, /** vitesse au plus pour travailler avec la terre */ slow: 4.5,
  chests: 5, /** charger un coffre */ load: 11, /** allure d'un navire chargé, par coffre */ drag: 0.86, /** repêcher un coffre qui flotte */ grab: 32,
  /** rayon du mouillage où l'on met les coffres à l'abri */ home: 130, /** débarquement complet avec un seul navire, et gain de chaque navire en plus */ land: 230, more: 0.35, /** les défenseurs présents freinent ; plage vide, l'assaut reflue */ ebb: 0.35, /** durée de l'assaut */ time: 480,
};
/** Coffres qu'un navire peut porter. */
export const hold = (s: PShip) => (s.spec.L < 18 ? 1 : s.spec.L < 32 ? 2 : 3);
export interface Chest { at: 'île' | 'bord' | 'mer' | 'abri'; ship: number; x: number; z: number; side: number }
export interface Place { x: number; z: number; r: number }
export type IleEvent = { t: 'chargé' | 'repêché' | 'perdu' | 'abri'; ship: number; side: number; n: number };
export class Ile {
  chests: Chest[]; /** coffres mis à l'abri, par camp */ won: [number, number] = [0, 0]; /** chargement en cours, par navire (0 à 1) */ work = new Map<number, number>(); /** débarquement, 0 à 1 */ taken = 0; left = ILE.time; events: IleEvent[] = []; private pace = new Map<number, number>();
  /** `homes` : mouillage de chaque camp ; `attacker` : camp qui débarque (assaut). */
  constructor(public goal: Goal, public isle: Place, public homes: [Place, Place], public attacker: 0 | 1 = 0) { this.chests = goal === 'trésor' ? Array.from({ length: ILE.chests }, () => ({ at: 'île', ship: 0, x: isle.x, z: isle.z, side: -1 })) : []; }
  get ring() { return this.isle.r + ILE.reach; }
  /** Coffres nécessaires pour l'emporter : plus de la moitié. */ get need() { return Math.floor(ILE.chests / 2) + 1; }
  ashore(s: PShip) { return Math.hypot(s.pos.x - this.isle.x, s.pos.z - this.isle.z) < this.ring; }
  cargo(s: PShip) { let n = 0; for (const c of this.chests) if (c.at === 'bord' && c.ship === s.id) n++; return n; }
  get onIsle() { return this.chests.filter(c => c.at === 'île').length; }
  /** Rend le camp vainqueur, ou -1 tant que rien n'est joué. */
  step(ships: PShip[], dt: number): number { return this.goal === 'trésor' ? this.loot(ships, dt) : this.assault(ships, dt); }
  private loot(ships: PShip[], dt: number) {
    const by = new Map(ships.map(s => [s.id, s]));
    for (const c of this.chests) if (c.at === 'bord') { const s = by.get(c.ship); if (s) { c.x = s.pos.x; c.z = s.pos.z; } if (!s || !s.alive) { c.at = 'mer'; const a = this.chests.indexOf(c) * 2.4; c.x += Math.cos(a) * 9; c.z += Math.sin(a) * 9; this.events.push({ t: 'perdu', ship: c.ship, side: c.side, n: 1 }); } }
    for (const s of ships) {
      if (!s.alive) { this.work.delete(s.id); continue; } let n = this.cargo(s); const side = s.side, H = this.homes[side], room = hold(s);
      for (const c of this.chests) if (c.at === 'mer' && n < room && Math.hypot(c.x - s.pos.x, c.z - s.pos.z) < ILE.grab) { c.at = 'bord'; c.ship = s.id; c.side = side; n++; this.events.push({ t: 'repêché', ship: s.id, side, n: 1 }); }
      if (n && Math.hypot(s.pos.x - H.x, s.pos.z - H.z) < H.r) { for (const c of this.chests) if (c.at === 'bord' && c.ship === s.id) c.at = 'abri'; this.won[side] += n; this.events.push({ t: 'abri', ship: s.id, side, n }); n = 0; }
      if (n < room && this.onIsle && Math.abs(s.u) < ILE.slow && this.ashore(s)) { const k = (this.work.get(s.id) ?? 0) + dt / ILE.load; if (k >= 1) { const c = this.chests.find(c => c.at === 'île')!; c.at = 'bord'; c.ship = s.id; c.side = side; n++; this.work.delete(s.id); this.events.push({ t: 'chargé', ship: s.id, side, n: 1 }); } else this.work.set(s.id, k); } else this.work.delete(s.id);
      this.burden(s, n);
    }
    return this.won[0] >= this.need ? 0 : this.won[1] >= this.need ? 1 : -1;
  }
  /** Un navire chargé va moins vite ; vidé, il retrouve son allure. */
  private burden(s: PShip, n: number) { const v = this.pace.get(s.id); if (v === undefined && !n) return; const own = v ?? s.spec.v; if (v === undefined) this.pace.set(s.id, own); const w = own * ILE.drag ** n; if (Math.abs(s.spec.v - w) > 1e-6) s.spec = { ...s.spec, v: w }; }
  private assault(ships: PShip[], dt: number) {
    let a = 0, d = 0; for (const s of ships) if (s.alive && this.ashore(s)) { if (s.side !== this.attacker) d++; else if (Math.abs(s.u) < ILE.slow) a++; }
    const up = a ? (1 + (a - 1) * ILE.more) / (1 + d * 1) : -ILE.ebb; this.taken = clamp(this.taken + (up * dt) / ILE.land, 0, 1); this.left -= dt; if (this.taken >= 1) return this.attacker; return this.left <= 0 && !(a && this.left > -30) ? 1 - this.attacker : -1;
  }
  /** Où envoyer un navire de l'ordinateur pour servir l'objectif ; `stop` quand il doit rester sur place. */
  errand(s: PShip): { x: number; z: number; stop: boolean } | null {
    const c = this.isle, d = Math.hypot(s.pos.x - c.x, s.pos.z - c.z), tr = this.goal === 'trésor';
    if (tr) { const n = this.cargo(s), H = this.homes[s.side]; if (n && (n >= hold(s) || !this.onIsle)) return this.around(s, H.x, H.z); if (!this.onIsle) { const f = this.chests.filter(q => q.at === 'mer').sort((a, b) => Math.hypot(a.x - s.pos.x, a.z - s.pos.z) - Math.hypot(b.x - s.pos.x, b.z - s.pos.z))[0]; return f ? this.around(s, f.x, f.z) : null; } }
    if (d < this.ring - 12) return { x: s.pos.x, z: s.pos.z, stop: true };
    /* on arrive par la tangente : droit sur l'île, l'ordinateur se croirait face à la côte */ return this.edge(s, d);
  }
  private edge(s: PShip, d: number, way = 0) { const c = this.isle, R = this.ring - 40, b = Math.atan2(c.x - s.pos.x, -(c.z - s.pos.z)), rel = Math.sin(s.heading - b) >= 0 ? 1 : -1, q = way || rel, a = b + q * Math.asin(clamp(R / Math.max(d, R + 1), 0, 1)); return { x: s.pos.x + Math.sin(a) * 200, z: s.pos.z - Math.cos(a) * 200, stop: false }; }
  /** Route vers un point en contournant l'île. */
  private around(s: PShip, x: number, z: number) { const c = this.isle, dx = x - s.pos.x, dz = z - s.pos.z, l = Math.hypot(dx, dz) || 1, t = clamp(((c.x - s.pos.x) * dx + (c.z - s.pos.z) * dz) / (l * l), 0, 1), near = Math.hypot(s.pos.x + dx * t - c.x, s.pos.z + dz * t - c.z), d = Math.hypot(s.pos.x - c.x, s.pos.z - c.z); if (near < c.r + 60 && t > 0.02 && t < 1) return this.edge(s, d, dx * (c.z - s.pos.z) - dz * (c.x - s.pos.x) > 0 ? -1 : 1); return { x, z, stop: false }; }
  // ------- Envoi à l'autre joueur : son camp est toujours le 0 -------
  pack(flip: boolean) { const f = (s: number) => (s < 0 ? s : flip ? 1 - s : s); return { c: this.chests.map(c => [c.at, c.ship, Math.round(c.x), Math.round(c.z), f(c.side)]), w: flip ? [this.won[1], this.won[0]] : [...this.won], k: [...this.work].map(([a, b]) => [a, Math.round(b * 100) / 100]), t: Math.round(this.taken * 1000) / 1000, l: Math.round(this.left) }; }
  unpack(o: ReturnType<Ile['pack']>) { this.chests = o.c.map(c => ({ at: c[0] as Chest['at'], ship: c[1] as number, x: c[2] as number, z: c[3] as number, side: c[4] as number })); this.won = [o.w[0], o.w[1]]; this.work = new Map(o.k as [number, number][]); this.taken = o.t; this.left = o.l; }
}
