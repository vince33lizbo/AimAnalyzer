// Mode pirate : le lieu d'une bataille (mer, ciel, îles), et la grande bataille témoin que rejoue la mesure de fluidité.
import * as THREE from 'three';
import type { Bout } from '../game/bench';
import type { Game } from '../game/game';
import { WEATHER } from '../game/session';
import { U } from '../render/glsl';
import { Rng, TAU } from '../sim/core';
import { type Flat, type Isle, Terrain } from '../sim/terrain';
import { World } from '../sim/world';
import { view } from '../ui/view';
import { Crews } from './crew';
import type { PConfig, Pirate } from './game';
import { MenView } from './men';
import { loadMen } from './troupe';
import { AI, PWorld } from './sim';
import { type Haven, haven } from './havre';
import { rock } from './fort';
import type { Cove } from './razzia';
import { pdeck } from './specs';
import { paint } from './style';
import { PView } from './view';
import { Armada } from './war';
/** Centre de notre île quand elle borde le champ de bataille : le bout du quai est à environ 650 m du milieu. */
const HOME = { x: 0, z: -1090 };
/** Mer, ciel, îles et monde vide pour ce choix de combat. */
export function place(c: PConfig, own: Isle[] | null = null, /** aventure : terrasses et rochers, côté de la mer calculée */ map: { flats: Flat[]; size: number } | null = null, /** île au trésor : elle prend la place de l'îlot */ cove: Cove | null = null) {
  const r = new Rng(c.seed), W = WEATHER[c.weather === 'tempete' ? 'pluie' : c.weather], windDir = r.range(0, TAU), wind = Math.min(W.wind, 15), swell = Math.min(W.swell, 2.1), sea = { wind, windDir, swell, swellDir: windDir + 0.4, swellLen: 90 + swell * 34 }, kind = 'tropical' as const;
  const isles = own ?? (!c.isles ? [] : c.fight === 'guerre' ? [{ x: 1050, z: -250, r: 400, h: 150, seed: 3 + (c.seed % 5), kind }, { x: -1150, z: 150, r: 440, h: 170, seed: 11 + (c.seed % 7), kind }, { x: 80, z: -1500, r: 560, h: 210, seed: 17, kind }] : [{ x: 620, z: -150, r: 330, h: 105, seed: 3 + (c.seed % 5), kind }, { x: -780, z: 260, r: 400, h: 140, seed: 11 + (c.seed % 7), kind }, { x: 80, z: -1250, r: 520, h: 190, seed: 17, kind }]);
  /* chasse au Kraken : notre île ferme le nord, c'est là qu'on rentre avec les tentacules */ const base: Haven | null = c.hunt && !own ? haven(0, 0, undefined, HOME) : null; if (base) { if (isles.length) isles.pop(); isles.push(base.isle); }
  /* la forteresse garde un flanc de la bataille, un peu du côté du roi : à portée de l'aile, pas du centre */ const site = c.fort && !c.hunt && c.fight === 'guerre' && isles.length && !own ? { x: (cove ? cove.at.x < 0 : c.seed % 2) ? 440 : -480, z: -70 } : null;
  /* un îlot sur l'autre flanc : on s'y abrite, on y tend des embuscades */ if (cove) isles.push(cove.isle); else if (isles.length && !own && !c.hunt && c.fight === 'guerre') isles.push({ x: (site ? -Math.sign(site.x) : c.seed % 2 ? 1 : -1) * 480, z: c.seed % 3 ? 30 : -50, r: 185, h: 105, seed: 5 + (c.seed % 9), kind });
  const terrain = new Terrain(map?.size ?? (isles.length ? 9000 : 40000), isles, map?.flats ?? [...(site ? [rock(site.x, site.z)] : base ? base.flats : []), ...(cove ? [cove.flat] : [])], isles.length ? -60 : -180), env = new World({ seed: c.seed, sea, vis: W.vis, rain: W.rain, storm: W.storm, terrain, hour: c.hour }); env.dayRate = 6; const w = new PWorld(env.ocean, terrain, c.seed); w.windTo = windDir; w.rain = W.rain;
  return { env, w, sea, site, base, wx: W, sky: { cover: W.cover, storm: W.storm, vis: W.vis, cirrus: W.cirrus } };
}
const SCENE: PConfig = { ship: 'qar', fight: 'guerre', diff: 1, hour: 10, weather: 'nuageux', isles: true, seed: 4 };
/** Secondes de combat jouées avant la première image mesurée : les flottes sont alors bord à bord et tirent sans arrêt. */
const LEAD = 40;
/** Grande guerre totale pirate, sans joueur : mêmes flottes, même dessin et mêmes tirs qu'en partie. `beat` rend vrai pour abandonner. */
export async function pirateBout(g: Game, beat: (p: number) => Promise<boolean>): Promise<Bout | null> {
  await loadMen(); const { env, w, sea, sky } = place(SCENE), me = w.add(SCENE.ship, 0, 'Témoin', 0, 190, 0), old = U.uStyle.value > 0.5; me.guard = 0.1; me.u = 5; me.ai = new AI(1.7, w.rng);
  const host = { c: SCENE, w, p: me, lock: null, foot: null, hud: { say() {}, choose() {} }, board() {} } as unknown as Pirate, war = new Armada(host, SCENE.ship), crews = view.touch ? null : new Crews(w, () => me); if (crews) { crews.diff = SCENE.diff; crews.chief(me); }
  const step = (dt: number) => { env.step(dt); w.advance(dt); crews?.step(dt); war.step(dt); w.notes.length = w.crits.length = w.oops.length = w.reaped.length = 0; };
  let t0 = performance.now(); while (w.time < LEAD) { step(1 / 30); w.events.length = 0; if (performance.now() - t0 > 30) { if (await beat(w.time / LEAD)) return null; t0 = performance.now(); } }
  let v: PView | null = null, men: MenView | null = null; const look = new THREE.Vector3(), shed = () => { men?.dispose(); v?.dispose(); men = v = null; };
  return {
    name: 'grande guerre totale pirate', w: env, sky, sea, get ships() { return w.ships.length; },
    mount() { shed(); paint(true); v = new PView(g.view, w, g.audio, (x, z) => env.ocean.height(x, z, 1)); if (crews) men = new MenView(crews, g.view.root); },
    draw(dt, hide) {
      step(dt); v!.events(w.events); w.events.length = 0; const e = g.engine, cam = e.cam, sp = me.spec, yaw = me.heading + 0.9 + w.time * 0.05, d = sp.L * 0.95 + 9;
      cam.position.set(me.pos.x - Math.sin(yaw) * d, me.pos.y * 0.6 + sp.D + 8, me.pos.z + Math.cos(yaw) * d); cam.position.y = Math.max(cam.position.y, env.ocean.height(cam.position.x, cam.position.z, 1) + 1.7); cam.fov = 55; cam.near = 0.35; cam.lookAt(look.set(me.pos.x, me.pos.y * 0.6 + pdeck(sp, 0) + 3, me.pos.z)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      U.uUnder.value = 0; e.hs = env.ocean.hs; e.shadowAt.copy(me.pos); e.shadowR = sp.L * 1.15; e.post.view = 0; e.post.fade = 1; v!.update(dt, cam.position); v!.ropes.update(cam.position); if (men) { men.update(w.time, cam.position); for (const m of v!.models.values()) m.crewed = crews!.manned(m.s); } g.view.update(dt, me.pos); v!.wakes(cam.position); hide(() => e.render(env.time, Math.max(dt, 1e-4), me.pos, 700));
    },
    without: [['sans mer', () => [g.engine.ocean.mesh]], ['sans îles', () => [g.view.terr.group]], ['sans navires', () => v!.solids()], ['sans fumées', () => [g.view.fx.parts.mesh]]],
    /** le style peint est une simple bascule des shaders : son coût se mesure en le coupant */ plain: ['sans style peint', paint],
    end() { shed(); paint(old); },
  };
}
