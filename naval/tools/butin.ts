// Une guerre totale pirate sans écran pour tools/butin.mjs. Le joueur est remplacé par un commandant de l'ordinateur, plus adroit que la moyenne.
import { place } from '../src/pirate/bout';
import { Butin, type Purse } from '../src/pirate/butin';
import type { PConfig, Pirate } from '../src/pirate/game';
import { AI, type PShip } from '../src/pirate/sim';
import { Armada } from '../src/pirate/war';
export function play(o: { seed: number; niveau: number; diff: number; ship: string; geants: number }) {
  const c: PConfig = { ship: o.ship, fight: 'guerre', diff: o.diff, hour: 12, weather: 'nuageux', isles: true, seed: o.seed, giants: !!o.geants }, { env, w } = place(c), up = { canons: o.niveau, coque: o.niveau, equipage: o.niveau }, purse: Purse = { or: 0, total: 0, up }, butin = new Butin(purse, o.diff, () => {}, c.giants);
  const GUARD = [0.35, 0.5, 0.8][o.diff] * 0.75, hold = (s: PShip) => { s.guard = GUARD; s.lag = 1; s.ai = new AI(1.2, w.rng); butin.fit(s); };
  const me = w.add(o.ship, 0, 'joueur', 0, 190, 0); me.u = 5; hold(me);
  const host = { c, w, p: me, lock: null, foot: null, hud: { say() {}, choose() {} }, board(s: PShip) { host.p = s; hold(s); } } as unknown as Pirate, war = new Armada(host, o.ship);
  let win: boolean | null = null, tenu = 0; const dt = 1 / 30; while (w.time < 2400 && win === null) { env.step(dt); w.advance(dt); w.events.length = w.notes.length = w.oops.length = 0; butin.step(w.ships, host.p); if (me.alive) tenu = w.time; const r = war.step(dt); if (r) win = r > 0; }
  butin.close(win === true); return { ...o, win, min: +(w.time / 60).toFixed(1), tenu: +(tenu / 60).toFixed(1), prises: butin.count, or: butin.sum, won: butin.won, reste: [war.left(0), war.left(1)] };
}
