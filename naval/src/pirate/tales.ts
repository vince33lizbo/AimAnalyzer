// Mode pirate, spectateur : l'ordinateur invente une histoire, distribue les rôles, donne ses ordres aux navires et raconte ce qui arrive.
// Rien n'est joué d'avance : il fixe le départ et quelques coups de théâtre, la bataille elle-même est simulée comme en partie. Aucun affichage ici.
import { Rng } from '../sim/core';
import type { Isle } from '../sim/terrain';
import type { WeatherId } from '../game/session';
import { ALL, CORSAIRS, ROYALS, SMALL } from './fleet';
import { AI, type Note, type PShip, type PWorld } from './sim';
import type { PSpec } from './specs';

export type Theme = 'embuscade' | 'convoi' | 'trahison' | 'carre' | 'sauvetage';
/** Ce que le spectateur demande à voir : une histoire au hasard, un genre d'histoire, ou la grande bataille. */
export type Watch = Theme | 'surprise' | 'grande';
export const THEMES: Record<Theme, { name: string; desc: string }> = {
  embuscade: { name: 'L’embuscade', desc: 'Des navires cachés derrière une île attendent leur proie.' },
  convoi: { name: 'Le convoi', desc: 'Des marchands lourdement chargés, une escorte, et des pillards.' },
  trahison: { name: 'La trahison', desc: 'En pleine bataille, un capitaine change de camp.' },
  carre: { name: 'Le dernier carré', desc: 'Un navire seul contre une meute. Combien de temps tiendra-t-il ?' },
  sauvetage: { name: 'Le sauvetage', desc: 'Le navire amiral est démâté et encerclé. Sa flotte accourt.' },
};
export interface Plan { theme: Theme; title: string; intro: string; /** camp au centre de l'histoire */ side: 0 | 1; /** son navire vedette, et le chef d'en face */ lead: string; rival: string; hour: number; weather: WeatherId; isles: Isle[]; /** symétrie du terrain */ mx: 1 | -1; /** coups de théâtre retenus */ traitor: boolean; duel: boolean; seed: number }
/** Une phrase du récit. `at` : ce qu'il faut regarder. 0 détail, 1 événement, 2 temps fort. */
export interface Line { t: string; lvl: 0 | 1 | 2; at: PShip | null; time: number }
export interface Ending { side: 0 | 1 | null; title: string; text: string }

const CAPTAIN: Record<string, string> = { qar: 'Barbe-Noire', whydah: 'Samuel Bellamy', william: 'Jack Rackham', revenge: 'Stede Bonnet', ranger: 'James Skyrme', adventure: 'le capitaine Kidd', fortune: 'Bartholomew Roberts', fancy: 'Henry Every', henry: 'le colonel Rhett', nymph: 'Fayrer Hall', lyme: 'le capitaine Brand', pearl: 'le lieutenant Maynard', hermione: 'Latouche-Tréville', swallow: 'Chaloner Ogle', soleil: 'l’amiral de Tourville', rose: 'James Wallace', cabo: 'La Buse' };
const big1 = (t: string) => t[0].toUpperCase() + t.slice(1);
/** Capitaine d'un navire, ou à défaut le nom du navire. */
export const captain = (s: { spec: PSpec; name: string }) => CAPTAIN[s.spec.id] ?? s.name;
export const hasCaptain = (id: string) => id in CAPTAIN;
const Of = (n: string) => (/^le /.test(n) ? 'du ' + n.slice(3) : /^l’|^La /.test(n) ? 'de ' + n : /^[AEIOUYÉH]/.test(n) && !/^HMS|^Henry/.test(n) ? 'd’' + n : 'de ' + n);
const CAMP = ['Les pirates', 'La marine du roi'], spec = (id: string) => ALL.find(s => s.id === id)!, cross = (a: number, b: number, c: number, d: number) => Math.hypot(a - c, b - d);
const strength = (s: PShip) => s.spec.L ** 2 * (0.25 + 0.75 * s.health);

