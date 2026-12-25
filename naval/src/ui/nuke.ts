// Bouton nucléaire, choix de la cible, compte à rebours et éclair.
import * as THREE from 'three';
import type { Game } from '../game/game';
import { NUKE } from '../sim/nuke';
import { TAU, dist2d } from '../sim/core';
import { btn, h, keyName, txt } from './dom';
import { fmtR } from './screens';
import { app, inkDpr, view } from './view';
const V = new THREE.Vector3(), Y = '#ffd23f', R = '#ff6d50';
const svg = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><circle r="2"/>${[0, 120, 240].map(a => `<path transform="rotate(${a})" d="M-1.6-2.8L-5-8.7A10 10 0 0 1 5-8.7L1.6-2.8A3.2 3.2 0 0 0-1.6-2.8Z"/>`).join('')}</svg>`;
export class NukeHud {
  private b = h('button#nuk', { type: 'button', title: 'Arme nucléaire', onclick: () => this.g.nuke.press() }); private lab = h('span.num'); private pan = h('div#nukp.p', { hidden: true }); private who = h('b'); private inf = h('div'); private al = h('div.r'); private fl = h('div#nukf', { hidden: true }); private cin = h('div#nukc', { hidden: true }, h('span', {}, 'Touchez pour revenir à bord')); private k = 0; private go: HTMLElement;
  constructor(private g: Game, hud: HTMLElement) {
    this.b.innerHTML = svg; this.b.append(this.lab); this.go = btn('Lancer', () => g.nuke.fire(), { className: 'go' }); this.pan.append(h('div', {}, h('div.a', {}, 'Frappe nucléaire'), this.who, this.inf, this.al), h('div.seg', {}, btn('Annuler', () => g.nuke.cancel()), btn('Autre cible', () => g.nuke.next()), this.go)); hud.append(this.b, this.pan); app.insertBefore(this.fl, hud); app.append(this.cin); app.addEventListener('pointerdown', e => { if (g.nuke.cine && !g.paused) { e.stopPropagation(); e.preventDefault(); g.nuke.skip(); } }, true);
  }
  update(dt: number, ov: HTMLCanvasElement, hide: boolean) {
    const g = this.g, C = g.nuke, S = g.session, on = !!S && C.on && !S.result; this.fl.hidden = C.flash <= 0.004; if (!this.fl.hidden) this.fl.style.opacity = String(Math.min(1, C.flash)); const film = on && C.cine; if (this.cin.hidden === film) { this.cin.hidden = !film; app.classList.toggle('film', film); } if (on && !hide && !film) this.draw(ov);
    if ((this.k -= dt) > 0) return; this.k = 0.1; const N = C.N, s = N.shot, fly = !!s && s.b < 0, a = C.aim; this.b.hidden = !on || !!a || (N.left <= 0 && !fly); this.pan.hidden = !on || !a; if (!on) return;
    this.b.className = fly ? 'fly' : N.ready ? 'pret' + (a ? ' on' : '') : ''; this.b.style.setProperty('--c', `${Math.round((fly ? 1 - s!.t / s!.T : N.st.ch) * 100)}%`); txt(this.lab, fly ? `${Math.ceil(s!.T - s!.t)} s` : N.ready ? 'Prête' : `${Math.floor(N.st.ch * 100)} %`); this.b.title = `Arme nucléaire (${keyName(g.profile.settings.keys.nucleaire)})`;
    if (a) { const T = S!.w.ship(a.id), p = C.shooter(); txt(this.who, T ? `${S!.w.track(0, a.id)?.known ? T.name : 'Écho surface'}${a.n > 1 ? ` et ${a.n - 1} autre${a.n > 2 ? 's' : ''}` : ''}` : ''); txt(this.inf, `${a.n} ennemi${a.n > 1 ? 's' : ''} dans la zone${p ? `, à ${fmtR(dist2d(a, p.pos))}` : ''}`); txt(this.al, a.allies ? `Attention : ${a.allies} allié${a.allies > 1 ? 's' : ''} dans la zone` : ''); this.al.hidden = !a.allies; }
  }
  /** Zone de souffle à la surface, et compte à rebours. */
  private draw(ov: HTMLCanvasElement) {
    const g = this.g, C = g.nuke, s = C.N.shot, a = C.aim, fly = s && s.b < 0 ? s : null, at = a ?? fly?.g; if (!at) return; const c = ov.getContext('2d')!, D = inkDpr(), cam = g.engine.cam, W = view.W, H = view.H, col = a?.allies ? R : Y; c.save(); c.setTransform(D, 0, 0, D, 0, 0);
    const q = (x: number, y: number, z: number) => { V.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); if (V.z > -2) return null; V.applyMatrix4(cam.projectionMatrix); return { x: (V.x * 0.5 + 0.5) * W, y: (0.5 - V.y * 0.5) * H }; };
    c.lineJoin = 'round'; for (const [r, w, al] of [[NUKE.far, 1.5, 0.55], [1050, 2.5, 0.95]]) { c.beginPath(); let pen = false; for (let i = 0; i <= 64; i++) { const t = (i / 64) * TAU, p = q(at.x + Math.sin(t) * r, 3, at.z + Math.cos(t) * r); if (!p) { pen = false; continue; } pen ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); pen = true; } c.globalAlpha = al; c.lineWidth = w; c.strokeStyle = col; c.stroke(); } c.globalAlpha = 1;
    const p = q(at.x, 0, at.z), t = q(at.x, 260, at.z); if (p && t) { c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(t.x, t.y); c.stroke(); this.sign(c, t.x, t.y - 13, 11, col); }
    if (fly) { const n = Math.ceil(fly.T - fly.t), z = H < 480 ? 17 : 24; c.font = `600 ${z}px "Bahnschrift","Roboto Condensed","Arial Narrow",sans-serif`; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(3,10,14,.75)'; const m = `Impact nucléaire dans ${n} s`, y = H * 0.5; c.strokeText(m, W / 2, y); c.fillStyle = n <= 5 ? R : Y; c.fillText(m, W / 2, y); } c.restore();
  }
  private sign(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) { c.fillStyle = 'rgba(7,16,22,.8)'; c.beginPath(); c.arc(x, y, r * 1.25, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(x, y, r * 0.2, 0, TAU); c.fill(); for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * TAU) / 3; c.beginPath(); c.arc(x, y, r, a - 0.52, a + 0.52); c.arc(x, y, r * 0.32, a + 0.52, a - 0.52, true); c.fill(); } }
}
