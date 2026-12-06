"""Calibrage : mesure ton tremblement « au repos ».

Main posée sur la souris, sans bouger, pendant 15 secondes. Les micro-
mouvements captés servent de référence : on saura ensuite si le
tremblement en jeu vient de ta main au naturel ou de la tension du moment.
"""
from __future__ import annotations

import numpy as np

from .analysis import Aim, dominant_freq, lowpass
from .storage import MOUSE_DT


def rest_tremor(events: list) -> dict:
    """events : liste de (t_ns, dx, dy, btn) reçus pendant le test."""
    if len(events) < 5:
        # souris parfaitement immobile : aucun rapport du capteur
        return {"ok": True, "jitter_counts": 0.0, "peak_hz": float("nan"), "events": len(events),
                "drift_counts": 0.0}
    arr = np.zeros(len(events), MOUSE_DT)
    arr["t"] = [e[0] for e in events]
    arr["dx"] = [e[1] for e in events]
    arr["dy"] = [e[2] for e in events]
    aim = Aim(arr, int(arr["t"].min()))
    x, y = aim.cx, aim.cy
    if len(x) < 400:
        return {"ok": False, "reason": "test trop court"}
    jx = x - lowpass(x, 7.0)
    jy = y - lowpass(y, 7.0)
    jitter = float(np.sqrt(np.mean(jx ** 2 + jy ** 2)))
    drift = float(np.hypot(x[-1] - x[0], y[-1] - y[0]))
    big = drift > 400  # la main a vraiment bougé : test à refaire
    return {"ok": not big, "jitter_counts": jitter,
            "peak_hz": dominant_freq(np.gradient(jx)) if len(jx) > 600 else float("nan"),
            "events": len(events), "drift_counts": drift,
            "reason": "tu as bougé la souris pendant le test" if big else ""}