/** Invente une histoire : genre, vedettes, lieu, heure, temps et coups de théâtre. Même graine, même histoire. */
export function invent(seed: number, want: Theme | 'surprise' = 'surprise'): Plan {
  const r = new Rng(seed * 7 + 13); for (let i = 0; i < 3; i++) r.next(); const theme = want === 'surprise' ? r.pick(Object.keys(THEMES) as Theme[]) : (r.next(), want), side = (r.chance(theme === 'convoi' ? 0.72 : 0.5) ? 1 : 0) as 0 | 1, mx = r.chance(0.5) ? 1 : -1;
  const stars = (k: number, lo: number, hi: number) => (k ? ROYALS : CORSAIRS).filter(s => s.tier! >= lo && s.tier! <= hi && !s.mortars && hasCaptain(s.id)); const L = theme === 'carre' ? stars(side, 2, 3) : theme === 'sauvetage' ? stars(side, 2, 4) : theme === 'convoi' ? stars(side, 1, 2) : stars(side, 1, 3), lead = r.pick(L), rival = r.pick(stars(1 - side, 1, 3));
  const A = CAPTAIN[lead.id], B = CAPTAIN[rival.id], a = lead.name, b = rival.name, isle = (x: number, z: number, rr: number, h: number): Isle => ({ x, z, r: rr, h, seed: r.int(1, 40), kind: 'tropical' }), far = [isle(mx * 1050, -420, 380, 150), isle(-mx * 1000, 260, 340, 120)];
  const hour = r.pick([7.4, 9.5, 14, 17.4, 18.1, 22]), weather = r.pick(['clair', 'clair', 'nuageux', 'nuageux', 'pluie'] as WeatherId[]), when = hour < 8 ? 'À l’aube' : hour < 12 ? 'Ce matin-là' : hour < 16 ? 'Sous le soleil' : hour < 20 ? 'Au couchant' : 'En pleine nuit';
  const T: Record<Theme, [string[], string, Isle[]]> = {
    embuscade: [[`L’embuscade ${Of(B)}`, 'Le piège derrière l’île', `${big1(A)} ne se doute de rien`], `${when}, ${a} longe la côte avec son escorte. Derrière l’île, voiles serrées, ${B} attend.`, [isle(0, 0, 230, 125)]],
    convoi: [[side ? 'L’or du roi' : 'Le butin de l’année', 'La route des marchands', `${big1(B)} flaire l’or`], side ? `${when}, un convoi chargé d’or doit passer. ${big1(A)} l’escorte. ${big1(B)} l’a appris.` : `${when}, les pirates ramènent leur butin au repaire. ${big1(A)} ouvre la route, ${B} veut tout reprendre.`, far],
    trahison: [['Le prix d’une trahison', 'Un traître dans la ligne', 'Parole de capitaine'], `${when}, ${A} et ${B} se font face, à forces égales. Mais dans l’une des deux lignes, un capitaine a déjà vendu les siens.`, r.chance(0.5) ? far : []],
    carre: [['Le dernier carré', `Seul contre tous`, `${big1(A)} ne se rendra pas`], `${when}, ${a} est rattrapé en pleine mer. ${big1(A)} refuse de se rendre. ${big1(B)} lance la meute.`, r.chance(0.5) ? far : []],
    sauvetage: [[`Il faut sauver ${A}`, 'L’amiral en perdition', 'Tenir jusqu’aux secours'], `${when}, ${a} dérive, mâts abattus. ${big1(B)} referme le cercle. Au loin, les siens arrivent toutes voiles dehors.`, r.chance(0.5) ? far : []],
  };
  const [titles, intro, isles] = T[theme]; return { theme, title: r.pick(titles).replace(/^le /, 'Le '), intro, side, lead: lead.id, rival: rival.id, hour, weather, isles, mx, traitor: theme !== 'trahison' && theme !== 'carre' && r.chance(0.22), duel: r.chance(0.4), seed };
}

