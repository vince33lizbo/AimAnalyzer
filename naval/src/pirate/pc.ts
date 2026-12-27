// Mode pirate sur ordinateur : souris capturée, clavier complet, grande carte, état des flottes, plein écran.
// Rien d'ici ne s'active quand le pointeur principal est un doigt : le téléphone garde ses commandes.
import { FORT } from './fort';
import './pc.css';
import { Vector3 } from 'three';
import type { Game } from '../game/game';
import { btn, h, keyName, txt } from '../ui/dom';
import { app, fullscreen, pt, view } from '../ui/view';
import { TAU, clamp, damp, wrapPi } from '../sim/core';
import { ME, NAME, tone } from './camp';
import type { Pirate } from './game';
import type { PShip } from './sim';
import { LINE_PC } from './war';

export const isDesk = () => !view.touch;
/** Jeu à pied : `pirate.look` et `pirate.fire` agissent alors sur le pirate ; ses touches passent par le mode pirate. */
interface Foot { on: boolean; shoot(): void; tips?: [string, string][] }
/** Longue-vue : angle le plus large et le plus serré ; recul de la caméra : plus près, plus loin. */
export const LENS = { wide: 30, tight: 7, near: 0.7, far: 2.6 };
/** Bord de l'écran qui fait tourner le regard quand le navigateur refuse de capturer la souris. */
const EDGE = 0.1;
/** Vitesse de rotation (rad/s) selon la place du curseur, de 0 à 1 en travers de l'écran. */
export const edgeTurn = (u: number) => { const k = u < EDGE ? (u - EDGE) / EDGE : u > 1 - EDGE ? (u - 1 + EDGE) / EDGE : 0; return clamp(k, -1, 1) * Math.abs(clamp(k, -1, 1)) * 1.9; };
/** Zoom à la molette : un cran multiplie, dans les bornes. */
export const notch = (v: number, d: number, lo: number, hi: number) => clamp(v * Math.exp(clamp(d, -240, 240) * 0.0014), lo, hi);
/** Ennemi suivant : le plus proche d'abord, puis de proche en proche, en boucle. */
export function nextFoe<T extends { id: number }>(sorted: T[], cur: T | null, dir: number): T | null { if (!sorted.length) return null; const i = cur ? sorted.findIndex(s => s.id === cur.id) : -1; return i < 0 ? sorted[dir > 0 ? 0 : sorted.length - 1] : sorted[(i + dir + sorted.length) % sorted.length]; }
const V = new Vector3();
/** Touche marquée M : elle n'est pas à la même place en AZERTY. */
const mapKey = () => (keyName('Semicolon') === 'M' ? 'Semicolon' : 'KeyM');
export const condition = (s: PShip): [string, string] => {
  if (s.broken) return ['Explosé', 'r']; if (s.lost) return ['Coule', 'r']; if (s.struck) return ['Se rend', 'a'];
  if (s.flood > 0.25) return ['Sombre', 'r']; if (s.fire.some(x => x > 0.2)) return ['En feu', 'r'];
  if (s.leaking) return ['Prend l’eau', 'a']; if (!s.masts.some(m => m.top > m.h * 0.42)) return ['Démâté', 'a']; return ['En état', 'g'];
};

