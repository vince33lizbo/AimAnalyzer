// Mode pirate sur ordinateur : le grand spectacle. Explosions en chaîne, champignon et onde de choc, nappes de feu sur l'eau, brûlots en torche,
// pierres et poussière de la forteresse, garnison et torches sur ses murs, paquets de mer à l'étrave.
import * as THREE from 'three';
import { clamp, sat, TAU } from '../sim/core';
import { K, type FX } from '../render/fx';

import type { Pirate } from './game';
import type { PEvent, PShip } from './sim';
import { FORT, type Fort } from './fort';
import type { KEvent, Kraken } from './kraken';
import { pdeck } from './specs';
import { look, type Troupe } from './troupe';
/** Pierre de taille, joints, dalles, mousse, herbe et roche pour la forteresse, à la place du grain de bois. Calculé dans l'image : sur ordinateur seulement. */
export function masonry(m: THREE.Material) {
  const wood = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { wood.call(m, s, r); s.fragmentShader = s.fragmentShader.replace(' diffuseColor.rgb=base;', ` if(gK<.5){float R=length(vL.xz),ang=atan(vL.x,vL.z),n2=vn2(vL.xz*.35+vL.y*.2),n3=vn3(vL*2.6);vec3 q;
  if(vL.y>${FORT.y - 0.6}&&R<${FORT.r + 4}.){bool top=a.y>.55;float W=top?1.7:2.1,H=top?1.7:1.02,row=floor((top?vL.z:vL.y)/H);float u=top?vL.x/W+.5*row:ang*(R>22.?${FORT.r}.:${FORT.r2}.)/W+.5*row;vec2 f=vec2(fract(u),fract((top?vL.z:vL.y)/H));
   float e=min(min(f.x,1.-f.x)*W,min(f.y,1.-f.y)*H)+(n3-.5)*.07,far=smoothstep(.25,.02,fwidth(vL.y)+fwidth(u)*.3);float t=h12(vec2(floor(u),row+(top?50.:0.)));
   q=mix(vec3(.30,.245,.175),vec3(.50,.43,.32),t)*(.72+.5*n1)*mix(1.,mix(.3,1.,smoothstep(.015,.09,e)),far);if(top)q*=.62;q=mix(q,vec3(.075,.12,.035),smoothstep(5.5,0.,vL.y-${FORT.y}.+n2*5.-1.)*(top?.25:.7));q*=.82+.3*vn2(vec2(ang*26.,vL.y*.22));gR=.92;}
  else if(a.y>.5){q=mix(vec3(.075,.15,.028),vec3(.21,.26,.06),n2)*(.6+.7*n3);q=mix(vec3(.46,.38,.24),q,smoothstep(.9,2.4,vL.y+n2*1.4));}
  else q=mix(vec3(.20,.165,.125),vec3(.36,.30,.22),vn2(vec2(ang*11.,vL.y*2.2)))*(.55+.75*n3);
  base=q*(1.-.42*max(smoothstep(1.7,.1,vWp.y+(n1-.5)*1.4),uWet*.6));}
 diffuseColor.rgb=base;`); };
  m.customProgramCacheKey = () => 'pierre'; m.needsUpdate = true;
}
/** Onde de choc vue par la passe de cinéma : centre, âge (s), force. */
export interface Wave { p: THREE.Vector3; t: number; k: number }
interface Slick { x: number; z: number; r: number; t: number; life: number; n: number }
interface Trail { p: THREE.Vector3; v: THREE.Vector3; t: number; n: number }
const rnd = Math.random, A = new THREE.Vector3(), M = new THREE.Matrix4(), E = new THREE.Euler();
/** Nuit, 0 à 1, d'après la hauteur du soleil. */
export const dusk = (y: number) => sat((0.05 - y) / 0.12);
/** Vitesse (m/s) du front de l'onde, et durée de vie (s). */
export const WAVE = { speed: 240, life: 0.9 };
/** Rayon de l'onde (m) à cet âge : vive au départ, puis amortie. */
export const waveR = (t: number) => WAVE.speed * t * (1 - 0.28 * sat(t / WAVE.life));

