// Banc visuel des petits modèles : ?m=equipage (figurines des ponts), equipage-int (détaillées), chasseur, helico, drone, dronec
import * as THREE from 'three';
import { Engine } from '../render/engine';
import { CREW_COL, CREW_GEAR, CrewMesh, type Pose, type Role } from '../render/crew';
import { drone, fighter, gear, helo } from '../render/parts';
import { steelMaterial } from '../render/steel';
const p = new URLSearchParams(location.search), n = (k: string, d: number) => +(p.get(k) ?? d), kind = p.get('m') ?? 'equipage';
const e = new Engine(document.getElementById('c') as HTMLCanvasElement, 'moyen', { wind: 5, windDir: 1, swell: 0.3, swellDir: 0.6, swellLen: 160 }, { panoW: 1024, panoH: 256, refl: 0, msaa: 2, tiles: 8, shadow: 2048 });
await e.textures; e.reset(n('h', 10), { cover: 0.4, storm: 0, vis: 40000, cirrus: 0.5 }, 0); const root = new THREE.Group(); root.position.y = 12; e.scene.add(root); let tris = 0;
if (kind.startsWith('equipage')) {
  const roles = Object.keys(CREW_COL) as Role[], cm = new CrewMesh(roles.length, false, kind === 'equipage-int'), o = new THREE.Object3D(); roles.forEach((r, i) => { o.position.set((i - (roles.length - 1) / 2) * 0.95, 0, 0); o.rotation.y = n('ry', 0.3); o.updateMatrix(); cm.mesh.setMatrixAt(i, o.matrix); cm.P.setXYZW(i, (p.has('pose') ? n('pose', 0) : i) as Pose, i * 2.7, CREW_GEAR[r], i + 1); cm.S.setXYZ(i, ...CREW_COL[r][0]); cm.H.setXYZ(i, ...CREW_COL[r][1]); }); cm.flush(roles.length); root.add(cm.mesh); tris = cm.mesh.geometry.getAttribute('position').count / 3;
} else { const m = steelMaterial(undefined, {}, true), add = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; root.add(q); tris += g.getAttribute('position').count / 3; }; if (kind === 'helico') { const h = helo(); add(h.body.all()); add(h.rotor.all(), 0, 2.55, 0.4); add(h.tail.all(), 0.35, 1.9, 9.6); } else if (kind === 'chasseur') { const f = fighter(n('plie', 0) > 0); if (n('train', 0)) gear(f, 1.9, 4.6, -1.2, 1.5); add(f.all()); } else add(drone(kind === 'dronec').all()); }
const az = n('az', 0) * Math.PI / 180, el = n('el', 6) * Math.PI / 180, d = n('d', 7), ty = 12 + n('ty', 0.95), tx = n('tx', 0); e.cam.fov = n('fov', 40); e.cam.near = 0.1; e.cam.position.set(tx + Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d); e.cam.lookAt(tx, ty, 0); e.shadowAt.set(0, 12, 0); e.shadowR = Math.max(6, d);
for (let i = 0; i < 4; i++) e.render(60 + i * 0.1, 0.1, new THREE.Vector3(), 700); (window as any).info = { tris }; document.title = 'ready';
