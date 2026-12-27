// Mode pirate, saga : ce qui survit à une guerre totale. Chaque navire des deux camps garde son équipage : les survivants
// s'aguerrissent, les morts sont remplacés par des recrues. Aucun affichage ici (equipage.ts), aucune règle de combat (sim.ts lit `drill` et `stout`).
import type { Rescue } from './sauvetage';
import type { PShip, PWorld } from './sim';
import type { Tally } from './stats';
import type { WorkId } from './travaux';
import { spend } from './tresor';

/** Réglages. */
export const SAGA = {
  /** batailles survécues au bout desquelles un marin ne progresse plus */ top: 5,
  /** marins repêchés quand leur navire coule, et quand il explose ou part en morceaux */ rescue: 0.7, blast: 0.25,
  /** effets d'un équipage au sommet : rechargement, dispersion et pertes en moins, réparations en plus */ load: 0.2, aim: 0.25, spare: 0.15, mend: 0.3,
  /** solidité gagnée par un navire resté à flot `top` batailles */ hull: 0.18,
  /** journal de bord : batailles gardées */ log: 40, /** tombes gardées par camp */ graves: 30,
};
/** Coffres d'un objectif rempli, selon la réussite (0 à 1). */
export const bounty = (k: number) => Math.round(k * 3);
export const RANKS = ['Novices', 'Matelots', 'Aguerris', 'Vétérans', 'Loups de mer', 'Légendes'];
export const ROLES = ['Second', 'Maître canonnier', 'Charpentier', 'Timonier', 'Chirurgien', 'Gabier', 'Cuisinier', 'Mousse'];
/** Une figure du bord : nom, rôle (indice de ROLES), batailles survécues. */
export interface Figure { n: string; r: number; b: number }
/** Un revenu : d'où il vient, combien. */
export interface Gain0 { why: string; n: number }
/** Un navire et son équipage. */
export interface Unit {
  /** modèle (specs) */ id: string; name: string; /** batailles de suite à flot */ b: number; /** batailles en tout, navires perdus, marins morts */ all: number; lost: number; dead: number; /** ennemis mis hors de combat */ sunk: number;
  /** marins par batailles survécues, de 0 à SAGA.top ; les figures en font partie */ men: number[]; fig: Figure[];
}
/** Des marins : par batailles survécues, dont les figures. */
export interface Crowd { men: number[]; fig: Figure[] }
export interface Camp { u: Record<string, Unit>; /** coffres rapportés à l'île */ chests: number; /** pièces d'or à dépenser, ouvrages bâtis (travaux.ts) */ gold: number; built: string[]; /** navire où se trouve l'équipage du joueur, et ses anciens restés à terre faute de place */ aboard?: string; /** or de la dernière bataille, et ouvrages bâtis avec : le roi (royaume.ts), le joueur (chantier.ts) */ last?: { gains: Gain0[]; built: WorkId[] }; shore?: Crowd; dead: number; sunk: number; /** grands navires vaincus par ce camp : nom, nombre de fois */ prizes: Record<string, number>; /** dernières figures tombées */ graves: Grave[] }
/** Une tombe : nom, navire, batailles survécues, numéro de la bataille fatale. */
export interface Grave { n: string; s: string; b: number; at: number }
/** Une bataille au journal de bord. `win` : 1 victoire, -1 défaite, 0 rentré au port. */
export interface Deed { n: number; at: number; ship: string; win: number; t: number; /** navires du roi mis hors de combat par le joueur, plus grosse prise */ mine: number; prize: string; /** navires perdus par camp */ lost: [number, number]; chests: number; /** navires perdus : nom, camp, par qui */ fell?: [string, number, string][] }
export interface Saga { v: 1; n: number; wins: number; camps: [Camp, Camp]; log: Deed[]; /** grands navires pris ou coulés par le joueur : nom, nombre */ mine: Record<string, number>; }

