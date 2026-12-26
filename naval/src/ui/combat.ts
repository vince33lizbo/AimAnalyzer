// Lecture du combat : d'où viennent les missiles, quand les abattre, où frappent nos tirs, silhouettes des navires lointains.
import * as THREE from 'three';
import type { Game } from '../game/game';
import { FLY, GREEN, LATE, REACH, type Threat, type Zone } from '../game/defense';
import { type ShipSpec, deckY } from '../sim/specs';
import type { Ship } from '../sim/ship';
import type { Missile } from '../sim/world';
import { TAU, bearing, clamp, sat, wrapPi } from '../sim/core';
import { COL, fmtR } from './screens';
import { h, txt } from './dom';

type Text = (s: string, x: number, y: number, col: string, al?: CanvasTextAlign, z?: number) => void;
const GREENC = '#7dff9b', RED = '#ff4a30', HUE: Record<Zone, string> = { loin: RED, tot: '#ffb03a', parfait: GREENC, tard: RED };
const A = new THREE.Vector3(), B = new THREE.Vector3(), I = new THREE.Matrix4();

// ------- Silhouettes -------
const paths = new Map<string, Path2D>();
/** Profil du navire, étrave à droite, longueur ramenée à 1 ; y vers le haut négatif. */
function silhouette(s: ShipSpec): Path2D {
  let p = paths.get(s.id); if (p) return p; p = new Path2D(); const L = s.L, X = (f: number) => f / L, Y = (y: number) => -(y * 1.7) / L, R = s.hull.rake * 0.8;
  p.moveTo(X(-L / 2), Y(-1)); for (let i = 0; i <= 8; i++) { const f = -L / 2 + (L * i) / 8; p.lineTo(X(f), Y(Math.max(deckY(s, f), 3))); } p.lineTo(X(L / 2 - R), Y(-1)); p.closePath();
  const box = (a: number, b: number, y0: number, y1: number, k = 0) => { p!.moveTo(X(a), Y(y0)); p!.lineTo(X(a + k), Y(y1)); p!.lineTo(X(b - k * 1.5), Y(y1)); p!.lineTo(X(b), Y(y0)); p!.closePath(); };
  for (const b of s.blocks) box(b.f0, b.f1, b.y0 - 0.5, b.y1, 1.2); for (const f of s.funnels) box(f.f - f.l / 2, f.f + f.l / 2, f.y - 0.5, f.y + f.h, 0.8); for (const m of s.mast) box(m.f - L * 0.008, m.f + L * 0.008, m.y - 0.5, m.y + m.h);
  for (const m of s.mounts) if (/^g\d/.test(m.w)) { const w = m.w === 'g406' ? 8 : 3.5, d = m.f > 0 ? 1 : -1; box(m.f - w, m.f + w, m.y - 1.5, m.y + (m.w === 'g406' ? 4.5 : 3)); box(Math.min(m.f, m.f + d * w * 2.7), Math.max(m.f, m.f + d * w * 2.7), m.y + 1, m.y + 2.3); }
  paths.set(s.id, p); return p;
}

