// Aventure, sorties hors histoire : aller vendre dans un port, délivrer les nôtres, défendre l'île ou la prison. Même format qu'un chapitre,
// donc mêmes règles en mer (sortie.ts). Leur issue ne fait pas avancer l'histoire ; ce qu'elles changent est réglé ici (`settled`).
import type { Chapter } from './chapitres';
import { HULLS, boat } from './chantier';
import { estate, settleIsle } from './domaine';
import { breakout, freed, heads } from './geole';
import { type IsleId, PORTS, type PortId, affairs, keepAffairs, rep } from './negoce';
import { HOME_R, type LieuId } from './monde';
import type { PShip } from './sim';
import { PORT, type Sortie, done } from './sortie';

/** Course vers un port, prison du roi, défense de la nôtre, bataille pour une île. */
export type CourseId = `vente:${PortId}` | 'evasion' | 'prison' | `ile:${IsleId}`;
export const isCourse = (id: string | undefined): id is CourseId => !!id && /^(vente:|ile:|evasion$|prison$)/.test(id);
export const courseOf = (id: string) => id.split(':') as [string, string?];
/** Navires du roi à la mesure du bateau du joueur, du plus petit au plus grand : on n'envoie jamais plus fort que lui, seulement plus nombreux. */
const FOES: [string, string][] = [['chaloupe', 'Chaloupe du roi'], ['lougre', 'Lougre du roi'], ['goelette', 'Goélette du roi'], ['henry', 'Henry'], ['nymph', 'Sea Nymph'], ['rose', 'HMS Rose'], ['lyme', 'HMS Lyme'], ['pearl', 'HMS Pearl'], ['swallow', 'HMS Swallow']];
const pick = (d: number) => FOES[Math.max(0, Math.min(FOES.length - 1, boat().hull + d))];
const SOFT = [2.3, 2.1, 1.9, 1.7, 1.6, 1.5, 1.45, 1.4, 1.35], SKILL = [7, 6.2, 5.6, 5, 4.6, 4.4, 4.2, 4, 3.9];
const foe = (S: Sortie, d: number, x: number, z: number, o: { name?: string; h?: number; wait?: boolean } = {}) => { const [id, n] = pick(d), k = boat().hull; return S.foe(id, o.name ?? n, x, z, o.h, { skill: SKILL[k], lag: 4.4 - k * 0.12, soft: SOFT[k], wait: o.wait }); };
const home = (S: Sortie) => { const h = S.home!; S.spot = { x: h.x, z: h.z, r: HOME_R, name: 'Notre île' }; };
/** Un point de mer assez profond, en partant de (x, z) vers le large. */
const wet = (S: Sortie, x: number, z: number) => { const L = S.w.land; if (!L.empty) for (let i = 0; i < 40 && L.depth(x, z) < 11; i++) { const l = Math.hypot(x, z) || 1; x -= (x / l) * 14; z -= (z / l) * 14; } return { x, z }; };
/** Là où l'on accoste. */ const dock = (S: Sortie, id: LieuId, name: string) => { const t = S.o.region.towns.find(q => q.id === id); return { x: t?.dock.x ?? 0, z: t?.dock.z ?? 0, r: 55, name }; };
const base = { hour: 10, weather: 'clair', diff: 0, twists: 3, chests: 0, news: '', talk: [], won: [], lost: [], fled: [], hull: 'chaloupe' } as const;
const mine = () => ({ ...base, talk: [], won: [], lost: [], fled: [], hull: HULLS[boat().hull].id });

