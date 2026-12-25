// Réglages : bouton de mesure de la fluidité, avancement et tableau de résultats.
import type { Game } from '../game/game';
import type { Quality } from '../render/engine';
import { MEASURE_V } from '../game/profile';
import { type Report, measure } from '../game/bench';
import { app } from './view'; import { btn, h } from './dom';
export const QNAME: Record<Quality, string> = { bas: 'Basse', moyen: 'Moyenne', haut: 'Haute', ultra: 'Ultra' };
let last: Report | null = null;
/** Texte à copier pour donner le résultat à quelqu'un d'autre. */
export const plain = (r: Report) => [`Mer de fer, mesure de fluidité. Carte graphique : ${r.card}`, ...r.rows.map(x => `${QNAME[x.q]} : ${Math.round(x.fps)} images/s, ${Math.round(x.low)} dans les moments lents ; calcul en ${x.w}×${x.h} ; processeur ${x.cpu.toFixed(1)} ms, carte ${x.gpu.toFixed(1)} ms ; ${x.calls} ordres de dessin, ${(x.tris / 1e6).toFixed(1)} M de triangles`), ...(r.parts?.length ? [`Détail de la carte en Moyenne : ${r.parts.map(([n, t]) => `${n} ${t.toFixed(1)} ms`).join(', ')}`] : []), `Qualité conseillée : ${QNAME[r.best]}`].join('\n');
/** `menu` : écran masqué pendant la mesure ; `redraw` : réaffiche les réglages. */
export function benchField(g: Game, menu: HTMLElement, redraw: () => void): HTMLElement {
  const S = g.profile.settings, run = async () => {
    let off = false, bad = ''; const bar = h('b'), name = h('span', {}, 'Mise en place de la bataille…'), keys = (e: KeyboardEvent) => { e.stopImmediatePropagation(); e.preventDefault(); if (e.code === 'Escape') off = true; };
    const box = h('div#bench', { role: 'status' }, h('div', {}, h('strong', {}, 'Mesure de la fluidité'), name, h('div.b', {}, bar), btn('Arrêter', () => (off = true)))); app.append(box); menu.style.visibility = 'hidden'; addEventListener('keydown', keys, true);
    try { const r = await measure(g, (p, q) => { bar.style.width = `${Math.round(p * 100)}%`; if (q) name.textContent = `Grande bataille en qualité ${QNAME[q].toLowerCase()}`; }, () => off); if (r) { last = r; S.measured = r.best; S.measuredV = MEASURE_V; g.applySettings(S.quality === 'auto'); } } catch (e) { console.error(e); bad = 'La mesure n’a pas pu aller au bout.'; }
    removeEventListener('keydown', keys, true); box.remove(); menu.style.visibility = ''; redraw(); if (bad) g.say(bad, true);
  };
  const r = last, copy = btn('Copier le résultat', () => { void navigator.clipboard?.writeText(plain(r!)).then(() => (copy.textContent = 'Copié'), () => (copy.textContent = 'Copie refusée par le navigateur')); });
  return h('div.fld', {}, h('span.lab', {}, 'Fluidité'), h('div.chips', {}, btn(r ? 'Mesurer de nouveau' : 'Mesurer la fluidité', () => void run()), r && S.quality !== 'auto' && S.quality !== r.best && btn(`Passer en ${QNAME[r.best]}`, () => { S.quality = r.best; g.applySettings(true); redraw(); }), r && copy),
    r ? h('table', { style: 'margin:8px 0' }, h('tr', {}, h('th', {}, 'Qualité'), h('th', {}, 'Images par seconde'), h('th', {}, 'Moments lents')), ...r.rows.map(x => h('tr', {}, h('td', {}, QNAME[x.q] + (x.q === r.best ? ' (conseillée)' : '')), h('td.num', {}, String(Math.round(x.fps))), h('td.num', {}, String(Math.round(x.low)))))) : null,
    h('p.dim', { style: 'margin:6px 0' }, r ? (r.smooth ? `Votre appareil tient bien la qualité ${QNAME[r.best].toLowerCase()} en grande bataille.` : `Votre appareil peine en grande bataille : la qualité ${QNAME[r.best].toLowerCase()} est le meilleur compromis.`) + ' Le réglage automatique part maintenant de cette qualité.' : 'Une grande bataille est jouée à chaque qualité, pendant une quarantaine de secondes en tout, pour trouver celle qui convient à votre appareil. Votre partie n’est pas touchée.'));
}
