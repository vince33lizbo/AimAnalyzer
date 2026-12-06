"""Format des fichiers d'une session.

Une session = un dossier contenant :
  mouse.bin   événements souris bruts (temps ns, dx, dy, boutons)
  keys.bin    touches de déplacement (temps ns, code physique, appui/relâché)
  frames.bin  cibles rouges détectées à chaque image (temps ns, jusqu'à 8 cibles)
  runs.json   scénarios joués (début, fin, nom, stats Aim Lab saisies)
  meta.json   réglages au moment de la session
  summary.json + report.html   résultats de l'analyse

Tous les temps viennent de la même horloge haute précision
(QueryPerformanceCounter sous Windows), commune à tous les processus.
"""
from __future__ import annotations

import json
import threading
from pathlib import Path

import numpy as np

MOUSE_DT = np.dtype([("t", "<i8"), ("dx", "<i4"), ("dy", "<i4"), ("btn", "<u2"), ("pad", "<u2")])
KEY_DT = np.dtype([("t", "<i8"), ("code", "<u2"), ("down", "u1"), ("pad", "u1")])
MAX_BLOBS = 8
# par cible : x, y (pixels pleine résolution, relatifs au centre de l'écran,
# x vers la droite, y vers le bas), rayon équivalent (px), aire (px)
FRAME_DT = np.dtype([("t", "<i8"), ("n", "u1"), ("pad", "u1", (3,)), ("proc_us", "<u4"),
                     ("b", "<f4", (MAX_BLOBS, 4))])

# Boutons (usButtonFlags de Windows)
BTN_LEFT_DOWN = 0x0001
BTN_LEFT_UP = 0x0002
BTN_RIGHT_DOWN = 0x0004
BTN_RIGHT_UP = 0x0008

# Codes physiques (scancodes) des touches de déplacement : la position sur le
# clavier, donc ZQSD en AZERTY = WASD en QWERTY.
MOVE_KEYS = {0x11: "avant", 0x1E: "gauche", 0x1F: "arrière", 0x20: "droite"}


class BinWriter:
    """Écrit des enregistrements numpy par paquets, sans bloquer la capture."""

    def __init__(self, path: Path, dtype: np.dtype, chunk: int = 4096):
        self.path = Path(path)
        self.dtype = dtype
        self.buf = np.zeros(chunk, dtype=dtype)
        self.n = 0
        self.lock = threading.Lock()
        self.f = open(self.path, "ab")

    def append(self, *values) -> None:
        with self.lock:
            self.buf[self.n] = values
            self.n += 1
            if self.n >= len(self.buf):
                self._flush_locked()

    def append_record(self, rec) -> None:
        with self.lock:
            self.buf[self.n] = rec
            self.n += 1
            if self.n >= len(self.buf):
                self._flush_locked()

    def _flush_locked(self) -> None:
        if self.n:
            self.buf[: self.n].tofile(self.f)
            self.f.flush()
            self.n = 0

    def flush(self) -> None:
        with self.lock:
            self._flush_locked()

    def close(self) -> None:
        with self.lock:
            self._flush_locked()
            self.f.close()


def read_bin(path: Path, dtype: np.dtype) -> np.ndarray:
    path = Path(path)
    if not path.exists() or path.stat().st_size == 0:
        return np.zeros(0, dtype=dtype)
    n = path.stat().st_size // dtype.itemsize
    return np.fromfile(path, dtype=dtype, count=n)


def write_json(path: Path, obj) -> None:
    path = Path(path)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, indent=2, ensure_ascii=False, default=_json_default), encoding="utf-8")
    tmp.replace(path)


def read_json(path: Path, default=None):
    path = Path(path)
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _json_default(o):
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return None if not np.isfinite(o) else float(o)
    if isinstance(o, np.ndarray):
        return o.tolist()
    raise TypeError(type(o))


def load_session(folder: Path) -> dict:
    folder = Path(folder)
    return {
        "mouse": read_bin(folder / "mouse.bin", MOUSE_DT),
        "keys": read_bin(folder / "keys.bin", KEY_DT),
        "frames": read_bin(folder / "frames.bin", FRAME_DT),
        "runs": read_json(folder / "runs.json", []),
        "meta": read_json(folder / "meta.json", {}),
    }