let desk: Desk | null = null;
export class Desk {
  /** vue à la première personne, derrière la roue */ helm = false; private hdg = 0;
  private p!: Pirate; private pad!: HTMLElement; private pans!: HTMLElement; private choice!: HTMLElement;
  private ring = h('div.anneau', { hidden: true }); /** une barrette par canon du bord regardé : elles se remplissent à mesure que chaque pièce recharge */ private pips = h('div.pieces', { hidden: true }); private banner = h('div.prise', { hidden: true }); private help = h('div.pcaide', { hidden: true }); private fleet = h('div.pcflotte', { hidden: true }); private paper = h('canvas') as HTMLCanvasElement; private chart = h('div.pccarte', { hidden: true }, this.paper);
  private locked = false; /** la capture a déjà marché au moins une fois */ private known = false; /** capture refusée : regard au mouvement et aux bords */ private free = false; private freed = 0; private mine = false;
  private on = false; private firing = false; private fireT = 0; private tick = 0; private age = 0; private last = 0; private goal: (() => number) | null = null; private spin = { x: 0.5, y: 0.5, over: false }; private open = false; private land: { c: HTMLCanvasElement; R: number; key: unknown } | null = null;
  constructor(public g: Game) {
    desk = this;
    // Posés avant ceux du mode pirate : ce qui est traité ici ne va pas plus loin.
    addEventListener('keydown', e => this.key(e, true), true); addEventListener('keyup', e => this.key(e, false), true);
    addEventListener('pointerdown', e => { this.p.legend?.pass(); if (this.mouse(e) && e.target === this.pad) e.stopImmediatePropagation(); }, true);
    addEventListener('mousedown', e => this.press(e, true), true); addEventListener('mouseup', e => this.press(e, false), true);
    addEventListener('mousemove', e => this.move(e), true); addEventListener('blur', () => this.let());
    addEventListener('wheel', e => { if (!this.live || (!this.locked && e.target !== this.pad)) return; const d = e.deltaMode ? e.deltaY * 33 : e.deltaY, L = this.p.lens; if (this.foot) return; if (this.p.zoom) L.fov = notch(L.fov, d, LENS.tight, LENS.wide); else if (this.helm) { if (d > 0) { this.helm = false; L.far = 0.9; } } else { L.far = notch(L.far, d, LENS.near, LENS.far); if (L.far <= LENS.near) this.helm = true; } }, { capture: true, passive: true });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.pad; if (this.locked) { this.known = true; this.mine = false; return; } this.let(); this.freed = performance.now(); if (!this.mine && this.p.active && !this.p.paused && !this.panel) this.p.pause(true); this.mine = false; });
  }
  /** Rattache le mode pirate, une fois son écran construit. */
  join(p: Pirate) {
    this.p = p; const el = p.hud.el, q = (s: string) => el.querySelector(s) as HTMLElement; this.pad = q('.pad'); this.choice = q('.choix'); this.pans = q('.pan:not(.choix)');
    el.append(this.ring, this.pips, this.banner, this.fleet, this.chart, this.help);
  }
  private get foot(): Foot | null { const f = (this.p as unknown as { foot?: Foot | null }).foot; return f?.on ? f : null; }
  private get live() { return this.on && this.p.active && !this.p.paused && !this.p.result && !this.panel && !this.p.sky.on; }
  private get panel() { return !this.choice.hidden || !this.pans.hidden; }
  private mouse(e: PointerEvent) { return this.on && e.pointerType === 'mouse'; }
  private let() { this.firing = false; if (this.p) this.p.zoom = false; }
  // ------- Souris -------
  private async grab(click = false) {
    if (this.locked || this.free) return; const was = this.known, t = performance.now(); try { await (this.pad.requestPointerLock() as unknown as Promise<void> | undefined); await new Promise(r => setTimeout(r, 120)); } catch { /* refus traité juste dessous */ }
    /* juste après Échap, le navigateur refuse pendant une seconde : ce n'est pas un refus durable */ if (click && !was && !this.known && t - this.freed > 1500) this.free = true;
  }
  private release() { if (this.locked) { this.mine = true; document.exitPointerLock(); } }
  private press(e: MouseEvent, down: boolean) {
    if (!this.on || !this.p.active) return; if (!down) { if (e.button === 0) this.firing = false; else if (e.button === 2) this.p.zoom = false; return; }
    if (e.target !== this.pad || !this.live) return; e.preventDefault(); this.g.audio.start(); if (!this.locked && !this.free) { void this.grab(true); return; }
    const foot = this.foot; if (e.button === 0) { this.firing = !foot; this.fireT = 0.3; this.p.fire(); } else if (e.button === 2) { if (foot) foot.shoot(); else this.p.zoom = true; }
  }
  private move(e: MouseEvent) {
    if (!this.live) return; const q = pt(e); this.spin.x = q.x / view.W; this.spin.y = q.y / view.H; this.spin.over = e.target === this.pad; if (!this.locked && !(this.free && this.spin.over)) return;
    const dx = clamp(e.movementX, -260, 260), dy = clamp(e.movementY, -260, 260); if (Math.abs(dx) + Math.abs(dy) > 3) this.goal = null; this.p.look(dx * 0.62, dy * 0.62);
  }
  // ------- Clavier -------
  private key(e: KeyboardEvent, down: boolean) {
    if (!this.on || !this.p.active || e.ctrlKey || e.metaKey || e.altKey) return; const p = this.p, c = e.code, K = this.g.profile.settings.keys, eat = () => { e.preventDefault(); e.stopImmediatePropagation(); }, first = down && !e.repeat;
    if (c === 'Tab') { eat(); this.fleet.hidden = !down || !this.live; this.tick = 0; return; } if (c === 'Escape' && performance.now() - this.freed < 350) { eat(); return; }
    if (c === 'Escape' && down && !this.help.hidden) { eat(); this.help.hidden = true; return; } if (c === 'Escape' && down && !this.chart.hidden) { eat(); this.chart.hidden = true; return; }
    if (this.panel) { if (!first) return; const B = [...(this.choice.hidden ? this.pans : this.choice).querySelectorAll('button')]; if (!this.choice.hidden) { const n = /^Digit([1-9])$/.exec(c), b = n && B[+n[1] - 1]; if (b) { eat(); b.click(); } else if (c === 'Escape' || c === K.relais) { eat(); if (p.p.alive) p.hud.choose(null); } } else if (c === 'Enter' && !B.includes(document.activeElement as HTMLButtonElement)) { eat(); B[0]?.click(); } return; }
    if (!this.live || c === 'Escape' || c === 'KeyP') return;
    const ship = new Set([K.plus, K.moins, K.gauche, K.droite, K.feu, K.viseur, K.secu]); if (ship.has(c) && !this.foot) return; // touches déjà tenues par le mode pirate, modifiables dans les réglages
    if (c === 'KeyF') { eat(); if (first) void fullscreen().then(ok => { if (!ok) p.hud.say('Plein écran refusé par ce navigateur', 0); }); return; }
    if (c === 'KeyH') { eat(); if (first) { this.tips(this.help); this.help.hidden = !this.help.hidden; } return; } if (c === 'KeyM' || c === mapKey()) { eat(); if (first) { this.chart.hidden = !this.chart.hidden; this.tick = 0; } return; }
    if (this.foot) return;
    const look = (a: () => number) => { eat(); if (first) { this.goal = a; p.pitch = 0.02; } };
    if (c === 'KeyQ') look(() => p.p.heading - Math.PI / 2); else if (c === 'KeyE') look(() => p.p.heading + Math.PI / 2); else if (c === 'KeyC') { eat(); if (first) { this.helm = !this.helm; if (!this.helm) p.lens.far = Math.max(p.lens.far, 1); } }
    else if (c === 'KeyT') { eat(); if (first) this.foe(e.shiftKey ? -1 : 1); } else if (c === 'KeyR') { eat(); if (first) p.mend(); }
    else if (c === K.relais && p.war) { eat(); if (first) { const L = p.war.choices().slice(0, 4); if (L.length) p.hud.choose(L); else p.hud.say('Aucun autre navire à prendre', 0); } }
  }
  private foe(d: number) { const p = this.p, at = (s: PShip) => s.pos.distanceTo(p.p.pos), T = nextFoe(p.w.ships.filter(s => s.side > 0 && s.alive).sort((a, b) => at(a) - at(b)), p.lock?.alive ? p.lock : null, d); if (!T) return; p.pitch = 0.02; this.goal = () => Math.atan2(T.pos.x - p.p.pos.x, -(T.pos.z - p.p.pos.z)); p.hud.say(`${T.name}, ${Math.round(at(T))} m`, 0); }
  // ------- Image par image -------
  /** À appeler juste avant l'image du mode pirate. */
  frame(now: number) {
    const p = this.p, el = p.hud.el, dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now; const on = isDesk(); if (on !== this.on) { this.on = on; el.classList.toggle('pc', on); if (on) this.caps(); else { this.release(); for (const e of [this.ring, this.pips, this.banner, this.help, this.fleet, this.chart]) e.hidden = true; } }
    if (!on) { this.plain(); return; }
    if (p.sky.on) { /* vue du ciel : souris libre, rien de la barre à l'écran */ this.release(); this.goal = null; for (const e of [this.ring, this.banner, this.help, this.fleet, this.chart]) e.hidden = true; return; }
    el.style.setProperty('--z', clamp(Math.min(view.W / 1440, view.H / 820), 0.8, 2.4).toFixed(3)); const q = this.g.engine, S = this.g.profile.settings; p.lens.helm = damp(p.lens.helm, this.helm && !this.foot && !p.p.lost ? 1 : 0, 5, dt); p.lens.base = 55 + 11 * p.lens.helm; el.classList.toggle('pur', S.hud !== 'complet'); /* ombres des navires voisins, tant que la machine a de la marge */ p.lens.shadow = q.level === 0 && q.q.shadow >= 3072 ? 135 : 0;
    const pan = this.panel; if (pan !== this.open) { this.open = pan; if (pan) { this.release(); this.let(); this.fleet.hidden = this.help.hidden = this.chart.hidden = true; if (p.paused && !p.result) this.pauseTips(); if (!this.choice.hidden) this.numbers(); } else void this.grab(); } else if (pan && p.paused && !p.result && !this.pans.querySelector('.dedans') && !this.pans.classList.contains('bilan')) this.pauseTips(); /* le panneau vient d'être refait */
    const live = this.live; this.banner.hidden = !live || this.locked || this.free; this.ring.hidden = this.pips.hidden = !live || !!this.foot; if (!live) return; this.age += dt;
    if (!this.foot) {
      /* à la barre, le regard tourne avec le navire, sauf quand il suit une cible */ const H = p.p.heading; if (this.helm && !p.lock) p.yaw = (p.yaw + wrapPi(H - this.hdg) + TAU) % TAU; this.hdg = H;
      if (this.free && !this.locked && this.spin.over) { const w = edgeTurn(this.spin.x) * dt * (p.zoom ? 0.35 : 1), v = edgeTurn(this.spin.y) * dt * (p.zoom ? 0.2 : 0.5); if (w || v) this.goal = null; p.yaw = (p.yaw + w + TAU) % TAU; p.pitch = clamp(p.pitch - v, -0.42, 0.45); }
      if (this.goal) { const d = wrapPi(this.goal() - p.yaw); p.yaw = (p.yaw + d * (1 - Math.exp(-dt * 8)) + TAU) % TAU; if (Math.abs(d) < 0.02) this.goal = null; }
      if (this.firing && (this.fireT -= dt) <= 0) { this.fireT = 0.2; const B = p.battery(); if (B.bear > 0 ? B.ok > 0 : B.load > 0 && B.load === B.all) p.fire(); /* feu roulant : chaque pièce part dès qu'elle est prête */ }
    }
    if ((this.tick -= dt) > 0) return; this.tick = 0.1; if (this.age > 9 && this.age < 9.2) p.hud.say(`${keyName('KeyH')} : toutes les touches`, 0); const B = p.battery(); this.ring.style.setProperty('--k', String(B.all ? clamp(1 - B.cd, 0, 1) : 0)); this.guns(B.q); this.reveal(B.bear); this.ring.className = 'anneau' + (B.ok ? ' ok' : B.bear ? '' : ' hors'); if (!this.chart.hidden) this.draw(); if (!this.fleet.hidden) this.roll();
  }
  private guns(q: number) { const s = this.p.p, L = s.guns.filter(g => g.s === q || g.m).sort((a, b) => a.f - b.f || a.y - b.y), E = this.pips; while (E.childElementCount < L.length) E.append(h('i')); while (E.childElementCount > L.length) E.lastElementChild!.remove(); L.forEach((g, i) => { const e = E.children[q ? i : L.length - 1 - i] as HTMLElement, k = g.ok ? clamp(1 - g.cd / s.spec.reload, 0, 1) : 0; e.className = !g.ok ? 'hs' : k >= 1 ? 'ok' : ''; e.style.setProperty('--k', k.toFixed(2)); }); }
  /** Début de partie : appelé après la mise en place. */
  begin() { this.goal = null; this.age = 0; this.helm = false; this.seen.clear(); this.open = false; this.firing = false; this.land = null; this.plain(); this.help.hidden = this.fleet.hidden = this.chart.hidden = true; if (!isDesk()) return; this.hdg = this.p.p.heading; if (this.p.sky.on) return; this.p.onView = () => this.clear(); this.p.hud['hint'] = 0; txt(this.banner, 'Cliquez pour prendre la barre'); void this.grab(); }
  /** Retour au menu. */
  end() { this.release(); this.let(); this.plain(); }
  /** Réglages de caméra d'origine, ceux du téléphone. */
  private plain() { Object.assign(this.p.lens, { base: 55, fov: 20, far: 1, shadow: 0, helm: 0 }); this.p.onView = null; }
  /** Le capitaine, c'est vous : l'homme de barre et les marins trop près de l'œil ne sont pas dessinés. */
  private clear() { const p = this.p; if (p.lens.helm >= 0.5) p.view.models.get(p.p.id)?.part(p.p.local(this.g.engine.cam.position, V)); }
  // ------- Écran épuré : chaque élément n'apparaît que lorsqu'il sert -------
  private seen = new Map<string, { v: string; t: number }>();
  /** Vrai pendant `hold` secondes après un changement de `v`. */
  private fresh(k: string, v: string, hold: number) { const o = this.seen.get(k); if (!o) { this.seen.set(k, { v, t: this.age - 99 }); return false; } if (o.v !== v) { o.v = v; o.t = this.age; } return this.age - o.t < hold; }
  private reveal(bear: number) {
    const p = this.p, s = p.p, c = p.hud.el.classList, intro = this.age < 9, turn = this.fresh('barre', String(Math.round(s.helm)), 1.5) || s.helm !== 0;
    c.toggle('v-voiles', this.fresh('voiles', String(s.sail), 3) || turn || intro); c.toggle('v-arme', bear > 0 || p.zoom || this.fresh('boulet', p.ammo, 3) || this.fresh('pompe', String(s.repair), 3) || intro);
    c.toggle('v-moi', this.fresh('coups', `${s.holes.length}/${s.gunsOk}/${s.masts.filter(m => m.top >= m.h - 0.1).length}`, 7) || s.leaking > 0 || s.flood > 0.03 || s.repair); c.toggle('v-lui', !!p.aim.ship || (p.zoom && !!p.lock)); c.toggle('v-flotte', intro || !!p.war && this.fresh('ordre', p.war.order + p.war.left(0) + '/' + p.war.left(1), 5));
  }
  // ------- Affichage -------
  /** Rappel des touches sur les boutons. */
  private caps() { const el = this.p.hud.el, K = this.g.profile.settings.keys, set = (s: string, L: string[]) => el.querySelectorAll(s).forEach((b, i) => { if (L[i]) (b as HTMLElement).dataset.k = L[i]; }); set('.arme .am:first-child button', ['1', '2', '3']); set('.arme .am:nth-child(2) button', [keyName(K.viseur), 'R']); set('.voiles button', [keyName(K.plus), keyName(K.moins)]); set('.ord button', ['4', '5', '6', '7']); set('.haut button', ['P']); }
  private keys(): [string, string][] { const K = this.g.profile.settings.keys, k = (n: string) => keyName(K[n]), war = !!this.p.war; return this.foot ? this.foot.tips ?? [] : [['Souris', 'Regarder et viser'], ['Clic gauche', 'Feu, maintenir pour enchaîner'], ['Clic droit', 'Longue-vue'], ['Molette', 'Reculer, ou grossir en longue-vue'], [`${k('gauche')} ${k('droite')}`, 'Barre'], [`${k('plus')} ${k('moins')}`, 'Voiles'], [`${keyName('KeyQ')} ${keyName('KeyE')}`, 'Regarder à bâbord, à tribord'], [keyName('KeyC'), 'Vue à la barre ou de derrière'], [keyName('KeyT'), 'Ennemi suivant'], ['1 2 3', 'Projectiles'], ['R', 'Réparer'], [`${keyName('KeyG')} ${keyName('KeyX')}`, 'Harpons : accrocher, couper la corde'], ...(war ? [[keyName('KeyN'), 'Lancer un brûlot']] as [string, string][] : []), [keyName('KeyB'), 'Quitter la barre, se battre à pied'], ...(war ? [['4 5 6', 'Ordres à la flotte'], [k('relais'), 'Changer de navire']] as [string, string][] : [])]; }
  private tips(into: HTMLElement) { this.caps(); const all: [string, string][] = [...this.keys(), [keyName(mapKey()), 'Grande carte'], ['Tab', 'État des flottes'], [keyName('KeyO'), 'Vue du ciel'], [keyName('KeyF'), 'Plein écran'], [keyName('KeyP'), 'Pause'], [keyName('KeyH'), 'Cette aide']]; into.replaceChildren(...all.map(([a, b]) => h('div', {}, h('kbd', {}, a), h('span', {}, b)))); }
  private pauseTips() { const d = h('div.pcaide.dedans'); this.tips(d); this.pans.append(btn(document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran', () => void fullscreen()), d); }
  private numbers() { this.choice.querySelectorAll('button').forEach((b, i) => { b.dataset.k = String(i + 1); }); }
  private roll() {
    const w = this.p.w, W = this.p.war, col = (side: 0 | 1 | 2, t: string) => { const L = w.ships.filter(s => s.side === side && !s.fuse).sort((a, b) => Number(b.alive) - Number(a.alive) || b.guns.length - a.guns.length), many = L.length > 14; return h('section', {}, h('h3', {}, `${t} : ${L.filter(s => s.alive).length}`), h('div.l' + (many ? '.deux' : ''), {}, ...L.slice(0, 30).map(s => { const [n, c] = condition(s); return h('div' + (s === this.p.p ? '.vous' : s.alive ? '' : '.mort'), {}, h('b', {}, s.name), many ? null : h('span', {}, `${s.gunsOk}/${s.guns.length} canons`), h('span.' + c, {}, n)); }))); };
    this.fleet.replaceChildren(col(0, 'Pirates'), col(1, 'Marine du roi'), ...(this.p.c.hunt ? [col(2, 'Harponneurs')] : []));
  }
  /** Grande carte, nord en haut : côtes, navires, noms, échelle réglée pour tout montrer. */
  private draw() {
    /* aventure : la carte marine, la même qu'à la taverne */ if (this.p.c.chapter) { const S = Math.round(Math.min(view.W * 0.6, view.H * 0.8)), N = Math.round(S * Math.min(2, devicePixelRatio || 1)), c = this.paper; if (c.width !== N) { c.width = c.height = N; for (const k of ['width', 'height']) c.style.setProperty(k, S + 'px', 'important'); } this.p.hud.cap.draw(c); return; }
    const p = this.p, c = this.paper, S = Math.round(Math.min(view.W * 0.6, view.H * 0.78)), D = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(S * D)) { c.width = c.height = Math.round(S * D); for (const k of ['width', 'height']) c.style.setProperty(k, S + 'px', 'important'); } const x = c.getContext('2d')!, N = c.width, o = p.p.pos, z = S / 620;
    let far = 320; for (const s of p.w.ships) if (!s.lost) far = Math.max(far, Math.abs(s.pos.x - o.x) * 1.12, Math.abs(s.pos.z - o.z) * 1.12); const R = Math.min(1800, Math.ceil(far / 200) * 200), k = N / 2 / R, X = (v: number) => N / 2 + (v - o.x) * k, Y = (v: number) => N / 2 + (v - o.z) * k;
    x.fillStyle = '#17303a'; x.fillRect(0, 0, N, N); const T = p.w.land; if (!T.empty) { const M = 1800, G = 450; if (this.land?.key !== T) { const L = document.createElement('canvas'); L.width = L.height = G; const q = L.getContext('2d')!, I = q.createImageData(G, G); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const d = T.depth(((i + 0.5) / G - 0.5) * 2 * M, ((j + 0.5) / G - 0.5) * 2 * M), a = (j * G + i) * 4, C = d < 0 ? [190, 164, 110, 255] : d < 9 ? [58, 112, 118, 255] : [0, 0, 0, 0]; for (let b = 0; b < 4; b++) I.data[a + b] = C[b]; } q.putImageData(I, 0, 0); this.land = { c: L, R: M, key: T }; } x.drawImage(this.land.c, X(-M), Y(-M), 2 * M * k, 2 * M * k); }
    x.strokeStyle = 'rgba(240,196,105,.16)'; x.lineWidth = D; for (let r = 200; r < R * 1.4; r += 200) { x.beginPath(); x.arc(N / 2, N / 2, r * k, 0, 7); x.stroke(); }
    /* champ de vision */ const hf = Math.atan(Math.tan((this.g.engine.cam.fov * Math.PI) / 360) * this.g.engine.cam.aspect); x.fillStyle = 'rgba(255,255,255,.07)'; x.beginPath(); x.moveTo(N / 2, N / 2); x.arc(N / 2, N / 2, 330 * k, p.yaw - hf - Math.PI / 2, p.yaw + hf - Math.PI / 2); x.fill();
    const F = p.fort; if (F) { const a = X(F.x), b = Y(F.z), l = 9 * D * z; if (!F.fallen) { x.fillStyle = 'rgba(134,197,255,.13)'; x.beginPath(); x.arc(a, b, FORT.range * k, 0, 7); x.fill(); } x.fillStyle = F.fallen ? '#8d8a84' : NAME[F.side]; x.fillRect(a - l, b - l, l * 2, l * 2); x.strokeStyle = '#140d08'; x.lineWidth = 2 * D; x.strokeRect(a - l, b - l, l * 2, l * 2); }
    x.font = `600 ${Math.round(12.5 * z * D)}px ${getComputedStyle(app).fontFamily}`; x.textAlign = 'center'; const names: [number, number, number][] = []; const L = p.w.ships.filter(s => !s.lost).sort((a, b) => (b === p.p ? 1 : 0) - (a === p.p ? 1 : 0) || (b === p.lock ? 1 : 0) - (a === p.lock ? 1 : 0) || a.pos.distanceTo(o) - b.pos.distanceTo(o));
    for (const s of L) { const a = X(s.pos.x), b = Y(s.pos.z); x.save(); x.translate(a, b); x.rotate(s.heading); const l = (5 + s.spec.L * 0.13) * D * z; x.fillStyle = tone(s, p.p); x.beginPath(); x.moveTo(0, -l); x.lineTo(l * 0.45, l * 0.8); x.lineTo(-l * 0.45, l * 0.8); x.fill(); if (s === p.lock) { x.strokeStyle = '#fff'; x.lineWidth = 2 * D; x.stroke(); } x.restore(); const ty = b + l + 13 * D * z, w = x.measureText(s.name).width / 2; /* les noms qui se chevaucheraient sont omis, le plus proche garde le sien */ if (names.some(n => Math.abs(n[1] - ty) < 14 * D * z && Math.abs(n[0] - a) < n[2] + w + 6)) continue; names.push([a, ty, w]); x.fillStyle = 'rgba(0,0,0,.65)'; x.fillText(s.name, a + D, ty + D); x.fillStyle = s === p.p ? ME : NAME[s.side]; x.fillText(s.name, a, ty); }
  }
}

