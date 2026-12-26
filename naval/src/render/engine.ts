import * as THREE from 'three';
import { OceanFFT } from './fftgpu';
import { Sky, type SkyParams } from './sky';
import { OceanMesh, WakeMaps } from './oceanmesh';
import { Post } from './post';
import { U } from './glsl';
import { loadTextures } from './tex';
import type { SeaState } from '../sim/ocean';
import { clamp, damp, lerp, smooth } from '../sim/core';
import { DETAIL } from './shipmodel';

/* Lueurs des explosions : une lampe éteinte ou trop lointaine ne coûte plus son calcul d'éclairage à chaque pixel. Image inchangée. */
{ const C = THREE.ShaderChunk as Record<string, string>, a = 'getPointLightInfo( pointLight, geometryPosition, directLight );', i = C.lights_fragment_begin.indexOf(a), re = 'RE_Direct( directLight'; if (i > 0) { const j = C.lights_fragment_begin.indexOf(re, i); if (j > 0) C.lights_fragment_begin = C.lights_fragment_begin.slice(0, j) + 'if ( directLight.visible ) ' + C.lights_fragment_begin.slice(j); } }
export type Quality = 'bas' | 'moyen' | 'haut' | 'ultra';
/** seg, leaf : facettes par côté d'un carreau de mer et taille du plus petit carreau. Des facettes de moins d'un pixel de haut au loin coûtent plusieurs fois le prix normal à une carte de téléphone, qui calcule toujours par blocs de quatre pixels.
 * mp : mégapixels calculés visés ; dpr : densité imposée (essais). */
export interface QSet { mp: number; dpr?: number; seg: number; leaf: number; msaa: number; panoW: number; panoH: number; steps: number; tiles: number; shadow: number; refl: number; wake: number; ssao: boolean; parts: number; lod: number; aniso: number; /** grande mêlée : reflet et ombres calculés une image sur deux, chacun son tour */ turns?: boolean; /** densité des arbres, 1 si absent */ trees?: number }
export const QUALITY: Record<Quality, QSet> = {
  bas: { mp: 0.9, seg: 16, leaf: 32, msaa: 0, panoW: 1024, panoH: 256, steps: 28, tiles: 48, shadow: 1024, refl: 0, wake: 512, ssao: false, parts: 2500, lod: 0.5, aniso: 2 },
  moyen: { mp: 1.5, seg: 16, leaf: 16, msaa: 2, panoW: 1536, panoH: 384, steps: 40, tiles: 48, shadow: 2048, refl: 0.35, wake: 1024, ssao: true, parts: 5000, lod: 0.8, aniso: 4 },
  haut: { mp: 3.4, seg: 28, leaf: 16, msaa: 4, panoW: 2048, panoH: 512, steps: 56, tiles: 64, shadow: 3072, refl: 0.5, wake: 1024, ssao: true, parts: 8000, lod: 1.2, aniso: 8 },
  ultra: { mp: 8.3, seg: 64, leaf: 32, msaa: 4, panoW: 3072, panoH: 768, steps: 72, tiles: 80, shadow: 4096, refl: 0.75, wake: 2048, ssao: true, parts: 14000, lod: 2, aniso: 16 },
};
/** Téléphone : même définition que « moyen » (l'image doit rester nette), en allégeant ce qu'un petit écran ne montre pas : grain des ombres et du reflet, nombre de particules, finesse du calcul des nuages. */
export const PHONE: Partial<QSet> = { aniso: 2, shadow: 1536, refl: 0.3, parts: 3000, steps: 32, tiles: 64, lod: 0.65, turns: true };
/** Palier de départ sur téléphone : le jeu part léger et remonte s'il reste de la marge, plutôt que de saccader avant de s'alléger. */
export const PHONE_LEVEL = 2;
/** Paliers d'allègement. D'abord ce qui ne se voit presque pas (reflets plus grossiers, détails lointains, occlusion), la définition seulement ensuite, et jamais jusqu'au flou.
 * k : définition ; refl : finesse du reflet (0 = sans) ; det : portée des détails ; aa : échantillons de lissage au plus. */
