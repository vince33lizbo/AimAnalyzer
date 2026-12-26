// Jeu avec un ami : ce qui passe d'un appareil à l'autre pendant la bataille.
// Un seul appareil calcule la bataille (`Feed`), l'autre la reproduit (`Mirror`) : deux navigateurs différents n'arrondissent pas
// les calculs de la même façon, deux simulations séparées finiraient par diverger.
// Chez celui qui reproduit, les camps sont inversés : chacun est toujours le camp 0 sur son écran.
import * as THREE from 'three';
import { G, clamp, lerp, wrapPi } from '../sim/core';
import { type Aim, type Ammo, type Ball, type Fallen, type Hole, type Land, type Note, type PEvent, type PShip, PWorld, type Sea } from '../pirate/sim';
import { REACH, type Rope, gap } from '../pirate/rope';
/** Envois par seconde ; retard d'affichage chez l'autre, qui absorbe les à-coups du réseau (secondes). */
export const RATE = 15, DELAY = 0.14;
/** Durée entre deux relevés complets des avaries (secondes). */
const SLOW = 0.25;
const r1 = (v: number) => Math.round(v * 10) / 10, r2 = (v: number) => Math.round(v * 100) / 100, r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Champs envoyés autrement (image rapide), recalculés sur place, ou inutiles à l'autre. Tout autre nombre ou oui/non d'un navire part tout seul : un champ ajouté au jeu suit sans rien changer ici. */
const SKIP = new Set(['id', 'side', 'heading', 'roll', 'pitch', 'wr', 'wp', 'vy', 'u', 'yaw', 'set', 'rudder', 'helm', 'kick', 'hurt', 'jobT', 'mass', 'hG', 'trim', 'H', 'vol', 'guard', 'lag', 'lostT', 'near', 'jolt', 'joltT', 'drag', 'dragS', 'refitG', 'peak', 'cure', 'lastHit', 'hits', 'gone']);
/** Commandes du joueur : son propre écran fait foi. */
const MINE = new Set(['sail', 'repair']);
type V3 = [number, number, number];
const v3 = (v: THREE.Vector3): V3 => [r2(v.x), r2(v.y), r2(v.z)];
export interface Packet { t: number; /** état complet */ full?: 1; /** fin de navires */ rm?: number[]; s?: Record<string, any>; e?: any[]; n?: [number, string, number][]; b?: any[]; k?: number[]; f?: any[]; r?: any[]; w?: [number, number, number, number | null, string]; q?: [string, number][]; /** hommes fauchés, tirs alliés : [tireur, touché, hommes ou -1] */ h?: [number, number, number][]; /** coups critiques : [tireur, touché, coque ou gouvernail] */ c?: [number, number, number][]; d?: any }
/** Temps qu'il fait, tel que le tient le mode pirate. */
export interface Sky { next: number | null; sky: string; cues: { msg: string; lvl: 0 | 1 | 2 }[] }

