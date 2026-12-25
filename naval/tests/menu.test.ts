import { beforeEach, expect, test } from 'vitest';
import { SHOWN, type Mode } from '../src/game/session';
import { Game } from '../src/game/game';
import { clearGame, loadGame, saveGame } from '../src/game/profile';
const saved = () => Game.prototype.saved.call(null as unknown as Game);
beforeEach(() => clearGame());
test('seuls les modes demandés sont proposés', () => { expect([...SHOWN]).toEqual(['guerre', 'campagne']); });
test('une sauvegarde d’un mode retiré est gardée sans être proposée', () => {
  expect(saved()).toBe(null); for (const m of ['guerre', 'campagne'] as Mode[]) { saveGame({ v: 1, c: { mode: m } }); expect(saved()).toBe(m); }
  for (const m of ['survie', 'escarmouche', 'bataille', 'commandement', 'simulation'] as Mode[]) { saveGame({ v: 1, c: { mode: m } }); expect(saved()).toBe(null); expect(loadGame().c.mode).toBe(m); }
});