export class CombatHud {
  /** Boutons de défense et bandeau d'alerte. */
  el = h('div#def', { hidden: true }); banner = h('button#alerte', { type: 'button', hidden: true, title: 'Regarder la menace' }); ride = h('button#suivre', { type: 'button', hidden: true });
  private cm = h('button#cm', { type: 'button' }); private cmA = h('b'); private cmB = h('span'); private cmP = h('i'); private dec = h('button#leurre', { type: 'button' }); private decN = h('span.num');
  private icons: { id: number; x: number; y: number }[] = [];
  constructor(private g: Game) {
    this.cm.append(this.cmA, this.cmB, this.cmP); this.dec.append(h('b', {}, 'Leurres'), this.decN); this.el.append(this.dec, this.cm);
    // Dès l'appui : un pouce peut tenir « Feu » pendant que l'autre se défend.
    const tap = (e: HTMLElement, f: () => void) => { e.addEventListener('pointerdown', ev => { ev.preventDefault(); f(); }); e.addEventListener('click', ev => { if (!(ev as MouseEvent).detail) f(); }); };
    tap(this.cm, () => g.defense.counter()); tap(this.dec, () => g.defense.decoy()); tap(this.banner, () => g.defense.face(undefined, true)); tap(this.ride, () => g.shots.follow());
  }
  /** Mise à jour des boutons (dix fois par seconde). */
  update(root: HTMLElement) {
    const g = this.g, p = g.p, D = g.defense, fly = !!g.pilot.c && !g.pilot.a!.dead && !g.nuke.cine, on = !!p?.alive && !g.w.away && !g.pilot.a, T = fly ? D.threats : on ? D.threats.filter(t => t.tti < (t.kind === 'torpille' ? 60 : 26)) : [], sub = !fly && !!p?.submerged, M = T.filter(t => t.kind === 'missile'), ride = on && g.shots.watching;
    this.el.hidden = !T.length; this.banner.hidden = fly || !T.length; this.dec.hidden = fly; root.classList.toggle('alert', !fly && !!T.length); root.classList.toggle('mcam', ride);
    this.ride.hidden = !on || (!ride && !g.shots.mine.length); if (!this.ride.hidden) txt(this.ride, ride ? 'Revenir au navire' : 'Suivre le missile');
    if (!T.length || (!p && !fly)) return;
    const c = D.charges(), n = D.next(), z = n?.zone; this.cm.hidden = sub || !M.length; this.cm.className = !c.n ? 'vide' : z ?? 'loin';
    txt(this.cmA, 'Contre-missile'); txt(this.cmB, !c.n ? 'Recharge' : !n ? (M.some(t => t.engaged) ? 'En chasse' : 'Trop loin') : z === 'parfait' ? 'MAINTENANT !' : z === 'tot' ? 'Attendez le vert' : 'Vite !');
    const pips = '●'.repeat(c.n) + '○'.repeat(c.max - c.n); txt(this.cmP, pips);
    if (fly || !p) return; const torp = sub || !M.length; txt(this.decN, String(torp ? p.noisemakers : p.chaff)); this.dec.className = p.chaffCd > g.w.time ? 'vide' : T[0].tti < (torp ? 60 : 11) ? 'tot' : '';
    const t0 = T[0], r = wrapPi(bearing(p.pos.x, p.pos.z, t0.m.pos.x, t0.m.pos.z) - g.cam.azimuth), where = Math.abs(r) < 0.6 ? 'devant vous' : Math.abs(r) > 2.4 ? 'derrière vous' : r > 0 ? 'sur votre droite' : 'sur votre gauche', k = M.length || T.length;
    txt(this.banner, `${k > 1 ? `${k} ` : ''}${k > 1 ? (M.length ? 'missiles' : 'torpilles') : M.length ? 'Missile' : 'Torpille'} ${where} · ${Math.max(1, Math.ceil(t0.tti))} s`);
  }

