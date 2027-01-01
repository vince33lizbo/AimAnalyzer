// Aventure pirate : chaque chapitre se met en place au sec de rien, se gagne par le résultat, et le port reste toujours ouvert.
import { beforeEach, describe, expect, test } from 'vitest';
import { band, byId, chapter, close, outing, over, restart, voyage } from '../src/pirate/aventure';
import { place } from '../src/pirate/bout';
import { Brulots } from '../src/pirate/brulots';
import { CHAPTERS, type Chapter } from '../src/pirate/chapitres';
import { ALL } from '../src/pirate/fleet';
import { GENS } from '../src/pirate/gens';
import { LIEUX, SPAN, region } from '../src/pirate/monde';
import { behind, boat, christen, enlarge, improve, payday, tuned } from '../src/pirate/chantier';
import { Muster, embark, freshSaga, saga } from '../src/pirate/saga';
import type { PShip } from '../src/pirate/sim';
import { stash } from '../src/pirate/tresor';
import { GRAB, Sortie, bastion, launch } from '../src/pirate/sortie';
import { Armada } from '../src/pirate/war';
const H = 1 / 20;
/** Une sortie prête à jouer, sans affichage ; le joueur ne fait rien tant qu'on ne le lui dit pas. */
function sail(ch: Chapter, o: { near?: boolean; twist?: number; fails?: number; loose?: boolean } = {}) {
  const near = o.near ?? true, R = region(ch.place, { far: near ? 420 : undefined, keep: ch.keep, guard: ch.guard }), c = { ship: ch.hull, fight: 'guerre', diff: 0, hour: ch.hour, weather: ch.weather, isles: true, seed: 7, chapter: ch.id } as const, P = place(c, R.isles, { flats: R.flats, size: SPAN }), w = P.w; let me = launch(w, ch, R, near);
  const host = { c, w, get p() { return me; }, lock: null, foot: null, fires: null as Brulots | null, hud: { say() {}, choose() {} }, board(s: PShip) { me = s; s.ai = null; } }, war = new Armada(host as never, c.ship); if (ch.fires) host.fires = new Brulots(w, 0); const muster = new Muster(freshSaga(), w, () => 0.5, me), fort = bastion(w, ch, R), S = new Sortie(ch, { w, war, me: () => me, region: R, seed: 7, twist: o.twist, fails: o.fails, muster, fort, trip: !near, loose: o.loose });
  const run = (t: number, each?: () => void) => { let r = 0; for (let i = 0; i < t / H && !r; i++) { P.env.step(H); each?.(); w.advance(H); r = S.step(H); w.events.length = w.notes.length = 0; } return r; }; return { S, w, war, muster, R, run, me: () => me };
}
beforeEach(() => { const m = new Map<string, string>(); Object.assign(globalThis, { localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }); restart(); });

