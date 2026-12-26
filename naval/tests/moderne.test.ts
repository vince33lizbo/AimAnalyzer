import { expect, test } from 'vitest';
import '../src/game/campaign';
import { FLY, threatsInAir } from '../src/game/defense';
import { loadProfile } from '../src/game/profile';
import { type Config, Session } from '../src/game/session';
import { Flight, LOADS } from '../src/sim/flight';
import { World } from '../src/sim/world';
const DT = 1 / 30, sea = { wind: 4, windDir: 1, swell: 0.4, swellDir: 0.4, swellLen: 120 };
const cfg = (o: Partial<Config> = {}): Config => ({ mode: 'guerre', force: 'flotte', map: 'ocean', hour: 11, weather: 'nuageux', seed: 3, diff: 1, ship: 'destroyer', allies: [], enemies: [], ...o });
/** Le joueur en vol, à la distance voulue d'un destroyer ennemi. */
function sky(type: 'chasseur' | 'helico', d: number, y = 500) {
  const w = new World({ sea, vis: 30000, seed: 4, skill: 0.8 }); w.oceanEvery = 10; w.pace = 2; w.hands = false; const p = w.addShip('porteavions', 0, 'P', '1', 0, d + 9000, 0), e = w.addShip('destroyer', 1, 'E', '2', 0, 0, 0); w.playerId = p.id; p.radarOn = e.radarOn = true; w.air.length = 0;
  const a = w.addAir(type, p, 0, y, d, 0); a.ctl = new Flight(a, LOADS[type][0]); w.pilot = a; return { w, p, e, a, c: a.ctl };
}
test.each(['chasseur', 'helico'] as const)('contre-missile en vol (%s) : au bon moment il abat presque toujours le missile', type => {
  let ok = 0, n = 0; for (let k = 0; k < 8; k++) { const { w, p, e, a, c } = sky(type, 6500 + k * 150, 700); for (let t = 0; t < 3; t += DT) w.step(DT); p.autoDefense = false; const L = e.weapons.find(W => W.w.kind === 'sam')!; w.missiles.length = 0; const m0 = w.missiles.length; L.cd = 0; L.ammo = 8; w.launch(e, L, a.id); if (w.missiles.length === m0) continue; const m = w.missiles[m0]; for (const W of e.weapons) W.ammo = 0; n++; let shot = false;
    for (let t = 0; t < 40 && !m.dead && !a.dead; t += DT) { const T = threatsInAir(w, a).find(x => x.id === m.id); if (T && !shot && T.tti < FLY.green - 1) { shot = true; expect(w.counter(a, m.id, 0.95)).toBeTruthy(); } w.step(DT); if (w.events.some(x => x.t === 'cm' && x.ship === a.id && x.ok)) ok++; w.events.length = 0; } void c; }
  expect(n).toBeGreaterThan(5); expect(ok / n).toBeGreaterThan(0.7);
});
test('canon : les tirs vont droit sur le navire choisi, même si l’appareil ne le vise pas bien', () => {
  const { w, e, a, c } = sky('chasseur', 1500, 420); for (const W of e.weapons) W.ammo = 0; e.autoDefense = false; a.heading = 0.12; c.target = e.id; c.arm = 'canon'; const hp = e.hp; c.trigger = true; for (let t = 0; t < 4; t += DT) { w.step(DT); w.events.length = 0; } expect(e.hp).toBeLessThan(hp);
});
test('en vol, munitions et leurres ne s’épuisent pas', () => {
  const { w, a, c } = sky('chasseur', 9000); for (const k of Object.keys(c.arms)) (c.arms as Record<string, number>)[k] = 0; c.flares = 0; w.step(DT); expect(Object.values(c.arms).every(n => n! > 0)).toBe(true); expect(c.flares).toBeGreaterThan(0); void a;
});
test('répit au décollage : l’appareil du joueur ne craint rien huit secondes', () => {
  const { w, a, c } = sky('chasseur', 12000), hp = a.hp; a.damage(40, w, 0); expect(a.hp).toBe(hp); for (let t = 0; t < 8.2; t += DT) w.step(DT); expect(c.grace).toBeLessThan(0); a.damage(40, w, 0); expect(a.hp).toBeLessThan(hp);
});
test('l’appareil piloté garde sa cellule entière et encaisse deux missiles', () => {
  for (const type of ['chasseur', 'helico'] as const) { const { w, a, c } = sky(type, 12000); for (let t = 0; t < 2; t += DT) w.step(DT); expect(a.hp).toBe(100); c.grace = 0; a.damage(60, w, 0); a.damage(60, w, 0); expect(a.dead).toBe(false); a.damage(60, w, 0); expect(a.dead).toBe(true); }
});
test('guerre totale : les flottes commencent proches et le combat aérien démarre vite', () => {
  const S = new Session(cfg(), loadProfile()), w = S.w; w.autopilot = true; let d = 1e9; for (const s of w.ships) if (s.side === 0) for (const o of w.ships) if (o.side === 1) d = Math.min(d, s.pos.distanceTo(o.pos)); expect(d).toBeLessThan(5500); expect(d).toBeGreaterThan(1500);
  let top = 0; for (let t = 0; t < 150; t += 0.1) { S.step(0.1); w.events.length = 0; top = Math.max(top, w.air.filter(a => a.type === 'chasseur' && !a.dead).length); } expect(top).toBeGreaterThan(5);
});
test('Borée : une plateforme géante au centre, que l’ennemi vient attaquer', () => {
  const S = new Session(cfg({ map: 'offshore' }), loadProfile()), w = S.w, R = w.sites.find(s => s.size >= 3)!; w.autopilot = true; expect(Math.hypot(R.pos.x, R.pos.z)).toBeLessThan(10); for (const s of w.ships) expect(s.pos.distanceTo(R.pos)).toBeGreaterThan(R.r); expect(S.objectives.some(o => o.id === 'boree')).toBe(true); const hp = R.hp; for (let t = 0; t < 420 && !S.result; t += 0.1) { S.step(0.1); w.events.length = 0; } expect(R.hp).toBeLessThan(hp); for (const s of w.ships) if (s.alive) expect(Math.hypot(s.pos.x - R.pos.x, s.pos.z - R.pos.z), s.name).toBeGreaterThan(60);
});
