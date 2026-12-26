// Une bataille entre deux flottes d'ordinateur, sans écran, avec les règles du jeu à deux. Lancé par ami-prix.mjs.
import { Terrain } from '../src/sim/terrain';
import { PWorld } from '../src/pirate/sim';
import { type Cmd, Rules, type Setup } from '../src/ami/regles';
import { type Aim, MAX, arrange, cost, lands, spec } from '../src/ami/flotte';
export interface Case { a: string; b: string; seed: number; pts: number; aim: Aim; ca: Cmd; cb: Cmd }
const LAND = new Map<Aim, Terrain>();
/** « 3qar+2sloop », ou « qar » : autant que le budget en paie. */
const fleet = (t: string, pts: number) => { const L = /\d/.test(t) ? t.split('+').flatMap(q => { const m = /^(\d+)(\w+)$/.exec(q)!; return Array(+m[1]).fill(m[2]); }) : Array(Math.max(1, Math.min(MAX, Math.round(pts / cost(spec(t)!))))).fill(t); return { ships: arrange(L), flag: 0 }; };
export function play(c: Case) {
  let land = LAND.get(c.aim); if (!land) LAND.set(c.aim, (land = new Terrain(9000, lands(c.aim, 1), [], -60))); const w = new PWorld({ height: () => 0 }, land, c.seed); w.windTo = c.seed * 1.3;
  const o: Setup = { rules: { aim: c.aim, field: 'calme', pts: c.pts }, seed: c.seed, attacker: 0, fleets: [fleet(c.a, c.pts), fleet(c.b, c.pts)] }, r = new Rules(w, o); r.auto(0); r.auto(1); r.order(0, c.ca); r.order(1, c.cb); const v = [r.value(0), r.value(1)];
  while (r.winner < 0) { w.step(1 / 60); r.step(1 / 60); w.events.length = w.notes.length = w.oops.length = 0; }
  return { ...c, win: r.winner, why: r.why, t: Math.round(w.time), left: [r.value(0) / v[0], r.value(1) / v[1]].map(q => Math.round(q * 100)), ile: r.ile ? { won: r.ile.won, taken: Math.round(r.ile.taken * 100) } : null };
}
