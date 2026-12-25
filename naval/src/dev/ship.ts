import * as THREE from 'three';
import { Engine } from '../render/engine';
import { ShipModel } from '../render/shipmodel';
import { SHIPS, SHIP_LIST } from '../sim/specs';
const p = new URLSearchParams(location.search), n = (k: string, d: number) => +(p.get(k) ?? d);
const sea = { wind: n('wind', 7), windDir: 1, swell: n('swell', 0.6), swellDir: 0.6, swellLen: 160 };
const e = new Engine(document.getElementById('c') as HTMLCanvasElement, 'moyen', sea, { panoW: 1024, panoH: 256, refl: 0.5, msaa: n('msaa', 2), tiles: 8, shadow: 2048 });
await e.textures; e.reset(n('h', 10), { cover: n('cover', 0.4), storm: n('storm', 0), vis: n('vis', 40000), cirrus: 0.5 }, 0);
const s = SHIPS[p.get('s') ?? 'destroyer'] ?? SHIP_LIST[0], m = new ShipModel(s, n('side', 0), '614', 'Vauban'); e.scene.add(m.root); m.root.position.y = n('dy', 0); m.lod(n('lod', 100), 1, 1000); m.sync();
const az = n('az', 40) * Math.PI / 180, el = n('el', 10) * Math.PI / 180, d = n('d', 1) * s.L, tf = n('tf', 0), ty = n('ty', 9), tx = n('tx', 0); e.cam.fov = n('fov', 40); e.cam.position.set(tx + Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, -tf - Math.cos(az) * Math.cos(el) * d); e.cam.lookAt(tx, ty, -tf); e.shadowAt.set(0, 5, -tf * 0); e.shadowR = s.L * 0.62;
if (p.get('noo')) e.ocean.mesh.visible = false; if (p.get('notier')) m.tiers[+p.get('notier')!]!.visible = false;
let t = 60; const u = n('u', 12);
for (let i = 0; i < 9; i++) { t += 0.15; e.wakes.begin(); if (u > 0) { const pts = []; for (let k = 0; k < 60; k++) pts.push({ x: 0, z: -s.L * 0.4 + s.L * 0.9 + k * 14, px: 1, pz: 0, d: k * 14, u, age: k * 14 / u }); e.wakes.trail(pts, s.B, 1); } e.wakes.hull(0, 0, 0, s.L, s.B, u, 1); e.render(t, 0.15, new THREE.Vector3(), 700); }
(window as any).info = { tris: m.sg.g.tris.map(Math.round), calls: e.r.info.render.calls }; if (n('mesure', 0)) { const px = new Uint8Array(4), gl = e.r.getContext(), T: number[] = []; for (let i = 0; i < n('mesure', 0); i++) { const t0 = performance.now(); e.render(200 + i * 0.1, 0.1, new THREE.Vector3(), 700); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); T.push(performance.now() - t0); } T.sort((a, b) => a - b); (window as any).info.msImage = Math.round(T[0]); /* bench */ } document.title = 'ready';
