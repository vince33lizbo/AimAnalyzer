// Aventure, îles à acheter : elles rapportent à chaque sortie. Le roi achète aussi, et vient prendre les nôtres ; on peut lui reprendre les siennes.
import { type Affairs, type GoodId, type IsleId, affairs, caisses, keepAffairs } from './negoce';
import { keepSaga, saga } from './saga';

export interface Estate { id: IsleId; name: string; desc: string; cost: number; /** pièces par sortie */ rent: number; /** une caisse par sortie */ makes: GoodId | null; /** chapitre à partir duquel elle est à vendre */ from: number }
export const ESTATES: Estate[] = [
  { id: 'mouettes', name: 'La Roche aux Mouettes', desc: 'Un caillou, une crique, et un alambic.', cost: 350, rent: 20, makes: 'rhum', from: 2 },
  { id: 'crique', name: 'La Crique Noire', desc: 'Les contrebandiers restent, et vous versent une part.', cost: 800, rent: 45, makes: 'soie', from: 5 },
  { id: 'os', name: 'L’Île aux Os', desc: 'Des épaves pleines de bijoux, et des Harponneurs pour les garder.', cost: 1400, rent: 60, makes: 'bijoux', from: 8 },
];
export const estate = (id: IsleId) => ESTATES.find(e => e.id === id)!;
export const DOMAINE = { /** chance, à chaque sortie, que le roi vise une de nos îles */ covet: 0.16, notice: 3, /** le roi achète une île libre quand il a cet excédent */ spare: 1.5, buys: 0.12, /** dernier chapitre de répit */ calm: 5 };
/** Les nôtres. */ export const ours = (a = affairs()) => ESTATES.filter(e => a.isles[e.id].by === 0);
export function buy(id: IsleId): boolean { const a = affairs(), e = estate(id), c = saga().camps[0]; if (a.isles[id].by !== -1 || c.gold < e.cost) return false; c.gold -= e.cost; a.isles[id] = { by: 0, siege: null }; keepSaga(); keepAffairs(a); return true; }
/** Une bataille autour de l'île a décidé à qui elle est. */
export function settleIsle(id: IsleId, by: 0 | 1, a = affairs()) { a.isles[id] = { by, siege: null }; keepAffairs(a); }
/** Loyers, convoitises, achats du roi. Rend les pièces touchées par le joueur. */
export function harvest(at: number, luck: () => number, a: Affairs = affairs()): number {
  const S = saga(), [us, king] = S.camps; let got = 0;
  for (const e of ESTATES) { const o = a.isles[e.id], n = e.name.replace(/^L’/, 'l’').replace(/^La /, 'la '); if (o.by < 0) continue; if (o.by === 1) { king.gold += e.rent; continue; } if (o.siege !== null && --o.siege <= 0) { a.isles[e.id] = { by: 1, siege: null }; a.news.push(`Le roi a pris ${n}. Elle travaille pour lui, maintenant. On peut la reprendre.`); continue; } if (o.siege === null) { /* une île menacée ne rapporte plus rien */ us.gold += e.rent; got += e.rent; if (e.makes) a.stock[e.makes]++; } }
  if (at > DOMAINE.calm) { const L = ESTATES.filter(e => a.isles[e.id].by === 0 && a.isles[e.id].siege === null), busy = ESTATES.some(e => a.isles[e.id].siege !== null); if (L.length && !busy && a.raid === null && luck() < DOMAINE.covet) { const e = L[Math.floor(luck() * L.length) % L.length]; a.isles[e.id].siege = DOMAINE.notice; a.news.push(`Des voiles du roi devant ${e.name.replace(/^L’/, 'l’').replace(/^La /, 'la ')}. Si on n’y va pas, elle est à lui dans ${DOMAINE.notice} sorties.`); }
    const free = ESTATES.find(e => a.isles[e.id].by === -1 && e.from + 3 <= at && king.gold > e.cost * DOMAINE.spare); if (free && luck() < DOMAINE.buys) { king.gold -= free.cost; a.isles[free.id] = { by: 1, siege: null }; a.news.push(`Le roi vient d’acheter ${free.name.replace(/^L’/, 'l’').replace(/^La /, 'la ')}. Il a fait plus vite que nous.`); } }
  keepSaga(S); keepAffairs(a); return got;
}
export const yields = (e: Estate) => `${e.rent} pièces${e.makes ? ` et ${caisses(1, e.makes).replace('1 caisse', 'une caisse')}` : ''} à chaque sortie`;
