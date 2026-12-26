// Jeu avec un ami : tout ce qui entoure la bataille. Code à partager, règles, flotte secrète, placement, pavillon,
// départ en même temps, trois manches, coupures. La bataille elle-même est dans duel.ts.
import './ami.css';
import { btn, h, txt } from '../ui/dom';
import { view } from '../ui/view';
import { clamp } from '../sim/core';
import type { Game } from '../game/game';
import type { Menus } from '../ui/menus';
import type { PConfig, Pirate } from '../pirate/game';
import { drawFlag, type Emb, type Pat } from '../pirate/sails';
import { ILE } from '../pirate/ile';
import { AIMS, type Aim, type Banner, BANNER_COLS, EMBS, FIELDS, type FieldId, type Fleet, GUARD0, ISLE, LINE0, MAX, PATS, type Rules0, SHIPS, SIZES, ZONE, arrange, cost, fair, fairBanner, homeOf, lands, price, spec } from './flotte';
import { type Link, cleanCode, newCode, open } from './lien';
import { CAP, type Setup, type Why, config } from './regles';
import { Duel, design } from './duel';
/** Deux versions différentes du jeu ne calculent pas pareil : elles refusent de jouer ensemble. À augmenter à chaque changement des règles ou des échanges. */
export const VERSION = 2;
const WINS = 2, SILENCE = 4500;
export interface Ctx { g: Game; pirate: Pirate; menus: Menus; start(c: PConfig): Promise<boolean>; stop(): void }
type Tab = 'flotte' | 'place' | 'pavillon' | 'règles';
const EMB_NAME: Record<string, string> = { crane: 'Crâne', sabres: 'Sabres', coeur: 'Cœur', sablier: 'Sablier', os: 'Os', foulard: 'Foulard', deux: 'Deux crânes', ancre: 'Ancre', couronne: 'Couronne', lys: 'Lys', soleil: 'Soleil', croix: 'Croix' }, PAT_NAME: Record<string, string> = { bas: 'Bordure', raies: 'Raies', bandes: 'Bandes', chevrons: 'Chevrons', quartiers: 'Quartiers', diagonale: 'Diagonale' };
const WHY: Record<Why, [string, string]> = { flotte: ['Toute la flotte adverse est hors de combat.', 'Votre flotte est hors de combat.'], trésor: ['Vous avez mis assez de coffres à l’abri.', 'L’ennemi a mis assez de coffres à l’abri.'], assaut: ['Vos hommes ont pris l’île.', 'L’île est prise.'], temps: ['Le temps est écoulé, l’avantage est à vous.', 'Le temps est écoulé, l’avantage est à l’ennemi.'], abandon: ['L’ennemi abandonne.', 'Vous avez abandonné.'] };
const load = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem('ami.' + k) ?? 'null') ?? d; } catch { return d; } }, save = (k: string, v: unknown) => { try { localStorage.setItem('ami.' + k, JSON.stringify(v)); } catch { /* pas de mémoire : on s'en passe */ } };
const keep = (v: { code: string; host: boolean } | null) => { try { if (v) sessionStorage.setItem('ami', JSON.stringify(v)); else sessionStorage.removeItem('ami'); } catch { /* idem */ } }, kept = (): { code: string; host: boolean } | null => { try { return JSON.parse(sessionStorage.getItem('ami') ?? 'null'); } catch { return null; } };
const s_ = (n: number) => (n > 1 ? 's' : ''), clock = (t: number) => `${Math.floor(t / 60)} min`;
/** Nombre de chaque navire, en toutes lettres courtes. */
const list = (f: Fleet) => { const m = new Map<string, number>(); for (const b of f.ships) m.set(b.id, (m.get(b.id) ?? 0) + 1); return [...m].sort((a, b) => cost(spec(b[0])!) - cost(spec(a[0])!)).map(([id, n]) => (n > 1 ? `${n} × ` : '') + spec(id)!.name); };
/** Flottes toutes faites, au budget demandé. */
const READY: { name: string; pick: string[] }[] = [{ name: 'Nuée', pick: ['revenge', 'goelette', 'sloop', 'lougre'] }, { name: 'Équilibrée', pick: ['qar', 'ranger', 'goelette', 'sloop'] }, { name: 'Grands navires', pick: ['swallow', 'pearl', 'rose', 'sloop'] }];
export const ready = (k: number, pts: number) => { const L: string[] = [], P = READY[k].pick; let left = pts; /* on tourne dans la liste tant qu'il reste de quoi acheter */ for (let i = 0, miss = 0; miss < P.length && L.length < MAX; i++) { const id = P[i % P.length], c = cost(spec(id)!); if (c <= left) { L.push(id); left -= c; miss = 0; } else miss++; } return L; };

