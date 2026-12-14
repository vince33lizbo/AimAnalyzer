"""Vérifie la détection des cibles rouges sur une image de synthèse."""
import sys
from dataclasses import asdict
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aim_analyzer.capture import TargetDetector  # noqa: E402
from aim_analyzer.config import Settings  # noqa: E402
from aim_analyzer.storage import FRAME_DT  # noqa: E402

W, H = 1920, 1080
img = np.full((H, W, 3), (70, 75, 80), np.uint8)  # décor gris (BGR)
# dégradé de décor bleuté
img[:, :, 0] = np.linspace(60, 140, W, dtype=np.uint8)[None, :]
truth = [(W / 2 + 0, H / 2 + 0, 30), (W / 2 + 400, H / 2 - 200, 40), (W / 2 - 700, H / 2 + 300, 12)]
for (x, y, r) in truth:
    # sphère rouge ombrée
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    m = xx**2 + yy**2 <= r * r
    shade = (1 - 0.5 * np.clip((xx + yy) / (2 * r) + 0.5, 0, 1))
    patch = img[int(y) - r:int(y) + r + 1, int(x) - r:int(x) + r + 1]
    patch[m, 2] = (230 * shade[m]).astype(np.uint8)
    patch[m, 1] = (25 * shade[m]).astype(np.uint8)
    patch[m, 0] = (30 * shade[m]).astype(np.uint8)
# viseur vert au centre (sur la première cible)
cv2.line(img, (W // 2 - 8, H // 2), (W // 2 + 8, H // 2), (0, 255, 0), 2)
cv2.line(img, (W // 2, H // 2 - 8), (W // 2, H // 2 + 8), (0, 255, 0), 2)

s = asdict(Settings())
det = TargetDetector(s, W, H)
for stride in (1, 2, 3):
    det.stride = stride
    b = det.detect(img)
    print(f"pas {stride}:", np.round(b, 1).tolist())
    assert len(b) == 3, "il faut 3 cibles"
    for (x, y, r), got in zip(sorted(truth, key=lambda t: (t[0] - W / 2) ** 2 + (t[1] - H / 2) ** 2), b):
        assert abs(got[0] - (x - W / 2)) < 1.6 and abs(got[1] - (y - H / 2)) < 1.6, (got, x, y)
        assert abs(got[2] - r) / r < 0.15, (got[2], r)

# écriture d'une image dans le tampon (comme dans le processus de capture)
buf = np.zeros(4, FRAME_DT)
rec = buf[1]
rec["t"] = 123
rec["n"] = 2
rec["b"][:2] = b[:2]
assert buf[1]["t"] == 123 and buf[1]["n"] == 2 and np.allclose(buf[1]["b"][:2], b[:2])
import time
t0 = time.perf_counter()
for _ in range(50):
    det.stride = 2
    det.detect(img)
print(f"temps par image (pas 2) : {(time.perf_counter() - t0) / 50 * 1000:.2f} ms")
# « le scénario a vraiment commencé » : cibles qui changent, éléments fixes ignorés
from aim_analyzer.capture import blobs_changed  # noqa: E402
hud = np.array([[163, -489, 16, 768], [702, -490, 51, 8272]], float)
assert not blobs_changed(hud, hud + 2)                      # interface fixe (petit bruit)
assert blobs_changed(hud, np.vstack([hud, [[40, 60, 30, 2800]]]))  # une cible apparaît
assert blobs_changed(np.vstack([hud, [[40, 60, 30, 2800]]]), np.vstack([hud, [[90, 60, 30, 2800]]]))  # elle bouge
assert not blobs_changed(np.zeros((0, 4)), np.zeros((0, 4)))

# indicateur : orange après le raccourci, vert seulement au premier tir avec des cibles qui bougent
import queue  # noqa: E402
from aim_analyzer.recorder import Recorder  # noqa: E402
rec = Recorder(Settings(), queue.Queue())
rec.run_open = {"start_ns": 1000, "end_ns": None, "scenario": None, "stats": {}}
assert not rec.run_live()                         # compte à rebours : rien
rec.activity_ns.value = 1500
assert not rec.run_live()                         # caméra qui bouge, pas encore de tir
rec.last_click_ns = 900
assert not rec.run_live()                         # clic AVANT le raccourci : ignoré
rec.last_click_ns = 2000
assert rec.run_live()                             # premier tir : vert
rec.activity_ns.value = 0
assert rec.run_live()                             # reste vert jusqu'à la fin du scénario
rec.run_open = {"start_ns": 5000, "end_ns": None, "scenario": None, "stats": {}}
rec.last_click_ns = 6000
assert rec.run_live(capture_ok=False)             # sans capture d'écran : le premier tir suffit
print("INDICATEUR OK")
print("DÉTECTION OK")
