#!/usr/bin/env python3
"""Fabrique public/textures/marins.bin : les hommes du mode pirate, tirés du « Pirate Kit » de Quaternius (CC0).

  python3 tools/marins.py dossier_du_kit        (dossier contenant Characters_*.gltf et Weapon_Pistol.gltf, Weapon_Rifle.gltf)
  NODE_PATH doit donner accès à meshoptimizer (npm i meshoptimizer dans un dossier à part).

Ce que fait l'outil : os réduits à 19 (doigts figés en poing), plus deux repères (main droite, tête) pour les armes et les chapeaux ;
couleurs de l'atlas remplacées par un numéro de zone, coloré par le jeu (peau, veste, culotte…) ; deux finesses par maille ;
animations cuites en matrices, une rangée par image. Le format est lu par src/pirate/troupe.ts.
"""
import base64, io, json, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image

SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'textures', 'marins.bin')
TYPES = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
# Jambes d'abord : le jeu leur donne une autre animation qu'au buste.
BONES = ['Hips', 'UpperLeg.L', 'UpperLeg.R', 'LowerLeg.L', 'LowerLeg.R', 'Foot.L', 'Foot.R', 'Abdomen', 'Torso', 'Neck', 'Head', 'Shoulder.L', 'Shoulder.R', 'UpperArm.L', 'UpperArm.R', 'LowerArm.L', 'LowerArm.R', 'Middle1.L', 'Middle1.R']
HAND, HEAD = len(BONES), len(BONES) + 1; NB = len(BONES) + 2; K = 1.2  # K : taille en mètres
SKIN, COAT, SHIRT, TROU, HAT, TRIM, LEATHER, HAIR, DARK, GOLD, STEEL, WOOD, WING, BLUE, BEAK, WHITE = range(16)
CAP = 'Characters_Captain_Barbarossa'
WHO = [CAP, 'Characters_Anne', 'Characters_Henry']
ZONES = {
    CAP: {(192, 144, 108): SKIN, (156, 72, 36): HAIR, (132, 24, 24): TROU, (60, 48, 36): COAT, (36, 36, 36): HAT, (120, 120, 120): STEEL, (84, 60, 36): LEATHER, (24, 24, 24): DARK, (96, 60, 36): LEATHER, (132, 84, 48): WOOD, (72, 72, 84): STEEL, (120, 108, 84): SHIRT},
    'Characters_Anne': {(144, 120, 72): HAIR, (192, 144, 108): SKIN, (36, 36, 36): LEATHER, (132, 84, 48): TROU, (120, 108, 84): SHIRT, (60, 48, 36): COAT, (204, 156, 72): GOLD, (24, 24, 24): DARK, (60, 48, 48): HAIR},
    'Characters_Henry': {(84, 60, 36): SKIN, (24, 24, 24): DARK, (24, 24, 12): HAIR, (120, 108, 84): SHIRT, (132, 24, 24): HAT, (60, 60, 48): COAT, (204, 156, 72): GOLD, (48, 84, 96): TROU, (84, 48, 24): LEATHER, (192, 192, 192): TRIM},
}
PARROT = {(24, 24, 24): DARK, (60, 120, 156): BLUE, (72, 156, 0): WING, (180, 108, 48): BEAK, (192, 192, 192): WHITE, (48, 48, 48): DARK}
ARMS = {(132, 84, 48): WOOD, (228, 168, 60): GOLD, (132, 120, 120): STEEL, (156, 156, 156): STEEL}