  // ------- Tracés -------
  private pt(v: THREE.Vector3, W: number, H: number) { A.copy(v).applyMatrix4(this.g.engine.cam.matrixWorldInverse); if (A.z > -1) return null; A.applyMatrix4(this.g.engine.cam.projectionMatrix); return { x: (A.x * 0.5 + 0.5) * W, y: (-A.y * 0.5 + 0.5) * H }; }
  /** Traînée lumineuse tracée par-dessus l'image : le missile se lit même si l'image saccade. */
  private streak(c: CanvasRenderingContext2D, m: { pos: THREE.Vector3; vel: THREE.Vector3 }, W: number, H: number, col: string, sec = 1.1) {
    const q = this.pt(m.pos, W, H); if (!q) return null; const e = this.pt(B.copy(m.pos).addScaledVector(m.vel, -sec), W, H);
    if (e) { let dx = e.x - q.x, dy = e.y - q.y; const l = Math.hypot(dx, dy) || 1, k = Math.min(1, W / l); dx *= k; dy *= k; const g = c.createLinearGradient(q.x, q.y, q.x + dx, q.y + dy); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,120,60,0)'); const nx = (-dy / l / k) * 3, ny = (dx / l / k) * 3; c.fillStyle = g; c.beginPath(); c.moveTo(q.x + nx, q.y + ny); c.lineTo(q.x + dx, q.y + dy); c.lineTo(q.x - nx, q.y - ny); c.fill(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(q.x, q.y, 2.6, 0, TAU); c.fill(); return q;
  }
  /** Flèche au bord de l'écran vers une menace hors champ. */
  private arrow(c: CanvasRenderingContext2D, W: number, H: number, an: number, col: string, label: string, T: Text) {
    const sm = H < 480, x = W * (sm ? 0.38 : 0.5) + Math.sin(an) * W * (sm ? 0.25 : 0.31), y = H * (sm ? 0.43 : 0.47) - Math.cos(an) * H * (sm ? 0.18 : 0.27); c.save(); c.translate(x, y); c.rotate(an); c.fillStyle = col; c.strokeStyle = 'rgba(3,10,14,.8)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -17); c.lineTo(13, 9); c.lineTo(0, 3); c.lineTo(-13, 9); c.closePath(); c.stroke(); c.fill(); c.restore(); T(label, x - Math.sin(an) * 27, y + Math.cos(an) * 22 + 5, col, 'center', 15);
  }
  private glow(c: CanvasRenderingContext2D, W: number, H: number, r: number, a: number) {
    const side = Math.abs(r) < 0.6 ? 0 : Math.abs(r) > 2.4 ? 2 : r > 0 ? 1 : 3, d = side % 2 ? W * 0.13 : H * 0.2, g = side === 0 ? c.createLinearGradient(0, 0, 0, d) : side === 2 ? c.createLinearGradient(0, H, 0, H - d) : side === 1 ? c.createLinearGradient(W, 0, W - d, 0) : c.createLinearGradient(0, 0, d, 0);
    g.addColorStop(0, `rgba(255,50,20,${a})`); g.addColorStop(1, 'rgba(255,50,20,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  /** Navires ennemis lointains : silhouette et état, rangés sans se recouvrir. Rend l'icône touchable. */
  fleet(c: CanvasRenderingContext2D, W: number, H: number, T: Text, sm: boolean) {
    const g = this.g, w = g.w, p = g.p!; this.icons = []; const boxes: number[][] = [], L = g.targets().filter(t => t.kind === 'surface').sort((a, b) => +(b.id === p.targetId) - +(a.id === p.targetId) || a.d - b.d); let n = 0, name = () => {};
    for (const t of L) {
      const s = w.ship(t.id)!, known = !!t.t?.known, x = known ? s.pos.x : t.x, z = known ? s.pos.z : t.z, q = this.pt(B.set(x, s.spec.D + 24, z), W, H); if (!q || q.x < -20 || q.x > W + 20) continue;
      const main = t.id === p.targetId, len = main ? 46 : (sm ? 25 : 31) * clamp(0.75 + s.spec.L / 600, 0.8, 1.25), hh = len * 0.36; let y = q.y - 7, k = 0; const hit = () => boxes.some(o => q.x - len / 2 < o[2] && q.x + len / 2 > o[0] && y - hh < o[3] && y + 6 > o[1]);
      while (k < 5 && hit()) { y -= 6; k++; while (k < 5 && hit() && (y -= 6)) k += 0.5; } if (n > 13 && !main) continue; n++;
      boxes.push([q.x - len / 2, y - hh, q.x + len / 2, y + 6]); this.icons.push({ id: t.id, x: q.x, y: y - 4 }); const col = main ? COL.amb : COL.en;
      if (q.y - y > 12) { c.strokeStyle = 'rgba(255,109,80,.4)'; c.lineWidth = 1; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x, y + 6); c.stroke(); }
      const dir = Math.sin(s.heading - g.cam.azimuth) < 0 ? -1 : 1; c.save(); c.translate(q.x, y); c.scale(len * (known ? dir : 1), len); c.fillStyle = 'rgba(3,10,14,.65)'; c.lineWidth = 0.09; c.strokeStyle = 'rgba(3,10,14,.65)'; const P = silhouette(s.spec); c.stroke(P); c.fillStyle = col; c.globalAlpha = known ? 1 : 0.6; c.fill(P); c.restore();
      if (known) { c.fillStyle = 'rgba(3,10,14,.7)'; c.fillRect(q.x - len / 2, y + 3, len, 3); c.fillStyle = s.integrity > 0.6 ? '#ff8d74' : s.integrity > 0.3 ? COL.amb : '#fff'; c.fillRect(q.x - len / 2, y + 3, len * s.integrity, 3); }
      if (s.fireTotal > 0.3) { c.fillStyle = '#ffb03a'; c.beginPath(); c.arc(q.x + len / 2 + 5, y - 3, 2.5, 0, TAU); c.fill(); }
      if (main) { const s0 = `${g.label(t.t!)}  ${fmtR(t.d)}`, ly = y - hh - 5; boxes.push([q.x - 48, ly - 13, q.x + 48, ly + 3]); name = () => T(s0, q.x, ly, col, 'center', 13); }
    }
    name();
  }
  /** Icône de navire sous le doigt. */
  pick(x: number, y: number) { let b = 0, d = 26; for (const i of this.icons) { const e = Math.hypot(i.x - x, i.y - y); if (e < d) { d = e; b = i.id; } } return b; }
  /** Missile sous le doigt. */
  pickThreat(x: number, y: number, W: number, H: number) { let b = 0, d = 40; for (const t of this.g.defense.missiles) { const q = this.pt(t.m.pos, W, H); if (!q) continue; const e = Math.hypot(q.x - x, q.y - y); if (e < d) { d = e; b = t.id; } } return b; }

  draw(c: CanvasRenderingContext2D, W: number, H: number, T: Text, now: number, sm: boolean) {
    const g = this.g, w = g.w, p = g.p!, D = g.defense, S = g.shots; c.save();
    if (S.watching) this.missileCam(c, W, H, T);
    else {
      for (const m of S.mine) { const q = this.streak(c, m, W, H, 'rgba(116,199,230,.9)', 0.8); if (q && m.pos.distanceTo(g.engine.cam.position) > 400) { const s = S.prey(m); if (s) T(fmtR(m.pos.distanceTo(s.pos)), q.x, q.y - 9, COL.ami, 'center', 11); } }
      for (const m of w.missiles) if (m.cm !== undefined && m.from === p.id) this.streak(c, m, W, H, 'rgba(125,255,155,.95)', 0.5);
      this.threats(c, W, H, T, now);
    }
    for (const m of S.marks) { const q = this.pt(m.pos, W, H); if (!q) continue; const r = (m.big ? 13 : 8) * (1.4 - m.t * 0.6); c.strokeStyle = `rgba(255,255,255,${sat(m.t * 2.5)})`; c.lineWidth = m.big ? 3 : 2; c.beginPath(); for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(q.x + i * r * 0.45, q.y + j * r * 0.45); c.lineTo(q.x + i * r, q.y + j * r); } c.stroke(); }
    let y = H * (S.watching ? 0.24 : 0.38); for (const n of D.notices.filter(n => n.big || !S.watching).sort((a, b) => +b.big - +a.big)) { /* sous l’horizon : silhouettes, réticule et flèches restent lisibles */ const z = n.big ? (sm ? 25 : 32) * (1 + 0.35 * sat((n.t - 1.75) / 0.15)) : 14; c.globalAlpha = sat(n.t * 2.5); T(n.text, W * (sm && !S.watching ? 0.42 : 0.5), y, n.tone === 'bon' ? GREENC : n.tone === 'mal' ? RED : COL.txt, 'center', z); y += z * 1.05; } c.restore();
  }

