"""Vérifie que l'analyse retrouve les défauts connus du joueur simulé."""
from __future__ import annotations

import math
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aim_analyzer.analysis import analyze_session  # noqa: E402
from aim_analyzer.config import Settings  # noqa: E402
from aim_analyzer.diagnosis import diagnose  # noqa: E402
from aim_analyzer.storage import load_session  # noqa: E402
from simulate import simulate  # noqa: E402


def run(label, **kw):
    d = Path(tempfile.mkdtemp()) / label
    truth = simulate(d, **kw)
    s = Settings()
    summ = analyze_session(load_session(d), s)
    sc = summ["scale"]
    fl = summ["flick"]
    tr = summ["tracking"] or {}
    rows = [
        ("échelle k (px/unité)", truth.k, sc["k"]),
        ("focale f (px)", truth.f, sc["f"]),
        ("retard image (ms)", truth.lag * 1000, sc["lag_ms"]),
        ("tirs", truth.n_clicks, fl["n_clicks"]),
        ("taux de dépassement", truth.over_rate, fl["overshoot"]),
        ("taux de flicks courts", truth.under_rate, fl["undershoot"]),
        ("tremblement (px)", truth.tremor_px, fl["jitter_px"]),
        ("retard tracking (ms)", truth.track_lag * 1000, tr.get("lag_ms")),
    ]
    print(f"\n=== {label} ===")
    print(f"{'mesure':28s} {'vérité':>10s} {'analyse':>10s}")
    for name, a, b in rows:
        print(f"{name:28s} {a:10.3f} {b if b is not None else float('nan'):10.3f}")
    print("corrections/tir (vérité moyenne corrections réelles):", round(truth.mean_corr, 2),
          "| analyse:", round(fl["n_corrections"], 2))
    print("tirs sur cible:", round(fl["hit"], 3), "| hésitation:", fl["hesitation"],
          "| réaction:", fl["reaction"], "| Fitts:", fl["fitts_tp"])
    print("tracking:", {k: (round(v, 3) if isinstance(v, float) else v) for k, v in tr.items()})
    print("FOV:", sc.get("fov"), "| cm/360:", summ.get("cm_per_360"))
    print("fatigue:", {k: (round(v["change"], 3), round(v["p"], 4)) for k, v in summ["fatigue"].items()})
    for f in diagnose(summ):
        print(f"  [{f['severity']:3d}] {f['title']} (confiance {f['confidence']})")
    print("avertissements:", summ["warnings"])
    return truth, summ


if __name__ == "__main__":
    t1, s1 = run("joueur_A", overshoot_p=0.40, undershoot_p=0.15, tremor_px=1.2, track_lag=0.09)
    t2, s2 = run("joueur_B", seed=7, overshoot_p=0.05, undershoot_p=0.45, tremor_px=3.0, track_lag=0.04,
                 k=0.22, f=1371.0, lag=0.022, fatigue=True, fps=144.0)
    ok = True
    for t, s in ((t1, s1), (t2, s2)):
        sc, fl = s["scale"], s["flick"]
        ok &= abs(sc["k"] / t.k - 1) < 0.02
        ok &= abs(sc["f"] / t.f - 1) < 0.08
        ok &= abs(sc["lag_ms"] - t.lag * 1000) < 3
        ok &= abs(fl["overshoot"] - t.over_rate) < 0.08
        ok &= abs(fl["undershoot"] - t.under_rate) < 0.08
        ok &= abs(fl["jitter_px"] / t.tremor_px - 1) < 0.3
        ok &= abs(s["tracking"]["lag_ms"] - t.track_lag * 1000) < 25

    # Raccourci : J et l'ancien F9 marquent tous deux un scénario (séance du 14/12 : F9 pressé, ignoré)
    from aim_analyzer.config import Settings, hotkey_matcher
    st = Settings()
    m = hotkey_matcher(st.hotkey_vk, st.hotkey_alt_vk)
    hk_ok = (m(0x4A, 0x24) and m(0x78, 0x43) and m(0, 0x43)   # J, F9, F9 vu par sa position
             and not m(0x5A, 0x11) and not m(0x77, 0x42)       # Z (déplacement), F8
             and not m(0, 0x24, True)                          # touche étendue (E0) au même code
             and st.hotkey_label() == "J (ou F9)")
    st.hotkey_alt_vk = 0
    hk_ok &= st.hotkey_label() == "J" and not hotkey_matcher(st.hotkey_vk, 0)(0x78, 0x43)
    print("raccourci J/F9 :", "OK" if hk_ok else "ERREUR")
    ok &= hk_ok
    print("\nRÉSULTAT :", "OK" if ok else "ÉCARTS À CORRIGER")
    sys.exit(0 if ok else 1)
