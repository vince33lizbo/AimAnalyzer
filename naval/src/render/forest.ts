// Végétation par niveaux de détail : chaque bosquet choisit son modèle d'après la taille des arbres à l'écran.
import * as THREE from 'three';
interface Clump { x: number; y: number; z: number; r: number; at: number; n: number; lod: number }
/** Hauteur à l'écran (pixels) sous laquelle un arbre passe au modèle moyen, puis au modèle lointain. */
const STEP = [46, 15], TALL = 9, CELL = 260;
export class Forest {
  group = new THREE.Group(); private meshes: THREE.InstancedMesh[]; private all: Float32Array; private clumps: Clump[] = [];
  /** `geos` : modèles du plus fin au plus simple ; `m` : une matrice par arbre. */
  constructor(geos: THREE.BufferGeometry[], mat: THREE.Material, m: THREE.Matrix4[]) {
    const cells = new Map<string, THREE.Matrix4[]>(), all = (this.all = new Float32Array(m.length * 16)), sphere = new THREE.Sphere(), box = new THREE.Box3(), p = new THREE.Vector3();
    for (const a of m) { const k = `${Math.floor(a.elements[12] / CELL)}/${Math.floor(a.elements[14] / CELL)}`, c = cells.get(k); if (c) c.push(a); else cells.set(k, [a]); box.expandByPoint(p.setFromMatrixPosition(a)); }
    let i = 0; for (const c of cells.values()) { const o: Clump = { x: 0, y: 0, z: 0, r: 0, at: i, n: c.length, lod: -1 }; for (const a of c) { a.toArray(all, i++ * 16); o.x += a.elements[12] / c.length; o.y += a.elements[13] / c.length; o.z += a.elements[14] / c.length; } for (const a of c) o.r = Math.max(o.r, Math.hypot(a.elements[12] - o.x, a.elements[14] - o.z)); this.clumps.push(o); }
    box.getBoundingSphere(sphere).radius += 20;
    this.meshes = geos.map(g => { const M = new THREE.InstancedMesh(g, mat, m.length); M.instanceMatrix.setUsage(THREE.DynamicDrawUsage); M.count = 0; M.visible = false; M.boundingSphere = sphere.clone(); this.group.add(M); return M; });
  }
  /** `px` : pixels par radian au centre de l'image. Les matrices ne sont renvoyées à la carte graphique que si un bosquet change de modèle. */
  update(cam: THREE.Vector3, px: number) {
    let moved = false; for (const c of this.clumps) { const d = Math.max(1, Math.hypot(cam.x - c.x, cam.y - c.y, cam.z - c.z) - c.r), h = (TALL * px) / d; let l = 0; while (l < STEP.length && h < STEP[l] * (c.lod > l ? 1.12 : 1)) l++; if (l !== c.lod) { c.lod = l; moved = true; } }
    if (!moved) return;
    this.meshes.forEach((M, l) => { const a = M.instanceMatrix.array as Float32Array; let n = 0; for (const c of this.clumps) if (c.lod === l) { a.set(this.all.subarray(c.at * 16, (c.at + c.n) * 16), n * 16); n += c.n; } M.count = n; M.visible = n > 0; if (n) { M.instanceMatrix.clearUpdateRanges(); M.instanceMatrix.addUpdateRange(0, n * 16); M.instanceMatrix.needsUpdate = true; } });
  }
  dispose() { for (const M of this.meshes) M.dispose(); }
}