// ------- Appareil qui calcule -------
export class Feed {
  private ev: any[] = []; private no: [number, string, number][] = []; private cues: [string, number][] = []; private men: [number, number, number][] = []; private crits: [number, number, number][] = []; private last = new Map<number, Record<string, string>>(); private holes = new Map<number, number>(); private balls = new Map<number, number>(); private mats = new Set<Fallen>(); private ropes = new WeakMap<Rope, number>(); private nr = 1; private slow = 0; private all = true; private hurry = new Set<number>(); private hadRopes = false; private sky = '';
  /** `guest` : navire tenu par l'ami, dont l'état des pièces est envoyé en détail. */
  constructor(private w: PWorld, public guest: () => PShip | null) {}
  /** Tout renvoyer : début de partie, ou retour après une coupure. */
  reset() { this.all = true; this.last.clear(); this.holes.clear(); this.balls.clear(); this.mats.clear(); this.slow = 0; this.ev = []; this.no = []; this.men = []; this.crits = []; this.sky = ''; }
  /** À appeler après chaque avance du monde, avant que l'écran ne vide ces listes. */
  gather(cues: Sky['cues']) { for (const e of this.w.events) if (e.t !== 'trou') { this.ev.push(this.event(e)); /* le mât redressé part avec son annonce */ if (e.t === 'mâté') this.hurry.add(e.ship.id); } for (const n of this.w.notes) this.no.push([n.ship.id, n.msg, n.lvl]); for (const c of cues) this.cues.push([c.msg, c.lvl]); const G = this.guest(); for (const o of this.w.reaped) if (o.from === G || o.to === G) this.men.push([o.from.id, o.to.id, o.n]); for (const o of this.w.oops) if (o.from === G || o.to === G) this.men.push([o.from.id, o.to.id, -1]); for (const o of this.w.crits) if (o.from === G || o.to === G) this.crits.push([o.from.id, o.to.id, o.what === 'coque' ? 1 : 0]); if (this.ev.length > 500) this.ev.splice(0, this.ev.length - 500); }
  private rid(r: Rope) { let i = this.ropes.get(r); if (!i) this.ropes.set(r, (i = this.nr++)); return i; }
  private event(e: PEvent) { const o: any = {}; for (const [k, v] of Object.entries(e)) { if (v instanceof THREE.Vector3) o[k] = { v: k === 'd' ? [r3(v.x), r3(v.y), r3(v.z)] : v3(v) }; else if (k === 'ship') o[k] = { s: v ? (v as PShip).id : 0 }; else if (k === 'rope') { const r = v as unknown as Rope; o[k] = { r: this.rope(r) }; } else if (typeof v === 'number') o[k] = r2(v); else if (typeof v !== 'object') o[k] = v; } return o; }
  private rope(r: Rope) { return [this.rid(r), r.from.id, r.to.id, v3(r.a), v3(r.b), r.state, v3(r.p), v3(r.v), r2(r.len), r2(r.pull)]; }
  private put(o: any, m: Record<string, string>, k: string, v: any) { const s = JSON.stringify(v); if (m[k] !== s) { m[k] = s; o[k] = v; } }
  private ship(s: PShip) {
    let m = this.last.get(s.id); if (!m) this.last.set(s.id, (m = {})); const o: any = {}, S = s as unknown as Record<string, unknown>;
    for (const k of Object.keys(S)) { if (SKIP.has(k)) continue; const v = S[k]; if (typeof v === 'boolean') this.put(o, m, k, v); else if (typeof v === 'number') this.put(o, m, k, k === 'hookCd' ? Math.ceil(v) : r2(v)); }
    this.put(o, m, '_w', [...s.water].map(r2)); this.put(o, m, '_f', [...s.fire].map(r1)); this.put(o, m, '_p', s.posts.map(r1)); this.put(o, m, '_k', s.knock); this.put(o, m, '_g', s.guns.map(g => (g.ok ? 1 : 0)).join('')); this.put(o, m, '_i', s.holes.flatMap((h, i) => (s.wet.has(h) ? [i] : [])));
    s.masts.forEach((q, i) => this.put(o, m!, '_m' + i, [r2(q.top), q.crack ? 1 : 0, q.sails.map(v => [v.ok ? 1 : 0, r2(v.k), v.holes.map(h => [r2(h.u), r2(h.v), r2(h.r)])])]));
    const n = this.holes.get(s.id) ?? 0; if (s.holes.length > n) { o._h = [n, s.holes.slice(n).map(h => [r2(h.x), r2(h.y), r2(h.f), h.s, h.sec, r2(h.r), r3(h.a), r2(h.plug), h.burst ? 1 : 0])]; this.holes.set(s.id, s.holes.length); }
    const pl: [number, number][] = []; s.holes.forEach((h, i) => { const v = h.plug >= 1 ? 1 : Math.min(0.9, Math.floor(h.plug * 10) / 10), k = 'pl' + i, was = m![k]; if (was !== String(v)) { m![k] = String(v); if (was !== undefined) pl.push([i, v]); } }); if (pl.length) o._l = pl;
    if (s === this.guest()) this.put(o, m, '_c', s.guns.map(g => (g.cd > 0 ? r1(g.cd) : 0))); return o;
  }
  /** Ce qui a changé depuis le dernier envoi. `extra` : règles de la partie. */
  packet(sky: Sky, extra: any): Packet {
    const w = this.w, o: Packet = { t: r3(w.time) }; if (this.all) o.full = 1; const slow = this.all || w.time >= this.slow; if (slow) this.slow = w.time + SLOW;
    const gone = [...this.last.keys()].filter(i => !w.ships.some(s => s.id === i)); if (gone.length) { o.rm = gone; for (const i of gone) { this.last.delete(i); this.holes.delete(i); } } if (this.all) o.rm = undefined;
    const f: any[] = []; for (const q of w.fallen) if (!this.mats.has(q)) { this.mats.add(q); this.hurry.add(q.ship.id); f.push([q.ship.id, q.mast, r2(q.lo), r2(q.hi), r2(q.dir), r2(q.a), r2(q.w), q.state, r2(q.t), v3(q.pos), q.quat.toArray().map(r3), q.sails]); } for (const q of this.mats) if (!w.fallen.includes(q)) this.mats.delete(q); if (f.length) o.f = f;
    const S: Record<string, any> = {}; for (const s of w.ships) if (slow || this.hurry.has(s.id)) { const d = this.ship(s); if (Object.keys(d).length) S[s.id] = d; } this.hurry.clear(); if (Object.keys(S).length) o.s = S; if (this.all) o.d = undefined;
    const B: any[] = [], K: number[] = [], here = new Set<number>(); for (const b of w.balls) { if (b.in || b.wet || b.dead) continue; here.add(b.id); if (this.balls.get(b.id) === b.skip) continue; this.balls.set(b.id, b.skip); B.push([b.id, v3(b.p), v3(b.v), b.cal, b.ammo, b.from.id, b.bomb ? 1 : 0]); } for (const i of this.balls.keys()) if (!here.has(i)) { this.balls.delete(i); K.push(i); } if (B.length) o.b = B; if (K.length) o.k = K;
    if (slow || this.ev.some(e => e.rope)) { if (w.ropes.length || this.hadRopes || this.all) o.r = w.ropes.map(r => this.rope(r)); this.hadRopes = w.ropes.length > 0; }
    const sk: Packet['w'] = [r3(w.windTo), r3(w.gale), r2(w.rain), sky.next === null ? null : r2(sky.next), sky.sky], j = JSON.stringify(sk); if (j !== this.sky) { this.sky = j; o.w = sk; }
    if (this.ev.length) o.e = this.ev; if (this.no.length) o.n = this.no; if (this.cues.length) o.q = this.cues; if (this.men.length) o.h = this.men; if (this.crits.length) o.c = this.crits; this.men = []; this.crits = []; this.ev = []; this.no = []; this.cues = []; if (extra) o.d = extra; this.all = false; return o;
  }
  /** Image rapide : place et allure de chaque navire. */
  frame(sea: number): ArrayBuffer {
    const L = this.w.ships, D = new DataView(new ArrayBuffer(18 + L.length * BYTES)); D.setFloat64(0, this.w.time); D.setFloat64(8, sea); D.setUint16(16, L.length); let o = 18; const i16 = (v: number) => Math.round(clamp(v, -32767, 32767));
    for (const s of L) { D.setUint16(o, s.id); D.setFloat32(o + 2, s.pos.x); D.setFloat32(o + 6, s.pos.z); D.setInt16(o + 10, i16(s.pos.y * 256)); D.setInt16(o + 12, i16(wrapPi(s.heading) * 10000)); D.setInt16(o + 14, i16(wrapPi(s.roll) * 10000)); D.setInt16(o + 16, i16(s.pitch * 10000)); D.setInt16(o + 18, i16(s.u * 256)); D.setInt8(o + 20, i16(s.rudder * 100)); D.setUint8(o + 21, i16(s.set * 200)); o += BYTES; } return D.buffer as ArrayBuffer;
  }
}
const BYTES = 22;
interface Pose { x: number; z: number; y: number; h: number; r: number; p: number; u: number; d: number; s: number }
interface Snap { t: number; sea: number; at: Map<number, Pose> }
const read = (b: ArrayBuffer): Snap | null => { const D = new DataView(b); if (b.byteLength < 18) return null; const n = D.getUint16(16); if (b.byteLength !== 18 + n * BYTES) return null; const at = new Map<number, Pose>(); for (let i = 0, o = 18; i < n; i++, o += BYTES) at.set(D.getUint16(o), { x: D.getFloat32(o + 2), z: D.getFloat32(o + 6), y: D.getInt16(o + 10) / 256, h: D.getInt16(o + 12) / 10000, r: D.getInt16(o + 14) / 10000, p: D.getInt16(o + 16) / 10000, u: D.getInt16(o + 18) / 256, d: D.getInt8(o + 20) / 100, s: D.getUint8(o + 21) / 200 }); return { t: D.getFloat64(0), sea: D.getFloat64(8), at }; };

