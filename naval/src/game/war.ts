// Guerre totale : deux flottes complètes organisées en corps, un état-major par camp, des renforts et une issue.
import { type Ship } from '../sim/ship';
import { SHIPS } from '../sim/specs';
import { type Group, spent } from '../sim/ai';
import type { Track } from '../sim/world';
import { clamp, dist2d, lerp, sat } from '../sim/core';
import { MAPS } from './maps';
import type { Session } from './session';
export type Force = 'escadre' | 'flotte' | 'armada';
export type Role = 'avant' | 'ligne' | 'aeronaval' | 'flottille' | 'sousmarins' | 'logistique' | 'renfort';
export const ROLES: Record<Role, string> = { avant: 'Avant-garde', ligne: 'Ligne de bataille', aeronaval: 'Groupe aéronaval', flottille: 'Flottille rapide', sousmarins: 'Sous-marins', logistique: 'Train de flotte', renfort: 'Renforts' };
interface Order { name: string; desc: string; corps: [Role, string[]][]; reserve: string[][] }
export const FORCES: Record<Force, Order> = {
  escadre: { name: 'Escadres', desc: '12 navires par camp, puis 4 en renfort.', corps: [['avant', ['destroyer', 'fregate', 'fregate', 'corvette']], ['ligne', ['cuirasse', 'croiseur', 'destroyer']], ['aeronaval', ['porteavions', 'destroyer', 'soutien']], ['flottille', ['corvette']], ['sousmarins', ['ssk']]], reserve: [['croiseur', 'destroyer', 'fregate', 'corvette']] },
  flotte: { name: 'Flottes entières', desc: '22 navires par camp, puis 10 en renfort.', corps: [['avant', ['destroyer', 'destroyer', 'fregate', 'fregate', 'corvette']], ['ligne', ['cuirasse', 'cuirasse', 'croiseur', 'croiseur', 'destroyer']], ['aeronaval', ['porteavions', 'croiseur', 'destroyer', 'fregate']], ['flottille', ['corvette', 'corvette', 'patrouilleur', 'patrouilleur']], ['sousmarins', ['sna', 'ssk']], ['logistique', ['amphibie', 'soutien']]], reserve: [['croiseur', 'destroyer', 'destroyer', 'fregate', 'corvette'], ['cuirasse', 'croiseur', 'destroyer', 'fregate', 'fregate']] },
  armada: { name: 'Armadas', desc: '32 navires par camp, puis 14 en renfort. Pour machines puissantes.', corps: [['avant', ['destroyer', 'destroyer', 'destroyer', 'fregate', 'fregate', 'corvette', 'corvette']], ['ligne', ['cuirasse', 'cuirasse', 'cuirasse', 'croiseur', 'croiseur', 'croiseur', 'destroyer', 'destroyer']], ['aeronaval', ['porteavions', 'porteavions', 'croiseur', 'destroyer', 'fregate', 'fregate']], ['flottille', ['corvette', 'corvette', 'corvette', 'patrouilleur', 'patrouilleur', 'patrouilleur']], ['sousmarins', ['sna', 'ssk']], ['logistique', ['amphibie', 'transport', 'soutien']]], reserve: [['cuirasse', 'croiseur', 'destroyer', 'destroyer', 'fregate', 'corvette', 'corvette'], ['cuirasse', 'croiseur', 'croiseur', 'destroyer', 'destroyer', 'fregate', 'fregate']] },
};
/** Place de chaque corps dans le dispositif : à droite (dx), vers l'ennemi (dz), en mètres. `reach` : distance de combat relative, plus elle est petite plus le corps serre l'ennemi. */
const PLACE: Record<Role, { dx: number; dz: number; reach: number; sp: number }> = { avant: { dx: -350, dz: 1150, reach: 0.5, sp: 460 }, ligne: { dx: 200, dz: 0, reach: 0.62, sp: 520 }, aeronaval: { dx: 600, dz: -2500, reach: 1, sp: 700 }, flottille: { dx: 2300, dz: 800, reach: 0.42, sp: 440 }, sousmarins: { dx: -2400, dz: 900, reach: 1, sp: 1400 }, logistique: { dx: -1600, dz: -3100, reach: 1, sp: 650 }, renfort: { dx: 0, dz: -3600, reach: 0.5, sp: 480 } };
const HOME: Record<string, Role> = { porteavions: 'aeronaval', cuirasse: 'ligne', croiseur: 'ligne', destroyer: 'avant', fregate: 'avant', corvette: 'flottille', patrouilleur: 'flottille', sna: 'sousmarins', ssk: 'sousmarins', amphibie: 'logistique', transport: 'logistique', soutien: 'logistique' };
export const civil = (s: Ship) => s.spec.id === 'transport' || s.spec.id === 'soutien' || s.spec.id === 'amphibie';
/** Axes de bataille propres à la guerre totale, quand ceux de la carte placent une flotte contre la terre. */
const AXIS: Partial<Record<string, { A: { x: number; z: number }; B: { x: number; z: number } }>> = { base: { A: { x: 8700, z: 8200 }, B: { x: -8700, z: 8200 } }, offshore: { A: { x: 0, z: 9000 }, B: { x: 0, z: -9000 } } };
/**
 * Correction de la difficulté en guerre totale. Les écarts réglés pour un duel, multipliés par vingt navires,
 * décidaient seuls de la bataille : ils sont resserrés ici pour que l'issue dépende du combat.
 */