describe('aventure pirate', () => {
  test('la trame est complète : lieux, navires, personnages ; le navire du chef est toujours le plus gros de sa bande', () => {
    expect(new Set(CHAPTERS.map(c => c.id)).size).toBe(CHAPTERS.length); const spec = (id: string) => ALL.find(s => s.id === id)!, power = (id: string) => Number(spec(id).desc.match(/^\d+/)![0]); let last = 0;
    for (const c of CHAPTERS) { expect(LIEUX[c.place]).toBeTruthy(); expect(spec(c.hull)).toBeTruthy(); for (const [id] of c.band ?? []) expect(power(id), `${c.id} ${id}`).toBeLessThan(power(c.hull)); expect(power(c.hull), c.id).toBeGreaterThanOrEqual(last); last = power(c.hull); for (const l of [...c.talk, ...c.won, ...c.lost, ...c.fled]) expect(GENS[l[0]], c.id).toBeTruthy(); expect(c.won.length * c.lost.length * c.fled.length * c.talk.length).toBeGreaterThan(0); if (c.hint) expect(c.hint.length).toBe(c.twists); }
    expect(CHAPTERS[0].hull).toBe('chaloupe');
  });
  test('à chaque chapitre et variante, tout le monde part en eau profonde, sans se toucher, au téléphone comme à l’ordinateur', () => {
    for (const ch of CHAPTERS) for (const near of [true, false]) for (let twist = 0; twist < ch.twists; twist++) { const { w } = sail(ch, { near, twist }), L = w.ships; for (const s of L) expect(w.land.depth(s.pos.x, s.pos.z), `${ch.id} ${s.name}`).toBeGreaterThan(s.spec.T + 1.5); for (const a of L) for (const b of L) if (a.id < b.id) expect(a.pos.distanceTo(b.pos), `${ch.id} ${a.name} ${b.name}`).toBeGreaterThan((a.spec.B + b.spec.B) / 2 + 2); }
  }, 60000);
  test('un navire sans mâts tenu au harpon est pris, si petit soit-on, et cela suffit pour gagner', () => {
    const { S, w, run, me } = sail(byId('percepteur')), foe = S.marks[0]; expect(foe.spec.L).toBeGreaterThan(me().spec.L); foe.ai = null; for (const g of foe.guns) g.ok = false; const tie = () => { foe.pos.set(me().pos.x + 24, 0, me().pos.z); foe.u = me().u = 0; if (!w.linked(me()).length) { me().hookCd = 0; w.hook(me(), foe); } };
    expect(run(GRAB.us + 6, tie)).toBe(0); expect(foe.alive).toBe(true); for (const m of foe.masts) { m.top = 0; for (const s of m.sails) s.ok = false; } expect(foe.rig).toBeLessThan(GRAB.rig); expect(run(GRAB.us + 12, tie)).toBe(1); expect(foe.struck).toBe(true); expect(me().alive).toBe(true);
  });
  test('la règle vaut contre nous : démâté et harponné, on est pris', () => {
    const { S, w, run, me } = sail(byId('percepteur')), foe = S.marks[0], p = me(); foe.ai = null; for (const g of [...foe.guns, ...p.guns]) g.ok = false; for (const m of p.masts) { m.top = 0; for (const s of m.sails) s.ok = false; } expect(run(GRAB.them + 14, () => { foe.pos.set(p.pos.x + 24, 0, p.pos.z); foe.u = 0; if (p.alive && !w.linked(foe).length) { foe.hookCd = 0; w.hook(foe, p); } })).toBe(-1); expect(p.alive).toBe(false); expect(S.fled).toBe(false);
  });
  test('rentrer au port met fin à la sortie sans victoire ni défaite, même face à l’amiral après le Kraken', () => {
    const a = sail(byId('percepteur')); a.run(1); a.me().pos.set(a.R.home.x, 0, a.R.home.z); expect(a.run(9, () => { a.me().sail = 0; a.me().u = 0; })).toBe(-1); expect(a.S.fled).toBe(true);
    const k = sail(byId('kraken')); k.run(1); k.w.tally.beast.dead = { t: 1, by: null }; k.run(1); expect(k.w.ships.some(s => /Grandmorgue/.test(s.name) && s.alive)).toBe(true); expect(k.S.spot?.name).toBe('Notre île'); k.me().pos.set(k.R.home.x, 0, k.R.home.z); expect(k.run(9, () => { k.me().sail = 0; k.me().u = 0; })).toBe(1); expect(k.w.ships.some(s => /Grandmorgue/.test(s.name) && s.alive)).toBe(true);
  }, 30000);
  test('un ennemi à côté du port ou de la crique empêche de finir ; une fois semé, on décharge en restant arrêté', () => {
    for (const [id, near] of [['orage', 'home'], ['poudre', 'spot']] as const) {
      const { S, w, run, me } = sail(byId(id)); run(1); me().guard = 0; const at = S[near]!, foes = w.ships.filter(s => s.side === 1), stay = (d: number) => () => { me().pos.set(at.x, 0, at.z); me().sail = 0; me().u = 0; for (const [i, s] of foes.entries()) { s.guard = 0; for (const g of s.guns) g.ok = false; s.ai!.order.wait = false; s.pos.set(at.x + d, 0, at.z + i * 60); s.u = 0; } };
      w.land = { depth: () => 60, empty: true }; expect(run(25, stay(120)), id).toBe(0); expect(S.over, id).toBe(null); expect(S.progress, id).toMatch(/Impossible/); expect(run(20, stay(900)), id).toBe(1);
    }
  }, 30000);
  test('monde ouvert sur ordinateur : la mer vit en route, et on rentre quand on veut sans que ce soit un échec', () => {
    const { S, w, run, me } = sail(byId('poudre'), { near: false, loose: true }); expect(S.sea).toBeTruthy(); expect(S.goal).toMatch(/^Cap sur/); me().guard = 0; const spot = { x: me().pos.x + 0, z: me().pos.z + 0 }, met = new Set<string>(); let far = 0; const n = w.ships.length;
    expect(run(200, () => { me().sail = 0; me().u = 0; me().pos.set(spot.x * 1.2 - 700, 0, spot.z * 1.2); for (const q of S.sea!.ships) { met.add(q.kind); far = Math.max(far, S.dist(q.s)); } })).toBe(0); expect(met.size).toBeGreaterThan(1); expect(w.ships.length).toBeLessThan(n + 9); expect(far).toBeLessThan(1700);
    me().pos.set(S.home!.x, 0, S.home!.z); expect(run(4)).toBe(-1); expect(S.roam).toBe(true); expect(S.fled).toBe(true); close('poudre', 0, false, true, true); expect(voyage().fails).toBe(0);
  }, 60000);
  test('rentrer à la base finit la mission, sans avoir ramassé une seule caisse, dans tous les chapitres', () => {
    for (const ch of CHAPTERS) { const { S, w, run, me } = sail(ch, { loose: true }); run(1); me().guard = 0; S.end(true, 'x', 'y'); expect(S.won, ch.id).toBeTruthy(); w.kraken = null; w.ships.filter(s => s.side === 1).forEach(s => { s.pos.x += 5000; s.ai = null; s.sail = 0; }); S.loot.spill(S.home!.x - 200, S.home!.z - 200, 3, 60); S.loot.spill(S.home!.x + 60, S.home!.z - 60, 3, 60); expect(run(3), ch.id).toBe(0); me().pos.set(S.home!.x, 0, S.home!.z); expect(run(3), ch.id).toBe(1); expect(S.loot.left(), ch.id).toBeGreaterThan(0); }
  }, 60000);
  test('mission accomplie : la mer reste ouverte, on repêche les caisses, et on rentre quand on veut', () => {
    const { S, w, run, me } = sail(byId('percepteur'), { loose: true }), foe = S.marks[0]; run(1); foe.water.fill(1); foe.guard = 0; for (let i = 0; i < 60 && !S.won; i++) { foe.water.fill(1); run(1); } expect(foe.alive).toBe(false); expect(S.over).toBe(null); expect(S.won).toBeTruthy();
    for (let i = 0; i < 60 && !S.loot.crates.length; i++) run(1); expect(S.loot.crates.length).toBeGreaterThan(1); const c = S.loot.crates[0]; me().pos.set(c.x, 0, c.z); run(0.2); expect(S.loot.haul).toBeGreaterThan(0); expect(S.over).toBe(null);
    w.ships.filter(s => s.side === 1 && s.alive).forEach(s => s.pos.set(me().pos.x + 2000, 0, 0)); expect(S.leave()).toBe(true); expect(S.over!.win).toBe(true);
  }, 30000);
  test('le fort de la Passe peut rester debout : libérer le navire et l’escorter suffit, sans quitter le sien', () => {
    const { S, run, me, war } = sail(byId('passe')), q = S.marks[0], own = me(); own.guard = 0; expect(run(12, () => own.pos.set(q.pos.x - 30, 0, q.pos.z))).toBe(0); expect(me()).toBe(own); expect(q.ai!.order.wait).toBe(false); q.guard = 0; q.pos.set(200, 0, -330); expect(run(2)).toBe(1); expect(S.fort!.fallen).toBe(false); expect(war.choices()).toEqual([]);
  });
  test('le joueur n’a que son bateau : coulé, la sortie est perdue même s’il reste des alliés', () => {
    const { run, me, war, w } = sail(byId('harpons')), own = me(); expect(war.mates().length).toBeGreaterThan(1); expect(war.choices()).toEqual([]); war.take(war.mates()[0]); expect(me()).toBe(own); own.lose(w); expect(run(6)).toBe(-1); expect(me()).toBe(own); expect(war.mates().length).toBeGreaterThan(0);
  });
  test('sur ordinateur, le lieu attend l’arrivée du joueur', () => {
    const { S, run, me, w } = sail(byId('marchand'), { near: false }), m = w.ships.find(s => s.name === 'La Bonne Affaire')!, x = m.pos.x; expect(S.goal).toMatch(/^Cap sur/); run(20); expect(m.pos.x).toBeCloseTo(x, 0); expect(S.time).toBe(0); me().pos.set(-100, 0, -330); run(20); expect(S.goal).toMatch(/marchand/); expect(m.pos.x).toBeGreaterThan(x + 20);
  });
  test('l’histoire avance d’elle-même ; un échec garde la place et adoucit, un retour au port ne coûte rien', () => {
    expect(chapter().id).toBe('puce'); const go = (win: boolean, fled = false) => { const c = outing(3); close(c.chapter!, c.twist!, win, fled); }; go(false); expect(voyage()).toMatchObject({ at: 0, fails: 1, last: 'perdu' }); go(false, true); expect(voyage()).toMatchObject({ at: 0, fails: 1, last: 'rentré' }); go(true); expect(voyage()).toMatchObject({ at: 1, fails: 0, last: 'gagné' });
    close('puce', 0, true, false); expect(voyage().at).toBe(1); while (!over()) go(true); expect(stash().tentacule).toBe(1); expect(outing().chapter).toBe('royal'); go(true); expect(voyage().at).toBe(CHAPTERS.length); saga().camps[0].gold = 500; restart(); expect(voyage().at).toBe(0); expect(saga().camps[0].gold).toBe(0);
    const soft = (fails: number) => sail(byId('percepteur'), { fails }).S.marks[0].guard; expect(soft(3)).toBeGreaterThan(soft(0) * 1.4);
  });
  test('le bateau : minable au départ, agrandi et amélioré contre de l’or, jamais plus vite que l’histoire', () => {
    const c = saga().camps[0]; expect(boat()).toMatchObject({ name: 'La Puce', hull: 0 }); expect(improve('canons')).toBe(false); c.gold = 5000; expect(enlarge()).toBe(false); expect(improve('canons')).toBe(true); expect(improve('canons')).toBe(true); expect(improve('canons')).toBe(false); expect(c.gold).toBe(5000 - 180);
    voyage().at = 3; expect(behind()).toBe(1); expect(enlarge()).toBe(true); expect(enlarge()).toBe(false); expect(behind()).toBe(0); expect(outing().ship).toBe('lougre'); expect(boat().up.canons).toBe(2); expect(tuned().reload).toBeLessThan(ALL.find(s => s.id === 'lougre')!.reload); expect(christen('La Terreur')).toBe(true); expect(band()[0]).toEqual(['lougre', 'La Terreur']);
  });
  test('l’équipage et l’histoire du bateau suivent quand il grandit', () => { const g = freshSaga(), u = embark(g, 'chaloupe', 'La Puce', 20, () => 0.5); u.men = [5, 15, 0, 0, 0, 0]; u.b = 3; u.sunk = 4; for (const f of u.fig) f.b = 1; const v = embark(g, 'lougre', 'La Puce', 30, () => 0.5); expect(v.men.reduce((a, n) => a + n, 0)).toBe(30); expect(v.men[1]).toBe(15); expect(v).toMatchObject({ b: 3, sunk: 4 }); });
  test('même perdue, une sortie rapporte l’or des prises, et on sait qui a coulé qui', () => { const { muster, w, me, S } = sail(byId('percepteur')); muster.settle(w.tally, false, me(), 0); const o = { ship: S.marks[0], id: 'lougre', name: 'Lougre', side: 1, tier: 0, guns: 6, how: 'rendu', t: 1, by: 'La Puce', bySide: 0, mine: true } as const; w.tally.mine.sunk.push(o as never); const G = payday(muster.tale!, w.tally, 100); expect(G.reduce((a, g) => a + g.n, 0)).toBe(saga().camps[0].gold); expect(saga().camps[0].gold).toBeGreaterThan(30); });
  test('un retour au port ne donne de coffre à personne', () => { const { muster, w, me } = sail(byId('percepteur')), t = muster.settle(w.tally, false, me(), 0, true); expect(t.deed).toMatchObject({ win: 0, chests: 0 }); });
});
