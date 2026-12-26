// Mode pirate : or gagné en coulant ou en prenant des navires, et améliorations achetées pour les batailles suivantes.
// Rien n'est ajouté à la simulation : le butin observe les navires, et une amélioration n'est qu'une fiche de navire retouchée.
import './butin.css';
import type { Profile } from '../game/profile';
import { btn, h } from '../ui/dom';
import type { PShip } from './sim';
import type { PSpec } from './specs';

export type UpId = 'canons' | 'coque' | 'equipage';
/** Bourse du joueur, gardée dans son profil. */
export interface Purse { or: number; /** gagné depuis le début */ total: number; up: Record<UpId, number> }

// ------- Réglages : tout l'équilibre du butin est ici -------
/** Prix de chaque niveau. */
export const COST = [300, 600, 1000, 1600, 2400];
export const LOOT = {
  /** valeur d'un navire : base, par canon, et par force au carré */ base: 10, gun: 2.5, tier: 15,
  /** ce que rapporte sa perte : coulé, pavillon baissé, pris à l'abordage */ coulé: 1, rendu: 1.5, pris: 2,
  /** part des dégâts qui fait du navire la prise du joueur ; en dessous, il touche `aid` ; sans y avoir touché, `fleet` */ mine: 0.4, aid: 0.5, fleet: 0.1,
  /** prime de victoire, et facteur général, par difficulté */ win: 250, diff: [0.8, 1, 1.3], /** flottes de géants : chaque navire vaut très cher, la bataille ne doit pas rapporter plus */ giants: 0.35,
};
/** Effet d'un niveau. */
const STEP = { reload: 0.05, /** boulets plus lourds */ cal: 0.06, hull: 0.04, men: 0.06, pump: 0.1 }; /** niveaux d'équipage qui donnent chacun une équipe de charpentiers en plus */ const CARPENTERS = [2, 4];
const pc = (k: number) => `${Math.round(k * 100)} %`;
/** `say` : effets du niveau `n`, nom et valeur. */
export const UPS: Record<UpId, { name: string; say: (n: number) => [string, string][] }> = {
  canons: { name: 'Canons', say: n => [['Rechargement', `−${pc(n * STEP.reload)}`], ['Poids des boulets', `+${pc(n * STEP.cal)}`]] },
  coque: { name: 'Coque renforcée', say: n => [['Dégâts subis', `−${pc(n * STEP.hull)}`]] },
  equipage: { name: 'Équipage', say: n => [['Marins', `+${pc(n * STEP.men)}`], ['Pompes', `+${pc(n * STEP.pump)}`], ['Équipes de charpentiers', `+${CARPENTERS.filter(k => n >= k).length}`]] },
};
/** « Marins +6 % → +12 % » : ce que l'on a, puis ce qu'on achète ; une ligne sans effet ni changement est omise. */
const effects = (id: UpId, n: number, more: boolean) => { const now = UPS[id].say(n), next = UPS[id].say(more ? n + 1 : n); return now.flatMap(([k, a], i) => { const b = next[i][1]; return a === b ? (/[1-9]/.test(a) ? [`${k} ${a}`] : []) : [`${k} ${n && /[1-9]/.test(a) ? `${a} → ` : ''}${b}`]; }); };
const IDS = Object.keys(UPS) as UpId[];

export const purse = (p: Profile): Purse => { const b = p.butin; return (p.butin = { or: b?.or ?? 0, total: b?.total ?? 0, up: { canons: 0, coque: 0, equipage: 0, ...b?.up } }); };
export const price = (b: Purse, id: UpId): number | null => COST[b.up[id]] ?? null;
/** Achète le niveau suivant ; faux si l'or manque ou si tout est déjà pris. */
export function buy(b: Purse, id: UpId) { const c = price(b, id); if (c === null || b.or < c) return false; b.or -= c; b.up[id]++; return true; }
/** Valeur d'un navire, arrondie à 5 pièces. */
export const worth = (s: PSpec) => Math.round((LOOT.base + LOOT.gun * 2 * s.guns.reduce((a, b) => a + b.n, 0) + LOOT.tier * (s.tier ?? 0) ** 2) / 5) * 5;
/** Fiche du navire une fois amélioré. Même identifiant : maquettes et ponts en cache restent valables. */
export const tuned = (s: PSpec, up: Purse['up']): PSpec => ({ ...s, reload: s.reload * (1 - STEP.reload * up.canons), crew: Math.round(s.crew * (1 + STEP.men * up.equipage)), pump: s.pump * (1 + STEP.pump * up.equipage), teams: s.teams + CARPENTERS.filter(k => up.equipage >= k).length });

interface Watch { strain: number; crew: number; rig: number; mine: number; all: number; /** déjà payé, en part de la valeur */ paid: number; alive: boolean }
export type Kind = 'coulé' | 'rendu' | 'pris';
export interface Gain { ship: PShip; kind: Kind; or: number; /** prise du joueur, coup de main, ou navire laissé à la flotte */ how: 'prise' | 'aide' | 'flotte' }

