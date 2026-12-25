// Banc d'équilibrage : joue des batailles entières sans écran et mesure rythme, issue et rôle de chaque camp.
// Lancé par tools/bilan.mjs, qui répartit les tirages sur plusieurs processus.
import '../src/game/campaign';
import { type Config, MISSIONS, Session } from '../src/game/session';
import { UPGRADES } from '../src/game/profile';
import { spent } from '../src/sim/ai';

export interface Case { mode: 'guerre' | 'campagne' | 'survie'; force?: string; map?: string; mission?: string; ship?: string; diff: number; seed: number; max?: number; /** pas de calcul par seconde (8 par défaut, 30 dans le jeu) */ hz?: number; /** joueur inerte : son navire ne manœuvre pas et ne tire pas */ inert?: boolean; weather?: string }
const profile = () => ({ up: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])) }) as any;

/** Conduite propre à certaines missions, qu'un navire en simple recherche de combat ne remplirait pas. */
function pilot(S: Session, id: string, i: number) {
  const w = S.w, p = S.player, b = p?.brain; if (!b) return; const T = [...w.tracks[0].values()], surf = T.some(t => t.kind === 'surface' && w.ship(t.id)?.alive);
  if (id === 'm1') { b.order = S.flags.a ? 'libre' : 'aller'; b.x = -6900; b.z = 7600; }
  if (id === 'm2') { b.order = 'aller'; b.x = -400; b.z = -6600; }
  if (id === 'm3') { const c = S.ship('t1'), sub = T.find(t => t.kind === 'sous-marin'); b.order = 'aller'; b.x = 0; b.z = (c?.pos.z ?? 0) - 1500; if (w.time > 20 && i % 400 === 0) w.launchAir(p, 'helico', 'asm', sub?.x ?? 1500 * Math.sin(w.time), sub?.z ?? b.z - 5500); if (i % 200 === 0) w.ping(p); }
  if (id === 'm6') { const X = w.sites.find(s => !s.dead && s.side === 1 && s.kind === 'batterie') ?? w.sites.find(s => !s.dead && s.side === 1 && s.kind === 'depot'); for (const s of w.ships) if (s.side === 0 && s.brain) { if (X && !surf) { s.brain.order = 'attaquer'; s.brain.target = X.id; } else s.brain.order = 'libre'; } }
}

export function play(c: Case) {
  const m = c.mission ? MISSIONS.find(m => m.id === c.mission)! : null;
  const cfg = { mode: c.mode, mission: c.mission, map: m?.map ?? c.map ?? 'ocean', hour: m?.hour ?? 11, weather: m?.weather ?? c.weather ?? 'nuageux', seed: c.seed, diff: c.diff, ship: c.ship ?? m?.ships[0] ?? 'destroyer', allies: [], enemies: [], force: c.force } as unknown as Config;
  const S = new Session(cfg, profile()), w = S.w, hz = c.hz ?? 8, dt = 1 / hz, max = c.max ?? 3000;
  w.oceanEvery = 15; w.autopilot = !c.inert;
  if (c.inert) { S.player.autoGuns = false; S.player.throttle = 0; } else if (S.player.brain) S.player.brain.order = 'libre';
  const sinks: { t: number; side: number; id: string }[] = [], curve: number[][] = [], lost = new Set<number>(), dealt = new Map<number, { side: number; id: string; v: number }>();
  let near = -1, dist = 0, nd = 0, firstShot = -1, firstHit = -1, t0 = Date.now(), playerLost = -1; const me = S.player;
  for (let i = 0; w.time < max && !S.result; i++) {
    S.step(dt); w.events.length = 0; w.logs.length = 0;
    if (m && i % hz === 0) pilot(S, m.id, (i / hz) * 8);
    if (firstShot < 0 && w.stats.shots[0] + w.stats.shots[1] + w.stats.missiles[0] + w.stats.missiles[1] > 0) firstShot = w.time;
    if (firstHit < 0 && w.stats.hits[0] + w.stats.hits[1] > 0) firstHit = w.time;
    for (const s of w.ships) if (!s.alive && !lost.has(s.id)) { lost.add(s.id); sinks.push({ t: Math.round(w.time), side: s.side, id: s.spec.id }); }
    if (i % hz === 0) for (const s of w.ships) dealt.set(s.id, { side: s.side, id: s.spec.id, v: s.dealt });
    if (i % (10 * hz) === 0) { const A = w.ships.filter(s => s.alive && !s.isSub && s.spec.id !== 'soutien' && s.spec.id !== 'transport'), gaps = A.filter(s => s.side === 0).map(s => Math.min(...A.filter(o => o.side === 1).map(o => s.pos.distanceTo(o.pos)))).filter(isFinite).sort((a, b) => a - b); if (gaps.length) { dist += gaps[gaps.length >> 1]; nd++; if (near < 0 && gaps[0] < 4000) near = Math.round(w.time); } } // distance médiane à l'ennemi, premier contact à moins de 4 km
    if (playerLost < 0 && !me.alive) playerLost = w.time;
    if (!c.inert && !w.player?.alive) { const n = w.ships.find(s => s.side === 0 && s.alive && s.brain); if (n) S.setPlayer(n); }
    if (i % (60 * hz) === 0 && S.war) curve.push([S.war.part(0), S.war.part(1)].map(v => +v.toFixed(2)));
  }
  const T = sinks.map(s => s.t), lull = T.length ? Math.max(...T.map((t, i) => t - (T[i - 1] ?? 0)), w.time - T[T.length - 1]) : w.time;
  const by: Record<string, number> = {}; for (const d of dealt.values()) by[`${d.side}:${d.id}`] = Math.round((by[`${d.side}:${d.id}`] ?? 0) + d.v);
  const left = w.ships.filter(s => s.alive).map(s => `${s.side}:${s.spec.id}:${Math.round(s.integrity * 100)}%${spent(s) ? ':vide' : ''}:${s.brain?.state}:${(s.pos.x / 1000).toFixed(1)},${(s.pos.z / 1000).toFixed(1)}`);
  return { ...c, near, gap: Math.round(dist / Math.max(1, nd)), t: Math.round(w.time), win: S.result ? S.result.win : null, why: S.result?.why, firstShot: Math.round(firstShot), firstHit: Math.round(firstHit), lull: Math.round(lull), last: Math.round(w.time - (T[T.length - 1] ?? 0)), lost: w.stats.lost, shots: w.stats.shots, hits: w.stats.hits, missiles: w.stats.missiles, intercept: w.stats.intercept, playerLost: Math.round(playerLost), mine: Math.round(me.dealt), curve, sinks, by, left, obj: S.objectives.map(o => `${o.id}:${o.state}`), sec: +((Date.now() - t0) / 1000).toFixed(1) };
}