export class Fracas {
  waves: Wave[] = []; private later: { t: number; f: () => void }[] = []; private slicks: Slick[] = []; private trails: Trail[] = []; private dive = new Map<number, { y: number; cd: number }>(); private r = 0;
  /** `n` : palier d'image, 0 = rien. */
  constructor(private p: Pirate, private wetLens: (k: number) => void) {}
  private get fx(): FX { return this.p.view.v.fx; }
  events(L: PEvent[], n: number) {
    if (!n) return; const k = this.p.w.kraken; if (k) for (const e of k.fx) this.beast(e, n);
    for (const e of L) {
      if (e.t === 'canon') this.powder(e.p, e.d, e.cal, e.ship, n);
      else if (e.t === 'explosion') this.blast(e.p, e.ship, n);
      else if (e.t === 'bombe') this.wave(e.p, 0.35);
      else if (e.t === 'brèche') this.crumble(e.p, n);
      else if (e.t === 'pierre' && e.k > 0.4) this.chip(e.p, e.k);
    }
  }
  /** Fumée de poudre noire : chaque pièce ajoute sa part au banc, qui grossit donc avec la bordée, traverse la mêlée au gré du vent et cache ce qu'il enveloppe.
   *  Une pluie battante la rabat plus vite. */
  private powder(p: THREE.Vector3, d: THREE.Vector3, cal: number, s: PShip, n: number) {
    const P = this.fx.parts, max = this.p.g.engine.q.parts, w = this.p.w, D = p.distanceTo(this.p.g.engine.cam.position), fill = P.count / max; if (fill > 0.82) return; let o = this.volley.get(s.id); if (!o || w.time - o.t > 4) this.volley.set(s.id, (o = { t: w.time, n: 0 })); o.t = w.time; o.n++;
    /* plus la bordée est grosse, plus le nuage monte et s'étale */ const big = Math.min(2.2, 1 + o.n / 50), k = Math.sqrt(clamp(cal, 4, 42) / 18) * big, m = D > 700 || fill > 0.55 ? 1 : n > 2 ? 3 : 2, thick = m === 1 ? 1.35 : 1, wet = 1 - 0.55 * sat(w.rain);
    for (let i = 0; i < m; i++) { const v = 5 + i * 9 + rnd() * 9, g = 0.62 + rnd() * 0.12; P.add({ x: p.x + d.x * 2, y: p.y + 0.4, z: p.z + d.z * 2, vx: d.x * v + (rnd() - 0.5) * 3, vy: 0.7 + rnd() * 1.9 * big, vz: d.z * v + (rnd() - 0.5) * 3, s0: 2 * k, s1: (16 + rnd() * 13) * k * thick, life: (20 + rnd() * 18) * wet, kind: K.Smoke, c: [g, g * 0.985, g * 0.95], a: 0.5, heat: 0.12 * P.glare, drag: 0.55, wind: 1.15, delay: i * 0.06 }); }
  }
  private volley = new Map<number, { t: number; n: number }>();
  private wave(p: THREE.Vector3, k: number) { this.waves.push({ p: p.clone(), t: 0, k }); if (this.waves.length > 3) this.waves.shift(); }
  /** La soute saute : éclair, onde, seconde et troisième déflagrations, champignon qui s'élève, débris en feu qui traînent leur fumée, mer en feu. */
  private blast(p: THREE.Vector3, s: PShip, n: number) {
    const fx = this.fx, P = fx.parts, L = clamp(s.spec.L / 45, 0.55, 1.35), sea = p.y < 12, at = p.clone(); this.wave(at, 0.6 + 0.5 * L);
    for (let i = 0; i < 2 + n; i++) this.later.push({ t: 0.18 + i * 0.22 + rnd() * 0.2, f: () => { A.set(at.x + (rnd() - 0.5) * s.spec.L * 0.7, at.y + 1 + rnd() * 5, at.z + (rnd() - 0.5) * s.spec.L * 0.7); fx.explosion(A.clone(), (0.55 + rnd() * 0.6) * L); } });
    /* colonne puis chapeau : la chaleur l'éclaire de l'intérieur avant de noircir */
    const N = 14 + 9 * n; for (let i = 0; i < N; i++) { const q = i / N, a = rnd() * TAU, r = (1 + rnd() * 3) * L; P.add({ x: at.x + Math.cos(a) * r, y: at.y + 2 + q * 6, z: at.z + Math.sin(a) * r, vx: Math.cos(a) * 3, vy: (10 + q * 26) * Math.sqrt(L), vz: Math.sin(a) * 3, s0: 3 * L, s1: (10 + q * 14) * L, life: 8 + rnd() * 8, kind: K.Smoke, c: [0.075, 0.066, 0.06], a: 0.9, heat: 2.6 - q, drag: 0.55, wind: 0.35, delay: q * 0.5 }); }
    for (let i = 0; i < 6 + 4 * n; i++) { const a = rnd() * TAU, v = 14 + rnd() * 12; P.add({ x: at.x, y: at.y + 34 * L, z: at.z, vx: Math.cos(a) * v, vy: 5 + rnd() * 5, vz: Math.sin(a) * v, s0: 5 * L, s1: (17 + rnd() * 8) * L, life: 10 + rnd() * 6, kind: K.Smoke, c: [0.085, 0.075, 0.068], a: 0.85, heat: 1.2, drag: 1.1, wind: 0.4, delay: 1.1 + rnd() * 0.5 }); }
    if (sea) { /* couronne d'embruns soulevée par le souffle */ for (let i = 0; i < 22 + 12 * n; i++) { const a = rnd() * TAU, v = 34 + rnd() * 30; P.add({ x: at.x + Math.cos(a) * 9 * L, y: 0.6, z: at.z + Math.sin(a) * 9 * L, vx: Math.cos(a) * v, vy: 3 + rnd() * 6, vz: Math.sin(a) * v, s0: 1.6, s1: 9 * L, life: 1.8 + rnd() * 1.4, kind: K.Spray, c: [0.88, 0.92, 0.95], a: 0.5, g: 4, drag: 1.7, wind: 0.3 }); } fx.discs.push({ x: at.x, z: at.z, r0: 14 * L, r1: 95 * L, t: 0, life: 26, st: 0.7, amp: 1.1 * L }); this.burn(at.x, at.z, s.spec.L * 0.42, 26, 5 + n); }
    for (let i = 0; i < 5 + 3 * n; i++) { const a = rnd() * TAU, v = 14 + rnd() * 26; this.trails.push({ p: at.clone().setY(at.y + 2), v: new THREE.Vector3(Math.cos(a) * v, 20 + rnd() * 24, Math.sin(a) * v), t: 5, n: 0 }); }
  }
  /** Goudron et poudre qui brûlent à la surface. */
  private burn(x: number, z: number, r: number, life: number, n: number) { if (this.slicks.length > 7) this.slicks.shift(); this.slicks.push({ x, z, r, t: 0, life, n }); }
  private flame(x: number, y: number, z: number, s: number, up = 3.4) { const P = this.fx.parts; P.add({ x, y, z, vx: (rnd() - 0.5) * 1.4, vy: up * (0.7 + rnd() * 0.6), vz: (rnd() - 0.5) * 1.4, s0: s * 0.6, s1: s * 1.7, life: 0.75 + rnd() * 0.5, kind: K.Smoke, c: [0.12, 0.08, 0.05], a: 0.85, heat: 2, drag: 0.5, wind: 0.5 }); }
  private soot(x: number, y: number, z: number, s: number) { this.fx.parts.add({ x, y, z, vy: 5 + rnd() * 3, s0: s, s1: s * (4 + rnd() * 2), life: 6 + rnd() * 5, kind: K.Smoke, c: [0.07, 0.063, 0.058], a: 0.55, heat: 0.4, drag: 0.35, wind: 0.6 }); }
  private crumble(p: THREE.Vector3, n: number) {
    const fx = this.fx, P = fx.parts; fx.jolt(p, 0.9); this.wave(p, 0.25); fx.deb.burst(p, 26, 13, 1.5);
    for (let i = 0; i < 16 + 9 * n; i++) { const a = rnd() * TAU, v = 5 + rnd() * 13; P.add({ x: p.x + (rnd() - 0.5) * 8, y: p.y + rnd() * 7, z: p.z + (rnd() - 0.5) * 8, vx: Math.cos(a) * v, vy: -1 + rnd() * 7, vz: Math.sin(a) * v, s0: 2, s1: 9 + rnd() * 9, life: 5 + rnd() * 7, kind: K.Smoke, c: [0.6, 0.52, 0.41], a: 0.75, drag: 1.3, wind: 0.3 }); }
  }
  private chip(p: THREE.Vector3, k: number) { const P = this.fx.parts; for (let i = 0; i < 5 * k + 2; i++) { const a = rnd() * TAU; P.add({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * 4, vy: 1 + rnd() * 4, vz: Math.sin(a) * 4, s0: 0.7, s1: 3 + rnd() * 3, life: 2 + rnd() * 2, kind: K.Smoke, c: [0.64, 0.56, 0.45], a: 0.7, drag: 1.4, wind: 0.4 }); } }
  /** Foyers proches, pour l'air qui tremble au-dessus : position et taille. */
  hot(cam: THREE.Vector3, out: { p: THREE.Vector3; r: number }[]) {
    out.length = 0; for (const s of this.p.w.ships) { if (s.pos.y < -3) continue; const f = Math.max(...s.fire); if (f > 0.25 && s.pos.distanceTo(cam) < 260) out.push({ p: s.pos.clone().setY(s.spec.D + 6), r: 6 + 9 * f }); } for (const s of this.slicks) if (s.t < s.life * 0.7) out.push({ p: new THREE.Vector3(s.x, 5, s.z), r: s.r }); return out.sort((a, b) => a.p.distanceTo(cam) - b.p.distanceTo(cam)).slice(0, 4);
  }
  update(dt: number, n: number, cam: THREE.Vector3) {
    for (const w of this.waves) w.t += dt; this.waves = this.waves.filter(w => w.t < WAVE.life); if (!n || !dt) return; const fx = this.fx, w = this.p.w, sea = (x: number, z: number) => this.p.env.ocean.height(x, z, 1), room = fx.parts.count < this.p.g.engine.q.parts * 0.8;
    for (const l of this.later) if ((l.t -= dt) <= 0) l.f(); this.later = this.later.filter(l => l.t > 0);
    for (const t of this.trails) { t.t -= dt; t.v.y -= 9.8 * dt; t.v.multiplyScalar(1 - dt * 0.18); t.p.addScaledVector(t.v, dt); if ((t.n += dt) > 0.035 && room) { t.n = 0; this.flame(t.p.x, t.p.y, t.p.z, 0.75, 0.5); fx.parts.add({ x: t.p.x, y: t.p.y, z: t.p.z, s0: 0.7, s1: 2.8, life: 1.8 + rnd(), kind: K.Smoke, c: [0.12, 0.11, 0.1], a: 0.5, drag: 0.8, wind: 0.5 }); } if (t.p.y < sea(t.p.x, t.p.z)) { t.t = 0; fx.splash(t.p.x, t.p.z, 40); if (rnd() < 0.5) this.burn(t.p.x, t.p.z, 1.6, 9, 1); } } this.trails = this.trails.filter(t => t.t > 0);
    if ((this.r += dt) < 0.06) return; const step = this.r; this.r = 0;
    for (const s of this.slicks) { s.t += step; const k = Math.min(1, s.t * 2) * sat((s.life - s.t) / (s.life * 0.5)); if (!room || Math.hypot(s.x - cam.x, s.z - cam.z) > 900) continue; for (let i = 0; i < s.n * k; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * s.r * (0.6 + 0.4 * k), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; this.flame(x, sea(x, z) + 0.4, z, 0.8 + 1.3 * k); if (rnd() < 0.09) this.soot(x, 4, z, 1.6); } } this.slicks = this.slicks.filter(s => s.t < s.life);
    for (const s of w.ships) { const D = s.pos.distanceTo(cam); if (s.fuse && !s.fuse.done && !s.lost && D < 700 && room) { /* brûlot : une torche qui avance */ for (let i = 0; i < 2 + n; i++) { const f = (rnd() - 0.5) * s.spec.L * 0.8, q = s.world((rnd() - 0.5) * s.spec.B * 0.7, pdeck(s.spec, f) + rnd() * 1.5, f, A); this.flame(q.x, q.y, q.z, 1.3 + rnd() * 1.2, 5); } if (rnd() < 0.4) this.soot(s.pos.x, s.spec.D + 6, s.pos.z, 2.2); fx.parts.add({ x: s.pos.x, y: s.spec.D + 3, z: s.pos.z, vx: rnd() * 6 - 3, vy: 7 + rnd() * 6, vz: rnd() * 6 - 3, s0: 0.12, s1: 0.04, life: 2.5, kind: K.Spark, a: 1, g: -0.5, drag: 0.6, wind: 0.9 }); }
      if (D < 260 && !s.lost && s.u > 3) this.bow(s, step, D, n); }
    for (const f of w.forts) this.torches(f, cam); if (w.kraken && room) this.seethe(w.kraken, cam, n);
  }
  /** L'étrave plonge dans une lame : deux gerbes en éventail, et de l'eau sur l'objectif si l'on est tout près. */
  private bow(s: PShip, dt: number, D: number, n: number) {
    const sp = s.spec, f = sp.L * 0.47, q = s.world(0, 0.5, f, A), h = this.p.env.ocean.height(q.x, q.z, 1), y = q.y - h; let o = this.dive.get(s.id); if (!o) this.dive.set(s.id, (o = { y, cd: rnd() })); const v = (y - o.y) / dt; o.y = y; if ((o.cd -= dt) > 0 || v > -0.55 || y > 1.6) return; o.cd = 0.8; const k = clamp(-v * 0.35 + s.u * 0.035, 0.25, 1.3) * Math.sqrt(sp.B / 9), P = this.fx.parts, x = q.x, z = q.z;
    for (const e of [-1, 1]) for (let i = 0; i < (6 + 4 * n) * k; i++) { const c = rnd(), b = 3 + rnd() * 8 * k; P.add({ x: x - s.fz * e * (0.6 + c), y: h + 0.3 + c, z: z + s.fx * e * (0.6 + c), vx: s.fx * s.u * 0.75 - s.fz * e * b, vy: (3 + rnd() * 8) * k, vz: s.fz * s.u * 0.75 + s.fx * e * b, s0: 0.35, s1: (1.6 + rnd() * 2) * k, life: 1 + rnd() * 0.9, kind: K.Spray, c: [0.93, 0.96, 0.98], a: 0.6, g: 9, drag: 0.7, wind: 0.5 }); } if (D < 16) this.wetLens(0.25 * k);
  }
  private torches(f: Fort, cam: THREE.Vector3) {
    const D = Math.hypot(f.x - cam.x, f.z - cam.z), night = dusk(this.p.g.engine.sky.sun.y); if (D > 900) return; const fx = this.fx; if (f.fallen) { if (rnd() < 0.5) { const a = rnd() * TAU, r = rnd() * FORT.r2; this.flame(f.x + Math.cos(a) * r, FORT.low + 1, f.z + Math.sin(a) * r, 2); } if (rnd() < 0.12) this.soot(f.x, FORT.low + 4, f.z, 3); return; }
    if (night < 0.15) return; for (let i = 0; i < FORT.n; i += 2) { if (f.bays[i].open || rnd() > 0.55) continue; const a = (i / FORT.n) * TAU, r = FORT.r - 0.6, x = f.x + Math.sin(a) * r, z = f.z - Math.cos(a) * r; this.flame(x, FORT.top + 1.4, z, 0.45, 1.6); fx.parts.add({ x, y: FORT.top + 1.8, z, s0: 1.7 + rnd() * 0.4, s1: 1.9, life: 0.25, kind: K.Glow, c: [3, 1.1, 0.26], a: night * 0.09, wind: 0, drag: 0 }); }
  }
  /** Garnison : un homme par pièce, deux entre les créneaux, et le guetteur du donjon. Appelé une fois par image pendant que la troupe se remplit. */
  garrison(T: Troupe, t: number, eye: THREE.Vector3) {
    for (const f of this.p.w.forts) { const D = Math.hypot(f.x - eye.x, f.z - eye.z); if (f.fallen || D > 520) continue; const man = (a: number, r: number, y: number, i: number, busy: boolean) => { const x = f.x + Math.sin(a) * r, z = f.z - Math.cos(a) * r; M.makeRotationFromEuler(E.set(0, -a + Math.sin(t * 0.3 + i * 1.7) * (busy ? 0.15 : 0.6), 0)).setPosition(x, y, z); this.stand(T, M, f.side, i, t, busy, Math.hypot(x - eye.x, z - eye.z)); };
      f.bays.forEach((b, i) => { if (b.open) return; const a = (i / FORT.n) * TAU, y = FORT.top - 1.6; if (b.gun) man(b.a + 0.05, FORT.r - 4.4, y, i, b.cd > 0.5); if (i % 2) man(a, FORT.r - 2.4, y, i + 40, false); }); man(t * 0.05, FORT.r2 - 2.6, FORT.keep - 1.5, 90, false); }
  }
  private stand(T: Troupe, m: THREE.Matrix4, side: number, i: number, t: number, busy: boolean, d: number) { const l = look(side, i % 9 ? 'matelot' : 'officier', i), s = busy ? T.blend(l.who, 'hisse', 'hisse2', 0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.9)) : T.step(l.who, 'Idle', t * 0.7 + i * 0.37, true); T.add(m, l, s, s, d); }
  /** Le Kraken surgit, replonge, avale ou meurt : la mer se soulève. L'image de la bête (krakenview.ts) lit la même liste juste après. */
  private beast(e: KEvent, n: number) {
    const fx = this.fx, P = fx.parts, k = e.t === 'surgit' ? 1.25 * e.k : e.t === 'mort' ? 1 : e.t === 'plonge' || e.t === 'avale' ? 0.7 : e.t === 'frappe' ? 0.3 : 0; if (!k) return; const p = e.p; if (k > 0.5) this.wave(p, 0.45 * k); const D = p.distanceTo(this.p.g.engine.cam.position); if (D < 170) this.wetLens(k * (1 - D / 170));
    for (let i = 0; i < (26 + 16 * n) * k; i++) { /* murs d'eau en couronne, qui retombent en rideaux */ const a = rnd() * TAU, r = (8 + rnd() * 10) * k, v = 7 + rnd() * 13; P.add({ x: p.x + Math.cos(a) * r, y: 0.5, z: p.z + Math.sin(a) * r, vx: Math.cos(a) * v, vy: (15 + rnd() * 22) * Math.sqrt(k), vz: Math.sin(a) * v, s0: 2.2, s1: (8 + rnd() * 8) * k, life: 3.4 + rnd() * 2.4, kind: K.Spray, c: [0.86, 0.92, 0.95], a: 0.7, g: 9.8, drag: 0.25, wind: 0.4 }); }
    for (let i = 0; i < 4 * k; i++) { const a = rnd() * TAU, r = 14 * k; this.later.push({ t: 0.15 + i * 0.16, f: () => fx.splash(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 230) }); } fx.discs.push({ x: p.x, z: p.z, r0: 16 * k, r1: 120 * k, t: 0, life: 22, st: 0.9, amp: 1.8 * k });
  }
  /** Tant qu'il est là : eau qui bout avant sa venue, puis eau qui ruisselle des tentacules et brume autour de la tête. */
  private seethe(k: Kraken, cam: THREE.Vector3, n: number) {
    const D = Math.hypot(k.x - cam.x, k.z - cam.z), P = this.fx.parts; if (D > 700 || k.mode === 'guette' || k.mode === 'fini') return; const R = 18 * k.M.size;
    if (k.mode === 'monte') { for (let i = 0; i < 5 + 3 * n; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * R * 1.5; P.add({ x: k.x + Math.cos(a) * r, y: 0.2, z: k.z + Math.sin(a) * r, vx: 0, vy: 2.5 + rnd() * 5, vz: 0, s0: 0.5, s1: 2.2 + rnd() * 2, life: 0.9 + rnd() * 0.6, kind: K.Spray, c: [0.85, 0.93, 0.95], a: 0.6, g: 8, drag: 0.4, wind: 0.2 }); } if (rnd() < 0.3) { const a = rnd() * TAU, r = rnd() * R; this.fx.discs.push({ x: k.x + Math.cos(a) * r, z: k.z + Math.sin(a) * r, r0: 2, r1: 9, t: 0, life: 5, st: 0.8, amp: 0.4 }); } return; }
    if (rnd() < 0.5) { const a = rnd() * TAU; P.add({ x: k.x + Math.cos(a) * R, y: 2, z: k.z + Math.sin(a) * R, vy: 0.6, s0: 5, s1: 15, life: 6, kind: K.Smoke, c: [0.62, 0.7, 0.72], a: 0.16, drag: 0.4, wind: 0.4 }); }
    for (const a of k.arms) { if (a.h < 0.2 || a.state === 'caché') continue; const m = a.state === 'lève' || a.state === 'frappe' ? 3 : 1; for (let q = 0; q < m; q++) { const i = 3 + Math.floor(rnd() * 16), o = i * 3; if (a.pts[o + 1] < 2) continue; P.add({ x: a.pts[o], y: a.pts[o + 1] - k.radius(i), z: a.pts[o + 2], vx: rnd() - 0.5, vy: -1, vz: rnd() - 0.5, s0: 0.25, s1: 1.1, life: 1.7, kind: K.Spray, c: [0.84, 0.92, 0.94], a: 0.55, g: 9.8, drag: 0.2, wind: 0.3 }); } }
  }
  /** Une image neuve ou un effet en cours ne doit rien laisser. */ clear() { this.waves = []; this.later = []; this.slicks = []; this.trails = []; }
}