/** Le conteur : écoute la bataille, la raconte, et glisse au besoin un coup de théâtre (`play`). */
export class Chronicle {
  lines: Line[] = []; /** temps forts, pour le bilan */ best: Line[] = []; over: Ending | null = null; time = 0; readonly rng: Rng; /** un navire vient de changer de camp : à redessiner */ onTurn: (s: PShip) => void = () => {};
  protected vows = new Map<PShip, { to: PShip; until: number }>(); private small = [0, 0]; private smallT = 0; private told = new Set<string>(); private duelT: number; private traitT: number; traitor: PShip | null = null;
  constructor(public w: PWorld, seed: number, public play: { venge: boolean; duel: boolean; traitor: boolean }) { this.rng = new Rng(seed + 501); this.duelT = this.rng.range(35, 70); this.traitT = this.rng.range(60, 130); }
  say(t: string, lvl: 0 | 1 | 2, at: PShip | null = null) { const l = { t, lvl, at, time: this.time }; this.lines.push(l); if (lvl === 2) this.best.push(l); }
  up(side: number) { return this.w.ships.filter(s => s.side === side && s.alive && !s.out); }
  /** Grand navire encore au combat, le plus fort d'abord. */
  protected chiefs(side: number) { return this.up(side).filter(s => (s.spec.tier ?? 0) > 0 && !SMALL.includes(s.spec)).sort((a, b) => strength(b) - strength(a)); }
  /** Ce qu'un navire vient de vivre. */
  hear(n: Note) {
    const s = n.ship, m = n.msg, by = s.sunkBy, small = SMALL.includes(s.spec) || !s.spec.tier, star = !small || this.star === s, once = (k: string, t: string, lvl: 0 | 1 | 2) => { if (this.told.has(k + s.id)) return; this.told.add(k + s.id); this.say(t, lvl, s); };
    if (/coule|explose|chavire|pavillon/.test(m)) {
      if (this.told.has('fin' + s.id)) return; if (!star) { this.told.add('fin' + s.id); this.small[s.side ? 1 : 0]++; if (/explose/.test(m)) this.say(`${s.name} explose !`, 1, s); return; } const k = by && by !== s ? by : null;
      once('fin', /explose/.test(m) ? `${s.name} explose ! ${k ? `Un boulet ${Of(k.name)} a touché les poudres.` : 'Le feu a gagné les poudres.'}` : /chavire/.test(m) ? `${s.name} se couche et chavire.` : /pavillon/.test(m) ? `${s.name} baisse pavillon. ${hasCaptain(s.spec.id) ? `${big1(captain(s))} n’a plus d’équipage` : 'Son équipage est décimé'}.` : k ? this.rng.pick([`${s.name} sombre sous les coups ${Of(k.name)}.`, `${big1(captain(k))} envoie ${s.name} par le fond.`]) : `${s.name} s’enfonce dans les flots.`, 2); this.revenge(s, k); return;
    }
    if (!star) return; if (/se replie/.test(m)) this.say(`${s.name} décroche pour réparer.`, 0, s); else if (/revient/.test(m)) this.say(`${big1(captain(s))} revient dans la bataille !`, 1, s); else if (/abattu/.test(m)) once('mât', `${s.name} perd un mât.`, 0); else if (/gouvernail/.test(m) && /brisé/.test(m)) once('barre', `${s.name} ne gouverne plus.`, 1); else if (/bombe/.test(m)) once('bombe', `Une bombe éventre ${s.name} !`, 1); else if (/éperonné/.test(m)) once('choc', `${s.name} est éperonné !`, 1); else if (/feu prend/.test(m)) once('feu', `Le feu prend à bord ${Of(s.name)}.`, 1);
  }
  /** navire vedette */ star: PShip | null = null;
  private revenge(s: PShip, by: PShip | null) {
    if (!this.play.venge || !by?.alive || by.side === s.side || this.rng.chance(0.4)) return; const f = this.chiefs(s.side).filter(o => o !== s && !this.vows.has(o) && !o.ai?.order.to && o.ai && o.pos.distanceTo(by.pos) < 600)[0]; if (!f) return; this.vows.set(f, { to: by, until: this.time + 80 }); const A = captain(f), C = captain(s); this.say(this.rng.pick([`${big1(A)} jure de venger ${C} et fonce sur ${by.name}.`, `« Pour ${C} ! » ${big1(A)} se jette sur ${by.name}.`]), 1, f);
  }
  /** Un capitaine passe à l'ennemi, avec son navire. */
  betray(s: PShip) {
    const old = s.side, friend = this.chiefs(old).find(o => o !== s) ?? null; this.w.cut(s); s.side = 1 - old; s.name = s.name.replace(/^HMS /, ''); if (s.ai) { s.ai.target = null; s.ai.t = 0; s.ai.order = { focus: null, follow: null, slot: 1 }; } for (const [k, v] of this.vows) if (k === s || v.to === s) this.vows.delete(k); this.traitor = s; this.onTurn(s);
    this.say(`Trahison ! ${big1(captain(s))} hisse ${s.side ? 'les couleurs du roi' : 'le pavillon noir'}${friend ? ` et tourne ses canons contre ${captain(friend)}` : ''} !`, 2, s); if (friend) { this.vows.set(s, { to: friend, until: this.time + 60 }); this.vows.set(friend, { to: s, until: this.time + 60 }); }
  }
  /** Capitaine prêt à trahir : assez fort pour peser, sans vider son camp de ses chefs. */
  protected turncoat(side?: number) { const L = (side === undefined ? [0, 1] : [side]).flatMap(k => { const C = this.chiefs(k); return C.length > 1 ? C.slice(1) : []; }).filter(s => s !== this.star && s.ai && !s.ai.order.to && s.health > 0.45 && hasCaptain(s.spec.id) && !this.w.linked(s).length); return L.length ? this.rng.pick(L) : null; }
  step(dt: number) {
    this.time += dt; for (const s of this.w.ships) if (!s.alive && !s.lost && s.struck) this.lay(s, dt);
    if (this.play.traitor && this.time > this.traitT) { const s = this.turncoat(); if (s) { this.play.traitor = false; this.betray(s); } else this.traitT += 15; }
    if (this.play.duel && this.time > this.duelT) { this.play.duel = false; const a = this.chiefs(0)[0], b = this.chiefs(1)[0]; if (a?.ai && b?.ai && !a.ai.order.to && !b.ai.order.to && !a.ai.order.wait && !b.ai.order.wait) { this.vows.set(a, { to: b, until: this.time + 110 }); this.vows.set(b, { to: a, until: this.time + 110 }); this.say(`${big1(captain(a))} et ${captain(b)} se cherchent dans la fumée. Duel de chefs !`, 1, a); } }
    for (const [s, v] of this.vows) { if (!s.alive || !v.to.alive || v.to.out || v.to.side === s.side || this.time > v.until) { this.vows.delete(s); if (s.ai) s.ai.order.focus = null; } else if (s.ai) s.ai.order.focus = v.to; }
    if ((this.smallT += dt) > 26) { this.smallT = 0; const [p, k] = this.small, n = (c: number) => `${c} petit${c > 1 ? 's' : ''} bateau${c > 1 ? 'x' : ''}`; if (p + k > 1) this.say(p && k ? `La mêlée est terrible : ${n(p)} pirate${p > 1 ? 's' : ''} et ${k} du roi ont disparu.` : p ? `Les pirates ont perdu ${n(p)}.` : `Le roi a perdu ${n(k)}.`, 0); this.small = [0, 0]; }
  }
  private laid = new Map<PShip, number>();
  /** Un navire rendu est sabordé au bout d'un moment, la mer se dégage. */
  protected lay(s: PShip, dt: number) { const t = (this.laid.get(s) ?? 0) + dt; this.laid.set(s, t); if (t > 28) s.lose(this.w); }
}

