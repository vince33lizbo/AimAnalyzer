// Aventure, en mer : repères de la destination (doré) et du port (vert), sur l'image et sur la petite carte, et la grande carte marine.
import { h, txt } from '../ui/dom';
import { view } from '../ui/view';
import { clamp, wrapPi } from '../sim/core';
import { voyage } from './aventure';
import { tone } from './camp';
import { type View, drawMap, mapCanvas } from './carte';
import { CHAPTERS } from './chapitres';
import type { Pirate } from './game';
import type { Berth } from './quest';
const BLEU = '#86c5ff', OR = '#ffd36a', VERT = '#8fe39b';
export class Cap {
  private a = h('div.rep.cap', { hidden: true }); private b = h('div.rep.cap.port', { hidden: true });
  constructor(private g: Pirate, root: HTMLElement) { root.append(this.a, this.b); }
  /** Lieux à montrer : destination, et port s'il est ailleurs. */
  private get places(): [Berth | null, Berth | null] { const q = this.g.result ? null : this.g.quest, s = q?.spot ?? null, o = q?.home ?? null; return [s, o && s && Math.hypot(o.x - s.x, o.z - s.z) < 20 ? null : o]; }
  update() {
    const g = this.g, [s, o] = this.places, off = !!g.foot?.on || g.sky.on; this.put(this.a, off ? null : s, false); this.put(this.b, off ? null : o, true);
  }
  private put(m: HTMLElement, s: Berth | null, port: boolean) {
    m.hidden = !s; if (!s) return; const g = this.g, p = g.p, cam = g.g.engine.cam, d = Math.round(Math.hypot(s.x - p.pos.x, s.z - p.pos.z)), rel = wrapPi(Math.atan2(s.x - cam.position.x, -(s.z - cam.position.z)) - g.yaw), hf = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect), out = Math.abs(rel) > hf * 0.92, home = port || s.name === 'Notre île';
    /* le port n'encombre pas les bords de l'écran : la petite carte le montre */ if (port && out) { m.hidden = true; return; } m.className = `rep cap${home ? ' port' : ''}${out ? (rel > 0 ? ' dr' : ' ga') : ''}`; m.style.transform = `translate(${out ? (rel > 0 ? view.W - 26 : 26) : view.W * (0.5 + (0.5 * Math.tan(rel)) / Math.tan(hf))}px,${view.H * (port ? 0.4 : out ? 0.5 : 0.36)}px)`; txt(m, out ? `${d} m` : `${home ? '⚓ ' : ''}${s.name}, ${d} m`);
  }
  /** Sur la petite carte ronde : `R` rayon en pixels, `k` pixels par mètre. */
  chart(x: CanvasRenderingContext2D, R: number, k: number) {
    const g = this.g, cs = Math.cos(g.yaw), sn = Math.sin(g.yaw), [s, o] = this.places; for (const [q, port] of [[o, true], [s, false]] as const) { if (!q) continue; const dx = q.x - g.p.pos.x, dz = q.z - g.p.pos.z; let a = (dx * cs + dz * sn) * k, b = (-dx * sn + dz * cs) * k; const d = Math.hypot(a, b), m = R - 13; if (d > m) { a *= m / d; b *= m / d; } const home = port || q.name === 'Notre île'; x.fillStyle = x.strokeStyle = home ? VERT : OR; if (d < m && !home) { x.lineWidth = 3; x.beginPath(); x.arc(R + a, R + b, Math.max(8, q.r * k), 0, 7); x.stroke(); } x.beginPath(); if (home) x.arc(R + a, R + b, 7, 0, 7); else { x.moveTo(R + a, R + b - 11); x.lineTo(R + a + 9, R + b); x.lineTo(R + a, R + b + 11); x.lineTo(R + a - 9, R + b); } x.fill(); x.strokeStyle = '#140d08'; x.lineWidth = 2; x.stroke(); }
  }
  /** Ce que montre la grande carte à cet instant : nos navires, l'objectif, et les ennemis à portée de longue-vue. */
  private get now(): View { const g = this.g, i = CHAPTERS.findIndex(c => c.id === g.c.chapter), ch = CHAPTERS[i], p = g.p; return { at: Math.max(i, Math.min(voyage().at, CHAPTERS.length)), ch, spot: g.quest?.spot, dots: g.w.ships.filter(s => !s.lost && s !== p && (s.side === 0 || (s.pos.distanceTo(p.pos) < 1100 && !g.w.staff.ambush.unseen(s)))).map(s => ({ x: s.pos.x, z: s.pos.z, h: s.heading, col: s.side === 1 ? BLEU : tone(s, p) })).concat([{ x: p.pos.x, z: p.pos.z, h: p.heading, col: '#d8321f', me: true } as never]) }; }
  sheet(px: number) { return mapCanvas(px, this.now); }
  draw(c: HTMLCanvasElement) { drawMap(c, this.now); }
}