const camp = (): Camp => ({ u: {}, chests: 0, gold: 0, built: [], dead: 0, sunk: 0, prizes: {}, graves: [] });
export const freshSaga = (): Saga => ({ v: 1, n: 0, wins: 0, camps: [camp(), camp()], log: [], mine: {} });
/** L'île, l'or et l'équipage de l'aventure. L'ancienne sauvegarde de la guerre totale, `merdefer.pirate.saga`, reste intacte et ne sert plus. */
const KEY = 'merdefer.pirate.aventure.saga'; let kept: Saga | null = null;
/** La saga gardée sur cet appareil. */
export function saga(): Saga {
  if (kept) return kept; const d = freshSaga();
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j?.v === 1) return (kept = { ...d, ...j, camps: [{ ...camp(), ...j.camps?.[0] }, { ...camp(), ...j.camps?.[1] }] }); } catch { /* illisible ou stockage bloqué : saga neuve */ }
  return (kept = d);
}
export function keepSaga(s: Saga = saga()) { kept = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* stockage bloqué : elle dure le temps de la page */ } }

/** Pièces d'or dans un coffre rapporté. */
export const COFFER = 100;
/** Prix d'un tentacule de Kraken, en pièces d'or. */
export const PRICE = 500;
/** Vend des tentacules gardés par tresor.ts. Faux, et rien ne change, s'il n'y en a pas assez. */
export function sell(n: number): boolean { if (!spend('tentacule', n)) return false; const s = saga(); s.camps[0].gold += n * PRICE; keepSaga(s); return true; }

// ------- Équipages -------
const FIRST = [['Jean', 'Mary', 'Yann', 'Anne', 'Gaspard', 'Diego', 'Lucas', 'Moïse', 'Kofi', 'Rosa', 'Erwan', 'Baptiste', 'Tom', 'Inès', 'Marin', 'Joss'], ['Henri', 'Charles', 'William', 'Louis', 'Edmond', 'Georges', 'Philippe', 'Arthur', 'Edward', 'Augustin', 'James', 'Étienne', 'Hugues', 'Robert', 'Victor', 'Thomas']];
const LAST = [['le Borgne', 'Sans-Peur', 'Bras-de-Fer', 'la Tempête', 'Trois-Doigts', 'le Rouge', 'Barbe-Rousse', 'Mille-Sabords', 'le Balafré', 'Dent-d’Or', 'Pied-Léger', 'la Poudre', 'Gros-Sel', 'le Corbeau', 'Vent-Debout', 'Jambe-de-Bois', 'le Chanceux', 'Tape-Dur'], ['de Vaubrun', 'Harding', 'de Kersaint', 'Blackwood', 'de Montreuil', 'Fairfax', 'Lancaster', 'du Plessis', 'Whitmore', 'de Rochebrune', 'Ashby', 'Delorme', 'Pemberton', 'de Lisle', 'Hawthorne', 'Beaumont', 'Carlisle', 'd’Estrée']];
type Rand = () => number;
const one = <T,>(L: T[], r: Rand) => L[Math.min(L.length - 1, Math.floor(r() * L.length))];
/** Un nom dont personne à bord ne porte déjà le prénom ni le surnom. */
function baptize(side: number, L: Figure[], r: Rand) { const free = (N: string[], has: (n: string, x: string) => boolean) => N.filter(x => !L.some(f => has(f.n, x))), A = free(FIRST[side], (n, x) => n.startsWith(x + ' ')), B = free(LAST[side], (n, x) => n.endsWith(' ' + x)); return `${one(A.length ? A : FIRST[side], r)} ${one(B.length ? B : LAST[side], r)}`; }
/** Figures à bord : deux sur une chaloupe, huit sur un grand navire. */
const faces = (crew: number) => (crew < 40 ? 2 : crew < 100 ? 4 : crew < 200 ? 6 : 8);
export function recruit(id: string, name: string, side: number, crew: number, r: Rand): Unit {
  const fig: Figure[] = []; for (let i = 0; i < faces(crew); i++) fig.push({ n: baptize(side, fig, r), r: i, b: 0 }); const men = Array(SAGA.top + 1).fill(0); men[0] = crew;
  return { id, name, b: 0, all: 0, lost: 0, dead: 0, sunk: 0, men, fig };
}
const heads = (u: { men: number[] }) => u.men.reduce((a, n) => a + n, 0);
/** Ce qu'apporte une expérience de 0 à 1, en pour cent gagnés. */
export const perks = (k: number): [string, number][] => [['Précision', SAGA.aim], ['Recharge', SAGA.load], ['Réparations', SAGA.mend], ['Hommes épargnés', SAGA.spare]].map(([l, v]) => [l as string, Math.round((v as number) * k * 100)]);
/** Expérience de l'équipage, 0 à 1. */
export function drill(u: Unit) { const n = heads(u); return n ? u.men.reduce((a, k, i) => a + k * i, 0) / n / SAGA.top : 0; }
/** Grade de l'équipage : indice de RANKS. */
export const rank = (u: Unit) => Math.min(RANKS.length - 1, Math.round(drill(u) * SAGA.top));
/** Solidité du navire, 0 à 1. */
export const stout = (u: Unit) => Math.min(1, u.b / SAGA.top);
/** Ce qui est arrivé à un équipage pendant la bataille. */
export interface Fate { u: Unit; dead: number; fallen: Figure[]; /** figures arrivées en remplacement */ fresh: Figure[]; before: number; after: number; lost: boolean }
/** Une bataille de plus : `alive` marins sont revenus. Le hasard choisit les morts ; les autres gagnent une bataille, des recrues comblent les trous. */
export function age(u: Unit, side: number, alive: number, lost: boolean, r: Rand): Fate {
  const before = rank(u), all = heads(u), live = Math.max(0, Math.min(all, Math.round(alive))), dead = all - live, p = all ? dead / all : 0, top = SAGA.top; let left = dead; const fallen: Figure[] = [], stay: Figure[] = [], pool = [...u.men];
  for (const f of u.fig) { const c = Math.min(top, f.b); if (pool[c] > 0) pool[c]--; if (left > 0 && r() < p) { fallen.push(f); u.men[c] = Math.max(0, u.men[c] - 1); left--; } else stay.push(f); }
  /* `pool` : les marins sans nom. On y prend les morts restants, chaque ancienneté selon son nombre */
  for (let sum = pool.reduce((a, n) => a + n, 0); left > 0 && sum > 0; left--, sum--) { let k = r() * sum, i = 0; while (i < top && (k -= pool[i]) >= 0) i++; while (!pool[i]) i = (i + top) % (top + 1); pool[i]--; u.men[i]--; }
  /* plus que des figures à bord : elles sont touchées à leur tour */ while (left > 0 && stay.length) { const f = stay.splice(Math.floor(r() * stay.length), 1)[0]; fallen.push(f); u.men[Math.min(top, f.b)]--; left--; }
  u.men[top] += u.men[top - 1]; for (let i = top - 1; i > 0; i--) u.men[i] = u.men[i - 1]; u.men[0] = dead; for (const f of stay) f.b++;
  const fresh: Figure[] = []; u.fig = u.fig.map(f => { if (!fallen.includes(f)) return f; const q = { n: baptize(side, [...stay, ...fallen, ...fresh], r), r: f.r, b: 0 }; fresh.push(q); return q; });
  u.all++; u.dead += dead; u.b = lost ? 0 : u.b + 1; if (lost) u.lost++; return { u, dead, fallen, fresh, before, after: rank(u), lost };
}

