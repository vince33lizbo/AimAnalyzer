"""Capture de l'écran et détection des cibles rouges.

Tourne dans un processus séparé pour ne jamais ralentir la lecture de la
souris. À chaque nouvelle image affichée par Windows (capture DXGI, la même
technique que les logiciels d'enregistrement), on repère les zones rouges,
on calcule leur centre et leur taille, et on enregistre leur position
par rapport au viseur (centre de l'écran).
"""
from __future__ import annotations

import time
from pathlib import Path

import numpy as np

from .storage import FRAME_DT, MAX_BLOBS

try:
    import cv2
except Exception:  # pragma: no cover
    cv2 = None


class TargetDetector:
    def __init__(self, settings: dict, width: int, height: int):
        self.s = settings
        self.w = width
        self.h = height
        self.stride = max(1, int(settings.get("capture_stride", 2)))
        self.kernel = np.ones((3, 3), np.uint8)
        self.ignore = [tuple(z) for z in settings.get("ignore_zones", [])]

    def detect(self, frame_bgr: np.ndarray) -> np.ndarray:
        """Renvoie un tableau (n, 4) : x, y (relatifs au centre), rayon, aire."""
        st = self.stride
        if frame_bgr.shape[2] != 3 or not frame_bgr.flags["C_CONTIGUOUS"]:
            frame_bgr = np.ascontiguousarray(frame_bgr[:, :, :3])
        if st > 1:
            hh, ww = frame_bgr.shape[:2]
            small = cv2.resize(frame_bgr, (ww // st, hh // st), interpolation=cv2.INTER_NEAREST)
        else:
            small = frame_bgr
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        s = self.s
        lo1 = np.array([0, s["red_sat_min"], s["red_val_min"]], np.uint8)
        hi1 = np.array([s["red_hue_low"], 255, 255], np.uint8)
        lo2 = np.array([s["red_hue_high"], s["red_sat_min"], s["red_val_min"]], np.uint8)
        hi2 = np.array([180, 255, 255], np.uint8)
        mask = cv2.inRange(hsv, lo1, hi1) | cv2.inRange(hsv, lo2, hi2)
        # referme les petits trous (viseur posé sur la cible, reflets)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, self.kernel)
        n, _, stats, cents = cv2.connectedComponentsWithStats(mask, connectivity=8)
        if n <= 1:
            return np.zeros((0, 4), np.float32)
        area_full = stats[1:, cv2.CC_STAT_AREA].astype(np.float32) * (st * st)
        keep = area_full >= s["min_target_area_px"]
        if not np.any(keep):
            return np.zeros((0, 4), np.float32)
        c = cents[1:][keep] * st
        a = area_full[keep]
        x = c[:, 0] - self.w / 2.0
        y = c[:, 1] - self.h / 2.0
        r = np.sqrt(a / np.pi)
        out = np.stack([x, y, r, a], axis=1).astype(np.float32)
        if self.ignore:
            ok = np.ones(len(out), bool)
            for (x0, y0, x1, y1) in self.ignore:
                ok &= ~((out[:, 0] >= x0) & (out[:, 0] <= x1) & (out[:, 1] >= y0) & (out[:, 1] <= y1))
            out = out[ok]
        # les plus proches du viseur d'abord
        order = np.argsort(out[:, 0] ** 2 + out[:, 1] ** 2)
        return out[order[:MAX_BLOBS]]


def _log(msg: str) -> None:
    try:
        from .config import data_dir
        with open(data_dir() / "journal.txt", "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + "[capture] " + msg + "\n")
    except Exception:
        pass


def _write_status(status_path: str, st: dict) -> None:
    import json
    try:
        tmp = status_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(st, f)
        import os
        os.replace(tmp, status_path)
    except Exception:
        pass


def _open_camera(w: int, h: int):
    """Capture DXGI (rapide), en essayant chaque carte graphique et chaque écran,
    puis repli sur mss (plus lent mais compatible partout)."""
    errors = []
    try:
        import dxcam
        for dev in range(0, 3):
            for out in range(0, 3):
                try:
                    cam = dxcam.create(device_idx=dev, output_idx=out, output_color="BGR")
                except Exception as e:
                    errors.append(f"dxcam {dev}/{out}: {e}")
                    continue
                if cam is None:
                    continue
                if getattr(cam, "width", w) != w or getattr(cam, "height", h) != h:
                    try:
                        cam.release()
                    except Exception:
                        pass
                    errors.append(f"dxcam {dev}/{out}: écran {getattr(cam, 'width', '?')}x{getattr(cam, 'height', '?')}")
                    continue
                return "dxcam", cam, errors
    except Exception as e:
        errors.append(f"dxcam: {e}")
    import mss
    sct = mss.mss()
    return "mss", sct, errors


def blobs_changed(prev: np.ndarray, cur: np.ndarray, tol_px: float = 10.0) -> bool:
    """Vrai si les cibles ont bougé, sont apparues ou ont disparu entre deux images.

    Les éléments rouges fixes de l'interface ne bougent jamais : seul un scénario
    en cours (cibles touchées, caméra qui tourne, cible qui se déplace) fait changer
    la scène. Sert à savoir quand le scénario a VRAIMENT commencé.
    """
    a = np.asarray(prev, dtype=float).reshape(-1, 4)[:, :2] if len(prev) else np.zeros((0, 2))
    b = np.asarray(cur, dtype=float).reshape(-1, 4)[:, :2] if len(cur) else np.zeros((0, 2))
    if len(a) == 0 and len(b) == 0:
        return False
    if len(a) == 0 or len(b) == 0:
        return True
    d = np.sqrt(((a[:, None, :] - b[None, :, :]) ** 2).sum(-1))
    return bool((d.min(axis=1) > tol_px).any() or (d.min(axis=0) > tol_px).any())


def capture_main(out_path: str, status_path: str, settings: dict, stop_evt, focus_flag, activity=None) -> None:
    """Point d'entrée du processus de capture (toutes les erreurs sont journalisées).
    `activity` (facultatif, mp.Value 'q') reçoit l'heure de la dernière image où les cibles ont changé."""
    _write_status(status_path, {"state": "démarrage"})
    try:
        _capture_loop(out_path, status_path, settings, stop_evt, focus_flag, activity)
    except Exception:
        import traceback
        tb = traceback.format_exc()
        _log(tb)
        _write_status(status_path, {"state": "erreur", "error": tb[-600:]})


def _capture_loop(out_path: str, status_path: str, settings: dict, stop_evt, focus_flag, activity=None) -> None:
    from .winutil import enable_high_res_timer, set_dpi_aware, screen_size

    set_dpi_aware()
    enable_high_res_timer()
    try:
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x00008000)  # au-dessus de la normale
    except Exception:
        pass

    w, h = screen_size()
    det = TargetDetector(settings, w, h)
    kind, cam, cam_errors = _open_camera(w, h)
    if cam_errors:
        _log("essais de capture : " + " | ".join(cam_errors))
    _log(f"capture prête : {kind}, écran {w}x{h}")
    min_dt = 1.0 / max(30, int(settings.get("max_capture_fps", 240)))

    buf = np.zeros(256, dtype=FRAME_DT)
    nb = 0
    f = open(out_path, "ab")
    perf = time.perf_counter_ns
    proc_hist = []
    frames = 0
    t_stat = time.perf_counter()
    t_flush = time.perf_counter()
    last = 0.0
    mon = None
    if kind == "mss":
        mon = cam.monitors[1]
    ref_blobs = np.zeros((0, 4))
    ref_t = 0

    def write_status(extra=None):
        st = {"state": "ok", "backend": kind, "stride": det.stride, "fps": 0.0, "proc_ms": 0.0, "w": w, "h": h}
        if extra:
            st.update(extra)
        _write_status(status_path, st)

    write_status()
    try:
        while not stop_evt.is_set():
            if not focus_flag.value:
                if time.perf_counter() - t_stat > 2.0:
                    write_status({"paused": True})
                    t_stat = time.perf_counter()
                    frames = 0
                    proc_hist = []
                time.sleep(0.02)
                continue
            now = time.perf_counter()
            if now - last < min_dt * 0.9:
                time.sleep(0.0005)
                continue
            if kind == "dxcam":
                frame = cam.grab()
                if frame is None:  # pas de nouvelle image
                    time.sleep(0.0005)
                    continue
            else:
                frame = np.ascontiguousarray(np.asarray(cam.grab(mon))[:, :, :3])
            t = perf()
            last = now
            t0 = time.perf_counter()
            blobs = det.detect(frame)
            proc = time.perf_counter() - t0
            rec = buf[nb]
            rec["t"] = t
            rec["n"] = len(blobs)
            rec["proc_us"] = int(proc * 1e6)
            rec["b"][:] = 0
            if len(blobs):
                rec["b"][: len(blobs)] = blobs
            # la scène change-t-elle ? (comparaison avec l'image d'il y a ~0,25 s)
            if activity is not None and t - ref_t > 250_000_000:
                cur = np.asarray(blobs, dtype=float).reshape(-1, 4) if len(blobs) else np.zeros((0, 4))
                if ref_t and blobs_changed(ref_blobs, cur):
                    activity.value = t
                ref_blobs, ref_t = cur, t
            nb += 1
            if nb == len(buf) or (time.perf_counter() - t_flush > 1.0):
                buf[:nb].tofile(f)
                f.flush()
                nb = 0
                t_flush = time.perf_counter()
            frames += 1
            proc_hist.append(proc)
            # auto-réglage : si l'analyse d'une image prend trop de temps,
            # on analyse un pixel sur 3 (au lieu de 2) pour ne pas perdre d'images
            if time.perf_counter() - t_stat > 2.0:
                el = time.perf_counter() - t_stat
                pm = float(np.mean(proc_hist)) if proc_hist else 0.0
                if pm > 0.0035 and det.stride < 4:
                    det.stride += 1
                elif pm < 0.0012 and det.stride > max(1, int(settings.get("capture_stride", 2))):
                    det.stride -= 1
                write_status({"fps": frames / el, "proc_ms": pm * 1000,
                              "targets_seen": int(len(blobs))})
                frames = 0
                proc_hist = []
                t_stat = time.perf_counter()
    finally:
        if nb:
            buf[:nb].tofile(f)
        f.close()
        try:
            if kind == "dxcam":
                cam.release()
        except Exception:
            pass
