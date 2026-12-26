// Bouton du bombardier nucléaire, zone de souffle, compte à rebours et éclair.
import * as THREE from 'three';
import type { Game } from '../game/game';
import { NUKE } from '../sim/nuke';
import { TAU } from '../sim/core';
import { h, keyName, txt } from './dom';
import { app, inkDpr, view } from './view';
const V = new THREE.Vector3(), Y = '#ffd23f', R = '#ff6d50';
const svg = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><circle r="2"/>${[0, 120, 240].map(a => `<path transform="rotate(${a})" d="M-1.6-2.8L-5-8.7A10 10 0 0 1 5-8.7L1.6-2.8A3.2 3.2 0 0 0-1.6-2.8Z"/>`).join('')}</svg>`;
export class NukeHud {
  private b = h('button#nuk', { type: 'button', title: 'Bombardier nucléaire', onclick: () => this.g.nuke.press() }); private lab = h('span.num'); private fl = h('div#nukf', { hidden: true }); private cin = h('div#nukc', { hidden: true }, h('span', {}, 'Touchez pour continuer')); private k = 0;
  constructor(private g: Game, hud: HTMLElement) {
    this.b.innerHTML = svg; this.b.append(this.lab); hud.append(this.b); app.insertBefore(this.fl, hud); app.append(this.cin); app.addEventListener('pointerdown', e => { if (g.nuke.cine && !g.paused) { e.stopPropagation(); e.preventDefault(); g.nuke.skip(); } }, true);
  }
  update(dt: number, ov: HTMLCanvasElement, hide: boolean) {
    const g = this.g, C = g.nuke, S = g.session, on = !!S && C.on && !S.result; this.fl.hidden = C.flash <= 0.004; if (!this.fl.hidden) this.fl.style.opacity = String(Math.min(1, C.flash)); const film = on && C.cine; if (this.cin.hidden === film) { this.cin.hidden = !film; app.classList.toggle('film', film); } if (on && !hide && !film) this.draw(ov);
    if ((this.k -= dt) > 0) return; this.k = 0.1; const N = C.N, s = N.shot, fall = !!s && s.b < 0, other = g.pilot.flying; this.b.hidden = !on || other; if (!on) return;
    this.b.className = fall ? 'fly' : C.armed ? 'pret' : N.busy ? '' : 'dispo'; this.b.style.setProperty('--c', `${Math.round((fall ? 1 - s!.t / s!.T : 1) * 100)}%`); txt(this.lab, fall ? `${Math.ceil(s!.T - s!.t)} s` : C.armed ? 'Larguer' : 'Bombe'); this.b.title = `Bombardier nucléaire (${keyName(g.profile.settings.keys.nucleaire)})`;
  }
  /** Zone de souffle à la surface, et compte à rebours. */
  private draw(ov: HTMLCanvasElement) {
    const g = this.g, C = g.nuke, s = C.N.shot, fly = s && s.b < 0 ? s : null, B = C.armed ? C.bomber! : null, at = fly?.g ?? (B ? C.N.impact(B) : null); if (!at) return; const near = fly ? null : C.N.around(0, at); const c = ov.getContext('2d')!, D = inkDpr(), cam = g.engine.cam, W = view.W, H = view.H, col = near?.allies ? R : Y; c.save(); c.setTransform(D, 0, 0, D, 0, 0);
    const q = (x: number, y: number, z: number) => { V.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); if (V.z > -2) return null; V.applyMatrix4(cam.projectionMatrix); return { x: (V.x * 0.5 + 0.5) * W, y: (0.5 - V.y * 0.5) * H }; };
    c.lineJoin = 'round'; for (const [r, w, al] of [[NUKE.far, 1.5, 0.55], [1050, 2.5, 0.95]]) { c.beginPath(); let pen = false; for (let i = 0; i <= 64; i++) { const t = (i / 64) * TAU, p = q(at.x + Math.sin(t) * r, 3, at.z + Math.cos(t) * r); if (!p) { pen = false; continue; } pen ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); pen = true; } c.globalAlpha = al; c.lineWidth = w; c.strokeStyle = col; c.stroke(); } c.globalAlpha = 1;
    const p = q(at.x, 0, at.z), t = q(at.x, 260, at.z); if (p && t) { c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(t.x, t.y); c.stroke(); this.sign(c, t.x, t.y - 13, 11, col); }
    if (fly || near!.foes || near!.allies) { const n = fly ? Math.ceil(fly.T - fly.t) : 9, z = H < 480 ? 17 : 24; c.font = `600 ${z}px "Bahnschrift","Roboto Condensed","Arial Narrow",sans-serif`; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(3,10,14,.75)'; const m = fly ? `Impact nucléaire dans ${n} s` : `${near!.foes ? `LARGUEZ : ${near!.foes} ennemi${near!.foes > 1 ? 's' : ''}` : 'Zone de souffle'}${near!.allies ? `, ${near!.allies} allié${near!.allies > 1 ? 's' : ''} !` : ''}`, y = H * (fly && !this.g.pilot.flying ? 0.5 : 0.18); c.strokeText(m, W / 2, y); c.fillStyle = n <= 5 || near?.allies ? R : Y; c.fillText(m, W / 2, y); } c.restore();
  }
  private sign(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) { c.fillStyle = 'rgba(7,16,22,.8)'; c.beginPath(); c.arc(x, y, r * 1.25, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(x, y, r * 0.2, 0, TAU); c.fill(); for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * TAU) / 3; c.beginPath(); c.arc(x, y, r, a - 0.52, a + 0.52); c.arc(x, y, r * 0.32, a + 0.52, a - 0.52, true); c.fill(); } }
}