// ------- L'équipage du joueur le suit -------
/** Prend dans `pool` de quoi armer un navire de `crew` marins, les plus anciens d'abord ; des recrues complètent. `rest` : les anciens restés à terre. */
function board(pool: Crowd, side: number, crew: number, r: Rand): { on: Crowd; rest: Crowd } {
  const top = SAGA.top, lvl = (f: Figure) => Math.min(top, f.b), n = faces(crew), old = [...pool.fig].sort((a, b) => b.b - a.b).filter((f, i, L) => L.findIndex(q => q.n === f.n) === i) /* deux homonymes : un seul garde son nom */, go = old.slice(0, n), stay = old.slice(n), on = Array(top + 1).fill(0) as number[], rest = [...pool.men];
  for (const f of go) { on[lvl(f)]++; rest[lvl(f)]--; } let need = crew - go.length; for (let k = top; k >= 0 && need > 0; k--) { const t = Math.min(need, Math.max(0, rest[k] - stay.filter(f => lvl(f) === k).length)); on[k] += t; rest[k] -= t; need -= t; } on[0] += need;
  /* chacun garde son rôle s'il est libre */ const slot = Array<Figure | undefined>(n), left: Figure[] = []; for (const f of go) if (f.r < n && !slot[f.r]) slot[f.r] = f; else left.push(f); const fig: Figure[] = [];
  for (let i = 0; i < n; i++) { const f = slot[i] ?? left.shift(); if (f) fig.push({ ...f, r: i }); else { fig.push({ n: baptize(side, [...go, ...fig], r), r: i, b: 0 }); } } /* une figure recrutée compte parmi les novices du bord */ const novices = fig.filter(f => !f.b).length; if (on[0] < novices) { let d = novices - on[0]; on[0] = novices; for (let k = 1; k <= top && d > 0; k++) { const t = Math.min(d, on[k] - fig.filter(f => lvl(f) === k).length); if (t > 0) { on[k] -= t; rest[k] += t; d -= t; } } }
  /* les novices en trop repartent */ rest[0] = 0; return { on: { men: on, fig }, rest: { men: rest, fig: stay.filter(f => f.b > 0) } };
}
/** L'équipage du joueur monte à bord du navire `name` ; celui qui s'y trouvait prend sa place sur l'ancien. Sur le même navire, les anciens restés à terre remplacent des recrues. */
export function embark(g: Saga, id: string, name: string, crew: number, r: Rand = Math.random): Unit {
  const c = g.camps[0], from = c.u[c.aboard ?? g.log[g.log.length - 1]?.ship ?? '']; let to = c.u[name]; if (!to || to.id !== id || heads(to) !== crew) { /* le même bateau, agrandi : il garde son histoire */ const was = to; to = c.u[name] = recruit(id, name, 0, crew, r); if (was) Object.assign(to, { b: was.b, all: was.all, lost: was.lost, dead: was.dead, sunk: was.sunk }); } const shore = c.shore ?? { men: Array(SAGA.top + 1).fill(0) as number[], fig: [] }, moved = from && from !== to; c.aboard = name; if (!moved && !heads(shore)) return to;
  const crowd = moved ? from : to, mine = board({ men: crowd.men.map((n, i) => n + shore.men[i]), fig: [...crowd.fig, ...shore.fig] }, 0, crew, r); if (moved) { const theirs = board(to, 0, heads(from), r).on; from.men = theirs.men; from.fig = theirs.fig; } to.men = mine.on.men; to.fig = mine.on.fig; c.shore = mine.rest; return to;
}
/** L'équipage tel qu'il sera à bord, sans rien changer, et les anciens qui attendent à terre. */
export function boarding(id: string, name: string, crew: number, g: Saga = saga()): { u: Unit; ashore: number } { const c = g.camps[0], q = { ...g, camps: [JSON.parse(JSON.stringify(c)) as Camp, g.camps[1]] as [Camp, Camp] }, u = embark(q, id, name, crew); return { u, ashore: q.camps[0].shore ? heads(q.camps[0].shore) : 0 }; }

