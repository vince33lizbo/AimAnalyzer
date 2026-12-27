// Un bateau intact ne chavire jamais tout seul en virant : seuls l'eau embarquée, un choc ou la tempête le retournent.
import { expect, test } from 'vitest';
import { place } from '../src/pirate/bout';
import { HULLS, PART_IDS, fit } from '../src/pirate/chantier';
test('barre à fond, toutes voiles dehors : aucun bateau de l’aventure ne se retourne', () => {
  const bad: string[] = []; for (const [k, q] of HULLS.entries()) for (const lvl of k < 3 ? [0, 5] : [5]) for (let j = 0; j < 4; j++) {
    const P = place({ ship: q.id, fight: 'guerre', diff: 0, hour: 7.6, weather: 'nuageux', isles: false, seed: 3 + j }, null), w = P.w, s = w.add(q.id, 0, 'a', 0, 0, w.windTo + j * 0.8); fit(s, { name: '', hull: k, up: Object.fromEntries(PART_IDS.map(p => [p, lvl])) as never }); s.u = 5; s.sail = 1; let max = 0;
    for (let i = 0; i < 20 * 25 && !s.lost; i++) { s.helm = i < 60 ? 0 : (j & 1 ? 1 : -1) * (j < 2 || Math.sin(i * 0.09) > 0 ? 1 : -1); if (i > 60 && i % 80 === 0) s.kick += (j & 1 ? 1 : -1) * (s as unknown as { mass: number }).mass * 0.6; P.env.step(0.05); w.advance(0.05); w.events.length = w.notes.length = 0; max = Math.max(max, Math.abs(s.roll)); } if (s.lost || max > 0.9) bad.push(`${q.id} niveau ${lvl} essai ${j} gîte ${max.toFixed(2)}${s.lost ? ' chaviré' : ''}`);
  } expect(bad).toEqual([]);
}, 90000);