export const LADDER = [{ k: 1, ssao: true, refl: 1, det: 1, aa: 4 }, { k: 1, ssao: true, refl: 0.7, det: 0.85, aa: 4 }, { k: 1, ssao: false, refl: 0.6, det: 0.7, aa: 2 }, { k: 0.9, ssao: false, refl: 0.6, det: 0.7, aa: 2 }, { k: 0.8, ssao: false, refl: 0, det: 0.6, aa: 2 }, { k: 0.72, ssao: false, refl: 0, det: 0.55, aa: 2 }, { k: 0.63, ssao: false, refl: 0, det: 0.5, aa: 0 }];
export class Engine {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(50, 1, 1, 120000); fft: OceanFFT; sky: Sky; ocean: OceanMesh; wakes: WakeMaps; post: Post; q: QSet; textures: Promise<void>;
  sun = new THREE.DirectionalLight(0xffffff, 1); /** centre et rayon de la zone couverte par les ombres */ shadowAt = new THREE.Vector3(); shadowR = 140; refRT: THREE.WebGLRenderTarget | null = null; private vcam = new THREE.PerspectiveCamera(); private nTex: THREE.Texture | null = null;
  /** ombres calculées avec la vue et non avec le reflet : pour les scènes dont les maquettes ne sont pas reflétées */ shadowInView = false; /** hauteur (m) au-delà de laquelle on se passe du reflet des navires */ reflTop = 1500; /** objets masqués pendant le rendu du reflet */ noReflect: THREE.Object3D[] = []; exposureBias = 1.2; autoExp = 0.2; time = 0; hs = 1; /** réglage du joueur */ scale = 1; /** image calculée plus fine que l'écran, puis réduite : ordinateurs puissants */ over = 1; /** allègement automatique : 0 = plein, voir LADDER */ level = 0; inW = 2; inH = 2; /** portée des détails au palier courant */ get detail() { return LADDER[this.level].det; } /** travail du processeur pour dessiner (ms) */ cpuMs = 0; private lastT = NaN; private odd = false; private refAt = new THREE.Vector3(1e9, 0, 0); private refTo = new THREE.Vector3(); /** chemin du vent cumulé, quand sa direction change en cours de partie ; nul : vent constant */ drift: THREE.Vector2 | null = null;
  constructor(public canvas: HTMLCanvasElement, quality: Quality, sea: SeaState, override: Partial<QSet> = {}) {
    this.q = { ...QUALITY[quality], ...override }; const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    const fl = r.extensions.has('EXT_color_buffer_float'); r.extensions.has('EXT_color_buffer_half_float'); r.extensions.has('OES_texture_float_linear'); const an = Math.min(this.q.aniso, r.capabilities.getMaxAnisotropy());
    /* textures en arrière-plan : le jeu démarre sans les attendre */ this.textures = loadTextures(quality === 'bas' ? 256 : 512, Math.min(an, 8)); this.fft = new OceanFFT(sea, an, fl); this.setMss(sea); this.fft.update(r, 0); this.sky = new Sky(r, this.q.panoW, this.q.panoH, this.q.tiles, this.q.steps); this.ocean = new OceanMesh(r, this.q.seg, this.q.leaf, an); this.wakes = new WakeMaps(this.q.wake); this.post = new Post(this.q.msaa); this.post.ssao = this.q.ssao;
    const l = this.sun; l.castShadow = true; l.shadow.mapSize.setScalar(this.q.shadow); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.12; l.shadow.radius = 1.5; this.scene.add(l, l.target, this.sky.dome, this.ocean.mesh); this.noReflect.push(this.ocean.mesh, this.sky.dome); this.cam.layers.enable(DETAIL); if (this.q.refl > 0.6) this.vcam.layers.enable(DETAIL); this.scene.matrixWorldAutoUpdate = false; this.resize();
  }
  setMss(s: SeaState) { U.uMss.value = 0.004 + 0.0042 * s.wind; U.uWindV.value.set(Math.sin(s.windDir) * s.wind, -Math.cos(s.windDir) * s.wind); }
  setSea(s: SeaState) { this.setMss(s); this.fft.setSea(s); }
  /** Nouvelle ambiance immédiate (ciel, soleil, exposition). */
  reset(hour: number, p: SkyParams, t: number) { this.sky.params = { ...p }; this.applyWeather(p, hour); this.sky.rebuildNow(t); this.expose(0, true); }
  applyWeather(p: SkyParams, hour: number) { Object.assign(this.sky.params, p); this.sky.setTime(hour); U.uFog.value = 3 / p.vis; }
  private expose(dt: number, snap = false) {
    const a = U.uAmb.value, s = U.uSunCol.value, lum = (a.r * 0.3 + a.g * 0.59 + a.b * 0.11) * 0.9 + (s.r * 0.3 + s.g * 0.59 + s.b * 0.11) * 0.16 * (0.25 + U.uSunDir.value.y); const under = U.uUnder.value > 0.5 ? 3.4 * clamp(1 - this.cam.position.y / 16, 1, 8) : 1;
    const target = clamp(0.62 / Math.pow(Math.max(lum, 0.0009), 0.66), 0.02, 11) * under; this.autoExp = snap ? target : damp(this.autoExp, target, 1.2, dt); this.post.exposure = this.autoExp * this.exposureBias;
  }
  /** Densité de calcul (pixels calculés par pixel CSS) au palier `l`, sans dépasser celle de l'écran. */
  density(l = this.level) { const css = Math.max(1, (this.canvas.clientWidth || innerWidth) * (this.canvas.clientHeight || innerHeight)), D = this.outDensity(); return clamp((this.q.dpr ?? Math.min(D, Math.sqrt((this.q.mp * 1e6) / css))) * this.scale * this.over * LADDER[l].k, 0.25, D * 1.5); }
  /** Finesse des ombres en cours de partie. */
  setShadow(size: number) { const s = this.sun.shadow; size = Math.min(size, this.r.capabilities.maxTextureSize); if (s.mapSize.x === size) return; s.mapSize.setScalar(size); s.map?.dispose(); s.map = null; }
  private outDensity() { const css = Math.max(1, (this.canvas.clientWidth || innerWidth) * (this.canvas.clientHeight || innerHeight)); return Math.min(3, devicePixelRatio || 1, Math.sqrt((matchMedia('(pointer:coarse)').matches ? 3.8e6 : 8.5e6) / css)); }
  resize() { const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, D = this.outDensity(), d = this.density(), OW = Math.max(2, Math.round(w * D)), OH = Math.max(2, Math.round(h * D)), W = (this.inW = Math.max(2, Math.round(w * d))), H = (this.inH = Math.max(2, Math.round(h * d))), rf = LADDER[this.level].refl * this.q.refl; this.post.samples = Math.min(this.q.msaa, LADDER[this.level].aa); this.post.ssao = this.q.ssao && LADDER[this.level].ssao; this.r.setPixelRatio(1); if (this.canvas.width !== OW || this.canvas.height !== OH) this.r.setSize(OW, OH, false); this.post.resize(W, H, OW, OH); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.refAt.x = 1e9; this.refRT?.dispose(); this.refRT = rf > 0 ? new THREE.WebGLRenderTarget(Math.max(2, Math.floor(W * rf)), Math.max(2, Math.floor(H * rf)), { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }) : null; }
  // Durée réelle du travail de la carte graphique, mesurée par barrière de synchronisation (une image sur huit).
  gpuMs = 0; gpuN = 0; private fence: WebGLSync | null = null; private fenceN = 0;
  private clock(t0: number) { if (this.fence || ++this.fenceN % 8) return; const gl = this.r.getContext() as WebGL2RenderingContext, f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!f) return; this.fence = f; gl.flush(); const poll = () => { if (this.fence !== f) return; const s = gl.isContextLost() ? gl.WAIT_FAILED : gl.clientWaitSync(f, 0, 0), t = performance.now() - t0; if (s === gl.TIMEOUT_EXPIRED && t < 400) { setTimeout(poll, 2); return; } gl.deleteSync(f); this.fence = null; if (s === gl.WAIT_FAILED) return; this.gpuMs = this.gpuN++ ? this.gpuMs + (t - this.gpuMs) * 0.2 : t; }; setTimeout(poll, 1); }
  /** Prépare les programmes de la carte graphique pendant l'écran de chargement. Le ciel doit déjà éclairer la scène, sinon tout serait à refaire à la première image ; chaque matériau est préparé avec et sans ombre portée, car un missile ou un avion qui apparaît en plein combat figerait l'image le temps de la préparation. */
  async prepare(extra: THREE.Object3D[] = []) {
    this.scene.environment = this.sky.env; const G = new THREE.Group(), seen = new Set<string>(), all: THREE.Object3D[] = [...extra]; this.scene.traverse(o => all.push(o));
    for (const o of all) { const m = o as THREE.InstancedMesh; if (!m.isMesh || Array.isArray(m.material) || (m.material as THREE.ShaderMaterial).isShaderMaterial) continue; for (const s of [true, false]) { const k = m.material.customProgramCacheKey() + m.material.side + m.material.transparent + !!m.isInstancedMesh + !!m.instanceColor + s; if (seen.has(k)) continue; seen.add(k); const c = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, m.material, 1) : new THREE.Mesh(m.geometry, m.material); if (m.isInstancedMesh && m.instanceColor) (c as THREE.InstancedMesh).instanceColor = m.instanceColor; c.receiveShadow = s; G.add(c); } }
    const old = this.r.getRenderTarget(); this.r.setRenderTarget(this.post.hdr); const late = new Promise<void>(r => setTimeout(r, 9000)); try { await Promise.race([Promise.all([this.r.compileAsync(this.scene, this.cam), this.r.compileAsync(G, this.cam, this.scene)]), late]); } catch (e) { console.warn('Préparation incomplète', e); } this.r.setRenderTarget(old); for (const c of G.children) if ((c as THREE.InstancedMesh).isInstancedMesh) { (c as THREE.InstancedMesh).instanceColor = null; (c as THREE.InstancedMesh).dispose(); }
  }
  render(time: number, dt: number, wakeCenter: THREE.Vector3, wakeNear: number) {
    const t0 = performance.now(), r = this.r, cam = this.cam; r.info.reset(); this.time = time; U.uTime.value = time; U.uSeaH.value = this.hs; if (this.drift) U.uDrift.value.copy(this.drift); else U.uDrift.value.copy(U.uWindV.value).multiplyScalar(time); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    if (time !== this.lastT) { const alt = !!this.q.turns && this.shadowInView && dt > 1e-3; this.odd = !this.odd; /* grandes vagues une image, petites vagues la suivante */ const first = this.lastT !== this.lastT; this.fft.update(r, time, cam.position.y > 180, alt && !first ? (this.odd ? [0] : [1, 2]) : undefined); this.lastT = time; } this.scene.updateMatrixWorld(); this.sky.update(time, dt, cam); this.scene.environment = this.sky.env; this.expose(dt);
    const l = this.sun, sd = U.uSunDir.value, sc = U.uSunCol.value, m = Math.max(sc.r, sc.g, sc.b, 1e-4); l.color.setRGB(sc.r / m, sc.g / m, sc.b / m); l.intensity = m; const R = this.shadowR, sh = l.shadow.camera as THREE.OrthographicCamera;
    if (sh.right !== R) { sh.left = sh.bottom = -R; sh.right = sh.top = R; sh.near = 1; sh.far = R * 6; sh.updateProjectionMatrix(); } l.target.position.copy(this.shadowAt); l.position.copy(this.shadowAt).addScaledVector(sd, R * 3); l.target.updateMatrixWorld(); l.updateMatrixWorld();
    this.wakes.render(r, wakeCenter.x, wakeCenter.z, wakeNear, Math.max(6000, wakeNear * 3), this.ocean.mat);
    const ou = this.ocean.mat.uniforms, refl = !!this.refRT && cam.position.y > 1.5 && cam.position.y < this.reflTop; ou.uRefOn.value = refl ? 1 : 0;
    /* Reflet et ombres chacun leur tour : le reflet garde la caméra avec laquelle il a été calculé et reste donc à sa place sur l'eau. Une vue qui saute les refait tout de suite. */ const look = cam.getWorldDirection(new THREE.Vector3()), jump = this.refAt.distanceTo(cam.position) > 12 || this.refTo.dot(look) < 0.985, turn = !this.q.turns || !this.shadowInView || dt <= 1e-3 || jump;
    if (turn || this.odd) { this.refAt.copy(cam.position); this.refTo.copy(look); }
    if (refl && (turn || this.odd)) { const v = this.vcam, P = cam.position, d = look, u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); v.position.set(P.x, -P.y, P.z); v.up.set(u.x, -u.y, u.z); v.lookAt(P.x + d.x, -(P.y + d.y), P.z + d.z); v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse); v.updateMatrixWorld();
      ou.uRefM.value.multiplyMatrices(v.projectionMatrix, v.matrixWorldInverse); const vis = this.noReflect.map(o => o.visible); this.noReflect.forEach(o => (o.visible = false)); r.setClearColor(0, 0); r.setRenderTarget(this.refRT); r.clear(); ou.uRef.value = null; U.uClip.value = 1; r.shadowMap.autoUpdate = !this.shadowInView; r.render(this.scene, v); U.uClip.value = 0; this.noReflect.forEach((o, i) => (o.visible = vis[i])); ou.uRef.value = this.refRT!.texture; r.shadowMap.autoUpdate = this.shadowInView; }
    if (!turn && this.odd) r.shadowMap.autoUpdate = false;
    this.sky.syncDome(cam); this.ocean.update(cam, this.hs); r.setClearColor(0, 1); r.setRenderTarget(this.post.hdr); r.clear();
    const st = l.shadow.map?.depthTexture; ou.uShOn.value = st ? 1 : 0; if (st) { ou.uShT.value = st; ou.uShM.value.copy(l.shadow.matrix); }
    r.render(this.scene, cam); r.shadowMap.autoUpdate = true; this.post.shafts = 1; this.post.render(r, cam, this.sky.sun, smooth(-0.03, 0.03, this.sky.sun.y) * lerp(1, 0.1, this.sky.params.cover) * (U.uUnder.value > 0.5 ? 0 : 1)); this.cpuMs += (performance.now() - t0 - this.cpuMs) * 0.1; this.clock(t0);
  }
}