// ------- Une bataille -------
interface Entry { s: PShip; u: Unit; side: 0 | 1 }
/** Fin de bataille : ce que le bilan raconte. */
export interface Tale0 { fates: Map<PShip, Fate>; deed: Deed; /** par camp : morts, survivants, grades gagnés */ dead: [number, number]; live: [number, number]; up: [number, number]; /** repêchés en mer, sur PC */ saved?: [number, number] }
/** Lie les navires d'une guerre totale à leurs équipages. */
export class Muster {
  list: Entry[] = []; tale: Tale0 | null = null; private seen = new Map<string, number>();
  constructor(private g: Saga, private w: PWorld, private r: Rand = Math.random, /** navire du joueur : son équipage l'y suit */ me: PShip | null = null) {
    if (me) embark(g, me.spec.id, me.name, me.spec.crew, r);
    for (const s of w.ships) this.enlist(s);
  }
  /** Un navire entre en jeu avec son équipage gardé. Chasseurs rivaux et brûlots n'en ont pas. */
  enlist(s: PShip) {
    if (s.side > 1 || (s as { fuse?: number | null }).fuse != null || this.list.some(e => e.s === s)) return; const g = this.g, seen = this.seen, side = s.side as 0 | 1, k0 = s.name, c = (seen.get(side + k0) ?? 0) + 1; seen.set(side + k0, c); const key = c > 1 ? `${k0} ${c}` : k0, U = g.camps[side].u; let u = U[key]; if (!u || u.id !== s.spec.id || heads(u) !== s.spec.crew) u = U[key] = recruit(s.spec.id, s.name, side, s.spec.crew, this.r); this.list.push({ s, u, side }); s.drill = drill(u); s.stout = stout(u);
  }
  of(s: PShip) { return this.list.find(e => e.s === s)?.u ?? null; } /** camp de départ */ camp(s: PShip) { return this.list.find(e => e.s === s)?.side ?? s.side; }
  /** Marins qui reviennent : ceux qui sont debout et les blessés ; repêchés en partie si le navire a sombré. Un équipage abordé puis pris est perdu en partie aussi. */
  static back(s: PShip, side: number, /** repêchage visible, sur PC : on compte les hommes un par un */ rescue: Rescue | null = null) { const q = s.side === side ? rescue?.back(s) : null; if (q != null) return q; const n = Math.min(s.spec.crew, s.crew + s.hurtMen); if (s.broken) return s.spec.crew * SAGA.blast; if (s.side !== side) return s.spec.crew * SAGA.rescue * 0.5; if (s.struck) return n; return s.lost ? n * SAGA.rescue : n; }
  /** Écrit la bataille dans la saga, une seule fois. `loot` : coffres en plus pour les pirates (objectif rempli). `fled` : rentré au port, sans vainqueur. */
  settle(T: Tally, win: boolean, me: PShip, loot = 0, fled = false): Tale0 {
    if (this.tale) return this.tale; const g = this.g, fates = new Map<PShip, Fate>(), dead: [number, number] = [0, 0], live: [number, number] = [0, 0], up: [number, number] = [0, 0], lost: [number, number] = [0, 0], got: [number, number] = [loot, 0];
    const own = g.camps[0].built; for (const { s, u, side } of this.list) { const gone = !s.alive || s.side !== side, home = Muster.back(s, side, this.w.rescue), /* le phare guide les naufragés */ f = age(u, side, gone && !side && own.includes('phare') ? home + (s.spec.crew - home) * 0.5 : home, gone, this.r); if (!side && own.includes('manoir')) { /* les recrues sont formées à terre */ const k = Math.max(0, Math.min(Math.floor(u.men[0] / 2), u.men[0] - u.fig.filter(q => !q.b).length)); u.men[0] -= k; u.men[1] += k; f.after = rank(u); } u.sunk += T.ships.get(s)?.sunk.length ?? 0; fates.set(s, f); dead[side] += f.dead; live[side] += s.spec.crew - f.dead; if (f.after > f.before) up[side]++; if (gone) { lost[side]++; /* un grand navire perdu laisse un coffre au vainqueur */ if ((s.spec.tier ?? 0) >= 3) got[1 - side]++; if ((s.spec.tier ?? 0) >= 2) { const Z = g.camps[1 - side].prizes; Z[u.name] = (Z[u.name] ?? 0) + 1; } } const G = g.camps[side].graves; for (const q of f.fallen) if (q.b) G.push({ n: q.n, s: u.name, b: q.b, at: g.n + 1 }); G.splice(0, G.length - SAGA.graves); }
    if (!fled) got[win ? 0 : 1] += 2; for (const k of [0, 1] as const) { const c = g.camps[k]; c.chests += got[k]; c.gold += got[k] * COFFER; c.dead += dead[k]; c.sunk += lost[1 - k]; }
    const P = T.mine.sunk.filter(o => o.side === 1), best = [...P].sort((a, b) => b.guns - a.guns)[0]; for (const o of P) if (o.tier >= 2) g.mine[o.name] = (g.mine[o.name] ?? 0) + 1;
    g.n++; if (win) g.wins++; const deed: Deed = { n: g.n, at: Date.now(), ship: me.name, win: win ? 1 : fled ? 0 : -1, t: Math.round(T.time), mine: P.length, prize: best?.name ?? '', lost, chests: got[0], fell: T.outs.filter(o => o.side < 2).slice(0, 24).map(o => [o.name, o.side, o.mine ? me.name : o.by ?? 'la mer'] as [string, number, string]) }; g.log.push(deed); if (g.log.length > SAGA.log) g.log.shift();
    return (this.tale = { fates, deed, dead, live, up, saved: this.w.rescue?.saved });
  }
}