  private threats(c: CanvasRenderingContext2D, W: number, H: number, T: Text, now: number) {
    const g = this.g, w = g.w, p = g.p!, L = g.defense.threats.filter(t => t.tti < (t.kind === 'torpille' ? 60 : 26)); if (!L.length || !p.alive) return;
    const first = L.find(t => !t.engaged) ?? L[0], r0 = wrapPi(bearing(p.pos.x, p.pos.z, first.m.pos.x, first.m.pos.z) - g.cam.azimuth); this.glow(c, W, H, r0, (0.16 + 0.3 * sat(1 - first.tti / 14)) * (0.65 + 0.35 * Math.sin(now * (first.tti < 9 ? 12 : 6))));
    const off: { an: number; t: Threat; n: number }[] = [], from = new Set<number>(); let shown = 0;
    for (const t of L) {
      const q = this.pt(t.m.pos, W, H), seen = q && q.x > 14 && q.x < W - 14 && q.y > 30 && q.y < H - 20;
      if (t.kind === 'missile') this.path(c, t.m as Missile, W, H, T, from, p);
      if (!seen) { const an = wrapPi(bearing(p.pos.x, p.pos.z, t.m.pos.x, t.m.pos.z) - g.cam.azimuth), o = off.find(o => Math.abs(wrapPi(o.an - an)) < 0.35); if (o) o.n++; else off.push({ an, t, n: 1 }); continue; }
      const col = t.kind === 'torpille' ? RED : HUE[t.zone]; if (t.kind === 'missile') this.streak(c, t.m as Missile, W, H, 'rgba(255,90,40,.95)');
      // Cercle extérieur : se resserre jusqu'au bon moment, puis passe au vert.
      const main = t === first, R = main ? 17 : 11; c.strokeStyle = col; c.globalAlpha = t.engaged ? 0.55 : 1; c.lineWidth = main ? 2.6 : 1.6; if (t.engaged) c.setLineDash([4, 4]); c.beginPath(); c.arc(q.x, q.y, R, 0, TAU); c.stroke(); c.setLineDash([]);
      if (main && t.kind === 'missile' && !t.engaged && t.tti > LATE) { const o = R + 34 * sat((t.tti - GREEN) / (REACH - GREEN)); c.lineWidth = t.zone === 'parfait' ? 5 : 2; c.globalAlpha = t.zone === 'loin' ? 0.5 : 1; c.beginPath(); c.arc(q.x, q.y, o + (t.zone === 'parfait' ? 5 + 2 * Math.sin(now * 14) : 0), 0, TAU); c.stroke(); }
      c.globalAlpha = 1; if (shown++ < 4) T(`${Math.max(1, Math.ceil(t.tti))} s`, q.x, q.y - R - (main ? 9 : 4), col, 'center', main ? 17 : 12);
    }
    for (const o of off.slice(0, 4)) this.arrow(c, W, H, o.an, o.t.kind === 'torpille' ? RED : HUE[o.t.zone], `${o.n > 1 ? `×${o.n} ` : ''}${Math.max(1, Math.ceil(o.t.tti))} s`, T);
  }
  /** Trajet parcouru depuis le tireur, et tireur désigné. */
  private path(c: CanvasRenderingContext2D, m: Missile, W: number, H: number, T: Text, from: Set<number>, p: Ship) {
    const g = this.g, key = m.from; if (from.has(key)) return; from.add(key); const N = 26; c.strokeStyle = 'rgba(255,90,60,.6)'; c.lineWidth = 1.6; c.setLineDash([7, 7]); c.beginPath(); let pen = false;
    for (let i = 0; i <= N; i++) { const k = i / N, q = this.pt(B.set(m.ox + (m.pos.x - m.ox) * k, 14 + (m.pos.y - 14) * k * k, m.oz + (m.pos.z - m.oz) * k), W, H); if (!q) { pen = false; continue; } if (pen) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); pen = true; } c.stroke(); c.setLineDash([]);
    const s = g.w.ent(m.from), at = this.pt(s?.pos ? B.set(s.pos.x, 20, s.pos.z) : B.set(m.ox, 20, m.oz), W, H); if (!at || at.x < 10 || at.x > W - 10) return;
    const k = m.t % 1.6 / 1.6; c.strokeStyle = `rgba(255,74,48,${1 - k})`; c.lineWidth = 2; c.beginPath(); c.arc(at.x, at.y, 6 + 18 * k, 0, TAU); c.stroke(); if (m.t < 9 || m.from !== p.targetId) T(g.w.track(p.side, m.from)?.known && s?.name ? `${s.name} vous tire dessus` : 'Tireur', clamp(at.x, 70, W - 70), at.y + 24, RED, 'center', 12);
  }
  private missileCam(c: CanvasRenderingContext2D, W: number, H: number, T: Text) {
    const S = this.g.shots, m = S.ridden; if (!m) return; const s = S.prey(m), a = S.aimAt(m, B), q = a && this.pt(a, W, H); T(`${Math.round(m.speed * 3.6)} km/h`, W / 2, H - 14, COL.dim, 'center', 12); if (!s || !q) return;
    const d = m.pos.distanceTo(s.pos), R = 20 + 16 * sat(d / 3000); c.strokeStyle = COL.amb; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(q.x, q.y, R, i * TAU / 4 + 0.35, (i + 1) * TAU / 4 - 0.35); c.stroke(); } c.beginPath(); c.moveTo(q.x - 6, q.y); c.lineTo(q.x + 6, q.y); c.moveTo(q.x, q.y - 6); c.lineTo(q.x, q.y + 6); c.stroke();
    T(fmtR(d), q.x, q.y - R - 8, COL.amb, 'center', 14); if (d < 7000) T(S.part(m), q.x, q.y + R + 18, '#fff', 'center', 14); if (d > 900) T('Glissez pour choisir où frapper', W / 2, H - 32, COL.txt, 'center', 13);
  }

  /** En vol : « Intercepté ! », « Manqué ! ». */
  airNotes(c: CanvasRenderingContext2D, W: number, H: number, T: Text) { for (const n of this.g.defense.notices) { c.globalAlpha = sat(n.t * 2.5); T(n.text, W / 2, H * 0.37, n.tone === 'bon' ? GREENC : n.tone === 'mal' ? RED : COL.txt, 'center', n.big ? 26 : 14); } c.globalAlpha = 1; }
  /** En vol : missiles qui visent l'appareil. Peu d'éléments, gros et contrastés. */
  air(c: CanvasRenderingContext2D, W: number, H: number, T: Text, now: number, L: Missile[], pos: THREE.Vector3, advice: string) {
    if (!L.length) return; const cam = this.g.engine.cam; I.copy(cam.matrixWorldInverse); c.save(); const d0 = L[0].pos.distanceTo(pos), t0 = d0 / Math.max(200, L[0].speed), a0 = B.copy(L[0].pos).sub(cam.position).transformDirection(I).clone();
    this.glow(c, W, H, a0.z < -0.5 && Math.abs(a0.x) < 0.5 ? 0 : a0.z > 0.8 ? Math.PI : a0.x > 0 ? 1.5 : -1.5, (0.2 + 0.3 * sat(1 - t0 / 8)) * (0.7 + 0.3 * Math.sin(now * 12)));
    L.slice(0, 3).forEach((m, i) => {
      const th = this.g.defense.threats.find(t => t.id === m.id), s = th?.tti ?? m.pos.distanceTo(pos) / Math.max(200, m.speed), lab = `${Math.max(1, Math.ceil(s))} s`, q = this.pt(m.pos, W, H), col = th ? HUE[th.zone] : RED;
      if (q && q.x > 14 && q.x < W - 14 && q.y > 14 && q.y < H - 14) { this.streak(c, m, W, H, 'rgba(255,90,40,.95)', 0.7); c.strokeStyle = col; c.lineWidth = i ? 2 : 3; c.beginPath(); if (th?.engaged) c.setLineDash([4, 4]); c.arc(q.x, q.y, i ? 13 : 20, 0, TAU); c.stroke(); c.setLineDash([]); if (!i && th && !th.engaged) { /* cercle qui se resserre jusqu'au bon moment, comme à bord */ const z = th.zone === 'parfait'; c.lineWidth = z ? 5 : 2; c.beginPath(); c.arc(q.x, q.y, 20 + (z ? 5 + 2 * Math.sin(now * 14) : 34 * sat((s - FLY.green) / (FLY.reach - FLY.green))), 0, TAU); c.stroke(); } T(lab, q.x, q.y - 27, col, 'center', 16); }
      else { const v = B.copy(m.pos).sub(cam.position).transformDirection(I); this.arrow(c, W, H, Math.atan2(v.x, v.y), col, lab, T); }
    });
    for (const m of this.g.w.missiles) if (m.cm !== undefined && !m.dead) this.streak(c, m, W, H, 'rgba(125,255,155,.95)', 0.5);
    T(advice, W / 2, H * 0.27, advice === 'CONTRE-MISSILE !' ? GREENC : '#ffd23a', 'center', advice === 'CONTRE-MISSILE !' ? 24 : 19); c.restore();
  }
}
