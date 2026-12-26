import { expect, test } from 'vitest';
import { World } from '../src/sim/world';
const sea = { wind: 4, windDir: 1, swell: 0.4, swellDir: 0.4, swellLen: 120 }, DT = 1 / 30;
/** Le navire du joueur et un ennemi sans défense, à la distance et au relèvement voulus. */
function duel(id: string, d: number, a = 0.8, seed = 1) {
  const w = new World({ sea, vis: 30000, seed, skill: 0.6 }); w.oceanEvery = 10; w.pace = 2; w.hands = true; const p = w.addShip(id, 0, 'P', '1', 0, 0, 0), e = w.addShip('destroyer', 1, 'E', '2', Math.sin(a) * d, -Math.cos(a) * d, 1); w.playerId = p.id; e.autoDefense = false; p.radarOn = true;
  if (p.isSub) { p.pos.y = -14; p.depthCmd = 14; } for (const W of e.weapons) W.ammo = 0; e.chaff = 0; p.autoGuns = false; for (let t = 0; t < 3; t += DT) w.step(DT); w.events.length = 0; const L = p.weapons.filter(W => W.w.kind === 'ssm'); return { w, p, e, L };
}
const hit = (id: string, d: number, a: number) => { const { w, p, e, L } = duel(id, d, a), err = w.launch(p, L[0], e.id); if (err) return err; const m = w.missiles.find(m => m.from === p.id && m.w.kind === 'ssm')!; for (let t = 0; t < 45 && !m.dead; t += DT) { w.step(DT); if (w.events.some(x => x.t === 'missile-hit' && x.ship === e.id)) return 'touché'; w.events.length = 0; } return `perdu à ${Math.round(m.pos.distanceTo(e.pos))} m`; };
test('missile du joueur en arcade : part et touche même de près, dans toutes les directions', () => {
  const out: string[] = []; for (const id of ['fregate', 'destroyer', 'croiseur', 'cuirasse', 'sna']) for (const d of [800, 1300, 2200, 3200, 5000, 8000]) for (const a of [0.1, 1.5, -2.6]) { const r = hit(id, d, a); if (r !== 'touché') out.push(`${id} ${d} ${a} ${r}`); } expect(out).toEqual([]);
});
test('portée minimale : plus longue pour les autres navires, inchangée en simulation', () => {
  const { w, p, e, L } = duel('destroyer', 1300); expect(w.canLaunch(p, L[0], e.id)).toBe(''); w.hands = false; expect(w.canLaunch(p, L[0], e.id)).toBe('trop proche'); w.hands = true; w.pace = 1; expect(w.canLaunch(p, L[0], e.id)).toBe('trop proche');
});
test('munitions infinies pour le joueur en arcade, pas en simulation', () => {
  const { w, p, L } = duel('destroyer', 6000), max = L[0].ammo; for (const W of p.weapons) W.ammo = 0; p.chaff = 0; w.step(DT); expect(L[0].ammo).toBe(max); expect(p.chaff).toBeGreaterThan(0); expect(p.weapons.every(W => W.ammo > 0)).toBe(true); w.pace = 1; L[0].ammo = 0; for (let t = 0; t < 19; t += DT) w.step(DT); expect(L[0].ammo).toBe(0);
});