const LIMIT = 540;
export class Tale extends Chronicle {
  lead: PShip; rival: PShip; private phase = 0; private cargo: PShip[] = []; private gold: PShip | null = null; private packs: PShip[] = []; private start = [0, 0]; private help = 0; private routT = 0; private routed: 0 | 1 | null = null; private names = new Map<string, number>(); private saved = 0; private killsAt = 0;
  constructor(w: PWorld, public plan: Plan) {
    super(w, plan.seed, { venge: true, duel: plan.duel && plan.theme !== 'sauvetage' && plan.theme !== 'carre', traitor: plan.traitor }); const h = plan.side, e = (1 - h) as 0 | 1, m = plan.mx, r = this.rng, A = Math.PI; let k = 0;
    const L = this.troop(h, plan.lead), R = this.troop(e, plan.rival), mk = (side: 0 | 1, id: string, x: number, z: number, hd: number) => this.put(side, id, x * m, z, hd * m);
    if (plan.theme === 'embuscade') {
      this.lead = mk(h, plan.lead, 345, 390, 0); const way = { x: 380 * m, z: -1600 }; this.lead.ai!.order.to = way; this.lead.ai!.order.pace = 0.5; for (const id of [L.mid(), L.small(), L.small()]) { const s = mk(h, id, 345 + [62, -50, 20][k], 450 + 45 * k, 0); s.ai!.order = { focus: null, follow: this.lead, slot: ++k }; }
      this.rival = mk(e, plan.rival, 95, -345, A / 2); const P: [string, number, number, number][] = [[L.big ? R.mid() : R.small(), 10, -395, A / 2], [R.small(), 60, -430, A / 2], [R.small(), -60, -350, A / 2], [R.small(), -345, 60, A], [R.small(), -350, 130, A]]; this.packs = [this.rival, ...P.map(([id, x, z, hd]) => mk(e, id, x, z, hd))]; for (const s of this.packs) { s.ai!.order.wait = true; s.u = 0; s.sail = s.set = 0; }
    } else if (plan.theme === 'convoi') {
      const n = r.int(3, 4); for (let i = 0; i < n; i++) { const s = mk(h, r.pick(['goelette', 'lougre', 'goelette']), (i % 2) * 46 - 23, 300 + i * 62, 0); s.name = `Marchand ${i + 1}`; s.ai!.order = { focus: null, follow: null, slot: 1, to: { x: s.pos.x, z: -1900 }, pace: 0.5 }; s.guard = 0.5; this.cargo.push(s); }
      this.lead = mk(h, plan.lead, 20, 205, 0); mk(h, L.mid(), -95, 380, 0); mk(h, L.small(), 100, 430, 0); this.rival = mk(e, plan.rival, 470, -40, -A / 2); for (const [x, z] of [[520, 60], [500, -130], [-500, 20], [-540, 110]]) mk(e, R.small(), x, z, (x > 0 ? -A : A) / 2); if (r.chance(0.5)) mk(e, R.mid(), -480, -90, A / 2);
    } else if (plan.theme === 'trahison') {
      const line = (side: 0 | 1, T: ReturnType<Tale['troop']>, id: string) => { const z = side === h ? 200 : -200, hd = side === h ? 0 : A, c = mk(side, id, 0, z, hd); [T.mid(), T.mid(), T.small(), T.small(), T.small()].forEach((q, i) => mk(side, q, (i % 2 ? 1 : -1) * (Math.floor(i / 2) + 1) * 84, z + Math.sign(z) * (i > 1 ? 55 : 15), hd)); return c; }; this.lead = line(h, L, plan.lead); this.rival = line(e, R, plan.rival);
    } else if (plan.theme === 'carre') {
      this.lead = mk(h, plan.lead, 0, 0, r.range(-1, 1)); this.lead.guard = 0.42; this.lead.lag = 0.9; if (r.chance(0.5)) mk(h, L.small(), -70, 50, 0).guard = 0.6; this.rival = mk(e, plan.rival, 60, -330, A); [R.small(), R.small(), R.small(), R.mid(), R.small()].forEach((id, i) => { const a = 1.1 + i * 1.05; mk(e, id, Math.sin(a) * 340, -Math.cos(a) * 340, a + A); }); this.help = r.range(120, 170);
    } else {
      this.lead = mk(h, plan.lead, 0, 0, r.range(-0.8, 0.8)); const s = this.lead; s.guard = 0.2; s.u = 0.5; s.set = 0.2; /* sans mâts, il ne peut ni fuir ni virer : il file droit et tire ce qu'il peut */ s.ai!.order.to = { x: s.pos.x + s.fx * 3000, z: s.pos.z + s.fz * 3000 }; s.masts.forEach((q, i) => { if (i < 2 || r.chance(0.4)) { q.top = q.h * r.range(0.12, 0.35); for (const v of q.sails) if (v.y > q.top) v.ok = false; } }); s.steer = 0.3; s.crew = Math.round(s.spec.crew * 0.75); s.water.fill(0.05);
      this.rival = mk(e, plan.rival, 230, -120, -A / 2); for (const [x, z] of [[-240, -60], [120, 250]]) mk(e, R.small(), x, z, Math.atan2(-x, z)); mk(e, R.mid(), -130, -260, A * 0.85); const c = mk(h, L.mid(), 0, 540, 0); this.packs = [c, mk(h, L.mid(), 90, 580, 0), mk(h, L.small(), -80, 570, 0), mk(h, L.small(), 40, 640, 0), mk(h, L.small(), -150, 620, 0)]; for (const q of this.packs) q.ai!.order.to = { x: 0, z: 0 };
    }
    this.star = this.lead; for (const q of [0, 1]) this.start[q] = this.force(q);
  }
  private force(side: number) { return this.up(side).reduce((a, s) => a + strength(s), 0); }
  /** Réserve de rôles d'un camp : chaque grand navire ne sert qu'une fois. */
  private troop(side: 0 | 1, lead: string) { const r = this.rng, T = spec(lead).tier!, L = (side ? ROYALS : CORSAIRS).filter(s => s.id !== lead && s.tier! >= 1 && s.tier! <= 3); return { big: T > 2, mid: () => { const M = L.filter(s => Math.abs(s.tier! - Math.min(2, T)) < 2 && hasCaptain(s.id)), s = r.pick(M.length ? M : L); L.splice(L.indexOf(s), 1); return s.id; }, small: () => r.pick(SMALL).id }; }
  /** Met un navire à l'eau, au large si la place est à terre. */
  private put(side: 0 | 1, id: string, x: number, z: number, h: number) { const land = this.w.land; for (let k = 0; k < 40 && !land.empty && land.depth(x, z) < 15; k++) { const I = this.plan.isles.reduce((a, b) => (cross(a.x, a.z, x, z) < cross(b.x, b.z, x, z) ? a : b)), d = cross(I.x, I.z, x, z) || 1; x += ((x - I.x) / d) * 14; z += ((z - I.z) / d) * 14; } const sp = spec(id), n = (this.names.get(id + side) ?? 0) + 1; this.names.set(id + side, n); const s = this.w.add(id, side, SMALL.includes(sp) ? `${sp.name} ${n}` : sp.name, x, z, h); s.u = 4; s.lag = 1.15; s.ai = new AI(1.6, this.w.rng); return s; }
  private free(L: PShip[]) { for (const s of L) if (s.ai) { s.ai.order.to = null; s.ai.order.follow = null; s.ai.order.wait = false; } }
  /** Des amis surgissent à l'horizon, derrière `side`, vus depuis `c`. */
  private arrive(side: 0 | 1, ids: string[], c: PShip) { const E = this.up(1 - side), ex = E.reduce((a, s) => a + s.pos.x, 0) / (E.length || 1), ez = E.reduce((a, s) => a + s.pos.z, 0) / (E.length || 1), dx = c.pos.x - ex, dz = c.pos.z - ez, a = Math.hypot(dx, dz) > 20 ? Math.atan2(dx, dz) : this.rng.range(0, 6.28); return ids.map((id, i) => { const x = c.pos.x + Math.sin(a) * 470 + Math.cos(a) * (i - 1) * 80, z = c.pos.z + Math.cos(a) * 470 - Math.sin(a) * (i - 1) * 80; return this.put(side, id, x, z, Math.atan2(c.pos.x - x, -(c.pos.z - z))); }); }
  private end(side: 0 | 1 | null, title: string, text: string) { if (!this.over) this.over = { side, title, text }; }
  private get clock() { const m = Math.floor(this.time / 60), s = Math.floor(this.time % 60); return m ? `${m} min ${String(s).padStart(2, '0')}` : `${s} secondes`; }