export class Salon {
  private link: Link | null = null; private code = ''; private host = false; private me = Math.floor(Math.random() * 1e9); private him = 0; private hisPc = false; private phase: 'accueil' | 'attente' | 'salon' | 'combat' | 'bilan' = 'accueil'; private tab: Tab = 'flotte'; private err = '';
  private rules: Rules0 = load('règles', { aim: 'trésor', field: 'calme', pts: SIZES[0].pts } as Rules0); private ships: Fleet = load('flotte', { ships: [], flag: 0 }); private banner: Banner = fairBanner(load('pavillon', { col: BANNER_COLS[Math.floor(Math.random() * 7)], emb: EMBS[Math.floor(Math.random() * 7)], pat: PATS[Math.floor(Math.random() * PATS.length)] })); private hisBanner: Banner = fairBanner({}); private hisFleet: Fleet | null = null;
  private mine = false; private his = false; private score: [number, number] = [0, 0]; private round = 1; private hostLands = true; private go: { seed: number; lands: boolean } | null = null; private duel: Duel | null = null; private loadedMe = false; private loadedHim = false; private count = 0; private t0 = 0;
  private heard = 0; private hidden = false; private paused = false; private veil = h('div.tenue', { hidden: true }); private last: { win: boolean; why: Why; t: number } | null = null; private drag = -1; private quitFn: () => void;
  constructor(private c: Ctx) {
    this.quitFn = c.pirate.onQuit; const f = this.ships; if (!f || !Array.isArray(f.ships) || f.ships.some(b => !spec(b?.id))) this.ships = { ships: [], flag: 0 }; if (!AIMS[this.rules.aim] || !FIELDS[this.rules.field] || !SIZES.some(z => z.pts === this.rules.pts)) this.rules = { aim: 'trésor', field: 'calme', pts: SIZES[0].pts };
    /* première fois : une flotte toute faite, à changer si l'on veut */ if (!this.ships.ships.length) this.ships = { ships: arrange(ready(1, this.rules.pts)), flag: 0 };
    setInterval(() => this.beat(), 500); document.addEventListener('visibilitychange', () => { this.link?.send({ k: 'caché', on: document.hidden }); if (!document.hidden) { this.heard = performance.now(); this.duel?.resync(); this.link?.send({ k: 'relance' }); } }); addEventListener('pagehide', () => this.link?.close()); addEventListener('hashchange', () => this.fromHash());
  }
  /** Premier écran, ou retour à la partie en cours après un rechargement de la page. */
  begin() { const k = kept(), a = this.hash(); if (k && (!a || a === k.code)) this.enter(k.code, k.host); else if (a) this.enter(a, false); else this.home(); }
  private hash() { const m = /ami=([\w-]+)/.exec(location.hash); return m ? cleanCode(m[1]) : ''; }
  private fromHash() { const a = this.hash(); if (a && a !== this.code && this.phase !== 'combat') this.enter(a, false); }
  // ------- Lien -------
  private async enter(code: string, host: boolean) {
    this.leave(false); this.code = code; this.host = host; this.phase = 'attente'; this.err = ''; keep({ code, host }); this.draw(); let L: Link; try { L = await open(code); } catch (e) { console.error(e); this.err = 'Impossible de préparer la connexion. Vérifiez internet, puis réessayez.'; this.draw(); return; } if (this.code !== code) { L.close(); return; } this.link = L;
    L.on.up = () => { this.heard = performance.now(); this.err = ''; this.salute(); }; L.on.down = () => { this.hidden = false; if (this.phase === 'salon' || this.phase === 'bilan') this.draw(); }; L.on.msg = m => { this.heard = performance.now(); try { this.recv(m); } catch (e) { console.error(e); } }; L.on.frame = b => { this.heard = performance.now(); this.duel?.frame(b); };
    L.on.error = w => { if (this.link !== L || L.up) return; this.err = w === 'plein' ? 'Il y a déjà deux joueurs avec ce code.' : w === 'relais' ? 'Les relais publics ne répondent pas pour l’instant. L’essai continue.' : 'Vos deux appareils se sont trouvés, mais la liaison directe est refusée par l’un des réseaux. Essayez tous les deux en Wi-Fi, ou passez l’un de vous en partage de connexion.'; this.draw(); }; if (L.up) L.on.up();
  }
  private salute() { this.link?.send({ k: 'salut', v: VERSION, id: this.me, pc: !view.touch, score: this.score, round: this.round, lands: this.hostLands, fight: this.phase === 'combat', b: this.banner }); if (this.host) this.link?.send({ k: 'règles', r: this.rules }); this.link?.send({ k: 'prêt', on: this.mine }); }
  /** Quitte la partie. `tell` : prévient l'ami. */
  private leave(tell: boolean) { if (this.duel) this.close(); if (tell) this.link?.send({ k: 'quitte' }); const L = this.link; this.link = null; if (L) setTimeout(() => L.close(), tell ? 250 : 0); this.code = ''; this.him = 0; this.mine = this.his = false; this.score = [0, 0]; this.round = 1; this.hostLands = true; this.go = null; this.hisFleet = null; this.last = null; keep(null); if (this.hash()) history.replaceState(null, '', location.pathname + location.search); }
  private home() { this.leave(this.phase !== 'accueil'); this.phase = 'accueil'; this.draw(); }
  // ------- Messages -------
  private recv(m: any) {
    switch (m?.k) {
      case 'salut': {
        if (m.v !== VERSION) { this.err = 'Vos deux jeux ne sont pas à la même version. Rechargez la page tous les deux.'; this.phase = 'attente'; this.draw(); return; } const again = this.him && this.him !== m.id; this.him = m.id; this.hisPc = !!m.pc; this.hisBanner = fairBanner(m.b);
        /* l'un des deux a rechargé sa page : le score est repris chez l'autre, la manche en cours est annulée */ if (!this.score[0] && !this.score[1] && this.round === 1 && Array.isArray(m.score) && m.round >= 1) { this.score = [clamp(+m.score[1] || 0, 0, WINS), clamp(+m.score[0] || 0, 0, WINS)]; this.round = Math.floor(+m.round) || 1; this.hostLands = !!m.lands; }
        if (this.phase === 'combat' && !again && !m.fight && m.round > this.round && Array.isArray(m.score)) { /* la manche s'est finie chez lui pendant la coupure */ const win = clamp(+m.score[1] || 0, 0, WINS) > this.score[0]; this.over(win, 'flotte'); } else if (this.phase === 'combat' && (again || !m.fight)) this.cancel('Votre ami a rechargé son jeu, la manche est annulée.', !again); else if (this.phase === 'combat') this.duel?.resync(); else if (this.phase === 'attente') { this.phase = 'salon'; this.draw(); } else this.draw(); return;
      }
      case 'règles': if (!this.host && AIMS[m.r?.aim as Aim] && FIELDS[m.r.field as FieldId] && SIZES.some(z => z.pts === m.r.pts)) { const c = JSON.stringify(m.r) !== JSON.stringify(this.rules); this.rules = { aim: m.r.aim, field: m.r.field, pts: m.r.pts }; if (c) this.unready(); if (this.phase === 'salon') this.draw(); } return;
      case 'prêt': this.his = !!m.on; if (this.phase === 'salon') this.draw(); this.launch(); return;
      case 'départ': if (!this.host && this.phase === 'salon' && this.mine) { this.go = { seed: Math.floor(+m.seed) || 1, lands: !!m.lands }; this.reveal(); } return;
      case 'flotte': { const f = fair(m.f, this.rules.pts); if (!f) { this.err = 'La flotte de votre ami ne respecte pas les règles.'; this.cancel(this.err); return; } this.hisFleet = f; this.hisBanner = fairBanner(m.b); void this.fight(); return; }
      case 'chargé': this.loadedHim = true; this.countdown(); return;
      case 'annule': this.cancel('Votre ami est revenu au choix des flottes.', false); return;
      case 'caché': this.hidden = !!m.on; if (!this.hidden) this.duel?.resync(); return;
      case 'relance': this.duel?.resync(); return;
      case 'pause': this.paused = !!m.on; return;
      case 'quitte': if (this.duel) this.close(); this.phase = 'attente'; this.him = 0; this.his = this.mine = false; this.go = null; this.score = [0, 0]; this.round = 1; this.err = 'Votre ami a quitté la partie. Le code marche toujours s’il veut revenir.'; this.draw(); return;
      case 'vif': return;
      default: this.duel?.recv(m);
    }
  }
  private unready() { if (this.mine) { this.mine = false; this.link?.send({ k: 'prêt', on: false }); } }
  /** L'hôte donne le départ quand les deux sont prêts ; les flottes ne s'échangent qu'à ce moment. */
  private launch() { if (!this.host || !this.mine || !this.his || this.phase !== 'salon' || this.go || !this.link?.up) return; this.go = { seed: 1 + Math.floor(Math.random() * 1e6), lands: this.hostLands }; this.link.send({ k: 'départ', ...this.go }); this.reveal(); }
  private reveal() { this.link?.send({ k: 'flotte', f: this.ships, b: this.banner }); void this.fight(); }
  // ------- Bataille -------
  private async fight() {
    const go = this.go, his = this.hisFleet; if (!go || !his || this.duel || !this.link) return; this.phase = 'combat'; const pc = !view.touch, /* un ordinateur calcule plus volontiers qu'un téléphone ; à égalité, celui qui a créé la partie */ master = pc === this.hisPc ? this.host : pc, mine = JSON.parse(JSON.stringify(this.ships)) as Fleet, land = this.host === go.lands;
    const o: Setup = { rules: this.rules, seed: go.seed, attacker: land === master ? 0 : 1, fleets: master ? [mine, his] : [his, mine] }; const d = (this.duel = new Duel(this.link, o, master, [this.banner, this.hisBanner], { end: (win, why) => this.over(win, why), pause: p => this.pausePanel(p) })); this.loadedMe = this.loadedHim = false; this.paused = this.hidden = false; this.count = 0; const P = this.c.pirate; P.onQuit = () => this.home();
    const ok = await this.c.start({ ...config(o), duel: d }); if (this.duel !== d) return; if (!ok) { this.link?.send({ k: 'annule' }); this.duel = null; this.cancel('La bataille n’a pas pu se préparer sur cet appareil.', false); return; } d.ready(); P.hud.el.append(this.veil); this.loadedMe = true; this.link?.send({ k: 'chargé' }); this.countdown(); this.hold();
  }
  private countdown() { if (!this.loadedMe || !this.loadedHim || this.count) return; this.count = 6; this.t0 = performance.now(); this.duel?.resync(); this.hold(); }
  /** Deux fois par seconde : signe de vie, et partie arrêtée pour les deux si l'un manque. */
  private beat() { this.link?.send({ k: 'vif' }); this.hold(); }
  private hold() {
    const d = this.duel, V = this.veil; if (!d || !this.loadedMe) { V.hidden = true; return; } let t = '', sub = ''; const left = this.count ? this.count - (performance.now() - this.t0) / 1000 : 99;
    if (!this.link?.up) { t = 'Connexion perdue'; sub = 'La bataille attend. Elle reprend toute seule dès que votre ami est de retour.'; } else if (this.hidden) { t = 'Votre ami a quitté l’écran du jeu'; sub = 'La bataille attend son retour.'; } else if (performance.now() - this.heard > SILENCE) { t = 'Votre ami ne répond plus'; sub = 'La bataille attend.'; } else if (this.paused) { t = 'Pause'; sub = 'La bataille est arrêtée pour vous deux.'; }
    const stop = !!t, was = d.frozen; if (stop && left > 0 && this.count) this.t0 = performance.now() - (this.count - Math.max(left, 1)) * 1000; d.frozen = stop || left > 0; if (was && !d.frozen) { this.heard = performance.now(); if (!d.state?.i && this.c.pirate.w.time < 1) this.c.pirate.hud.say('À l’attaque !', 1); }
    V.hidden = !d.frozen || d.done; if (V.hidden) { V.dataset.k = ''; return; } const key = stop ? t : left === 99 ? 'attend' : 'compte'; if (V.dataset.k !== key) {
      V.dataset.k = key; if (stop) V.replaceChildren(h('h2', {}, t), h('p', {}, sub), h('div.chips', {}, this.paused ? btn('Reprendre', () => this.setPause(false), { className: 'go' }) : '', btn('Quitter la partie', () => this.home())));
      else { const f = (n: string, L: Fleet, b: Banner) => h('div', {}, this.flag(b, 120), h('b', {}, n), ...list(L).map(q => h('span', {}, q)), h('em', {}, `Amiral : ${spec(L.ships[L.flag].id)!.name}`)); V.replaceChildren(h('h2.cpt', {}), h('div.face', {}, f('Vous', this.ships, this.banner), f('Votre ami', this.hisFleet!, this.hisBanner)), h('p', {}, this.goal(d.attack))); }
    } const c = V.querySelector('.cpt'); if (c) txt(c, left === 99 ? 'Votre ami charge la bataille…' : `Départ dans ${Math.max(1, Math.ceil(left))}`); if (left < 5.9 && left > 0) setTimeout(() => this.hold(), 200);
  }
  private goal(attack: boolean) { const a = this.rules.aim; return a === 'bataille' ? 'Coulez toute sa flotte.' : a === 'trésor' ? 'Ramenez trois coffres de l’île à votre mouillage, ou coulez toute sa flotte.' : attack ? `Débarquez sur l’île en moins de ${clock(ILE.time)}.` : `Tenez l’île pendant ${clock(ILE.time)}.`; }
  private setPause(on: boolean) { this.paused = on; this.link?.send({ k: 'pause', on }); this.c.pirate.pause(false); this.hold(); }
  private pausePanel(p: HTMLElement) { const d = this.duel, P = this.c.pirate; p.replaceChildren(h('h2', {}, 'Menu'), h('p', {}, 'La bataille continue pendant ce menu.'), btn('Reprendre', () => P.pause(false), { className: 'go' }), btn('Pause pour vous deux', () => this.setPause(true)), btn('Abandonner la manche', () => { P.pause(false); d?.yield(); }), btn('Quitter la partie', () => this.home()), h('p', {}, d?.tips ?? '')); }
  private close() { this.duel = null; this.veil.remove(); this.c.stop(); this.c.pirate.onQuit = this.quitFn; this.go = null; this.hisFleet = null; this.count = 0; this.loadedMe = this.loadedHim = false; this.paused = false; }
  /** Manche annulée : retour au choix des flottes, score gardé. */
  private cancel(why: string, tell = true) { if (tell) this.link?.send({ k: 'annule' }); if (this.duel) this.close(); this.go = null; this.hisFleet = null; this.mine = this.his = false; this.err = why; this.phase = this.him ? 'salon' : 'attente'; this.draw(); }
  private over(win: boolean, why: Why) { const t = this.c.pirate.w.time; this.close(); this.score[win ? 0 : 1]++; this.round++; this.hostLands = !this.hostLands; this.last = { win, why, t }; this.mine = this.his = false; this.phase = 'bilan'; this.draw(); }
  // ------- Écrans -------
  private draw() {
    if (this.phase === 'combat') return; const M = this.c.menus, y = M.el.scrollTop, same = M.screen === 'ami-' + this.phase + this.tab; const body = this.phase === 'accueil' ? this.pHome() : this.phase === 'attente' ? this.pWait() : this.phase === 'bilan' ? this.pEnd() : this.pRoom(); M.render(this.phase === 'accueil' ? 'home' : 'full', 'ami-' + this.phase + this.tab, () => this.home(), body); if (same) M.el.scrollTop = y;
  }
  private msg() { return this.err ? h('p.avis', {}, this.err) : ''; }
  private pHome() {
    const f = h('input', { type: 'text', maxLength: 12, placeholder: 'Code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, 'aria-label': 'Code de la partie' }) as HTMLInputElement, bad = h('p.avis', { hidden: true }, 'Un code compte 6 lettres ou chiffres.'), join = () => { const c = cleanCode(f.value); if (c) void this.enter(c, false); else bad.hidden = false; }; f.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') join(); });
    return h('div.home-in.ami', {}, h('h1', {}, 'Mer de fer'), h('p.dim', {}, 'Un contre un, chacun sa flotte. Version d’essai.'), this.msg(), h('nav', {}, h('button.gros', { type: 'button', onclick: () => void this.enter(newCode(), true) }, h('b', {}, 'Créer une partie'), h('span', {}, 'Vous recevez un code à envoyer à votre ami'))), h('div.rejoindre', {}, f, btn('Rejoindre', join, { className: 'go' })), bad, h('div.chips', {}, btn('Jouer seul', () => { this.c.menus.home(); })), h('p.dim.petit', {}, 'Vos deux appareils se parlent directement : chacun peut voir l’adresse internet de l’autre. Ne donnez le code qu’à quelqu’un que vous connaissez.'));
  }
  private pWait() {
    const url = `${location.origin}${location.pathname}${location.search}#ami=${this.code}`, say = h('span.dim', {}); const share = async () => { const n = navigator as any; try { if (n.share && view.touch) { await n.share({ title: 'Mer de fer', text: `Rejoins ma bataille navale, code ${this.code}`, url }); return; } await n.clipboard.writeText(url); txt(say, 'Lien copié, collez-le dans un message.'); } catch (e) { if ((e as Error)?.name !== 'AbortError') txt(say, 'Copie refusée : dictez le code.'); } };
    return h('div.wrap.ami', {}, h('div.head', {}, btn('Retour', () => this.home()), h('h2', {}, this.host ? 'Votre partie' : 'Rejoindre une partie')), h('div.attente', {}, h('p.dim', {}, this.host ? 'Envoyez ce code à votre ami, ou le lien :' : 'Code :'), h('div.code', {}, `${this.code.slice(0, 3)} ${this.code.slice(3)}`), this.host ? h('div.chips', {}, btn('Envoyer le lien', () => void share(), { className: 'go' }), say) : '', h('p.cherche', {}, this.host ? 'En attente de votre ami…' : 'Recherche de votre ami…'), this.msg(), h('p.dim.petit', {}, 'Gardez cet écran ouvert tous les deux. La mise en relation prend le plus souvent moins de trente secondes.')));
  }
  private pEnd() {
    const l = this.last!, done = Math.max(...this.score) >= WINS, won = this.score[0] > this.score[1]; const next = () => { if (done) { this.score = [0, 0]; this.round = 1; } this.last = null; this.err = ''; this.phase = 'salon'; this.tab = 'flotte'; this.draw(); };
    return h('div.wrap.ami', {}, h('div.attente', {}, h('h2', {}, done ? (won ? 'Vous gagnez la partie !' : 'Votre ami gagne la partie') : l.win ? 'Manche gagnée !' : 'Manche perdue'), h('p', {}, WHY[l.why][l.win ? 0 : 1]), h('div.points', {}, h('b', {}, String(this.score[0])), h('span', {}, 'Vous'), h('span', {}, 'Votre ami'), h('b', {}, String(this.score[1]))), h('p.dim', {}, done ? 'Une autre partie en trois manches ?' : `Il faut ${WINS} manches pour gagner. Vous pouvez changer toute votre flotte.`), h('div.chips', {}, btn(done ? 'Revanche' : 'Manche suivante', next, { className: 'go', 'data-f': true }), btn('Quitter', () => this.home()))));
  }
  private pRoom() {
    const f = this.ships, R = this.rules, sum = price(f.ships), n = f.ships.length, over = sum > R.pts, up = !!this.link?.up, T: [Tab, string][] = [['flotte', 'Flotte'], ['place', 'Placement'], ['pavillon', 'Pavillon'], ['règles', 'Règles']]; if (!up) this.his = false;
    const set = () => { if (!n || over || !up) return; this.mine = !this.mine; this.err = ''; this.link?.send({ k: 'prêt', on: this.mine }); this.draw(); this.launch(); };
    return h('div.wrap.ami', {}, h('div.head', {}, btn('Quitter', () => this.home()), h('h2', {}, `Manche ${this.round}`, h('small', {}, `${this.score[0]} à ${this.score[1]}`)), h('span.budget' + (over ? '.r' : ''), {}, `${sum} / ${R.pts} points`), btn(this.mine ? 'Prêt ✓' : 'Je suis prêt', set, { className: this.mine ? 'on pret' : 'go pret', disabled: !n || over || !up })),
      h('div.barre', {}, h('div.chips', {}, ...T.map(([k, t]) => btn(t, () => { this.tab = k; this.draw(); }, { className: this.tab === k ? 'on' : '' }))), h('span.dim', {}, !up ? 'Votre ami est déconnecté, on l’attend…' : this.his ? 'Votre ami est prêt.' : 'Votre ami compose sa flotte.')), this.tab === 'place' ? '' : h('p.obj1', {}, `${AIMS[R.aim].name}, ${FIELDS[R.field].name.toLowerCase()}. `, this.goal(this.host === this.hostLands)), this.msg(),
      this.tab === 'flotte' ? this.tFleet() : this.tab === 'place' ? this.tPlace() : this.tab === 'pavillon' ? this.tFlag() : this.tRules());
  }
  private change(ids: string[], flag = this.ships.flag) { this.ships = { ships: arrange(ids), flag: clamp(flag, 0, Math.max(0, ids.length - 1)) }; this.changed(); }
  private changed() { save('flotte', this.ships); this.unready(); this.draw(); }
  private tFleet() {
    const f = this.ships, ids = f.ships.map(b => b.id), left = this.rules.pts - price(f.ships), boss = ids[f.flag]; const add = (id: string) => this.change([...ids, id]), del = (id: string) => { let i = ids.lastIndexOf(id); if (i === f.flag && ids.indexOf(id) !== i) i = ids.indexOf(id); const L = ids.filter((_, k) => k !== i); this.change(L, i < f.flag ? f.flag - 1 : i === f.flag ? L.indexOf([...L].sort((a, b) => cost(spec(b)!) - cost(spec(a)!))[0]) : f.flag); };
    return h('div', {}, h('div.chips.faites', {}, h('span.dim', {}, 'Flottes toutes faites :'), ...READY.map((r, i) => btn(r.name, () => this.change(ready(i, this.rules.pts), 0))), btn('Vider', () => this.change([], 0), { disabled: !ids.length })), h('p.dim.petit', {}, `Votre choix reste secret jusqu’au départ. ${ids.length} navire${s_(ids.length)} sur ${MAX} au plus. L’amiral ⚑ rend toute la flotte plus efficace ; s’il coule, elle est désorganisée un moment.`),
      h('div.cales', {}, ...SHIPS.map(s => { const n = ids.filter(i => i === s.id).length, c = cost(s); return h('div.cale' + (n ? '.sel' : ''), {}, h('div', {}, h('b', {}, s.name), h('span.dim', {}, `${s.desc.match(/^[^.]*/)![0]}, ${s.v >= 12 ? 'rapide' : s.v >= 10 ? 'allure moyenne' : 'lent'}`)), h('span.prix', {}, String(c)), h('div.nb', {}, btn('−', () => del(s.id), { disabled: !n, 'aria-label': `Retirer ${s.name}` }), h('b', {}, String(n)), btn('+', () => add(s.id), { disabled: c > left || ids.length >= MAX, 'aria-label': `Ajouter ${s.name}` })), n ? btn('⚑', () => { this.ships.flag = ids.indexOf(s.id); this.changed(); }, { className: 'am' + (boss === s.id ? ' on' : ''), 'aria-label': `${s.name} navire amiral`, title: 'Navire amiral' }) : h('i')); })));
  }
  /** Rang de départ : le défenseur de l'île part plus près. */
  private get line() { return this.rules.aim === 'assaut' && this.host !== this.hostLands ? GUARD0 : LINE0; }
  private tPlace() {
    const W = 660, H = 380, c = h('canvas.mer', { width: W * 2, height: H * 2 }) as HTMLCanvasElement, L = this.line, z0 = -190, z1 = 760, k = Math.min(W / 1400, H / (z1 - z0)), X = (x: number) => W / 2 + x * k, Y = (z: number) => (z - z0) * k; const S = this.ships.ships, isles = lands(this.rules.aim, 1);
    const paint = () => { const x = c.getContext('2d')!; x.setTransform(2, 0, 0, 2, 0, 0); x.fillStyle = '#0d3a4a'; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(116,199,230,.16)'; x.fillRect(X(-ZONE.x), Y(L - ZONE.front), 2 * ZONE.x * k, (ZONE.front + ZONE.back) * k); x.strokeStyle = 'rgba(116,199,230,.6)'; x.setLineDash([5, 5]); x.strokeRect(X(-ZONE.x), Y(L - ZONE.front), 2 * ZONE.x * k, (ZONE.front + ZONE.back) * k); x.setLineDash([]); for (const i of isles) { x.fillStyle = '#c9b377'; x.beginPath(); x.arc(X(i.x), Y(i.z), i.r * k, 0, 7); x.fill(); x.fillStyle = '#4c7a45'; x.beginPath(); x.arc(X(i.x), Y(i.z), i.r * k * 0.72, 0, 7); x.fill(); }
      x.font = '600 12px system-ui'; x.textAlign = 'center'; if (this.rules.aim !== 'bataille') { x.strokeStyle = '#f0c469'; x.beginPath(); x.arc(X(0), Y(0), (ISLE.r + ILE.reach) * k, 0, 7); x.stroke(); } if (this.rules.aim === 'trésor') { const q = homeOf(0); x.strokeStyle = '#74c7e6'; x.beginPath(); x.arc(X(q.x), Y(q.z), q.r * k, 0, 7); x.stroke(); x.fillStyle = '#74c7e6'; x.fillText('Votre mouillage', X(0), Math.min(H - 5, Y(q.z) - 6)); } x.fillStyle = 'rgba(255,255,255,.7)'; x.fillText('↑ Ennemi', X(0), 14);
      S.forEach((b, i) => { const sp = spec(b.id)!, l = 5 + sp.L * 0.16, f = i === this.ships.flag; x.save(); x.translate(X(b.x), Y(L - b.f)); x.fillStyle = f ? '#f0c469' : '#e9f4f7'; x.strokeStyle = i === this.drag ? '#fff' : '#06222c'; x.lineWidth = i === this.drag ? 3 : 1; x.beginPath(); x.moveTo(0, -l); x.quadraticCurveTo(l * 0.5, -l * 0.2, l * 0.36, l * 0.8); x.lineTo(-l * 0.36, l * 0.8); x.quadraticCurveTo(-l * 0.5, -l * 0.2, 0, -l); x.fill(); x.stroke(); x.restore(); }); if (this.drag >= 0) { const b = S[this.drag]; x.fillStyle = '#fff'; x.fillText(spec(b.id)!.name, clamp(X(b.x), 60, W - 60), Y(L - b.f) - 18); } };
    const at = (e: PointerEvent) => { const q = W / (c.clientWidth || W); return { x: (e.offsetX * q - W / 2) / k, z: e.offsetY * q / k + z0 }; }; c.addEventListener('pointerdown', e => { const p = at(e); let b = -1, bd = 110; S.forEach((s, i) => { const d = Math.hypot(s.x - p.x, L - s.f - p.z); if (d < bd) { bd = d; b = i; } }); this.drag = b; if (b >= 0) c.setPointerCapture(e.pointerId); paint(); });
    c.addEventListener('pointermove', e => { if (this.drag < 0) return; const p = at(e); let x = clamp(p.x, -ZONE.x, ZONE.x), z = clamp(p.z, L - ZONE.front, L + ZONE.back); /* jamais sur une île */ for (const i of isles) { const d = Math.hypot(x - i.x, z - i.z), r = i.r + 45; if (d < r) { x = i.x + ((x - i.x) / (d || 1)) * r; z = i.z + ((z - i.z) / (d || 1)) * r; } } S[this.drag].x = clamp(x, -ZONE.x, ZONE.x); S[this.drag].f = clamp(L - z, -ZONE.back, ZONE.front); paint(); }); const up = () => { if (this.drag < 0) return; this.drag = -1; this.changed(); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); paint();
    return h('div.place', {}, h('p.dim.petit', {}, S.length ? 'Faites glisser vos navires dans la zone claire. Derrière une île, l’ennemi ne vous voit pas. ' : 'Choisissez d’abord votre flotte.', S.length ? btn('Remettre en rang', () => this.change(S.map(b => b.id))) : ''), c);
  }
  private flag(b: Banner, w: number) { const c = document.createElement('canvas'); drawFlag(c, { ...design(b, true) }, b.col); c.style.width = w + 'px'; c.className = 'drap'; return c; }
  private tFlag() {
    const B = this.banner, set = (p: Partial<Banner>) => { this.banner = { ...B, ...p }; save('pavillon', this.banner); this.draw(); };
    return h('div.pavillon', {}, this.flag(B, 220), h('div', {}, h('div.fld', {}, h('span.lab', {}, 'Couleur'), h('div.chips', {}, ...BANNER_COLS.map((c, i) => btn('', () => set({ col: c }), { className: 'teinte' + (B.col === c ? ' on' : ''), style: `--c:${c}`, 'aria-label': `Couleur ${i + 1}` })))), h('div.fld', {}, h('span.lab', {}, 'Emblème'), h('div.chips', {}, ...EMBS.map(e => btn(EMB_NAME[e], () => set({ emb: e as Emb }), { className: B.emb === e ? 'on' : '' })))), h('div.fld', {}, h('span.lab', {}, 'Motif des voiles'), h('div.chips', {}, ...PATS.map(p => btn(PAT_NAME[p], () => set({ pat: p as Pat }), { className: B.pat === p ? 'on' : '' })))), h('p.dim.petit', {}, 'Sur votre écran, vos voiles sont toujours sombres et celles de l’ennemi claires, pour ne jamais les confondre.')));
  }
  private tRules() {
    const R = this.rules, H = this.host, set = (p: Partial<Rules0>) => { this.rules = { ...R, ...p }; save('règles', this.rules); this.link?.send({ k: 'règles', r: this.rules }); this.unready(); this.draw(); }, one = <T,>(L: [string, T][], cur: T, f: (v: T) => void) => h('div.chips', {}, ...L.map(([t, v]) => btn(t, () => f(v), { className: v === cur ? 'on' : '', disabled: !H && v !== cur })));
    return h('div', {}, H ? '' : h('p.dim', {}, 'Votre ami a créé la partie, c’est lui qui règle.'), h('div.fld', {}, h('span.lab', {}, 'Objectif'), one((Object.keys(AIMS) as Aim[]).map(a => [AIMS[a].name, a]), R.aim, aim => set({ aim })), h('p.dim', {}, AIMS[R.aim].desc)), h('div.fld', {}, h('span.lab', {}, 'Champ de bataille'), one((Object.keys(FIELDS) as FieldId[]).map(a => [FIELDS[a].name, a]), R.field, field => set({ field })), h('p.dim', {}, FIELDS[R.field].sight > 1e6 ? 'On se voit de loin, sauf derrière les îles.' : `On ne repère l’ennemi qu’à moins de ${FIELDS[R.field].sight} m.`)), h('div.fld', {}, h('span.lab', {}, 'Taille des flottes'), one(SIZES.map(z => [`${z.name}, ${z.pts} points`, z.pts]), R.pts, pts => set({ pts }))), h('p.dim.petit', {}, `Une manche dure au plus ${clock(CAP)}. La partie se gagne en ${WINS} manches.`));
  }
}
