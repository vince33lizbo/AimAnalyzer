"""Historique : progression semaine par semaine et lien avec tes scores Aim Lab."""
from __future__ import annotations

import math
from datetime import datetime
from pathlib import Path

import numpy as np
from scipy import stats

from .config import sessions_dir
from .storage import read_json

# indicateurs suivis dans le temps : (chemin, libellé, unité, plus haut = mieux, facteur d'affichage)
TRACKED = [
    (("flick", "hit"), "Tirs sur la cible", "%", True, 100),
    (("flick", "overshoot"), "Dépassements", "%", False, 100),
    (("flick", "n_corrections"), "Micro-corrections par tir", "", False, 1),
    (("flick", "jitter_px"), "Tremblement avant le tir", "px", False, 1),
    (("flick", "hesitation"), "Hésitation", "ms", False, 1000),
    (("flick", "reaction"), "Temps de réaction", "ms", False, 1000),
    (("flick", "fitts_tp"), "Débit de visée (Fitts)", "bits/s", True, 1),
    (("tracking", "on_target"), "Tracking : temps sur la cible", "%", True, 100),
    (("tracking", "lag_ms"), "Tracking : retard", "ms", False, 1),
    (("tracking", "jitter_px"), "Tracking : tremblement", "px", False, 1),
]


def _get(d, path):
    cur = d
    for p in path:
        if not isinstance(cur, dict):
            return None
        cur = cur.get(p)
    if isinstance(cur, (int, float)) and math.isfinite(cur):
        return float(cur)
    return None


def list_sessions() -> list:
    """Sessions analysées, de la plus ancienne à la plus récente."""
    out = []
    for d in sorted(sessions_dir().iterdir()) if sessions_dir().exists() else []:
        if not d.is_dir():
            continue
        s = read_json(d / "summary.json")
        meta = read_json(d / "meta.json", {})
        out.append({"dir": d, "summary": s, "meta": meta,
                    "started": (s or {}).get("started") or meta.get("started") or d.name})
    return out


def previous_summaries(before_dir: Path | None = None) -> list:
    res = []
    for s in list_sessions():
        if before_dir is not None and s["dir"].name >= Path(before_dir).name:
            continue
        if s["summary"] and not s["summary"].get("empty"):
            res.append(s["summary"])
    return res


def weekly() -> dict:
    """{indicateur: [(semaine, valeur médiane, nb sessions), ...]}"""
    weeks = {}
    for s in list_sessions():
        summ = s["summary"]
        if not summ or summ.get("empty"):
            continue
        try:
            dt = datetime.fromisoformat(str(s["started"])[:19])
        except Exception:
            continue
        y, w, _ = dt.isocalendar()
        key = f"{y}-S{w:02d}"
        weeks.setdefault(key, []).append(summ)
    out = {}
    for path, label, unit, hib, fac in TRACKED:
        series = []
        for wk in sorted(weeks):
            vals = [v for v in (_get(x, path) for x in weeks[wk]) if v is not None]
            if vals:
                series.append((wk, float(np.median(vals)) * fac, len(vals)))
        if series:
            out[label] = {"unit": unit, "higher_better": hib, "points": series}
    return out


def score_links(min_runs: int = 8) -> list:
    """Pour chaque scénario : quels indicateurs vont avec un meilleur score Aim Lab ?

    Corrélation de rang (Spearman) entre ton score saisi et chaque mesure, sur
    tous tes passages de ce scénario.
    """
    by_scen = {}
    for s in list_sessions():
        summ = s["summary"]
        if not summ:
            continue
        for r in summ.get("runs", []):
            score = (r.get("stats") or {}).get("score")
            if score in (None, ""):
                continue
            try:
                score = float(score)
            except Exception:
                continue
            by_scen.setdefault(r["scenario"], []).append((score, r))
    out = []
    for scen, items in by_scen.items():
        if len(items) < min_runs:
            out.append({"scenario": scen, "n": len(items), "links": [], "need": min_runs})
            continue
        scores = np.array([i[0] for i in items])
        links = []
        sec = "flick" if "flick" in items[0][1] else "tracking"
        keys = list((items[0][1].get(sec) or {}).keys())
        for k in keys:
            vals = np.array([float((it[1].get(sec) or {}).get(k)) if isinstance((it[1].get(sec) or {}).get(k), (int, float)) else np.nan
                             for it in items])
            m = np.isfinite(vals)
            if m.sum() < min_runs or np.ptp(vals[m]) == 0:
                continue
            rho, p = stats.spearmanr(vals[m], scores[m])
            if np.isfinite(rho):
                links.append({"metric": k, "rho": float(rho), "p": float(p), "n": int(m.sum())})
        links.sort(key=lambda x: -abs(x["rho"]))
        out.append({"scenario": scen, "n": len(items), "links": links[:5]})
    return out