function vente(p: PortId): Chapter {
  const P = PORTS[p], bad = P.watch && rep(p) < -0.5; let k = 0;
  return { ...mine(), id: `vente:${p}`, title: `Commerce : ${P.name}`, place: P.place, hour: bad ? 18.6 : [8, 11, 16][affairs().n % 3], intro: bad ? 'Ici, on n’aime pas les pirates : des espions du roi guettent l’entrée. Semez-les ou coulez-les, puis accostez.' : 'Accostez, vendez votre cargaison, et ramenez l’or au port. Si vous coulez, la cargaison et l’or sont perdus.', end: ['Bonne affaire', 'L’or des ventes est à l’abri dans votre trésor.'],
    stages: S => [
      { goal: `Accostez à ${P.name.replace(/^L’/, 'l’').replace(/^La /, 'la ')}`, start: S => { k = 0; S.spot = dock(S, P.place, P.name); if (bad) { const n = rep(p) < -1.5 ? 2 : 1; for (let i = 0; i < n; i++) { const q = wet(S, (S.twist - 1) * 150 + i * 90, 190 - i * 40); foe(S, -i - (n > 1 ? 1 : 0), q.x, q.z, { name: i ? 'Espion du roi' : 'Garde de Port-Doré' }); } S.say(['nine', 'On n’est pas les bienvenus. On les sème, on les coule, ou on revient avec une meilleure réputation.']); } else S.say(['nine', 'Serrez les voiles dans le cercle doré, et on accoste.']); }, step: (S, dt) => { k = S.unload(dt, 'accoster', 3, 200); }, done: S => k >= 1 && (S.o.market?.(p) ?? true) },
      { goal: 'Ramenez l’or au port', home: true, start: S => { k = 0; home(S); if ((S.loot.haul > 150 || bad) && S.twist !== 1) { const h = S.home!, l = Math.hypot(h.x, h.z), q = wet(S, S.me.pos.x + (h.x / l) * 420 + 130, S.me.pos.z + (h.z / l) * 420); const s = foe(S, -1, q.x, q.z, { name: 'Percepteur du roi' }); s.sail = 1; S.say(['nine', 'Quelqu’un a parlé. Un percepteur du roi nous attend sur le retour, et on a la cale pleine d’or.']); } else S.say(['nine', 'La mer est calme. On rentre compter les pièces.']); }, step: (S, dt) => { k = S.unload(dt, 'décharger', 3, PORT); }, done: () => k >= 1 },
    ] };
}
function evasion(): Chapter {
  let k = 0;
  return { ...mine(), id: 'evasion', title: 'Délivrer les nôtres', place: 'passe', hour: 22.4, weather: 'nuageux', keep: true, intro: `${heads(affairs().lost)} des nôtres sont enfermés sur un ponton, une vieille coque sans mâts, sous le fort de la Passe. On les embarque de nuit, et on rentre.`, end: ['Ils sont rentrés', 'Vos hommes reprennent leur place à bord à la prochaine sortie.'],
    stages: S => [
      { goal: 'Rangez-vous contre le ponton et embarquez les nôtres', start: S => { k = 0; const f = S.at(-650, 1180), q = wet(S, f.x, f.z), hulk = S.civil('goelette', 'Le ponton', q.x, q.z, 0.6, q, 0); hulk.ai = null; hulk.sail = hulk.set = 0; hulk.u = 0; hulk.guard = 0; /* ni cible, ni combattant */ hulk.out = true; for (const m of hulk.masts) { m.top = m.h * 0.12; for (const v of m.sails) v.ok = false; } for (const g of hulk.guns) g.ok = false; S.spot = { x: hulk.pos.x, z: hulk.pos.z, r: 60, name: 'Le ponton' }; const a = wet(S, hulk.pos.x + 130 * (S.twist - 1), hulk.pos.z + 150); foe(S, 0, a.x, a.z, { name: 'Garde du ponton' }); if (S.twist === 2) { const b = wet(S, hulk.pos.x - 190, hulk.pos.z + 60); foe(S, -2, b.x, b.z, { name: 'Ronde de nuit' }); } S.say(['nine', 'Ils sont là, dans cette vieille coque. Coulez le garde, ou attirez-le au loin et revenez sans lui.'], ['nine', 'Ne tirez pas sur le ponton : ce sont les nôtres, dedans.']); }, step: (S, dt) => { k = S.unload(dt, 'embarquer nos hommes', 9, 170); }, done: () => k >= 1 },
      { goal: 'Ramenez-les chez nous', home: true, start: S => { k = 0; home(S); const q = wet(S, S.me.pos.x + 260, S.me.pos.z + 230); foe(S, -1, q.x, q.z, { name: 'Alerte du fort' }); S.say(['nine', 'Tout le monde est à bord ! La cloche sonne, ils nous ont vus. On file !', 'panique']); }, step: (S, dt) => { k = S.unload(dt, 'débarquer', 3, PORT); }, done: () => k >= 1 },
    ] };
}
function prison(): Chapter {
  const n = heads(affairs().jail);
  return { ...mine(), id: 'prison', title: 'Ils viennent chercher leurs hommes', place: 'port', hour: 6.8, weather: 'nuageux', guard: true, from: 190, intro: `Le roi veut récupérer ses ${n} hommes. S’il débarque, vos cellules sont vides. La batterie du port tire avec vous.`, end: ['La prison a tenu', 'Le roi repart sans ses hommes. Il paiera peut-être la rançon, maintenant.'],
    stages: () => { const E: PShip[] = []; return [{ goal: 'Empêchez-les de débarquer', home: true, start: S => { const a = Math.PI + (S.twist - 1) * 0.6; for (let i = 0; i < 2 + (boat().hull > 3 ? 1 : 0); i++) { const b = a + (i - 0.5) * 0.3, q = wet(S, Math.sin(b) * 430, 60 - Math.cos(b) * 330); E.push(foe(S, i ? -2 : -1, q.x, q.z)); } S.marks = E; S.say(['nine', 'Les voilà ! Ils viennent pour la prison. Restez entre eux et le quai.']); }, step: S => { S.note = `Navires du roi : encore ${E.filter(s => !done(s)).length}`; const H = S.home!; if (E.some(s => !done(s) && S.dist(H, s) < 75)) { if (S.once('quai')) S.tell('Ils touchent le quai ! Chassez-les vite', 2); if (S.after('débarqués', 35)) S.end(false, 'Ils ont forcé la prison', `Les ${n} hommes du roi sont repartis avec lui.`); } }, done: () => E.length > 0 && E.every(done) }]; } };
}
function ile(id: IsleId): Chapter {
  const e = estate(id), back = affairs().isles[id].by === 1; let k = 0;
  return { ...mine(), id: `ile:${id}`, title: back ? `Reprendre ${e.name.replace(/^L/, 'l')}` : `Défendre ${e.name.replace(/^L/, 'l')}`, place: id, hour: [7.5, 13, 17.6][affairs().n % 3], weather: affairs().n % 2 ? 'nuageux' : 'clair', intro: back ? 'Le roi tient cette île et encaisse les loyers. Chassez ses navires, puis plantez votre pavillon.' : 'Le roi veut votre île. Chassez ses navires, puis montrez-vous au mouillage.', end: back ? ['L’île est à vous', 'Elle travaille pour vous à chaque sortie.'] : ['L’île reste à vous', 'Les loyers reprennent.'],
    stages: () => { const E: PShip[] = [], left = () => E.filter(s => !done(s)).length; return [
      { goal: 'Chassez les navires du roi', start: S => { for (let i = 0; i < 2; i++) { const q = wet(S, (S.twist - 1) * 90 + i * 110, 150 + i * 50); E.push(foe(S, i ? -2 : 0, q.x, q.z)); } S.marks = E; S.say(['nine', back ? 'Son pavillon sur notre caillou. On va corriger ça.' : 'Ils sont deux. On les chasse, et on garde l’île.']); }, step: S => { S.note = `Navires du roi : encore ${left()}`; }, done: () => E.length > 0 && !left() },
      { goal: 'Mouillez devant l’île pour planter votre pavillon', start: S => { k = 0; S.spot = dock(S, id, e.name); }, step: (S, dt) => { k = S.unload(dt, 'planter le pavillon', 5, 200); }, done: () => k >= 1 },
    ]; } };
}
/** Le chapitre d'une course ; nul si l'identifiant n'en est pas une. */
export function course(id: string): Chapter | null { if (!isCourse(id)) return null; const [k, a] = courseOf(id); return k === 'vente' ? vente(a as PortId) : k === 'ile' ? ile(a as IsleId) : k === 'evasion' ? evasion() : prison(); }

/** Ce que l'issue d'une course change à terre. `sunk` : notre navire a été perdu. */
export function settled(id: string, win: boolean, fled: boolean): string | null {
  const a = affairs(), [k, x] = courseOf(id); let t: string | null = null;
  if (k === 'evasion' && win) t = `${freed(a)} de nos hommes sont rentrés de prison. Ils reprennent leur place à bord.`;
  else if (k === 'prison') { if (win) { a.raid = null; for (const c of a.jail) c.t = 0; t = 'La prison a tenu. Le roi repart sans ses hommes.'; } else if (!fled) t = `Le roi a forcé la prison : ses ${breakout(a)} hommes sont repartis.`; }
  else if (k === 'ile') { const id = x as IsleId; if (win) { settleIsle(id, 0, a); t = `${estate(id).name} est à nous.`; } }
  keepAffairs(a); return t;
}
