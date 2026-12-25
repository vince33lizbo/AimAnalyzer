# Prépare public/textures à partir des originaux Poly Haven (CC0) décodés en RGBA brut : python3 tools/textures.py dossier_raw
# Chaque fichier regroupe 4 plans gris : relief de teinte, normale x, normale y, rugosité (teinte et rugosité recentrées sur leur moyenne).
import glob, os, sys
import numpy as np
from PIL import Image, ImageFilter
SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(__file__), '../public/textures'); S = 512
#      nom        source Poly Haven    part des grandes taches conservée
SETS = [('peinture', 'green_metal_rust', .5), ('rouille', 'rusty_metal_04', .6), ('pont', 'worn_asphalt', .4), ('bois', 'brown_planks_03', .6), ('roche', 'rock_face_03', .5), ('falaise', 'cliff_side', .7),
        ('herbe', 'leafy_grass', .3), ('sable', 'coast_sand_01', .4), ('beton', 'brushed_concrete', .7), ('tissu', 'rough_linen', .5), ('sousbois', 'forest_leaves_02', .35), ('larmee', 'metal_plate', .3)]
def raw(n, k):
    f = glob.glob(f'{SRC}/{n}_{k}.*.rgba')[0]; w, h = map(int, f.split('.')[-2].split('x')); return np.asarray(Image.frombytes('RGBA', (w, h), open(f, 'rb').read()).convert('RGB').resize((S, S), Image.LANCZOS), np.float32) / 255
def blur(a, s):  # flou cyclique, pour garder le raccord
    F = np.fft.fft2(a); y, x = np.meshgrid(np.fft.fftfreq(S), np.fft.fftfreq(S), indexing='ij'); return np.fft.ifft2(F * np.exp(-2 * (np.pi * s) ** 2 * (x * x + y * y))).real
for name, src, low in SETS:
    c = np.where((a := raw(src, 'albedo')) <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); L = c @ np.array([.2126, .7152, .0722]); b = np.maximum(blur(L, 60), 1e-4); d = L / (b ** (1 - low) * L.mean() ** low); d /= d.mean()
    n = raw(src, 'normal'); r = raw(src, 'roughness')[..., 0]; A = np.stack([d.ravel() * 0 + 1, d.ravel()], 1); k = np.linalg.lstsq(A, c.reshape(-1, 3), rcond=None)[0]
    im = np.block([[.5 * np.sqrt(np.clip(d, 0, 4)), n[..., 0]], [n[..., 1], np.clip(.5 + r - r.mean(), 0, 1)]]); f = f'{OUT}/{name}.webp'
    Image.fromarray((im * 255 + .5).astype(np.uint8)).save(f, quality=72, method=6); print(f'{name:9} {os.path.getsize(f) // 1024:4} Ko  rugosité {r.mean():.2f}  moyenne {np.round(c.mean((0, 1)), 3)}  teinte = {np.round(k[0], 3)} + d*{np.round(k[1], 3)}  max {d.max():.1f}')