// ------- Appareil qui reproduit -------
export class Mirror extends PWorld {
  /** heure de la mer chez l'autre */ seaT = 0; /** règles de la partie reçues */ onRules: ((d: any) => void) | null = null; /** commandes à envoyer */ send: (m: any) => void = () => {}; /** navire que je tiens */ mine: () => PShip | null = () => null; /** avance ou retard mesuré, pour l'affichage */ lagging = 0;
  private snaps: Snap[] = []; private packs: Packet[] = []; private skyBox: Sky | null = null; private hush = false; private byId = new Map<number, PShip>(); private lines = new Map<number, Rope>(); private started = false; private fresh = false;
  constructor(sea: Sea, land: Land, seed: number) { super(sea, land, seed); /* aucun tirage ici : tout vient de l'autre */ this.rng.chance = () => false; }
  /** À appeler une fois les navires posés. */
  index(sky: Sky) { this.skyBox = sky; for (const s of this.ships) { this.byId.set(s.id, s); s.guard = 0; } }
  onFrame(b: ArrayBuffer) { const s = read(b); if (!s) return; const l = this.snaps[this.snaps.length - 1]; if (l && s.t <= l.t) return; this.snaps.push(s); if (this.snaps.length > 60) this.snaps.splice(0, 30); }
  onPacket(p: Packet) { if (p.full) { this.packs = []; this.fresh = true; } this.packs.push(p); }
  // Commandes : envoyées, puis montrées tout de suite sans attendre la réponse.
  override emit(e: PEvent) { if (!this.hush) super.emit(e); }
  override note(ship: PShip, msg: string, lvl: 0 | 1 | 2) { if (!this.hush) super.note(ship, msg, lvl); }
  override broadside(s: PShip, side: 0 | 1, aim: Aim, ammo: Ammo, err = 1) { if (!s.alive) return 0; const p = this.where(aim, new THREE.Vector3()), L = s.guns.filter(g => (g.s === side || g.m) && g.ok && g.cd <= 0 && this.bears(s, g, p)); if (!L.length) return 0; for (const g of L) g.cd = s.spec.reload; this.send({ k: 'feu', side, aim: [aim.ship?.id ?? 0, r2(aim.x), r2(aim.y), r2(aim.f)], ammo, err }); return L.length; }
  override hook(s: PShip, to: PShip) { if (s.hookCd > 0 || gap(s, to) > REACH) return 0; s.hookCd = 9; this.send({ k: 'harpon', to: to.id }); return 1; }
  override saw(a: PShip) { if (!this.linked(a).length) return; super.saw(a); this.send({ k: 'couper' }); }
  override step() { /* rien ne se calcule ici */ }
  /** Avance l'affichage de `dt`. Rend l'heure de la mer à montrer. */
  play(dt: number): number {
    const L = this.snaps; if (!L.length) return this.seaT; const end = L[L.length - 1].t;
    if (!this.started || this.fresh) { this.started = true; this.fresh = false; this.time = end - DELAY; }
    /* on vise un petit retard constant : l'heure accélère ou ralentit à peine, sans saut visible */ const late = end - this.time; this.lagging = late; const jump = late > 1.5 || late < -0.6; const was = this.time; this.time = jump ? end - DELAY : this.time + dt * clamp(1 + (late - DELAY) * 0.6, late < 0 ? 0 : 0.75, 1.4); const t = this.time, adv = clamp(t - was, 0, 0.2);
    while (L.length > 2 && L[1].t < t) L.shift(); const a = L[0], b = L[1] ?? a, k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0, over = clamp(t - b.t, 0, 0.35); this.seaT = lerp(a.sea, b.sea, k) + over;
    for (const s of this.ships) {
      const p = a.at.get(s.id) ?? b.at.get(s.id), q = b.at.get(s.id) ?? p; if (!p || !q) continue; s.heading = (p.h + wrapPi(q.h - p.h) * k + Math.PI * 2) % (Math.PI * 2); s.u = lerp(p.u, q.u, k); s.pos.set(lerp(p.x, q.x, k) + s.fx * s.u * over, lerp(p.y, q.y, k), lerp(p.z, q.z, k) + s.fz * s.u * over); s.roll = wrapPi(p.r + wrapPi(q.r - p.r) * k); s.pitch = lerp(p.p, q.p, k); s.rudder = lerp(p.d, q.d, k); s.set = lerp(p.s, q.s, k); s.sync();
      if (s.lost) s.lostT += adv; const me = s === this.mine(); for (const g of s.guns) { if (g.recoil > 0) g.recoil = Math.max(0, g.recoil - adv * 1.4); if (me && g.cd > 0) g.cd = Math.max(0, g.cd - adv); }
    }
    while (this.packs.length && this.packs[0].t <= t + 0.001) this.apply(this.packs.shift()!);
    for (const b of this.balls) { b.t += adv; b.v.y -= G * adv; b.p.addScaledVector(b.v, adv); if (b.t > 14 || b.p.y < this.sea.height(b.p.x, b.p.z, 1) - 0.5) b.dead = true; } if (this.balls.some(b => b.dead)) this.balls = this.balls.filter(b => !b.dead);
    this.hush = true; for (const f of this.fallen) this['topple'](f, adv); this.hush = false; this.fallen = this.fallen.filter(f => f.t < 75 && !(f.state !== 'dérive' && f.ship.gone));
    for (const r of this.ropes) if (r.state === 'vol') { r.v.y -= G * adv; r.p.addScaledVector(r.v, adv); } else r.to.world(r.b.x, r.b.y, -r.b.z, r.p); return this.seaT;
  }
  private apply(p: Packet) {
    if (p.full) { this.balls = []; this.fallen = []; for (const s of this.ships) if (!p.s?.[s.id]) { s.gone = true; this.byId.delete(s.id); } this.ships = this.ships.filter(s => !s.gone); }
    if (p.w) { [this.windTo, this.gale, this.rain] = p.w; if (this.skyBox) { this.skyBox.next = p.w[3]; this.skyBox.sky = p.w[4]; } } if (p.q && this.skyBox) for (const [msg, lvl] of p.q) this.skyBox.cues.push({ msg, lvl: lvl as 0 | 1 | 2 });
    if (p.s) for (const [id, o] of Object.entries(p.s)) { const s = this.byId.get(+id); if (s) this.damage(s, o, !!p.full); }
    if (p.r) { const keep = new Set<number>(); this.ropes = p.r.map(q => { keep.add(q[0]); return this.rope(q)!; }).filter(r => r); for (const i of this.lines.keys()) if (!keep.has(i)) { this.lines.get(i)!.dead = true; this.lines.delete(i); } }
    if (p.f) for (const q of p.f) { const s = this.byId.get(q[0]); if (s) this.fallen.push({ ship: s, mast: q[1], lo: q[2], hi: q[3], dir: q[4], a: q[5], w: q[6], state: q[7], t: q[8], pos: new THREE.Vector3(...(q[9] as V3)), quat: new THREE.Quaternion(...(q[10] as [number, number, number, number])), sails: q[11], wet: false }); }
    if (p.k) { const K = new Set(p.k); this.balls = this.balls.filter(b => !K.has(b.id)); }
    if (p.b) for (const q of p.b) { const from = this.byId.get(q[5]); if (!from) continue; const late = clamp(this.time - p.t, 0, 0.3), b: Ball = { id: q[0], p: new THREE.Vector3(...(q[1] as V3)), v: new THREE.Vector3(...(q[2] as V3)), cal: q[3], ammo: q[4], from, bomb: !!q[6], t: 0, in: null, wet: 0, skip: 0, dead: false, done: new Set() }; b.p.addScaledVector(b.v, late); const i = this.balls.findIndex(o => o.id === b.id); if (i < 0) this.balls.push(b); else this.balls[i] = b; }
    if (p.e) for (const e of p.e) { const o = this.event(e); if (o) { super.emit(o); if (o.t === 'canon') this.kick(o.ship, o.p); } } if (p.n) for (const [id, msg, lvl] of p.n) { const s = this.byId.get(id); if (s) super.note(s, msg, lvl as Note['lvl']); }
    if (p.c) for (const [a, b, n] of p.c) { const from = this.byId.get(a), to = this.byId.get(b); if (from && to) this.crits.push({ from, to, what: n ? 'coque' : 'gouvernail' }); }
    if (p.h) for (const [a, b, n] of p.h) { const from = this.byId.get(a), to = this.byId.get(b); if (from && to) { if (n < 0) this.oops.push({ from, to }); else this.reaped.push({ from, to, n }); } } if (p.rm) { for (const i of p.rm) { const s = this.byId.get(i); if (s) s.gone = true; this.byId.delete(i); } this.ships = this.ships.filter(s => !s.gone); } if (p.d) this.onRules?.(p.d);
  }
  private kick(s: PShip, p: THREE.Vector3) { let b = null, bd = 4; for (const g of s.guns) { const d = s.muzzle(g).distanceTo(p); if (d < bd) { bd = d; b = g; } } if (b) b.recoil = 1; }
  private event(e: any): PEvent | null { const o: any = {}; for (const [k, v] of Object.entries(e) as [string, any][]) { if (v && typeof v === 'object') { if (v.v) o[k] = new THREE.Vector3(...(v.v as V3)); else if ('s' in v) { o[k] = v.s ? this.byId.get(v.s) : null; if (v.s && !o[k]) return null; } else if (v.r) { o[k] = this.rope(v.r); if (!o[k]) return null; } } else o[k] = v; } return o; }
  private rope(q: any[]): Rope | null { let r = this.lines.get(q[0]); if (!r) { const from = this.byId.get(q[1]), to = this.byId.get(q[2]); if (!from || !to) return null; r = { from, to, a: new THREE.Vector3(...(q[3] as V3)), b: new THREE.Vector3(...(q[4] as V3)), len: 0, state: 'vol', p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, hit: true, hp: 1, pull: 0, dead: false }; this.lines.set(q[0], r); } r.state = q[5]; r.p.set(...(q[6] as V3)); r.v.set(...(q[7] as V3)); r.len = q[8]; r.pull = q[9]; return r; }
  private damage(s: PShip, o: any, full: boolean) {
    const S = s as unknown as Record<string, unknown>, me = s === this.mine();
    for (const [k, v] of Object.entries(o) as [string, any][]) {
      if (k[0] !== '_') { if (typeof S[k] === typeof v && !SKIP.has(k) && !(me && MINE.has(k))) S[k] = v; continue; }
      if (k === '_w') s.water.set(v); else if (k === '_f') s.fire.set(v); else if (k === '_p') s.posts = v; else if (k === '_k') s.knock = v; else if (k === '_g') s.guns.forEach((g, i) => { g.ok = v[i] === '1'; }); else if (k === '_c') { if (me) s.guns.forEach((g, i) => { g.cd = v[i]; }); }
      else if (k === '_h') { const [n, L] = v as [number, any[]]; L.forEach((h, i) => { const q: Hole = { x: h[0], y: h[1], f: h[2], s: h[3], sec: h[4], r: h[5], a: h[6], plug: h[7], burst: !!h[8] }; const old = s.holes[n + i]; if (old) Object.assign(old, q); else s.holes.push(q); }); }
      else if (k.startsWith('_m')) { const m = s.masts[+k.slice(2)]; if (!m) continue; m.top = v[0]; m.crack = !!v[1]; (v[2] as any[]).forEach((q, j) => { const l = m.sails[j]; l.ok = !!q[0]; l.k = q[1]; if (l.holes.length > q[2].length) l.holes.length = q[2].length; for (let i = l.holes.length; i < q[2].length; i++) l.holes.push({ u: q[2][i][0], v: q[2][i][1], r: q[2][i][2] }); }); }
    }
    if (o._l) for (const [i, v] of o._l) if (s.holes[i]) s.holes[i].plug = v; if (o._i) s.wet = new Set((o._i as number[]).map(i => s.holes[i]).filter(h => h)); void full;
  }
}