/** Bloc « Sur ordinateur » de l'écran de préparation ; rien sur téléphone. */
export function deskPanel(redraw: () => void, st: { fight: string; line?: number }): HTMLElement | null {
  if (!desk || !isDesk()) return null; const g = desk.g, S = g.profile.settings, k = (c: string) => keyName(c), pick = <T,>(L: [string, T][], cur: T, f: (v: T) => void) => h('div.chips', {}, ...L.map(([n, v]) => btn(n, () => { f(v); redraw(); }, { className: cur === v ? 'on' : '' })));
  return h('div', {}, st.fight === 'guerre' && h('div.fld', {}, h('span.lab', {}, 'Navires par camp'), pick([['16', 16], ['24', 24], ['32', LINE_PC], ['40', 40], ['48', 48]], st.line ?? LINE_PC, v => { st.line = v; })), h('div.fld', {}, h('span.lab', {}, 'Image'), pick([['Automatique', 'auto'], ['Moyenne', 'moyen'], ['Haute', 'haut'], ['Ultra', 'ultra']] as [string, typeof S.quality][], S.quality, v => { if (v === S.quality) return; S.quality = v; g.applySettings(true); }), h('div', { style: 'height:6px' }), pick([['Écran épuré', 'simple'], ['Tout afficher', 'complet']] as [string, typeof S.hud][], S.hud, v => { S.hud = v; g.applySettings(); }), h('div', { style: 'height:6px' }), h('div.chips', {}, btn(document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran', () => void fullscreen().then(() => redraw()))),
    h('p.dim', { style: 'margin:8px 0 0;line-height:1.5' }, `Sur ordinateur, la souris regarde et vise, le clic gauche tire, le clic droit ouvre la longue-vue. ${k('KeyH')} montre toutes les touches pendant la partie.`)));
}