  step(dt: number) {
    super.step(dt); if (this.over) return; const p = this.plan, h = p.side, e = (1 - h) as 0 | 1, a = this.lead, b = this.rival, t = this.time, A = captain(a), B = captain(b);
    this[p.theme](t, h, e); if (this.over) return;
    // Déroute : un camp brisé rompt le combat au lieu de se faire détruire jusqu'au dernier
    if (this.routed === null) for (const k of [0, 1] as const) { const mine = this.force(k), his = this.force(1 - k); if (t < 45 || mine > this.start[k] * 0.4 || his < mine * 1.7 || !mine) continue; if (k === h && (p.theme === 'carre' || (p.theme === 'convoi' && this.cargo.some(s => s.alive && !s.out)) || (p.theme === 'embuscade' && a.alive))) continue; this.rout(k); break; }
    if (this.routed !== null) { this.routT += dt; const k = this.routed, n = this.up(k); for (const s of n) if (!this.up(1 - k).some(o => o.pos.distanceTo(s.pos) < 380) || this.routT > 45) s.out = true; }
    if (!this.up(h).length || !this.up(e).length || this.routT > 14) { const win = (this.routed !== null ? 1 - this.routed : this.up(h).length ? h : e) as 0 | 1; this.close(win, A, B); } else if (t > LIMIT) this.end(null, 'Personne n’a gagné', `Après ${this.clock}, les deux flottes, épuisées, se séparent dans la brume.`);
  }
  private rout(k: 0 | 1) {
    this.routed = k; const n = this.up(k), E = this.up(1 - k), x = E.reduce((q, s) => q + s.pos.x, 0) / E.length, z = E.reduce((q, s) => q + s.pos.z, 0) / E.length; for (const s of n) if (s.ai) { const d = cross(s.pos.x, s.pos.z, x, z) || 1; s.ai.order.wait = false; s.ai.order.follow = null; s.ai.order.pace = 1; s.ai.order.to = { x: s.pos.x + ((s.pos.x - x) / d) * 2500, z: s.pos.z + ((s.pos.z - z) / d) * 2500 }; } this.say(k ? 'La marine du roi rompt le combat et prend la fuite !' : 'Les pirates rompent le combat et prennent la fuite !', 2, n[0] ?? null);
  }
  /** Fin par épuisement d'un camp : le texte dépend de l'histoire. */
  private close(win: 0 | 1, A: string, B: string) {
    const h = this.plan.side, ok = this.lead.alive, T = this.traitor, own = win === h;
    if (this.plan.theme === 'carre') this.end(win, own ? `${big1(A)} a tenu` : 'Le carré est tombé', own ? `Seul contre la meute, ${A} a tenu ${this.clock}.${this.phase > 1 ? ' Les secours sont arrivés à temps.' : ''}` : `${big1(A)} a résisté ${this.clock}${this.killsAt ? ` et emporté ${this.killsAt} ennemi${this.killsAt > 1 ? 's' : ''} avec lui` : ''}.`);
    else if (this.plan.theme === 'sauvetage') this.end(win, own && ok ? `${big1(A)} est sauvé` : own ? 'Trop tard' : 'Les secours ont échoué', own && ok ? `Après ${this.clock} de combat, le cercle est brisé et ${this.lead.name} est hors de danger.` : own ? `Les siens ont vaincu, mais ${this.lead.name} n’est plus.` : `${this.rival.alive ? `${big1(B)} garde sa proie. ` : ''}Personne n’a pu approcher ${this.lead.name} à temps.`);
    else if (this.plan.theme === 'embuscade') this.end(win, own ? 'Le piège se referme sur le chasseur' : 'L’embuscade a réussi', own ? `${big1(A)} a retourné l’embuscade ${Of(B)} en ${this.clock}.` : `${this.lead.name} n’ira pas plus loin.${this.rival.alive ? ` ${big1(B)} tient sa victoire.` : ''}`);
    else if (this.plan.theme === 'convoi') this.cargoEnd();
    else { const sold = T && T.side === win; this.end(win, `${CAMP[win]} l’emporte${win ? '' : 'nt'}`, T ? (sold ? `La trahison ${Of(captain(T))} a fait basculer la bataille${T.alive ? '. Il touchera son or.' : ', mais il n’en profitera pas.'}` : `Malgré la trahison ${Of(captain(T))}, son ancien camp a gagné.`) : `La bataille aura duré ${this.clock}.`); }
  }
  private cargoEnd() { if (this.routed === 1 - this.plan.side) for (const s of this.cargo) if (s.alive && !s.out) { s.out = true; this.saved++; } const n = this.cargo.length, k = this.saved, h = this.plan.side, won = k * 2 >= n, gold = this.gold && !this.gold.alive; this.end((won && !gold ? h : 1 - h) as 0 | 1, gold ? 'Le trésor est au fond' : k === n ? 'Le convoi est passé' : k ? 'Le convoi passe, à quel prix' : 'Le convoi est perdu', `${k} marchand${k > 1 ? 's' : ''} sur ${n} ${k > 1 ? 'ont' : 'a'} franchi le passage${gold ? `, mais l’or de ${this.gold!.name} est perdu` : ''}.`); }

