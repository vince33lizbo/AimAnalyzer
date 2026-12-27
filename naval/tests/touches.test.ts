import { describe, expect, test } from 'vitest';
import { DEFAULT_KEYS } from '../src/game/profile';
import { FIXED, SHIP, table } from '../src/pirate/touches';
const acts = (K: Record<string, string>, map?: string) => [...table(K, map).values()].sort(), all = [...SHIP.map(a => DEFAULT_KEYS[a]), ...Object.keys(FIXED)].sort();
describe('touches du mode pirate', () => {
  test('réglages d’origine : chaque touche porte une seule action, sur AZERTY comme ailleurs', () => { for (const m of ['KeyM', 'Semicolon']) { expect(acts(DEFAULT_KEYS, m)).toEqual(all); expect(table(DEFAULT_KEYS, m).get(m)).toBe('Semicolon'); expect(table(DEFAULT_KEYS, m).get('KeyN')).toBe('KeyN'); } });
  test('une touche changée dans les réglages gagne, l’action chassée garde une touche libre', () => { for (const a of SHIP) for (const f of [...Object.keys(FIXED), 'KeyJ', 'KeyL']) { const K = { ...DEFAULT_KEYS, [a]: f }, T = table(K); expect(T.get(f)).toBe(DEFAULT_KEYS[a]); expect(acts(K)).toEqual(all); } });
  test('même en changeant tout, aucune action ne se perd', () => { const K = { ...DEFAULT_KEYS, plus: 'KeyN', moins: 'KeyB', gauche: 'KeyG', droite: 'KeyX', feu: 'KeyR', viseur: 'KeyO' }; expect(acts(K)).toEqual(all); });
});
