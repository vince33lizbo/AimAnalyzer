// Banc visuel : simule un engagement puis rend quelques images depuis une caméra paramétrée.
import * as THREE from 'three';
import { Engine } from '../render/engine';
import { WorldView } from '../render/worldview';
import { World } from '../sim/world';
import { MAPS, type MapId } from '../game/maps';
import { U } from '../render/glsl';
const p = new URLSearchParams(location.search), n = (k: string, d: number) => +(p.get(k) ?? d), map = (p.get('map') ?? 'ocean') as MapId;
const sea = { wind: n('wind', 8), windDir: 1, swell: n('swell', 0.8), swellDir: 0.6, swellLen: 160 }, M = MAPS[map].build(1);
const e = new Engine(document.getElementById('c') as HTMLCanvasElement, 'moyen', sea, { panoW: 1024, panoH: 256, refl: 0.5, msaa: n('msaa', 0), tiles: 8, parts: 8000 });
const vis = n('vis', 32000), storm = n('storm', 0), h = n('h', 10); e.reset(h, { cover: n('cover', 0.45), storm, vis, cirrus: 0.4 }, 0);
const w = new World({ sea, vis, terrain: M.terrain, hour: h, rain: n('rain', 0), storm, skill: 0.8, seed: n('seed', 4) }); for (const s of M.sites) w.addSite(s.kind, s.side, s.x, s.z, s.name, s.rot);
const D = n('dist', 7000), a = w.addShip(p.get('a') ?? 'destroyer', 0, 'Vauban', 'D614', n('x', 0), n('z', 0), n('hd', 0)), b = w.addShip(p.get('b') ?? 'croiseur', 1, 'Kalder', '112', n('x', 0) + 900, n('z', 0) - D, 1.6); a.u = b.u = n('u', 9); a.throttle = b.throttle = 0.7; a.group = 1; b.group = 2; w.ai.group(1, 0, a); w.ai.group(2, 1, b);
if (p.get('ai')) for (const s of [a, b]) s.brain = { order: 'libre', x: 0, z: 0, target: 0, think: 0, desired: s.heading, speed: 0.7, state: '', evade: 0, path: 0, airT: 5, nextSalvo: 0 }; if (p.get('dive')) a.dive(n('dive', 40));
const T = n('t', 5), dmg = p.get('dmg'); let evs: any[] = []; for (let i = 0; i < T * 30; i++) { w.step(1 / 30); if (T - i / 30 < 9) evs.push(...w.events); w.events.length = 0; }
const tgt = p.get('on') === 'b' ? b : a; if (dmg) { for (const q of dmg.split(';')) { const [x, y, z, d] = q.split(',').map(Number); const l = new THREE.Vector3(x, y, z); tgt.hit(l, { dmg: d, pen: 900, blast: 12, from: b.id, label: '' }, w); evs.push({ t: 'missile-hit', pos: tgt.toWorld(l.x, l.y, -l.z), size: 1.3, ship: tgt.id, local: l }); } }
if (p.get('boom')) tgt.detonate(w); evs.push(...w.events); w.events.length = 0; const v = new WorldView(e, w); v.events(evs); const kind = p.get('int') as any; if (kind) v.setInterior(kind, tgt);
const az = n('az', 40) * Math.PI / 180, el = n('el', 10) * Math.PI / 180, d = n('d', 1.1) * tgt.spec.L; e.cam.fov = n('fov', 45); const N = n('n', 10), step = n('step', 0.1);
const alt = p.get('at')?.split(',').map(Number); for (let i = 0; i < N; i++) { for (let k = 0; k < 3; k++) w.step(step / 3); v.events(w.events); w.events.length = 0; const f = tgt.toWorld(n('tx', 0), n('ty', 8), n('tf', 0)); if (alt) f.set(alt[0], alt[1], alt[2]); const yaw = tgt.heading + az; if (kind && v.interior) { const I = v.interior; I.group.updateWorldMatrix(true, false); e.cam.near = 0.08; e.cam.position.copy(I.group.localToWorld(new THREE.Vector3(...I.eye))); e.cam.quaternion.copy(tgt.quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-el, -az, 0, 'YXZ'))); } else { const dd = alt ? n('d', 500) : d; e.cam.position.set(f.x + Math.sin(yaw) * Math.cos(el) * dd, f.y + Math.sin(el) * dd, f.z - Math.cos(yaw) * Math.cos(el) * dd); e.cam.near = Math.max(0.2, dd * 0.01); e.cam.lookAt(f); } U.uUnder.value = e.cam.position.y < 0 ? 1 : 0; e.shadowAt.copy(tgt.pos); e.shadowR = tgt.spec.L * 0.7; v.update(step, tgt.pos); e.render(w.time, step, v.wakeCenter, 900); }
(window as any).info = { ships: w.ships.map(s => [s.name, Math.round(s.hp), s.sinking, +s.fireTotal.toFixed(2), +s.roll.toFixed(2), +s.pos.y.toFixed(1)]), parts: v.fx.parts.count, calls: e.r.info.render.calls, tris: e.r.info.render.triangles }; document.title = 'ready';