/** Butin d'une bataille. */
export class Butin {
  won = { prises: 0, aides: 0, flotte: 0, victoire: 0 }; /** navires pris ou coulés par le joueur */ count = 0; onGain: ((g: Gain) => void) | null = null;
  private seen = new Map<PShip, Watch>(); private own: PShip | null = null; private closed = false; private k: number;
  constructor(public purse: Purse, diff: number, private save: () => void = () => {}, private giants = false) { this.k = LOOT.diff[diff] ?? 1; }
  get sum() { return this.won.prises + this.won.aides + this.won.flotte + this.won.victoire; }
  /** Le joueur prend la barre de `s`. Les améliorations équipent le navire choisi au départ, et lui seul. */
  fit(s: PShip) {
    const up = this.purse.up; if (!this.own) { const full = s.crew / s.spec.crew; this.own = s; s.spec = tuned(s.spec, up); s.crew = Math.round(s.spec.crew * full); for (const g of s.guns) g.cal *= 1 + STEP.cal * up.canons; }
    if (s === this.own) s.guard *= 1 - STEP.hull * up.coque;
  }
  private pay(n: number, where: keyof Butin['won']) { const v = Math.max(1, Math.round(n * this.k)); this.won[where] += v; this.purse.or += v; this.purse.total += v; return v; }
  /** À appeler à chaque image avec les navires présents et celui du joueur : répartit les dégâts, puis paie quand un navire du roi est perdu. */
  step(ships: PShip[], me: PShip | null) {
    if (this.closed) return; let paid = false;
    for (const s of ships) {
      let q = this.seen.get(s); if (!q) { if (s.side !== 1) continue; this.seen.set(s, (q = { strain: s.strain, crew: s.crew, rig: s.rig, mine: 0, all: 0, paid: 0, alive: true })); }
      if (q.paid >= LOOT.pris) continue;
      if (q.alive) { const rig = s.rig, d = Math.max(0, s.strain - q.strain) / (s.spec.L * 5) + Math.max(0, q.crew - s.crew) / s.spec.crew + 0.4 * Math.max(0, q.rig - rig); q.strain = s.strain; q.crew = s.crew; q.rig = rig; if (d > 0) { q.all += d; if (s.sunkBy === me) q.mine += d; } }
      const kind: Kind | null = s.side === 0 ? 'pris' : s.struck ? 'rendu' : s.lost ? 'coulé' : null; if (!kind || (!q.alive && kind !== 'pris')) continue;
      q.alive = false; const part = q.all > 0 ? q.mine / q.all : 0, how = part >= LOOT.mine ? 'prise' : part > 0.02 ? 'aide' : 'flotte', rate = LOOT[kind] - q.paid; q.paid = kind === 'pris' ? LOOT.pris : LOOT[kind]; if (rate <= 0) continue;
      const or = this.pay(worth(s.spec) * (this.giants ? LOOT.giants : 1) * rate * (how === 'prise' ? 1 : LOOT[how === 'aide' ? 'aid' : 'fleet']), how === 'prise' ? 'prises' : how === 'aide' ? 'aides' : 'flotte'); if (how === 'prise' && rate === LOOT[kind]) this.count++; paid = true; this.onGain?.({ ship: s, kind, or, how });
    }
    if (paid) this.save();
  }
  /** Fin de la bataille : prime de victoire, une seule fois. L'or gagné est gardé même en cas de défaite. */
  close(win: boolean) { if (this.closed) return; this.closed = true; if (win) this.pay(LOOT.win, 'victoire'); this.save(); }
  /** Résumé pour l'écran de fin ; `shop` ouvre les améliorations. */
  recap(shop: () => void): HTMLElement {
    const w = this.won, row = (n: string, v: number) => v > 0 && h('div', {}, h('span', {}, n), h('b', {}, `+${v}`));
    return h('div.butin', {}, h('div.gain', {}, row(`Vos prises (${this.count})`, w.prises), row('Coups de main', w.aides), row('Part de la flotte', w.flotte), row('Prime de victoire', w.victoire), h('div.tot', {}, h('span', {}, 'Or en caisse'), h('b', {}, String(this.purse.or)))), btn(IDS.some(id => { const c = price(this.purse, id); return c !== null && c <= this.purse.or; }) ? 'Améliorer mon bateau' : 'Voir les améliorations', shop));
  }
}
/** Chantier : l'or en caisse et les trois améliorations. `redraw` reconstruit l'écran après un achat. */
export function shipyard(b: Purse, save: () => void, redraw: () => void): HTMLElement {
  return h('div.butin.fld', {}, h('div.caisse', {}, h('span.lab', {}, 'Améliorations'), h('b', { 'aria-label': `${b.or} pièces d’or` }, `${b.or} or`)), ...IDS.map(id => {
    const u = UPS[id], n = b.up[id], c = price(b, id), ok = c !== null && b.or >= c;
    return h('div.up', {}, h('div', {}, h('b', {}, u.name), h('span.pips', { role: 'img', 'aria-label': `niveau ${n} sur ${COST.length}` }, ...COST.map((_, i) => h('i' + (i < n ? '.on' : '')))), ...effects(id, n, c !== null).map(t => h('small', {}, t))), c === null ? h('em', {}, 'Au maximum') : btn(`${c} or`, () => { if (buy(b, id)) { save(); redraw(); } }, { disabled: !ok, className: ok ? 'ok' : '', 'aria-label': `${u.name}, niveau ${n + 1}, ${c} pièces d’or` }));
  }), h('small.dim', {}, 'Elles équipent le bateau que vous choisissez au départ. Si vous le perdez, le suivant est un bateau ordinaire. Un navire qui se rend rapporte plus qu’un navire coulé.'));
}
