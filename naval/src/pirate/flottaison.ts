// Aventure : les caisses et les coffres qui flottent, en un seul ordre de dessin.
import * as THREE from 'three';
import type { Crate } from './epaves';
const MAX = 60, o = new THREE.Object3D(), WOOD = new THREE.Color(0.46, 0.27, 0.12), GOLD = new THREE.Color(1, 0.68, 0.16);
export class Flottaison {
  private m: THREE.InstancedMesh;
  constructor(private root: THREE.Object3D) { const g = new THREE.BoxGeometry(2.4, 1.7, 1.8); this.m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.8 }), MAX); this.m.frustumCulled = false; this.m.count = 0; for (let i = 0; i < MAX; i++) this.m.setColorAt(i, WOOD); root.add(this.m); }
  update(L: readonly Crate[], t: number, height: (x: number, z: number) => number) { const n = Math.min(MAX, L.length); this.m.count = n; if (!n) return; for (let i = 0; i < n; i++) { const c = L[i], k = c.x * 0.37 + c.z * 0.21; /* elles s'enfoncent à la fin */ o.position.set(c.x, height(c.x, c.z) + 0.35 - Math.max(0, c.t - 400) * 0.12, c.z); o.rotation.set(Math.sin(t * 0.9 + k) * 0.22, k + t * 0.05, Math.cos(t * 0.7 + k) * 0.2); o.scale.setScalar(c.chest ? 1.15 : 1); o.updateMatrix(); this.m.setMatrixAt(i, o.matrix); this.m.setColorAt(i, c.chest ? GOLD : WOOD); } this.m.instanceMatrix.needsUpdate = true; this.m.instanceColor!.needsUpdate = true; }
  dispose() { this.root.remove(this.m); this.m.geometry.dispose(); (this.m.material as THREE.Material).dispose(); this.m.dispose(); }
}