const EVEN = [{ mine: 1, foe: 1.1, dc: 1.1 }, { mine: 0.95, foe: 1.1, dc: 1.1 }, { mine: 1, foe: 1, dc: 1 }, { mine: 1, foe: 0.95, dc: 1 }];
export interface Front { start: number; value: number; reserve: number; next: number; inbound: number }
/** Valeur militaire : coût et état de la coque ; un bâtiment sans munitions compte pour moitié. */
const value = (s: Ship) => s.spec.cost * (0.35 + 0.65 * s.integrity) * (spent(s) ? 0.5 : 1);
export class War {
  /** Suivi de chaque camp : valeur engagée, réserves restantes. */
  front: [Front, Front]; force: Order; private t = 0; private dir: [{ x: number; z: number }, { x: number; z: number }]; /** point d'appui de chaque flotte : 2,7 km du milieu au plus, pour un contact rapide sur toutes les cartes */ private base: [{ x: number; z: number }, { x: number; z: number }];
  constructor(private S: Session, saved?: any) {
    const c = S.c, M = AXIS[c.map] ?? MAPS[c.map]; this.force = FORCES[(c.force ?? 'flotte') as Force] ?? FORCES.flotte; const L = Math.hypot(M.B.x - M.A.x, M.B.z - M.A.z); this.dir = [{ x: (M.B.x - M.A.x) / L, z: (M.B.z - M.A.z) / L }, { x: (M.A.x - M.B.x) / L, z: (M.A.z - M.B.z) / L }]; const mx = (M.A.x + M.B.x) / 2, mz = (M.A.z + M.B.z) / 2, h = Math.min(L / 2, 2700); this.base = this.dir.map(d => ({ x: mx - d.x * h, z: mz - d.z * h })) as typeof this.base;
    this.front = saved?.front ?? [0, 1].map(() => ({ start: 0, value: 0, reserve: this.force.reserve.length, next: 0, inbound: 0 })) as [Front, Front]; S.w.samBonus = S.w.samBonus.map(v => v * 0.62); S.w.fatal = 1.6; const E = EVEN[c.diff]; S.w.accuracy = [S.w.accuracy[0] * E.mine, S.w.accuracy[1] * E.foe]; S.w.dcRate[1] *= E.dc; if (!saved) this.deploy();
  }
  private place(side: number, role: Role, ids: string[], grp: number, player = -1, u = 8): Ship[] {
    const S = this.S, O = this.base[side], d = this.dir[side], P = PLACE[role], h = Math.atan2(d.x, -d.z), out: Ship[] = []; let cx = O.x + d.x * P.dz - d.z * P.dx, cz = O.z + d.z * P.dz + d.x * P.dx; if (role === 'renfort') [cx, cz] = this.behind(side as 0 | 1);
    ids.forEach((id, i) => { const k = Math.ceil(i / 2) * (i % 2 ? -1 : 1), q = Math.floor(i / 5), [x, z] = this.S.spot(cx - d.z * k * P.sp - d.x * (Math.abs(k) * P.sp * 0.45 + q * 600), cz + d.x * k * P.sp - d.z * (Math.abs(k) * P.sp * 0.45 + q * 600), SHIPS[id].T + (SHIPS[id].hull.sub ? 60 : 14)); const sub = SHIPS[id].hull.sub; out.push(S.spawn({ id, side, grp, x, z, h, u: sub ? 4 : u, dive: sub ? 90 : 0, key: i === player ? 'joueur' : undefined })); });
    const g = S.w.ai.groups.get(grp)!; g.role = role; g.name = ROLES[role]; g.reach = P.reach; g.spacing = P.sp; g.hold = true; g.posture = role === 'logistique' ? 'transit' : 'attaque'; g.formation = role === 'aeronaval' ? 'ecran' : role === 'ligne' ? 'colonne' : 'ligne'; g.wx = cx + d.x * 4000; g.wz = cz + d.z * 4000; return out;
  }
  /** Les renforts débouchent juste derrière la ligne amie, hors de portée immédiate de l'adversaire. */
  private behind(side: 0 | 1): [number, number] { const w = this.S.w, d = this.dir[side], M = w.ships.filter(s => s.side === side && s.alive && !civil(s) && !s.isSub), E = w.ships.filter(s => s.side !== side && s.alive && !s.isSub); let x = this.base[side].x, z = this.base[side].z; if (M.length) { x = z = 0; for (const s of M) { x += s.pos.x / M.length; z += s.pos.z / M.length; } } const lat = (this.S.rng.chance(0.5) ? 1 : -1) * 2000; for (let r = 2000; r < 14000; r += 600) { const X = x - d.x * r - d.z * lat, Z = z - d.z * r + d.x * lat; if (E.every(s => Math.hypot(s.pos.x - X, s.pos.z - Z) > 4200)) return [X, Z]; } return [x - d.x * 5000, z - d.z * 5000]; }
  private deploy() {
    const S = this.S, id = S.c.ship, role = HOME[id] ?? 'avant'; let me: Ship | null = null;
    for (const side of [0, 1]) { this.force.corps.forEach(([r, ids], i) => { const L = [...ids]; let pl = -1; if (!side && r === role) { pl = L.indexOf(id); if (pl < 0) { L.unshift(id); pl = 0; } } const g = side * 20 + i + 1, out = this.place(side, r, L, g, pl); if (pl >= 0) { me = out[pl]; } }); if (!side && !me) { me = this.place(0, role, [id], 15, 0)[0]; } }
    S.setPlayer(me!); if (S.w.pace > 1) for (const s of S.w.ships) if (s.spec.air?.chasseur) for (let i = 0; i < 4; i++) { /* patrouille déjà en l'air : le combat aérien commence tout de suite */ const f = s.fwd, a = S.w.addAir('chasseur', s, s.pos.x + f.x * 900 - f.z * (i - 1.5) * 260, 650 + i * 60, s.pos.z + f.z * 900 + f.x * (i - 1.5) * 260, s.heading); a.tx = s.pos.x + f.x * 2500; a.tz = s.pos.z + f.z * 2500; s.air.chasseur!--; }
    for (const side of [0, 1] as const) { const V = this.sum(side); this.front[side].start = this.front[side].value = V; }
    S.obj('flotte', 'Anéantir la flotte ennemie'); S.obj('pa', 'Mettre leur porte-avions hors de combat', { opt: true }); S.obj('pa0', 'Garder un porte-avions à flot', { opt: true }); if (this.rig) S.obj('boree', 'Garder la plateforme Borée debout', { opt: true });
    S.radio('Amiral Delorme', 'À toutes les unités : la flotte de Kessler est devant nous, au complet. Personne ne se dérobe. Engagez à volonté.', 2); S.radio('Central', (this.rig ? 'Borée est au milieu de la bataille : ne les laissez pas la raser. ' : 'L’avant-garde prend le contact. ') + 'Vous pouvez passer d’un bâtiment à l’autre quand vous voulez.', 6);
  }
  /** Plateforme géante de Borée, au centre de la carte. */
  private get rig() { return this.S.w.sites.find(s => s.kind === 'plateforme' && s.size >= 3); }
  private sum(side: number) { return this.S.w.ships.reduce((a, s) => a + (s.side === side && s.alive ? value(s) : 0), 0); }
  /** Bâtiments de combat de surface encore en ligne (hors porte-avions et soutien). */
  private fighters(side: number) { return this.S.w.ships.filter(s => s.side === side && s.alive && !s.isSub && !civil(s) && s.spec.id !== 'porteavions').length; }
  count(side: number) { return this.S.w.ships.filter(s => s.side === side && s.alive).length; }
  /** Part de la valeur de combat encore à flot (0 à 1 et plus avec les renforts). */
  part(side: 0 | 1) { return this.front[side].value / Math.max(1, this.front[side].start); }
  private known(side: number) { const w = this.S.w; return [...w.tracks[side].values()].filter(t => t.kind === 'surface' && w.ship(t.id)?.alive); }
  tick(dt: number) {
    const S = this.S, w = S.w; if ((this.t -= dt) > 0) return; this.t = 5;
    for (const side of [0, 1] as const) { const F = this.front[side]; F.value = this.sum(side); this.staff(side); const i = this.force.reserve.length - F.reserve, need = i === 0 ? 0.66 : 0.4, at = 200 + i * 200; if (F.reserve > 0 && !F.inbound && (this.part(side) < need || w.time > at)) { F.inbound = w.time + 40; if (side === 0) S.radio('Amiral Delorme', 'Tenez bon. Une division de renfort arrive par l’arrière dans moins d’une minute.'); } if (F.inbound && w.time >= F.inbound) { F.inbound = 0; F.reserve--; const L = this.place(side, 'renfort', this.force.reserve[i], side * 20 + 10 + i, -1, 11); if (side === 0) { S.radio('Central', `Renforts en vue : ${L.length} bâtiments ouvrent le feu.`); for (const s of L) S.outfit(s); } else S.radio('Central', 'Nouveaux échos derrière leur ligne : l’ennemi reçoit des renforts.'); } }
    const cv = (d: number) => w.ships.some(s => s.side === d && s.alive && s.spec.id === 'porteavions'); if (!cv(1)) S.once('cv1', true, () => { S.ok('pa'); S.radio('Central', 'Leur porte-avions coule ! Le ciel est à nous.'); }); if (!cv(0)) S.once('cv0', true, () => { S.ko('pa0'); S.radio('Amiral Delorme', 'Nous avons perdu le porte-avions. Les appareils en vol n’ont plus de pont.'); });
    for (const [k, p, a, b] of [['m1', 0.75, 'Leur flotte plie. Continuez à presser.', 'Nos pertes montent. Resserrez les rangs.'], ['m2', 0.45, 'L’ennemi a perdu plus de la moitié de sa flotte.', 'Il nous reste moins de la moitié de la flotte. Chaque navire compte.']] as [string, number, string, string][]) { if (this.part(1) < p && this.front[1].reserve < this.force.reserve.length) S.once('e' + k, true, () => S.radio('Amiral Delorme', a)); if (this.part(0) < p) S.once('a' + k, true, () => S.radio('Amiral Delorme', b)); }
    const R = this.rig; if (R) { if (R.dead) S.once('rig', true, () => { S.ko('boree'); S.radio('Amiral Delorme', 'Borée s’effondre ! Faites-les payer.'); }); else if (R.hp < R.max * 0.5) S.once('rigm', true, () => S.radio('Central', 'Borée est en feu. Repoussez les navires qui la bombardent !')); }
    this.verdict(cv(0));
  }
  /**
   * Issue de la bataille. Une flotte sans réserve rompt quand elle est trop affaiblie face à l'autre ;
   * l'exigence monte avec la durée, si bien qu'aucune bataille ne s'éternise. Le camp du joueur tient un peu plus longtemps.
   */
  private verdict(cv0: boolean) {
    const S = this.S, w = S.w, F0 = this.fighters(0), F1 = this.fighters(1), v0 = this.front[0].value, v1 = this.front[1].value;
    const limit = (side: 0 | 1, t: number) => (side ? lerp(0.35, 1, sat((t - 720) / 780)) : lerp(0.14, 1, sat((t - 900) / 900)));
    const dry = (side: 0 | 1) => !this.front[side].reserve && !this.front[side].inbound;
    if (!w.ships.some(s => s.side === 0 && s.alive)) { S.lose('Toute votre flotte est au fond.'); return; }
    if (dry(1)) {
      const crushed = F1 === 0 || this.part(1) < (this.part(0) > 0.45 ? 0.3 : 0.2) || (F1 <= 3 && F0 >= 4 && F0 >= F1 * 2.5 && this.part(1) < 0.5); // une poignée de navires encerclés se rend : pas de chasse interminable
      if (crushed || v1 < v0 * limit(1, w.time)) { S.ok('flotte'); S.ok('pa'); if (this.rig && !this.rig.dead) S.ok('boree'); if (cv0) S.ok('pa0'); S.win(this.count(1) ? 'La flotte ennemie est brisée. Les derniers bâtiments amènent leur pavillon.' : 'La flotte ennemie est anéantie.'); return; }
      if (v1 < v0 * limit(1, w.time + 150)) S.once('flotte1', true, () => S.radio('Amiral Delorme', 'Leur ligne vacille. Encore un effort et ils rompent.'));
    }
    if (dry(0)) {
      if (v0 < v1 * limit(0, w.time)) { S.lose('Votre flotte est brisée. L’amiral Delorme ordonne le repli.'); return; }
      if (v0 < v1 * limit(0, w.time + 150)) S.once('flotte0', true, () => S.radio('Amiral Delorme', 'Nous ne tiendrons plus longtemps à ce rythme. Coulez un grand bâtiment, ou je devrai ordonner le repli.'));
    }
  }
  /** État-major : donne à chaque corps un but d'après ce que son camp détecte réellement. */
  private staff(side: 0 | 1) {
    const S = this.S, w = S.w, K = this.known(side), d = this.dir[side], O = this.base[side], E = this.base[1 - side], last = !this.front[side].reserve && !this.front[side].inbound && (this.fighters(side) < 5 || this.part(side) < 0.4), H = w.terrain.size / 2 - 2200, set = (g: Group, x: number, z: number) => { g.wx = clamp(x, -H, H); g.wz = clamp(z, -H, H); };
    const val = (t: Track) => w.ship(t.id)!.spec.cost;
    for (const [id, g] of w.ai.groups) {
      if (g.side !== side) continue; const M = w.ships.filter(s => s.side === side && s.group === id && s.alive); if (!M.length) continue; let x = 0, z = 0; for (const s of M) { x += s.pos.x / M.length; z += s.pos.z / M.length; } const c = { x, z }; if (g.user) continue;
      const near = K.length ? K.reduce((a, b) => (dist2d(a, c) < dist2d(b, c) ? a : b)) : null; if (last && g.role !== 'logistique' && g.role !== 'sousmarins') { g.posture = 'attaque'; g.reach = Math.min(g.reach ?? 0.5, 0.45); set(g, near?.x ?? E.x, near?.z ?? E.z); continue; } // dernier carré : plus de réserve, tout le monde charge
      switch (g.role as Role) {
        case 'aeronaval': case 'logistique': { // reste derrière la ligne, à bonne distance de la plus proche menace
          const L = w.ships.filter(s => s.side === side && s.alive && ['ligne', 'avant'].includes(w.ai.groups.get(s.group)?.role ?? '')); let bx = O.x, bz = O.z; if (L.length) { bx = bz = 0; for (const s of L) { bx += s.pos.x / L.length; bz += s.pos.z / L.length; } } g.posture = near && dist2d(near, c) < 3500 ? 'repli' : 'transit'; set(g, bx - d.x * 3200, bz - d.z * 3200); break; }
        case 'sousmarins': { const T = K.filter(t => val(t) > 1200).sort((a, b) => dist2d(a, c) - dist2d(b, c))[0]; if (T) set(g, T.x, T.z); else set(g, E.x - d.x * -1800 + d.z * 2600, E.z - d.z * -1800 - d.x * 2600); break; }
        case 'flottille': { const R = this.rig; if (side === 1 && R) { /* elle vient raser la plateforme */ for (const s of M) if (s.brain && (s.brain.target === R.id || !R.dead)) { s.brain.order = R.dead ? 'libre' : 'attaquer'; s.brain.target = R.dead ? 0 : R.id; } if (!R.dead) { set(g, R.pos.x, R.pos.z); break; } } const T = K.filter(t => dist2d(t, c) < 26000).sort((a, b) => w.ship(a.id)!.integrity * dist2d(a, c) - w.ship(b.id)!.integrity * dist2d(b, c))[0]; if (T) set(g, T.x, T.z); else set(g, E.x - d.z * 3600, E.z + d.x * 3600); break; }
        default: if (near) set(g, near.x, near.z); else set(g, E.x, E.z);
      }
    }
  }
  save() { return { front: this.front }; }
}
/** Bâtiment ami dont le joueur peut prendre la passerelle. */
export const canCommand = (s: Ship) => s.side === 0 && s.alive && !!s.brain;
/** Intérêt d'un bâtiment pour la relève : armé, valide, proche. Les unités de soutien passent en dernier. */
export const rankShip = (s: Ship, from?: { x: number; z: number }) => (spent(s) ? -5000 : 0) + (civil(s) ? -3000 : 0) + Math.min(2600, s.spec.cost) * (0.3 + 0.7 * s.integrity) - (from ? dist2d(s.pos, from) * 0.09 : 0);
