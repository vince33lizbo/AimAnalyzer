import { describe, expect, it } from 'vitest';
import { type Config, Session } from '../src/game/session';
import '../src/game/campaign';
import { loadProfile } from '../src/game/profile';
import { FORCES, type Force, canCommand, rankShip } from '../src/game/war';
import { MAPS, type MapId } from '../src/game/maps';
const cfg = (o: Partial<Config> = {}): Config => ({ mode: 'guerre', force: 'escadre', map: 'ocean', hour: 11, weather: 'nuageux', seed: 3, diff: 1, ship: 'destroyer', allies: [], enemies: [], ...o });
const run = (S: Session, t: number, dt = 0.1) => { const end = S.w.time + t; while (S.w.time < end && !S.result) { S.step(dt); S.w.events.length = 0; S.w.logs.length = 0; } };
describe('Guerre totale', () => {
  it('déploie des flottes complètes en eau libre sur toutes les cartes', () => {
    for (const map of Object.keys(MAPS) as MapId[]) for (const force of ['escadre', 'flotte', 'armada'] as Force[]) {
      const S = new Session(cfg({ map, force, ship: 'croiseur' }), loadProfile()), w = S.w, n = FORCES[force].corps.reduce((a, c) => a + c[1].length, 0);
      for (const side of [0, 1]) { const F = w.ships.filter(s => s.side === side); expect(F.length, `${map} ${force}`).toBeGreaterThanOrEqual(n); expect(F.length).toBeLessThanOrEqual(n + 1); expect(new Set(F.map(s => s.name)).size, 'noms distincts').toBe(F.length); }
      for (const s of w.ships) expect(w.terrain.depth(s.pos.x, s.pos.z), `${map} ${force} ${s.spec.id}`).toBeGreaterThan(s.spec.T + 6);
      for (const a of w.ships) for (const b of w.ships) if (a.id < b.id) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z), `${map} ${force} ${a.name}/${b.name}`).toBeGreaterThan(300);
      expect(S.player.spec.id).toBe('croiseur'); expect(S.player.side).toBe(0);
    }
  });
  it('toute classe peut être le premier commandement', () => { for (const ship of ['patrouilleur', 'corvette', 'fregate', 'cuirasse', 'porteavions', 'ssk', 'sna', 'amphibie', 'transport', 'soutien']) { const S = new Session(cfg({ ship }), loadProfile()); expect(S.player.spec.id).toBe(ship); expect(S.w.ships.filter(s => s.side === 0 && (s as any).key === 'joueur').length).toBe(1); } });
  it('la bataille s’engage vite et use les deux flottes', () => { const S = new Session(cfg(), loadProfile()); S.w.autopilot = true; run(S, 420); const w = S.w; expect(w.stats.shots[0] + w.stats.shots[1]).toBeGreaterThan(150); expect(w.stats.lost[0] + w.stats.lost[1]).toBeGreaterThanOrEqual(2); }, 60000);
  it('les réserves arrivent en renfort quand la flotte plie', () => { const S = new Session(cfg({ seed: 8 }), loadProfile()), w = S.w; const L = w.ships.filter(s => s.side === 0 && s !== S.player).sort((a, b) => b.spec.cost - a.spec.cost).slice(0, 5); for (const s of L) s.hp = 0; run(S, 60); expect(S.war!.front[0].reserve).toBe(0); expect(w.ships.filter(s => s.side === 0 && s.alive).length).toBeGreaterThan(8); const R = w.ships.filter(s => s.group === 10); expect(R.length).toBe(4); for (const s of R) expect(Math.min(...w.ships.filter(e => e.side === 1 && e.alive && !e.isSub).map(e => Math.hypot(e.pos.x - s.pos.x, e.pos.z - s.pos.z)))).toBeGreaterThan(6000); });
  it('perdre son navire ne met pas fin à la bataille ; perdre toute la flotte, si', () => { const S = new Session(cfg({ ship: 'corvette' }), loadProfile()), w = S.w, first = S.player; first.hp = 0; run(S, 5); expect(first.alive).toBe(false); expect(S.result).toBeNull(); const next = w.ships.filter(canCommand).sort((a, b) => rankShip(b, first.pos) - rankShip(a, first.pos))[0]; S.setPlayer(next); run(S, 3); expect(S.player).toBe(next); expect(next.spec.id).not.toBe('soutien'); S.war!.front[0].reserve = 0; for (const s of w.ships) if (s.side === 0) s.hp = 0; run(S, 8); expect(S.result?.win).toBe(false); });
  it('victoire quand la flotte ennemie est détruite, réserves comprises', () => { const S = new Session(cfg(), loadProfile()), w = S.w; for (const s of w.ships) if (s.side === 1) s.hp = 0; run(S, 20); expect(S.result).toBeNull(); run(S, 45); for (const s of w.ships) if (s.side === 1) s.hp = 0; run(S, 20); expect(S.result?.win).toBe(true); expect(S.isOk('pa')).toBe(true); });
  it('se sauvegarde et se reprend', () => { const c = cfg({ force: 'flotte', map: 'archipel' }), S = new Session(c, loadProfile()); run(S, 30); const j = JSON.parse(JSON.stringify(S.serialize())), R = new Session(j.c, loadProfile(), j); expect(R.w.ships.length).toBe(S.w.ships.filter(s => s.alive).length); expect(R.player.name).toBe(S.player.name); expect(R.war!.front).toEqual(S.war!.front); expect([...R.w.ai.groups.values()].map(g => g.role)).toEqual([...S.w.ai.groups.values()].map(g => g.role)); expect(R.w.fatal).toBeCloseTo(S.w.fatal); run(R, 10); expect(R.w.ships.length).toBeGreaterThan(40); });
  it('une flotte sans réserve et trop affaiblie rompt, même s’il lui reste des navires', () => {
    const S = new Session(cfg(), loadProfile()), w = S.w; for (const F of S.war!.front) F.reserve = 0;
    for (const s of w.ships) if (s.side === 0 && !['ssk', 'corvette'].includes(s.spec.id)) s.hp = 0;
    run(S, 20); expect(w.ships.some(s => s.side === 0 && s.alive)).toBe(true); expect(S.result?.win).toBe(false); expect(S.result?.why).toContain('repli');
  });
  it('aucune bataille ne s’éternise : à forces proches, la plus faible finit par rompre', () => {
    const S = new Session(cfg(), loadProfile()), w = S.w; for (const F of S.war!.front) F.reserve = 0;
    w.ships.find(s => s.side === 1 && s.spec.id === 'croiseur')!.hp = 0; run(S, 10); expect(S.result).toBeNull(); w.time = 1500; run(S, 10); expect(S.result?.win).toBe(true);
  });
  it('un navire à court de munitions va se réarmer auprès du ravitailleur, puis revient', () => {
    const S = new Session(cfg(), loadProfile()), w = S.w; for (const s of w.ships) if (s.side === 1) for (const W of s.weapons) W.ammo = 0;
    const T = w.ships.find(s => s.side === 0 && s.spec.id === 'soutien')!, D = w.ships.find(s => s.side === 0 && s.spec.id === 'fregate')!; D.pos.set(T.pos.x + 2500, 0, T.pos.z);
    for (const W of D.weapons) W.ammo = 0; run(S, 5); expect(D.brain!.state).toBe('ravitaillement'); for (let i = 0; i < 4200 && D.brain!.refit; i++) { S.step(0.1); w.events.length = 0; } expect(D.alive).toBe(true); expect(D.brain!.refit).toBe(false); expect(D.weapons.find(W => W.w.kind === 'gun')!.ammo).toBeGreaterThan(200);
  }, 60000);
  it('les avant-gardes se voient dès le départ et sont au contact en moins de deux minutes', () => {
    const S = new Session(cfg({ force: 'flotte' }), loadProfile()), w = S.w, gap = () => { const F = w.ships.filter(s => s.alive && !s.isSub); return Math.min(...F.filter(s => !s.side).flatMap(a => F.filter(s => s.side).map(b => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)))); };
    expect(gap()).toBeLessThan(6500); expect(gap()).toBeGreaterThan(3000); let near = 1e9; for (let i = 0; i < 12 && near > 4000; i++) { run(S, 10); near = gap(); } expect(near).toBeLessThan(4000);
  }, 60000);
});