  // ------- Les cinq genres d'histoires : ce qui se passe, et quand -------
  private embuscade(t: number, h: 0 | 1, e: 0 | 1) {
    const a = this.lead, b = this.rival; void e; if (!this.phase) { if (t > 6 && this.lines.length < 1) this.say(`Rien à l’horizon. ${a.name} poursuit sa route.`, 0, a); if (a.pos.z > 60 && !this.packs.some(s => s.hits) && t < 75) return; this.phase = 1; this.free(this.packs); for (const s of this.packs.slice(0, 3)) this.vows.set(s, { to: a, until: t + 90 }); this.say(`Toutes voiles dehors ! ${big1(captain(b))} surgit de derrière l’île.`, 2, b); const o = a.ai!.order; o.pace = 1; this.free(this.up(h).filter(s => s !== a)); if (this.rng.chance(0.45)) { this.free([a]); this.phase = 2; this.later(5, `${big1(captain(a))} refuse de fuir : il vire de bord et fait face.`, a); } else this.later(5, `${big1(captain(a))} force l’allure pour passer.`, a); return; }
    this.due(t); if (!a.alive) { if (this.phase < 3) { this.phase = 3; this.killsAt = t; } if (t - this.killsAt > 7) this.end((1 - h) as 0 | 1, 'L’embuscade a réussi', `${a.name} n’ira pas plus loin. ${b.alive ? `${big1(captain(b))} tient sa victoire` : `${big1(captain(b))} n’est plus là pour le voir`}. Tout s’est joué en ${this.clock}.`); } else if (this.phase === 1 && a.pos.z < -760) { a.out = true; this.say(`${a.name} est passé !`, 2, a); this.end(h, 'La proie s’échappe', `${big1(captain(a))} a forcé le passage en ${this.clock}.${b.alive ? ` ${big1(captain(b))} ne garde que la fumée.` : ''}`); }
  }
  private convoi(t: number, h: 0 | 1, e: 0 | 1) {
    const live = this.cargo.filter(s => s.alive && !s.out); this.due(t); if (!this.phase && t > 7) { this.phase = 1; this.say(`Voiles des deux côtés ! ${big1(captain(this.rival))} attaque le convoi.`, 2, this.rival); }
    if (this.phase === 1 && t > 42 && live.length > 1) { this.phase = 2; this.gold = this.rng.pick(live); for (const s of this.chiefs(e).slice(0, 2)) this.vows.set(s, { to: this.gold, until: t + 140 }); this.say(h ? `Un déserteur a parlé : tout l’or est à bord de ${this.gold.name} !` : `Le roi sait où est le butin : à bord de ${this.gold.name} !`, 1, this.gold); }
    for (const s of this.cargo) if (!s.out && s.alive && s.pos.z < -300) { s.out = true; this.saved++; this.say(s === this.gold ? `${s.name} passe avec tout l’or !` : `${s.name} est hors d’atteinte.`, s === this.gold ? 2 : 1, s); } else if (!s.alive && !this.lostC.has(s)) { this.lostC.add(s); this.say(s === this.gold ? `${s.name} est perdu, et l’or avec lui !` : `${s.name} est perdu.`, 2, s); }
    if (!live.length) { if (!this.killsAt) this.killsAt = t; else if (t - this.killsAt > 5) this.cargoEnd(); }
  }
  private lostC = new Set<PShip>();
  private trahison(t: number) { this.due(t); if (!this.phase && t > 8) { this.phase = 1; this.killsAt = this.rng.range(48, 80); this.say('Les deux lignes ouvrent le feu.', 1, this.lead); } if (this.phase === 1 && t > this.killsAt) { const s = this.turncoat(); if (s) { this.phase = 2; this.betray(s); this.start = [this.force(0), this.force(1)].map((v, i) => Math.max(v, this.start[i])); } else if (t > this.killsAt + 60) this.phase = 2; } }
  private carre(t: number, h: 0 | 1, e: 0 | 1) {
    const a = this.lead; this.due(t); this.killsAt = this.w.ships.reduce((n, s) => (s.side === e && !s.alive && !this.dead.has(s) ? (this.dead.add(s), n) : n), 0) + this.dead.size; if (!this.phase && t > 6) { this.phase = 1; this.say(`La meute se referme sur ${a.name}.`, 1, a); } if (this.phase === 1 && a.alive && a.health < 0.55 && !this.half) { this.half = true; this.say(`${a.name} est criblé de trous, mais ses canons répondent encore.`, 1, a); }
    if (this.phase === 1 && t > this.help && a.alive) { this.phase = 2; const T = this.troop(h, this.plan.lead), L = this.arrive(h, [T.mid(), T.mid(), T.small()], a); this.start[h] += L.reduce((n, s) => n + strength(s), 0); this.say(`Des voiles amies ! ${big1(captain(L[0]))} arrive à la rescousse.`, 2, L[0]); }
    if (!a.alive) { if (!this.fell) this.fell = t; else if (t - this.fell > 7) this.end(e, 'Le carré est tombé', `${big1(captain(a))} a résisté ${this.clock}${this.dead.size ? ` et emporté ${this.dead.size} ennemi${this.dead.size > 1 ? 's' : ''} avec lui` : ''}.${this.phase > 1 ? ' Les secours sont arrivés trop tard.' : ''}`); }
  }
  private dead = new Set<PShip>(); private half = false; private fell = 0;
  private sauvetage(t: number, h: 0 | 1, e: 0 | 1) {
    const a = this.lead; void h; this.due(t); if (this.packs[0].ai) for (const q of this.packs) if (q.ai?.order.to && this.phase < 2) q.ai.order.to = { x: a.pos.x, z: a.pos.z }; if (!this.phase && t > 7) { this.phase = 1; this.say(`${a.name} ne peut plus manœuvrer. Il se défend avec ce qui lui reste.`, 1, a); for (const s of this.chiefs(e).slice(0, 2)) this.vows.set(s, { to: a, until: t + 200 }); }
    if (this.phase < 2) for (const s of this.packs) if (s.alive && s.pos.distanceTo(a.pos) < 330) { this.phase = 2; this.free(this.packs); this.say(`${big1(captain(s))} arrive au contact. « Tenez bon ! »`, 2, s); for (const q of this.packs.slice(0, 2)) if (this.rival.alive) this.vows.set(q, { to: this.rival, until: t + 60 }); break; }
    if (!a.alive) { if (!this.fell) this.fell = t; else if (t - this.fell > 8) this.end(e, `${big1(captain(a))} est perdu`, `Les secours sont arrivés trop tard. ${a.name} a tenu ${this.clock}.`); }
  }
  private soon: { at: number; t: string; s: PShip }[] = [];
  private later(d: number, t: string, s: PShip) { this.soon.push({ at: this.time + d, t, s }); }
  private due(t: number) { for (const q of this.soon) if (q.at <= t && q.s.alive) this.say(q.t, 1, q.s); this.soon = this.soon.filter(q => q.at > t); }
}