class Gltf:
    def __init__(self, name):
        self.j = json.load(open(os.path.join(SRC, name + '.gltf'))); self.b = [base64.b64decode(b['uri'].split(',')[1]) for b in self.j['buffers']]; self.nodes = self.j['nodes']; self.names = [n['name'] for n in self.nodes]
        self.par = {c: i for i, n in enumerate(self.nodes) for c in n.get('children', [])}; v = self.j['bufferViews'][self.j['images'][0]['bufferView']]; o = v.get('byteOffset', 0); self.atlas = np.asarray(Image.open(io.BytesIO(self.b[v['buffer']][o:o + v['byteLength']])).convert('RGB'))
        self.rest = [(np.array(n.get('translation', [0, 0, 0]), float), np.array(n.get('rotation', [0, 0, 0, 1]), float), np.array(n.get('scale', [1, 1, 1]), float)) for n in self.nodes]
        if 'skins' in self.j: s = self.j['skins'][0]; self.joints = s['joints']; self.ib = self.acc(s['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); self.clips = {a['name']: a for a in self.j.get('animations', [])}

    def acc(self, i):
        a = self.j['accessors'][i]; v = self.j['bufferViews'][a['bufferView']]; n = SIZE[a['type']]; d = np.dtype(TYPES[a['componentType']]); o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', 0) or d.itemsize * n
        return np.stack([np.frombuffer(self.b[v['buffer']], d, n, o + k * st) for k in range(a['count'])]) if st != d.itemsize * n else np.frombuffer(self.b[v['buffer']], d, a['count'] * n, o).reshape(-1, n)

    def length(self, clip): return max(self.j['accessors'][s['input']]['max'][0] for s in self.clips[clip]['samplers'])

    def pose(self, clip, t, only=None):
        """Poses locales à l'instant t ; `only` limite aux articulations voulues."""
        p = {n: list(r) for n, r in zip(self.names, self.rest)}
        for c in self.clips[clip]['channels']:
            n = self.names[c['target']['node']]; s = self.clips[clip]['samplers'][c['sampler']]; T = self.acc(s['input'])[:, 0]; V = self.acc(s['output']).astype(float); k = int(np.clip(np.searchsorted(T, t, 'right') - 1, 0, max(0, len(T) - 2))); f = 0 if len(T) < 2 else np.clip((t - T[k]) / (T[k + 1] - T[k]), 0, 1); a, b = V[k], V[min(k + 1, len(T) - 1)]
            i = {'translation': 0, 'rotation': 1, 'scale': 2}[c['target']['path']]
            if i == 1: b = b if a @ b >= 0 else -b; q = a + (b - a) * f; p[n][1] = q / np.linalg.norm(q)
            else: p[n][i] = a + (b - a) * f
        return p

    def world(self, p):
        g = {}
        def go(i):
            if i in g: return g[i]
            m = trs(*p[self.names[i]]); g[i] = go(self.par[i]) @ m if i in self.par else m; return g[i]
        return {n: go(i) for i, n in enumerate(self.names)}

    def faces(self, node, zones, split=None):
        """Triangles et sommets d'un objet, dédoublés par zone de couleur."""
        P, N, J, W, Z, I = [], [], [], [], [], []; base = 0
        for q in self.j['meshes'][self.nodes[node]['mesh']]['primitives']:
            A = q['attributes']; pos, nor, uv = self.acc(A['POSITION']), self.acc(A['NORMAL']), self.acc(A['TEXCOORD_0']); idx = self.acc(q['indices'])[:, 0].astype(int).reshape(-1, 3); c = uv[idx].mean(1); h, w = self.atlas.shape[:2]
            px = self.atlas[(np.clip(c[:, 1] % 1, 0, .999) * h).astype(int), (np.clip(c[:, 0] % 1, 0, .999) * w).astype(int)] // 12 * 12; z = np.array([zones.get(tuple(int(x) for x in k), DARK) for k in px])
            if split is not None: z = split(z, pos[idx].mean(1))
            key = idx * 16 + z[:, None]; u, inv = np.unique(key, return_inverse=True); v = u // 16; P.append(pos[v]); N.append(nor[v]); Z.append(u % 16); I.append(inv.reshape(-1, 3) + base); base += len(u)
            if 'JOINTS_0' in A: J.append(self.acc(A['JOINTS_0'])[v]); W.append(self.acc(A['WEIGHTS_0'])[v].astype(float))
        return np.concatenate(P).astype(float), np.concatenate(N).astype(float), np.concatenate(J) if J else None, np.concatenate(W) if W else None, np.concatenate(Z), np.concatenate(I)


def quat(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def trs(t, q, s): m = np.eye(4); m[:3, :3] = quat(q) * s; m[:3, 3] = t; return m
def turn(a, b):
    """Rotation qui amène la direction a sur b."""
    a, b = a / np.linalg.norm(a), np.array(b, float) / np.linalg.norm(b); v = np.cross(a, b); c = a @ b
    if c < -.9999: return np.diag([-1., -1., 1.])
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + k + k @ k / (1 + c)
def unquat(m):
    m = m / np.linalg.norm(m, axis=0); w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    if w > 1e-3: return np.array([(m[2, 1] - m[1, 2]) / (4 * w), (m[0, 2] - m[2, 0]) / (4 * w), (m[1, 0] - m[0, 1]) / (4 * w), w])
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3; r = np.sqrt(max(1e-9, 1 + m[i, i] - m[j, j] - m[k, k])); q = np.zeros(4); q[i] = r / 2; q[j] = (m[j, i] + m[i, j]) / (2 * r); q[k] = (m[k, i] + m[i, k]) / (2 * r); q[3] = (m[k, j] - m[j, k]) / (2 * r); return q


def aim(g, p, bone, child, d):
    """Tourne un os pour que son enfant parte dans la direction d (modèle tourné vers +z, sa droite vers -x)."""
    w = g.world(p); R = turn(w[child][:3, 3] - w[bone][:3, 3], d); up = w[g.names[g.par[g.names.index(bone)]]][:3, :3]; up = up / np.linalg.norm(up, axis=0); p[bone][1] = unquat(up.T @ R @ (w[bone][:3, :3] / np.linalg.norm(w[bone][:3, :3], axis=0)))


def arms(g, p, r=None, l=None):
    for s, v in (('R', r), ('L', l)):
        if v: aim(g, p, 'UpperArm.' + s, 'LowerArm.' + s, v[0]); aim(g, p, 'LowerArm.' + s, 'Middle1.' + s, v[1])
    return p


# Images par animation ; celles que le kit n'a pas sont des poses composées à partir des siennes.
CLIPS = [('Idle', 12), ('Walk', 16), ('Run', 14), ('Sword', 18), ('Death', 14), ('HitReact', 8), ('Jump_Idle', 6), ('Wave', 18), ('Duck', 10)]
POSES = ['vise', 'recul', 'epaule', 'garde', 'rend', 'joie', 'joie2', 'tombe', 'pare', 'hisse', 'hisse2']
def compose(g, k):
    i = g.pose('Idle', 0)
    if k == 'vise': return arms(g, i, ([-.12, -.05, 1], [.02, .06, 1]), ([.45, -1, -.1], [.2, -.8, .5]))
    if k == 'recul': return arms(g, i, ([-.15, .1, 1], [.02, .95, .7]), ([.5, -1, -.2], [.3, -.8, .4]))
    if k == 'epaule': return arms(g, i, ([-.75, -.35, .35], [.75, .25, .7]), ([-.05, -.1, 1], [-.35, .2, 1]))
    if k == 'garde': return arms(g, i, ([-.45, -.55, .7], [.15, .5, .9]), ([.7, -.7, .1], [.3, .3, .8]))
    if k == 'pare': return arms(g, i, ([-.35, .25, 1], [.75, .75, .3]), ([.6, -.5, .5], [-.1, .5, .8]))
    if k == 'rend': return arms(g, g.pose('Duck', g.length('Duck') * .5), ([-.8, .5, .1], [.1, 1, .1]), ([.8, .5, .1], [-.1, 1, .1]))
    if k == 'joie': return arms(g, i, ([-.5, .9, .1], [-.1, 1, .1]), ([.5, .9, .1], [.1, 1, .1]))
    if k == 'joie2': return arms(g, i, ([-.9, .3, .2], [-.3, 1, .2]), ([.9, .3, .2], [.3, 1, .2]))
    if k == 'tombe': return arms(g, g.pose('Jump_Idle', 0), ([-1, .35, .1], [-.8, .7, .2]), ([1, .35, .1], [.8, .7, .2]))
    if k == 'hisse': return arms(g, i, ([-.1, .55, 1], [.1, .9, .5]), ([.15, .2, 1], [-.1, .5, 1]))
    if k == 'hisse2': return arms(g, i, ([-.2, -.7, .8], [.15, -.1, 1]), ([.2, -.5, .9], [-.15, .1, 1]))


FLIP = np.diag([-K, K, -K, 1.])  # le jeu regarde vers -z
def simplify(P, N, Z, I, want, err):
    """meshoptimizer, normales comprises ; les frontières de couleur restent en place."""
    d = tempfile.mkdtemp(); P.astype('<f4').tofile(d + '/p'); N.astype('<f4').tofile(d + '/n'); I.astype('<u4').tofile(d + '/i')
    js = "const f=require('fs'),d=process.argv[1],{MeshoptSimplifier:M}=require('meshoptimizer');const F=(k,T)=>{const b=f.readFileSync(d+'/'+k);return new T(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));};M.ready.then(()=>{const p=F('p',Float32Array),n=F('n',Float32Array),i=F('i',Uint32Array);const [o,e]=M.simplifyWithAttributes(i,p,3,n,3,[.25,.25,.25],null,+process.argv[2]*3,+process.argv[3],['Prune']);f.writeFileSync(d+'/o',Buffer.from(o.buffer,o.byteOffset,o.byteLength));});"
    subprocess.run(['node', '-e', js, d, str(want), str(err)], check=True); return np.fromfile(d + '/o', '<u4').astype(int).reshape(-1, 3)


meshes, frames = {}, []
def store(name, P, N, B, W, Z, I, wants):
    for lod, (want, err) in enumerate(wants):
        o = simplify(P, N, Z, I, want, err); u, inv = np.unique(o, return_inverse=True); meshes[f'{name}{lod}'] = (P[u], N[u] / np.maximum(1e-6, np.linalg.norm(N[u], axis=1))[:, None], B[u], W[u], Z[u], inv.reshape(-1, 3)); print(f'{name}{lod}', len(o), 'triangles', len(u), 'sommets')


BODY = [(2600, .02), (520, .12)]; cap = Gltf(CAP); table = {}; n = 0
for k, c in CLIPS: table[k] = [n, c, round(cap.length(k), 3)]; n += c
for k in POSES: table[k] = [n, 1, 1]; n += 1
for who, name in enumerate(WHO):
    g = Gltf(name); own = ('Shoulder', 'UpperArm', 'LowerArm', 'Torso', 'Abdomen', 'Neck', 'Head', 'Hips')
    def shot(k, f):
        p = g.pose(k, f * g.length(k))
        if k in ('Sword', 'Idle') and who:  # l'arme de ces deux-là se tient à gauche ou à deux mains : gestes du capitaine
            q = cap.pose(k, f * cap.length(k))
            for b in p:
                if b in q and (b.startswith(own) or k == 'Sword' and b in ('Body', 'Foot.L', 'Foot.R')): p[b][1] = q[b][1]
                if k == 'Sword' and b in q and b in ('Body', 'Foot.L', 'Foot.R'): p[b][0] = q[b][0]
        return p
    ref = g.world(shot('Idle', 0)); jn = [g.names[j] for j in g.joints]; near = {}
    for b in jn:
        k = b
        while k not in BONES: k = 'Middle1' + k[-2:] if k[:-3] in ('Pinky1', 'Index1', 'Thumb1') else g.names[g.par[g.names.index(k)]] if g.par.get(g.names.index(k)) is not None else 'Hips'
        near[b] = k
    ib = {b: g.ib[jn.index(b)] for b in jn}; bind = {b: ib[b] for b in BONES}
    def skin(node, zones, split=None):
        P, N, J, W, Z, I = g.faces(node, zones, split); H = np.c_[P, np.ones(len(P))]; out = np.zeros_like(P); nor = np.zeros_like(P); w19 = np.zeros((len(P), len(BONES)))
        for a in range(4):
            for j in np.unique(J[:, a]):
                m = (J[:, a] == j) & (W[:, a] > 0)
                if not m.any(): continue
                b = jn[j]; t = near[b]; w19[m, BONES.index(t)] += W[m, a]; M = np.linalg.inv(ref[t] @ ib[t]) @ ref[b] @ ib[b] if t != b else np.eye(4); out[m] += W[m, a, None] * (H[m] @ M.T)[:, :3]; nor[m] += W[m, a, None] * (N[m] @ M[:3, :3].T)
        o = np.argsort(-w19, 1)[:, :2]; w = np.take_along_axis(w19, o, 1); s = w.sum(1); return out / W.sum(1)[:, None], nor, o, w[:, 0] / s, Z, I
    main = max((i for i, x in enumerate(g.nodes) if 'skin' in x), key=lambda i: len(g.faces(i, {})[5])); S = (lambda z, c: np.where((z == TROU) & (c[:, 1] > 1.1), TRIM, z)) if who == 0 else None; P, N, B, W, Z, I = skin(main, ZONES[name], S)
    store('corps%d' % who, P, N, B, W, Z, I, BODY)
    head = np.linalg.inv(ref['Head']) @ (ref['Head'] @ bind['Head'])  # du repère de la peau à celui de la tête
    if who == 0:  # tricorne et perroquet à part
        f = np.isin(Z[I[:, 0]], (HAT, TRIM)); J2 = I[f]; Q = (np.c_[P, np.ones(len(P))] @ head.T)[:, :3]; store('tricorne', Q, N @ head[:3, :3].T, np.full((len(P), 2), HEAD), np.ones(len(P)), Z, J2, [(700, .02), (110, .2)])
        P2, N2, B2, W2, Z2, I2 = skin(g.names.index('Ernest'), PARROT); store('perroquet', P2, N2, B2, W2, Z2, I2, [(700, .02), (90, .3)])
        cut = g.names.index('Weapon_Cutlass'); P3, N3, _, _, Z3, I3 = g.faces(cut, ARMS); M = np.linalg.inv(ref['Middle1.R']) @ ref['Weapon_Cutlass']; store('sabre', (np.c_[P3, np.ones(len(P3))] @ M.T)[:, :3], N3 @ np.linalg.inv(M[:3, :3]), np.full((len(P3), 2), HAND), np.ones(len(P3)), Z3, I3, [(420, .02), (90, .2)])
        for arm, file, pose, size, off in (('pistolet', 'Weapon_Pistol', 'vise', .5, (0, .03, .1)), ('mousquet', 'Weapon_Rifle', 'epaule', 1.15, (0, .06, .22))):
            a = Gltf(file); node = next(i for i, x in enumerate(a.nodes) if 'mesh' in x); P4, N4, _, _, Z4, I4 = a.faces(node, {}); Aw = a.world({x: list(r) for x, r in zip(a.names, a.rest)})[a.names[node]]; P4 = (np.c_[P4, np.ones(len(P4))] @ Aw.T)[:, :3]; N4 = N4 @ np.linalg.inv(Aw[:3, :3])
            h, w = a.atlas.shape[:2]; lo, hi = P4.min(0), P4.max(0); print(arm, 'boîte', lo.round(2), hi.round(2)); ax = int(np.argmax(hi - lo)); R = {0: np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0]], float), 2: np.eye(3), 1: np.array([[1, 0, 0], [0, 0, 1], [0, 1, 0]], float)}[ax]
            P4 = (P4 - [(lo[0] + hi[0]) / 2, lo[1] + (hi[1] - lo[1]) * .45, (lo[2] + hi[2]) / 2]) @ R.T * (size / (hi - lo)[ax]); N4 = N4 @ R.T; px = np.array([STEEL if y > .02 else WOOD for y in P4[:, 1]]); W4 = g.world(compose(g, pose))['Middle1.R']; T = np.eye(4); T[:3, 3] = W4[:3, 3] + off; M = np.linalg.inv(W4) @ T
            store(arm, (np.c_[P4, np.ones(len(P4))] @ M.T)[:, :3], N4 @ np.linalg.inv(M[:3, :3]), np.full((len(P4), 2), HAND), np.ones(len(P4)), px, I4, [(420, .02), (90, .25)])
    for k, c in CLIPS:
        for f in range(c): once = k in ('Sword', 'Death', 'HitReact', 'Duck'); w = g.world(shot(k, f / (c - 1 if once else c))); frames.append([FLIP @ w[b] @ bind[b] for b in BONES] + [FLIP @ w['Middle1.R'], FLIP @ w['Head']])
    for k in POSES: w = g.world(compose(g, k)); frames.append([FLIP @ w[b] @ bind[b] for b in BONES] + [FLIP @ w['Middle1.R'], FLIP @ w['Head']])

# Fichier : longueur de l'en-tête, en-tête JSON, puis les blocs alignés sur 4 octets.
F = np.array(frames)[:, :, :3, :].transpose(0, 2, 1, 3).astype('<f2'); blob = b''; info = {'os': NB, 'jambes': 7, 'images': n, 'gestes': table, 'mailles': {}}
def put(a):
    global blob
    o = len(blob); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return o
info['matrices'] = put(F)
for k, (P, N, B, W, Z, I) in meshes.items():
    lo, hi = P.min(0), P.max(0); s = np.maximum(hi - lo, 1e-6); q = np.c_[np.round((P - lo) / s * 65535), np.zeros(len(P))].astype('<u2')
    info['mailles'][k] = {'n': len(P), 'i': I.size, 'lo': lo.round(5).tolist(), 's': s.round(5).tolist(), 'p': put(q), 'nor': put(np.c_[np.round(N * 127), np.zeros(len(P))].astype('i1')), 'os': put(np.c_[B, np.round(W * 255), Z].astype('u1')), 'idx': put(I.astype('<u2'))}
h = json.dumps(info, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); open(OUT, 'wb').write(struct.pack('<I', len(h)) + h + blob); print(os.path.getsize(OUT) // 1024, 'Ko')
