// Mode pirate sur PC : le joueur quitte la barre et incarne le chef (ou un autre pirate) à pied. Commandes, caméra, abordage, écran.
// Les règles des combats sont dans crew.ts, le dessin des hommes dans men.ts, les navires de commandement dans flag.ts.
import * as THREE from 'three';
import './foot.css';
import { h, txt } from '../ui/dom';
import { label } from './touches';
import { K } from '../render/fx';
import { Geo } from '../render/geo';
import { TAU, clamp, damp, wrapPi } from '../sim/core';
import { Crews, FOOT, type Man, between, floorY, landing, settle, wheelF } from './crew';
import { Descente, LAND } from './descente';
import { Flags } from './flag';
import type { Pirate } from './game';
import { Melee } from './melee';
import { MenView } from './men';
import { AI, type PShip } from './sim';
import { hullX, pdeck } from './specs';
import { W, woodMaterial } from './wood';
const rnd = Math.random, A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), M4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), Q4 = new THREE.Quaternion();
interface Act { label: string; run: () => void }
export class Foot {
  crews: Crews; men: MenView; flag: Flags; /** le joueur est à pied */ on = false; /** homme tenu par le joueur */ me: Man; chief: Man; act: Act | null = null; private keys = new Set<string>(); private pitch = -0.08; private hit = 0; private hitK = 1; private combo = 0; private comboT = 0; private round = false; /** coup demandé trop tôt, gardé un instant */ private want: 'coup' | 'pied' | '' = ''; private wantT = 0; /** fente vers la cible */ private lunge = { x: 0, f: 0, t: 0 }; /** arrêt sur image et ralenti, en secondes réelles, pour les hommes seulement */ private stop = 0; private slowT = 0; private flow = 1; /** coups portés sans être touché */ private chain = 0; private chainT = 0; private rest = 0; private wide = 0; private melee: Melee; private dash = new THREE.Vector2(); private head = 0; private out = 0; private tAct = 0; private ropes: THREE.InstancedMesh; private E: Record<string, HTMLElement> = {}; private el: HTMLElement; private told = false; /** à terre, dans le camp du trésor */ land: Descente | null = null; private veil = 0; private then: (() => void) | null = null; private dist = 3.2;
  constructor(public g: Pirate) {
    this.crews = new Crews(g.w, () => g.p); this.crews.diff = g.c.diff; /* aventure : une prise ne change de camp que si la sortie sait quoi en faire */ this.crews.alone = !!g.c.chapter && !(g.quest as { seize?: unknown } | null)?.seize; this.chief = this.me = this.crews.chief(g.p); this.crews.step(1e-3); this.men = new MenView(this.crews, g.view.v.root); this.flag = new Flags(g);
    const R = g.quest?.raid; if (R) { this.land = new Descente(this.crews, R, this.chief); this.crews.task = (m, dt) => this.land!.task(m, dt); this.crews.onFall = m => this.land!.fell(m); }
    const o = new Geo(); o.tube([0, 0, 0], [0, 0, -1], 0.035, 0.035, 5, W.rope); this.ropes = new THREE.InstancedMesh(o.all(), woodMaterial(undefined, true), 30); this.ropes.frustumCulled = false; this.ropes.count = 0; g.view.v.root.add(this.ropes);
    const E = this.E; this.el = h('div.pied', {}, (E.vie = h('div.vie', {}, (E.nom = h('b')), h('div.jauge', {}, (E.pv = h('i'))), h('div.jauge.souffle', {}, (E.eq = h('i'))), (E.pis = h('span')))), (E.bord = h('div.bord')), (E.act = h('div.act')), (E.noir = h('div.noir')), (E.mot = h('div.mot'))), g.hud.el.append((E.voile = h('div.noir.vite'))); g.hud.el.append(this.el); this.men.update(0, g.p.pos); this.melee = new Melee(this.crews, g.view.v.root, this.el);
  }
  get tips(): [string, string][] { return [[`${label('KeyW')} ${label('KeyA')} ${label('KeyS')} ${label('KeyD')}`, 'Marcher'], ['Maj', 'Courir'], ['Clic gauche', 'Coup de sabre, quatre d’affilée pour un tour complet'], ['Clic droit', 'Parer ; au dernier moment, l’ennemi est étourdi'], [label('Space'), 'Esquiver, seul remède aux coups rouges'], [label('KeyQ'), 'Coup de pied : ouvre une garde, jette par-dessus bord'], [`${label('KeyC')}, clic molette`, 'Pistolet'], [label('KeyE'), 'Action affichée : grappin, abordage, barre'], [`${label('KeyG')} ${label('KeyX')}`, 'Lancer les harpons, couper les cordes'], [label('KeyV'), 'Avec moi ! Les hommes vous rejoignent'], [label('KeyR'), 'Incarner un matelot, puis redevenir le chef'], [label('KeyB'), 'Quitter ou reprendre la barre'], ['4 à 6', 'Ordres à la flotte, depuis le navire du chef']]; }
  // ------- Barre et pont -------
  leave() {
    const g = this.g; if (this.on || !g.p.alive) return; /* jamais de refus muet : un chef à terre dit quand il se relève */ if (this.chief.down) { g.hud.say(`Le chef est à terre, debout dans ${Math.max(1, Math.ceil(this.out))} s`, 0); return; } this.out = 0;
    this.on = true; g.zoom = false; this.me = this.chief; this.crews.seat(this.chief, g.p); this.chief.hp = Math.max(this.chief.hp, 4); this.chief.me = true; this.chief.f -= 0.3; g.p.ai = new AI(1.7, g.w.rng); g.p.helm = 0; this.head = g.p.heading; this.pitch = -0.16; g.helm.keyL = g.helm.keyR = false; g.hud.el.classList.add('apied'); if (!this.told) { this.told = true; g.hud.say(`Votre second tient la barre. ${label('KeyB')} pour la reprendre.`, 0); }
  }
  /** À terre en ce moment. */ get ashore() { return this.on && this.me.ship === this.land?.shore; }
  /** Le temps d'un fondu, puis `f`. */
  private fade(f: () => void) { if (this.then) return; this.then = f; this.veil = 0.45; }
  /** Met les chaloupes à l'eau : le chef mène ses hommes dans le camp. */
  disembark() { const g = this.g, L = this.land; if (!L || this.on || this.then || this.chief.down || L.raid.bar(g.p)) return; this.fade(() => { if (!g.p.alive || L.raid.bar(g.p)) return; this.leave(); if (!this.on) return; if (!L.land(g.p)) { this.helm(); return; } this.men.update(0, g.p.pos); g.yaw = 0; this.head = 0; this.pitch = -0.1; g.hud.say('À terre ! Prenez les coffres et ramenez-les à la chaloupe', 1); }); }
  /** Retour à bord avec ce qui est dans la chaloupe. */
  private embark() { this.act = null; this.fade(() => { this.land!.end(); if (this.on) this.helm(); this.g.yaw = this.g.p.heading + 0.5; }); }
  /** Reprend la barre du navire du joueur. */
  helm() { const g = this.g; this.on = false; this.keys.clear(); for (const m of this.crews.men) m.me = false; this.me = this.chief; if (!this.chief.down) { const hp = this.chief.hp; this.crews.seat(this.chief, g.p); this.chief.hp = hp; } this.chief.me = true; if (g.p.ai) { g.p.ai = null; g.p.repair = false; } g.hud.el.classList.remove('apied'); this.act = null; }
  /** Le joueur vient de prendre un autre navire. */
  moved() { this.out = 0; this.crews.chief(this.g.p); this.helm(); }
  /** Des nôtres encore debout sur le même pont que `m`. */
  private mates(m: Man) { return this.crews.men.some(o => o !== m && o.side === m.side && o.ship === m.ship && !o.down && !o.yield && !o.leap); }
  /** Le joueur se bat chez l'ennemi : ni la perte de son navire ni le choix d'un autre ne doivent l'interrompre. */
  get busy() { const m = this.me, s = m.leap?.to ?? m.ship; return this.on && s !== this.land?.shore /* à terre, sans navire on n'emporte rien : le débarquement finit */ && !this.g.result && (this.g.p.alive || (!!this.g.war && !this.g.c.chapter)) /* en aventure on n'a que son bateau */ && s !== this.g.p && !s.lost && !s.broken && (!m.down || this.mates(m)); }
  /** Pose un homme sur le pont de notre navire, sans prendre la main au joueur. */
  private home(m: Man, why: string) { const g = this.g; this.crews.seat(m, g.p); m.f -= 0.3; m.safe = 1.5; if (m === this.me) { this.head = g.p.heading; g.yaw = g.p.heading; this.act = null; this.tAct = 1; g.hud.say(why, 2); } }
  /** Vu du ciel, le joueur a changé de navire : le chef l'y attend, prêt à être repris. */
  shift() { this.out = 0; this.crews.chief(this.g.p).me = true; this.me = this.chief; }
  private calm() { const m = this.me; return !this.crews.men.some(o => o.side !== m.side && o.ship === m.ship && !o.down && !o.yield && Math.hypot(o.x - m.x, o.f - m.f) < 7); }
  // ------- Commandes -------
  /** Lâche toutes les touches tenues. */ drop() { this.keys.clear(); }
  /** Rend vrai si la touche a servi. */
  key(c: string, down: boolean, again = false): boolean {
    if (c === 'KeyB' && this.ashore) { if (down) this.g.hud.say('La chaloupe vous attend au bout du ponton', 0); return true; }
    if (c === 'KeyB') { if (down && !again) { if (!this.on) this.leave(); else if (this.me.down || this.me.leap) return true; else if (this.chief.ship !== this.g.p && this.me.ship !== this.g.p) this.retreat(); else if (this.me === this.chief && !this.calm()) this.g.hud.say('Pas maintenant, on se bat sur le pont !', 0); else { if (this.me.ship !== this.g.p) this.g.hud.say(`Vous redevenez le chef, à la barre de ${this.g.p.name}`, 0); this.helm(); } } return true; }
    if (!this.on) return false; if (/^Digit[4-6]$|^Key[GX]$/.test(c)) return false; if (!down) { this.keys.delete(c); return true; } if (again || !c) return true; this.keys.add(c);
    if (c === 'KeyE') this.act?.run(); else if (c === 'Space') this.evade(); else if (c === 'KeyQ') this.ask('pied'); else if (c === 'KeyC') this.shoot(); else if (c === 'KeyV') { const n = this.ashore ? this.land!.call() : this.crews.rally(this.me); this.g.hud.say(n ? `Avec moi ! ${n} homme${n > 1 ? 's' : ''} en route` : 'Personne ne peut vous rejoindre', n ? 1 : 0); } else if (c === 'KeyR') this.swap(); return true;
  }
  /** Touche B loin de chez soi : on rentre d'un saut, ou en chaloupe si les navires se sont écartés. */
  private retreat() {
    const g = this.g, m = this.me, c = this.crews; if (!g.p.alive) { g.hud.say(`${g.p.name} est perdu : prenez ce navire !`, 2); return; } if (!this.calm()) { g.hud.say('Pas maintenant, on se bat sur le pont !', 0); return; }
    if (m !== this.chief) { g.hud.say(`Le chef est à bord de ${this.chief.ship.name} : ${label('KeyR')} pour le reprendre`, 0); return; } if (c.reachable(m).some(q => q.s === g.p)) { c.leap(m, g.p); g.hud.say(`Vous revenez sur ${g.p.name}`, 0); } else this.home(m, `Une chaloupe vous ramène sur ${g.p.name}`);
  }
  look(dx: number, dy: number, k: number, inv: boolean) { const g = this.g; g.yaw = (g.yaw + dx * k + TAU) % TAU; this.pitch = clamp(this.pitch - dy * k * (inv ? -1 : 1), -0.95, 0.75); }
  private get ready() { return this.on && !this.me.down && !this.me.leap && !this.g.paused; }
  /** Coup de sabre. Le quatrième d'une série est un tour complet, qui touche tout autour. */
  strike() { const m = this.me; if (this.ready && m.box !== undefined) this.land!.drop(m); this.ask('coup'); }
  /** Clic droit : lève ou baisse la garde. */
  parry(b: boolean) { if (b) { this.keys.add('garde'); this.want = ''; } else this.keys.delete('garde'); }
  private ask(w: 'coup' | 'pied') { if (this.ready) { this.want = w; this.wantT = 0.32; } }
  /** Lance le coup demandé dès que le précédent le permet. */
  private act1(dt: number) {
    const m = this.me; if ((this.wantT -= dt) <= 0) this.want = ''; if (!this.want || m.cd > 0 || m.dizzy > 0 || m.dodge > 0.12 || this.hit > 0) return; const kick = this.want === 'pied'; this.want = ''; m.guard = false;
    const d = this.face(kick ? 2.6 : 4.4), go = Math.max(0, d - (kick ? 1.2 : 1.4)); this.hit = (kick ? 0.13 : 0.1) + go * 0.03; this.lunge = { x: (Math.sin(m.h) * go) / this.hit, f: (Math.cos(m.h) * go) / this.hit, t: this.hit };
    if (kick) { this.hitK = 0; m.cd = 0.55; this.comboT = 0; return; } this.combo = this.comboT > 0 ? (this.combo + 1) % 4 : 0; this.round = this.combo === 3; this.hitK = [1, 1, 1.25, 1.7][this.combo]; m.cd = this.round ? 0.62 : 0.3 + go * 0.02; this.comboT = m.cd + 0.55; m.wind = 0; m.tell = this.hit;
  }
  /** Se tourne vers l'adversaire voulu : du côté où l'on marche, sinon là où l'on regarde. Rend sa distance, 0 s'il n'y a personne. */
  private face(max: number) { const m = this.me, v = this.wish(), a = v.lengthSq() > 0.1 ? Math.atan2(v.x, v.y) : wrapPi(this.g.yaw - m.ship.heading); let b: Man | null = null, bs = 1e9, bd = 0; for (const o of this.crews.men) { if (o.ship !== m.ship || o.side === m.side || o.down || o.yield || o.leap) continue; const d = Math.hypot(o.x - m.x, o.f - m.f), t = Math.abs(wrapPi(Math.atan2(o.x - m.x, o.f - m.f) - a)), q = d + t * 2 - (o.dizzy > 0 ? 0.8 : 0); if (d < max && t < 1.25 && q < bs) { bs = q; bd = d; b = o; } } m.h = b ? Math.atan2(b.x - m.x, b.f - m.f) : a; return bd; }
  /** Coup de pistolet, là où pointe la croix. */
  shoot() { const m = this.me, g = this.g; if (!this.ready) return; if (m.load > 0) { g.g.audio.ui('non'); return; } m.load = FOOT.reload; m.guard = false; this.want = ''; m.h = wrapPi(g.yaw - m.ship.heading); const cam = g.g.engine.cam; cam.getWorldDirection(D); this.crews.shoot(m, A.copy(cam.position).addScaledVector(D, this.dist * 0.9), D.clone()); g.g.view.fx.shake = Math.min(1, g.g.view.fx.shake + 0.35); }
  private evade() { const m = this.me; if (!this.ready || m.dodge > 0 || this.rest > 0 || m.dizzy > 0) return; this.rest = 0.55; this.hit = 0; this.want = ''; this.lunge.t = 0; m.cd = 0.12; const v = this.wish(); if (v.lengthSq() < 0.1) v.set(-Math.sin(m.h), -Math.cos(m.h)); this.dash.copy(v.normalize()); m.dodge = 0.34; m.wind = 0; }
  /** Direction demandée, dans le repère du navire (x tribord, y avant). */
  private wish() { const on = (...k: string[]) => k.some(c => this.keys.has(c)), f = +on('KeyW', 'ArrowUp') - +on('KeyS', 'ArrowDown'), r = +on('KeyD', 'ArrowRight') - +on('KeyA', 'ArrowLeft'), a = this.g.yaw - this.me.ship.heading, v = new THREE.Vector2(Math.sin(a) * f + Math.cos(a) * r, Math.cos(a) * f - Math.sin(a) * r); return v.lengthSq() > 1 ? v.normalize() : v; }
  /** Change de pirate : du chef à un matelot du bord, et d'un matelot toujours droit au chef. Il ne se perd donc jamais dans l'équipage. */
  private swap() {
    const g = this.g, m = this.me, c = this.chief; if (m !== c) { if (c.down) g.hud.say(`Le chef est à terre, debout dans ${Math.max(1, Math.ceil(this.out))} s`, 0); else if (!c.leap) { this.take(c); g.hud.say(`Vous êtes le chef, à bord de ${c.ship.name}`, 0); } return; }
    if (m.down || m.leap) return; const L = this.crews.men.filter(o => o !== c && o.side === m.side && !o.down && !o.leap && !o.yield && (o.ship === m.ship || this.crews.linked(o.ship, m.ship))).sort((a, b) => +(b.ship === m.ship) - +(a.ship === m.ship) || a.id - b.id), n = L.find(o => o.id > this.last && o.ship === m.ship) ?? L[0];
    if (!n) { g.hud.say('Aucun matelot à incarner ici', 0); return; } this.last = n.id; this.take(n); g.hud.say(`Vous êtes un matelot, à bord de ${n.ship.name}. ${label('KeyR')} : redevenir le chef`, 0);
  }
  private last = -1;
  private take(n: Man) { this.me.me = false; this.me.guard = false; this.me = n; n.me = true; n.foe = null; n.wind = 0; n.follow = false; this.g.yaw = (n.ship.heading + n.h + TAU) % TAU; this.head = n.ship.heading; }
  // ------- Boucle -------
  /** Avant la simulation des navires : le second garde le cap de la bataille, sauf bord à bord. */
  before() { const p = this.g.p; if (p.ai) { const o = p.ai.order; o.follow = null; /* à l'ancre pendant que le chef est à terre : les canons, eux, continuent */ if (this.ashore) { o.to = { x: p.pos.x + p.fx * 50, z: p.pos.z + p.fz * 50 }; o.pace = 0; } else if (o.to && !this.g.sky.on) o.to = null; } }
  step(dt: number) {
    const g = this.g, c = this.crews; this.crews.afoot = this.on; if (dt > 0) { this.flag.step(dt); for (const s of g.w.ships) if (c.moored(s)) { s.helm = 0; } /* le choc fige les hommes un instant, la mer et les navires continuent */ const k = (this.flow = this.stop > 0 ? 0.03 : this.slowT > 0 ? 0.35 : 1); this.stop -= dt; this.slowT -= dt; this.control(dt * k); c.step(dt * k); this.land?.step(dt); this.links(); } this.events(); this.hud(dt);
    this.wrecks(); g.w.held = this.on && !this.me.down && this.me.ship.side !== 0 && this.me.ship.alive ? this.me.ship : null;
    if (this.on && (!g.p.alive || g.result) && !this.busy) this.helm();
    if (!this.on && !this.chief.down) { this.chief.v = 0; if (dt) this.chief.hp = Math.min(this.chief.max, this.chief.hp + dt * 0.35); }
  }
  /** Navire perdu sous les pieds du joueur, ou le sien perdu pendant qu'il est à l'abordage. */
  private wrecks() {
    const g = this.g, p = g.p, m = this.me, on = (q: Man) => q.leap?.to ?? q.ship; if (g.result) return;
    for (const q of new Set([m, this.chief])) {
      const s = on(q); if (s === p || !p.alive || !(s.lost || s.broken)) continue; const why = `${s.name} ${s.broken ? 'a explosé' : 'coule'} ! Vous regagnez ${p.name}`; if (q.down) continue; /* fallen et revive s'en chargent */
      if (q === m && !s.broken && !q.leap && this.crews.reachable(q, 16).some(r => r.s === p)) { this.crews.leap(q, p); g.hud.say(why, 2); } else this.home(q, why);
    }
    if (p.alive) { this.orphan = false; return; } if (!this.busy) return; const s = on(m);
    if (!this.orphan) { this.orphan = true; g.hud.say(`${p.name} ${p.lost ? 'est perdu' : 's’est rendu'} ! ${s.side ? `Prenez ${s.name}, il deviendra le vôtre` : `Vous passez sur ${s.name}`}`, 2); }
    if (s.side === 0 && s.alive && !m.leap && !m.down && g.war) { this.orphan = false; g.war.take(s); }
  }
  private orphan = false;
  /** Une corde de harpon tendue entre deux navires assez proches suffit pour les tenir bord à bord. */
  private links() { const p = this.g.p; for (const s of this.g.w.linked(p)) if (s.side !== p.side && s.alive && !this.crews.linked(p, s) && p.pos.distanceTo(s.pos) < (s.spec.L + p.spec.L) * 0.5 + FOOT.leap && between(p, s).gap < FOOT.leap + 3) this.crews.moor(p, s); }
  /** Cordes tranchées (touche X) : on largue aussi les amarres, sauf si des hommes sont encore chez l'autre. */
  loose() { const p = this.g.p, n = this.crews.loose(p); if (n) this.g.hud.say('Des hommes sont encore à bord de l’autre navire', 0); }
  private control(dt: number) {
    const m = this.me, g = this.g; this.comboT = Math.max(0, this.comboT - dt); const s = m.leap ? m.leap.to : m.ship; if (this.on) { const d = wrapPi(s.heading - this.head); if (Math.abs(d) < 0.3) g.yaw = (g.yaw + d + TAU) % TAU; } this.head = s.heading;
    if (m.down) { this.fallen(dt); return; } if (this.chief.down && m !== this.chief) this.revive(dt); if (!this.on) return; if (m.leap) return;
    this.rest -= dt; if ((this.chainT -= dt) <= 0) this.chain = 0; if (this.hit > 0 && (this.hit -= dt) <= 0) { if (this.hitK) this.crews.slash(m, this.hitK, this.round); else this.crews.kick(m); } if (this.lunge.t > 0) { const k = Math.min(dt, this.lunge.t); this.lunge.t -= dt; m.x += this.lunge.x * k; m.f += this.lunge.f * k; settle(m, m.ship.spec); } this.act1(dt); m.guard = this.keys.has('garde') && this.hit <= 0 && /* parer coupe court à la fin d'un coup */ !m.dizzy && m.dodge <= 0; if (this.calm()) m.hp = Math.min(m.max, m.hp + dt * 0.25);
    const v = this.wish(), run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); let sp = v.length() * (m.box !== undefined ? LAND.carry : 1) * (m.guard ? 1.6 : m.dizzy > 0 ? 0.8 : m.swing > 0.3 ? 1.8 : run ? FOOT.run : FOOT.walk); if (m.dodge > 0) { v.copy(this.dash); sp = 9.5; } const x0 = m.x, f0 = m.f; if (sp > 0.05) { v.normalize(); m.x += v.x * sp * dt; m.f += v.y * sp * dt; settle(m, s.spec); } const real = Math.hypot(m.x - x0, m.f - f0) / dt; m.v = damp(m.v, Math.min(real, 6), 12, dt); m.walk += m.v * dt * 2.1;
    const want = this.calm() && sp > 0.05 && m.swing <= 0 && m.kick <= 0 ? Math.atan2(v.x, v.y) : m.swing > 0 ? m.h : wrapPi(g.yaw - s.heading); if (sp > 0.05 || !this.calm() || m.kick > 0) m.h += wrapPi(want - m.h) * Math.min(1, dt * 12);
    if ((this.tAct -= dt) < 0) { this.tAct = 0.12; this.act = this.offer(); }
  }
  /** Le pirate du joueur est à terre. */
  private fallen(dt: number) {
    const g = this.g, m = this.me; if (m !== this.chief) {
      if (m.down < 1.3) return; const up = (o: Man) => o.side === 0 && !o.down && !o.leap && !o.yield, L = this.crews.men, n = L.find(o => o !== this.chief && o.ship === m.ship && up(o)) ?? (this.chief.down ? L.find(up) : null) ?? this.chief;
      this.take(n); n.safe = 1.5; g.hud.say(`Votre matelot est tombé (${m.by ?? 'un coup'}). Vous êtes ${n === this.chief ? 'le chef' : 'un autre matelot'}, à bord de ${n.ship.name}`, 1); return;
    }
    if (this.out <= 0) { this.out = 3.4; this.flag.beaten(0); g.p.kill(g.p.spec.crew * 0.06, g.w, true); } this.revive(dt);
  }
  /** Tombé loin de son navire, le chef est relevé sur place tant qu'un des siens tient ce pont ; sinon on le ramène à la barre. */
  private stays(c: Man) { return c.ship !== this.g.p && c.ship !== this.land?.shore /* un chef tombé à terre finit le débarquement */ && !c.ship.lost && !c.ship.broken && this.mates(c); }
  private revive(dt: number) {
    if (this.out <= 0) { this.out = 9; this.flag.beaten(0); } if ((this.out -= dt) > 0) return; this.out = 0; const g = this.g, c = this.chief, why = c.by ?? 'un coup';
    if (this.on && this.stays(c)) { this.crews.raise(c, c.max * 0.6); if (this.me === c) g.hud.say(`Vos hommes vous relèvent sur ${c.ship.name}, continuez !`, 1); return; }
    if (!g.p.alive) { this.out = 0.5; return; } const away = c.ship !== g.p; this.crews.seat(c, g.p); c.hp = c.max * 0.7; c.hurt = 0;
    if (this.me === c || !this.on) { c.me = true; if (this.on) { this.helm(); g.yaw = g.p.heading; } g.hud.say(away ? `Tombé à l’abordage (${why}), sans personne avec vous : vous revoilà à la barre` : `Tombé sur le pont (${why}) : vos hommes vous ont ramené à la barre`, 2); } else c.me = false;
  }
  /** Action proposée : regarder un navire proche pour l'aborder, ou la roue pour prendre la barre. */
  private offer(): Act | null {
    if (this.ashore) return this.ground(this.land!);
    const g = this.g, m = this.me, s = m.ship, c = this.crews, p = c.at(m, A).clone(), face = (q: THREE.Vector3) => Math.abs(wrapPi(Math.atan2(q.x - p.x, -(q.z - p.z)) - g.yaw)); const near = (o: PShip) => { const q = landing(o, p); return face(o.world(q.x, 0, q.f, B)); }, wheel = Math.hypot(m.x, m.f - wheelF(s.spec)) < 1.9, calm = this.calm();
    const L = c.reachable(m).map(o => ({ ...o, a: near(o.s) })).filter(o => o.a < (o.s === g.p ? (calm ? 0.9 : 0.45) : wheel ? 0.8 : 1.5)) /* rentrer se demande : regarder son navire, et bien en face en plein combat */.sort((a, b) => a.a - b.a)[0]; if (L) { const o = L.s, foe = o.side !== m.side && !o.struck; return { label: o === g.p ? `Revenir sur ${o.name}` : foe ? `À l’abordage : ${o.name}` : `Sauter sur ${o.name}`, run: () => { this.act = null; if (o.lost || c.reachable(m).every(q => q.s !== o)) return; c.leap(m, o); this.tAct = 1.2; if (o === g.p) g.hud.say(`Vous revenez sur ${o.name}`, 0); if (foe) { const n = c.rally({ ...m, ship: o }); g.hud.say(n ? `À l’abordage ! ${n} hommes vous suivent` : 'À l’abordage !', 1); } } }; }
    if (s === g.p) { let b: PShip | null = null, bd = 9; for (const o of g.w.ships) { if (o.side === m.side || !o.alive || c.linked(s, o) || o.pos.distanceTo(p) > FOOT.grapple + o.spec.L) continue; const a = near(o), d = landing(o, p).d; if (d < FOOT.grapple && a < (wheel ? 0.8 : 1.1) && a < bd) { bd = a; b = o; } } if (b) { const o = b; return { label: `Lancer les grappins : ${o.name}`, run: () => { this.act = null; if (o.alive) c.moor(s, o); } }; } }
    if (wheel && s === g.p && m === this.chief) return { label: 'Reprendre la barre', run: () => this.helm() }; if (wheel && s !== g.p && s.side === 0 && s.alive && g.war && !g.c.chapter && m === this.chief) return { label: `Prendre le commandement : ${s.name}`, run: () => g.war!.take(s) }; return null;
  }
  /** À terre : la chaloupe, un coffre à prendre ou à poser. */
  private ground(L: Descente): Act | null {
    const m = this.me, n = L.raid.count('canot'), s = n > 1 ? 's' : '', left = L.raid.count('île') + L.raid.count('porté'); if (m.box !== undefined) return { label: L.byBoat(m) ? 'Charger le coffre' : 'Poser le coffre', run: () => { this.act = null; L.drop(m); } };
    if (L.byBoat(m)) return { label: !n ? 'Rembarquer sans rien' : `Rembarquer avec ${n} coffre${s}${left && L.room > 0 ? `, il en reste ${left}` : ''}`, run: () => this.embark() }; const i = L.near(m); return i < 0 ? null : { label: 'Porter le coffre', run: () => { this.act = null; if (L.raid.chests[i].at === 'île') L.lift(m, i); } };
  }
  // ------- Image et sons -------
  private events() {
    const g = this.g, fx = g.g.view.fx, P = fx.parts, au = g.g.audio; for (const e of this.crews.events) switch (e.t) {
      case 'lame': au.blade(e.p, 0); if (this.on) this.melee.arc(e.m, e.k ?? 1, e.m.spin > 0); break;
      case 'annonce': P.add({ x: e.p.x, y: e.p.y, z: e.p.z, s0: 0.1, s1: 0.45, life: 0.16, kind: K.Glow, c: e.k === 2 ? [22, 3, 1] : [16, 12, 5], a: 1, wind: 0 }); if (e.k === 2) au.blade(e.p, 2); break;
      case 'juste': au.blade(e.p, 2); au.wood(e.p, 0.5); fx.flash(e.p, 200, 0xffe0a0); for (let i = 0; i < 22; i++) P.add({ x: e.p.x, y: e.p.y, z: e.p.z, vx: (rnd() - 0.5) * 11, vy: rnd() * 6, vz: (rnd() - 0.5) * 11, s0: 0.045, s1: 0.01, life: 0.45, kind: K.Spark, a: 1, g: 9, drag: 1, wind: 0 }); this.stop = 0.09; this.slowT = 0.55; this.chainT = 3; this.melee.say('Parade juste !'); break;
      case 'esquive': if (this.slowT <= 0) { this.slowT = 0.5; this.chainT = 3; this.melee.say('Esquive juste !'); } break;
      case 'botte': au.wood(e.p, 0.8); if (e.by?.me) { this.stop = 0.07; this.jolt(0.25); } break;
      case 'cogne': au.wood(e.p, 0.6); break;
      case 'brise': if (e.m.me) this.melee.say('Garde brisée !', 'mal'); break;
      case 'bord': g.g.audio.cry(e.p); if (e.m.me) this.melee.say('À la mer !', 'mal'); else if (e.m.side !== this.me.side && e.m.ship === this.me.ship && this.on) this.melee.say('Par-dessus bord !'); break;
      case 'plouf': fx.splash(e.p.x, e.p.z, 40); break;
      case 'parade': au.blade(e.p, 2); for (let i = 0; i < 7; i++) P.add({ x: e.p.x, y: e.p.y, z: e.p.z, vx: (rnd() - 0.5) * 6, vy: rnd() * 4, vz: (rnd() - 0.5) * 6, s0: 0.035, s1: 0.01, life: 0.3, kind: K.Spark, a: 1, g: 9, drag: 1, wind: 0 }); break;
      case 'touche': au.blade(e.p, 1); for (let i = 0; i < 4; i++) P.add({ x: e.p.x, y: e.p.y, z: e.p.z, vx: (rnd() - 0.5) * 2.5, vy: rnd() * 1.6, vz: (rnd() - 0.5) * 2.5, s0: 0.12, s1: 0.5, life: 0.4, kind: K.Smoke, c: [0.75, 0.68, 0.54], a: 0.5, drag: 3, wind: 0.2 }); if (e.m.me && this.on) { g.g.engine.post.hit = Math.min(0.45, g.g.engine.post.hit + 0.22); this.chain = 0; this.jolt(0.35); }
        else if (e.by?.me && this.on) { /* le poids du coup : tout s'arrête un instant, plus longtemps s'il est décisif */ const k = e.k ?? 1; this.chain++; this.chainT = 3.5; this.stop = Math.max(this.stop, [0, 0.045, 0.08, 0.11][k]); this.jolt(0.08 + k * 0.09); au.wood(e.p, 0.25 + k * 0.2); e.by.load = Math.max(0, e.by.load - 0.45); if (k === 3) { e.by.hp = Math.min(e.by.max, e.by.hp + 0.5); g.g.audio.cry(e.p); } } break;
      case 'tombe': au.wood(e.p, 0.4); for (let i = 0; i < 5; i++) P.add({ x: e.p.x, y: e.p.y + 0.3, z: e.p.z, vx: (rnd() - 0.5) * 2, vy: 0.6, vz: (rnd() - 0.5) * 2, s0: 0.25, s1: 1, life: 0.7, kind: K.Smoke, c: [0.6, 0.52, 0.4], a: 0.4, drag: 2, wind: 0.3 }); if (e.m.role === 'officier' && e.m.side === 1) { if (e.m.home === this.land?.shore) { if (this.ashore) g.hud.say('Leur officier est à terre !', 1); } else if (e.m.home === this.flag.ship[1]) this.flag.beaten(1); else if (e.m.ship === this.me.ship) g.hud.say('Leur capitaine est à terre !', 1); } break;
      case 'pose': au.wood(e.p, 0.2); break;
      case 'pistolet': { const d = D.copy(e.to).sub(e.p).normalize(), p = A.copy(e.p).addScaledVector(d, 0.75); au.cannon(p, 0); fx.flash(p, 260, 0xffb060); P.add({ x: p.x, y: p.y, z: p.z, s0: 0.3, s1: 0.7, life: 0.07, kind: K.Glow, c: [30, 16, 5], a: 1, wind: 0 }); for (let i = 0; i < 6; i++) P.add({ x: p.x, y: p.y, z: p.z, vx: d.x * (2 + i) + (rnd() - 0.5), vy: rnd() * 0.7, vz: d.z * (2 + i) + (rnd() - 0.5), s0: 0.12, s1: 0.9 + rnd() * 0.6, life: 1 + rnd(), kind: K.Smoke, c: [0.62, 0.6, 0.56], a: 0.5, drag: 2.6, wind: 0.6 }); const l = e.p.distanceTo(e.to); fx.tr.list.push({ x: p.x, y: p.y, z: p.z, vx: d.x * 160, vy: d.y * 160, vz: d.z * 160, t: Math.max(0.02, l / 160), w: 0.03, c: [1, 0.85, 0.55] }); break; }
      case 'grappin': if (e.a === g.p || e.b === g.p) { const o = e.a === g.p ? e.b : e.a; if (o.side) g.hud.say(`Grappins lancés sur ${o.name}`, 1); au.wood(o.pos, 0.8); } break;
      case 'aborde': g.hud.say(this.on ? `${e.from.name} nous aborde !` : `${e.from.name} nous aborde ! ${label('KeyB')} pour défendre le pont`, 2); break;
      case 'vide': if (g.c.chapter && g.quest && 'found' in g.quest) { (g.quest as { found: number }).found += e.ship.gold; e.ship.gold = 0; } /* comme une prise au harpon, comptée une seule fois */ break;
      case 'pris': { const s = e.ship; g.hud.say(this.crews.alone ? `${s.name} est vidé ! ${s === this.me.ship ? `${label('KeyB')} : regagner votre bord` : 'Bien joué'}` : `${s.name} est à nous !`, 1); this.chief.hp = Math.min(this.chief.max, this.chief.hp + 4); g.p.crew = Math.min(g.p.spec.crew, g.p.crew + Math.round(g.p.spec.crew * 0.1)); if (!this.crews.alone) g.view.turned(s); if (g.c.chapter) (g.quest as { seize?(s: PShip): void } | null)?.seize?.(s); break; }
    } this.crews.events.length = 0;
  }
  private jolt(k: number) { const f = this.g.g.view.fx; f.shake = Math.min(1, f.shake + k); }
  draw(dt: number) {
    this.melee.update(dt, this.flow, this.me, this.on, this.chain, this.g.g.engine.cam);
    const g = this.g, c = this.crews; if (dt || !this.men.count) this.men.update(g.w.time, g.g.engine.cam.position, this.on || g.lens.helm > 0.5, !this.on && g.lens.helm > 0.5 ? this.chief : null); for (const m of g.view.models.values()) m.crewed = c.manned(m.s); this.flag.draw();
    let n = 0; for (const m of c.moors) for (const k of [-0.25, 0, 0.25]) { if (n >= 30) break; const { a, b } = m; if (g.w.linked(a).includes(b)) continue; const side = a.local(b.pos, A).x > 0 ? 1 : -1, f = k * a.spec.L, p = a.world(side * hullX(a.spec, f, pdeck(a.spec, f)), pdeck(a.spec, f) + 0.9, f, A), q = landing(b, p), e = b.world(q.x + Math.sign(q.x) * 0.5, floorY(b.spec, q.x, q.f) + 0.9, q.f, B), l = p.distanceTo(e); if (l > 40) continue; M4.lookAt(p, e, UP); Q4.setFromRotationMatrix(M4); this.ropes.setMatrixAt(n++, M4.compose(p, Q4, D.set(1, 1, l * clamp(m.t / 0.5, 0.01, 1)))); } this.ropes.count = n; this.ropes.visible = n > 0; this.ropes.instanceMatrix.needsUpdate = true;
  }
  /** Caméra derrière l'épaule du pirate. Rend faux quand le joueur tient la barre. */
  camera(dt: number): boolean {
    if (!this.on) return false; const g = this.g, m = this.me, s = m.ship, e = g.g.engine, cam = e.cam, p = m.leap ? this.crews.flight(m, A) : m.over ? A.copy(m.over.p) : this.crews.at(m, A); /* en combat, la caméra recule et se recentre pour montrer tout le monde */ const near = this.crews.men.filter(o => o.ship === s && o.side !== m.side && !o.down && !o.yield && Math.hypot(o.x - m.x, o.f - m.f) < 9).length; this.wide = damp(this.wide, near ? Math.min(1, 0.6 + near * 0.1) : 0, 2.5, dt || 0.016); const far = 3.3 + this.wide * 1.7; D.set(Math.sin(g.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(g.yaw) * Math.cos(this.pitch)); const rx = Math.cos(g.yaw), rz = Math.sin(g.yaw), side = 0.62 - this.wide * 0.2, P = B.set(p.x + rx * side, p.y + 1.92 + this.wide * 0.28, p.z + rz * side); let d = far; if (!m.leap && s.spec.sol) { for (let t = 0.6; t < far + 0.1; t += 0.2) { const l = s.local(A.copy(P).addScaledVector(D, -t), A); if (s.spec.sol.blocks.some(k => l.y < s.spec.sol!.h + k.h && Math.hypot(l.x - k.x, -l.z - k.f) < k.r + 0.2)) { d = Math.max(0.8, t - 0.25); break; } } } else if (!m.leap) for (let t = 0.6; t < far + 0.1; t += 0.2) { const l = s.local(A.copy(P).addScaledVector(D, -t), A), f = -l.z; if (t > 3.4 && Math.abs(l.x) > hullX(s.spec, clamp(f, -s.spec.L * 0.48, s.spec.L * 0.48), pdeck(s.spec, clamp(f, -s.spec.L * 0.48, s.spec.L * 0.48))) - 0.2) { d = t; break; } if (l.y < pdeck(s.spec, clamp(f, -s.spec.L / 2, s.spec.L / 2)) + 0.25 && Math.abs(l.x) < s.spec.B / 2 || s.masts.some(k => Math.hypot(l.x, f - k.f) < k.r + 0.25 && l.y - pdeck(s.spec, k.f) < k.top)) { d = Math.max(0.8, t - 0.25); break; } } this.dist = d < this.dist ? d : damp(this.dist, d, 5, dt || 0.016); P.addScaledVector(D, -this.dist); /* reculée au-delà du bastingage, elle passe au-dessus de lui */ if (!s.spec.sol && !m.leap && !m.over) { const l = s.local(P, A), f = clamp(-l.z, -s.spec.L * 0.48, s.spec.L * 0.48), o = Math.abs(l.x) - hullX(s.spec, f, pdeck(s.spec, f)) + 0.7; if (o > 0) P.y = Math.max(P.y, m.y + s.pos.y + 1.9 + Math.min(1, o) * 0.9); D.y -= clamp(o, 0, 1) * 0.14; D.normalize(); } P.y = Math.max(P.y, g.env.ocean.height(P.x, P.z, 1) + 0.6); if (s.spec.sol) P.y = Math.max(P.y, m.y + 0.35);
    cam.position.copy(P); M4.lookAt(P, A.copy(P).add(D), UP); cam.quaternion.setFromRotationMatrix(M4); const sh = g.g.profile.settings.shake ? g.g.view.fx.shake : 0; if (sh > 0.01) { const t = performance.now() / 1000; cam.quaternion.multiply(Q4.setFromEuler(new THREE.Euler(Math.sin(t * 41) * sh * 0.01, Math.sin(t * 37 + 1) * sh * 0.008, Math.sin(t * 29) * sh * 0.01))); }
    cam.fov = 62; cam.near = 0.2; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); e.hs = g.env.ocean.hs; e.shadowAt.copy(s.pos); e.shadowR = Math.min(26, s.spec.L * 0.8); e.shadowAt.lerp(m.leap ? P : this.crews.at(m, A), 0.7); e.post.view = 0; e.post.fade = 1; return true;
  }
  private hud(dt: number) {
    const E = this.E, m = this.me, c = this.crews; E.voile.style.opacity = this.then ? '1' : '0'; if (this.then && (this.veil -= dt) <= 0) { const f = this.then; this.then = null; f(); } { const out = this.on && m.down > 0, back = m === this.chief && !this.stays(m); E.noir.style.opacity = out && m === this.chief ? (back ? '1' : '0.55') : '0'; E.mot.hidden = !out; if (out) txt(E.mot, `À terre : ${m.by ?? 'un coup'}${m !== this.chief ? '' : !back ? '\nVos hommes vous relèvent' : this.g.p.alive ? `\nOn vous ramène à la barre de ${this.g.p.name}` : ''}`); } if (!this.on) return; txt(E.nom, m === this.chief ? 'Le chef' : 'Matelot'); E.pv.style.width = `${Math.round(clamp(m.hp / m.max, 0, 1) * 100)}%`; E.eq.style.width = `${Math.round(clamp(m.poise / 5, 0, 1) * 100)}%`; E.vie.classList.toggle('bas', m.hp < m.max * 0.35); txt(E.pis, m.load > 0 ? `Pistolet : ${m.load.toFixed(1)} s` : 'Pistolet chargé'); txt(E.act, this.act && !m.down && !m.leap ? `${label('KeyE')}   ${this.act.label}` : ''); E.act.hidden = !E.act.textContent;
    const s = m.ship, foe = s.side !== m.side, inv = c.aboard(s, 1 - s.side).length; this.el.classList.toggle('sol', this.ashore); if (this.ashore) { const L = this.land!, n = L.foes, k = L.mates - 1; txt(E.bord, `${n ? `${n} garde${n > 1 ? 's' : ''}` : 'Camp pris'}, ${k} homme${k > 1 ? 's' : ''} avec vous, chaloupe : ${L.raid.count('canot')} coffre${L.raid.count('canot') > 1 ? 's' : ''}`); } else if (foe && s.alive) { const d = c.defence(s); txt(E.bord, `${s.name} : ${d.left} défenseur${d.left > 1 ? 's' : ''}${d.captain ? `, capitaine ${'●'.repeat(Math.ceil(d.captain.hp / 2))}` : ', capitaine à terre'}`); } else if (!foe && inv) txt(E.bord, `${inv} assaillant${inv > 1 ? 's' : ''} à bord`); else txt(E.bord, foe && s.struck ? `${s.name} se rend` : ''); E.bord.hidden = !E.bord.textContent;
  }
  dispose() { this.g.hud.el.classList.remove('apied'); this.el.remove(); this.E.voile.remove(); this.men.dispose(); this.melee.dispose(); this.flag.dispose(); this.ropes.removeFromParent(); this.ropes.geometry.dispose(); (this.ropes.material as THREE.Material).dispose(); this.ropes.dispose(); }
}
