import * as THREE from 'three';
import { Engine } from '../render/engine';
import { U } from '../render/glsl';
const p = new URLSearchParams(location.search), n = (k: string, d: number) => +(p.get(k) ?? d);
const sea = { wind: n('wind', 9), windDir: 1, swell: n('swell', 1), swellDir: 0.6, swellLen: 160 };
const e = new Engine(document.getElementById('c') as HTMLCanvasElement, 'moyen', sea, { panoW: 1024, panoH: 256, refl: 0, msaa: 0, tiles: 8 });
e.reset(n('h', 10), { cover: n('cover', 0.45), storm: n('storm', 0), vis: n('vis', 40000), cirrus: 0.5 }, 0);
e.cam.position.set(0, n('y', 14), 0); e.cam.fov = n('fov', 55); const az = n('az', 90) * Math.PI / 180, el = n('el', 0) * Math.PI / 180; e.cam.lookAt(Math.sin(az) * Math.cos(el) * 100, e.cam.position.y + Math.sin(el) * 100, -Math.cos(az) * Math.cos(el) * 100);
if (e.cam.position.y < 0) U.uUnder.value = 1;
let t = 60; e.wakes.begin();
for (let i = 0; i < 12; i++) { t += 0.15; e.render(t, 0.15, new THREE.Vector3(), 700); }
(window as any).info = { exp: e.post.exposure, amb: U.uAmb.value.toArray(), hor: U.uHor.value.toArray(), sun: U.uSunCol.value.toArray(), patches: e.ocean.count, tris: e.r.info.render.triangles, sh: !!e.sun.shadow.map?.depthTexture };
document.title = 'ready';
