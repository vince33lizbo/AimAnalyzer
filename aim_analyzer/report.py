"""Rapport de session (HTML) et tableau de bord de progression (HTML).

Les pages sont autonomes (graphiques intégrés) et s'ouvrent dans ton
navigateur, sans connexion internet.
"""
from __future__ import annotations

import base64
import html
import io
import math
from datetime import datetime
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from .analysis import FLICK_METRICS, TRACK_METRICS, analyze_session, scale_update_for_settings  # noqa: E402
from .config import data_dir  # noqa: E402
from .diagnosis import diagnose, strengths  # noqa: E402
from .history import TRACKED, previous_summaries, score_links, weekly  # noqa: E402
from .storage import load_session, write_json  # noqa: E402

# Palette « système » d'Apple en mode sombre (mêmes couleurs que la fenêtre de l'appli).
# Jamais de rouge vif : c'est la couleur des cibles d'Aim Lab.
C1, C2, C3 = "#0a84ff", "#ff9f0a", "#30d158"
INK, INK2, GRID = "#ffffff", "#98989f", "#2c2c2e"
SURF, SURF2 = "#1c1c1e", "#2c2c2e"

plt.rcParams.update({
    "font.family": ["Segoe UI", "DejaVu Sans"], "font.size": 9, "axes.edgecolor": "#38383a",
    "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2, "text.color": INK,
    "axes.facecolor": SURF, "figure.facecolor": SURF, "savefig.facecolor": SURF,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True,
    "grid.color": GRID, "grid.linewidth": 0.6, "axes.titlesize": 10.5, "axes.titlecolor": INK,
    "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.titlepad": 12,
    "legend.labelcolor": INK2, "xtick.major.size": 0, "ytick.major.size": 0, "axes.axisbelow": True,
})

CSS = """
:root{--bg:#000;--card:#1c1c1e;--card2:#2c2c2e;--line:#38383a;--ink:#fff;--ink2:#98989f;--ink3:#636366;
--blue:#0a84ff;--blue2:#409cff;--green:#30d158;--orange:#ff9f0a;--purple:#bf5af2;--r:18px}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;background:var(--bg);color:var(--ink);
font:15px/1.47 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI Variable Text","Segoe UI",Inter,system-ui,sans-serif;
-webkit-font-smoothing:antialiased;letter-spacing:-.01em}
main{max-width:980px;margin:0 auto;padding:56px 28px 96px}
h1{font:700 40px/1.1 -apple-system,"SF Pro Display","Segoe UI Variable Display","Segoe UI",Inter,system-ui,sans-serif;
letter-spacing:-.025em;margin:0 0 8px}
h2{font:700 22px/1.25 -apple-system,"SF Pro Display","Segoe UI Variable Display","Segoe UI",Inter,system-ui,sans-serif;
letter-spacing:-.02em;margin:52px 0 14px}
h3{font-size:17px;font-weight:600;margin:0 0 8px;letter-spacing:-.015em}
p{margin:8px 0}
a{color:var(--blue2);text-decoration:none}a:hover{text-decoration:underline}
.sub{color:var(--ink2);margin:0 0 32px;font-size:17px}
.card{background:var(--card);border-radius:var(--r);padding:22px 24px;margin:12px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:4px 0}
.tile{background:var(--card);border-radius:var(--r);padding:18px 20px 20px;display:flex;flex-direction:column}
.card .tile{background:var(--card2)}
.tile .l{order:-1;color:var(--ink2);font-size:13px;font-weight:600;margin-bottom:6px}
.tile .v{font:600 34px/1.1 -apple-system,"SF Pro Rounded","SF Pro Display","Segoe UI Variable Display","Segoe UI",Inter,system-ui,sans-serif;
letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.tile .l+.l{order:1;margin:6px 0 0;font-weight:500}
.grid .tile:nth-child(4n+1)>.v+.l{color:var(--blue2)}
.grid .tile:nth-child(4n+2)>.v+.l{color:var(--orange)}
.grid .tile:nth-child(4n+3)>.v+.l{color:var(--green)}
.grid .tile:nth-child(4n+4)>.v+.l{color:var(--purple)}
.sev{height:6px;background:var(--card2);border-radius:99px;margin:12px 0 16px;overflow:hidden}
.sev>i{display:block;height:6px;border-radius:99px;background:var(--orange)}
.tag{display:inline-block;font-size:13px;background:var(--card2);border-radius:99px;padding:4px 11px;margin:3px 6px 3px 0;color:var(--ink2)}
.scn{display:inline-block;font-size:13px;font-weight:600;background:rgba(10,132,255,.18);color:var(--blue2);
border-radius:99px;padding:4px 12px;margin:3px 6px 3px 0}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{text-align:left;padding:11px 4px;border-bottom:.5px solid var(--line)}
tr:last-child td{border-bottom:0}
th{color:var(--ink2);font-weight:500;font-size:13px}
td.n{text-align:right;font-variant-numeric:tabular-nums;color:var(--ink)}
td:first-child{color:var(--ink)}td{color:var(--ink2)}
img{max-width:100%;height:auto;border-radius:10px;display:block}
.muted{color:var(--ink2);font-size:13px}.warn{color:var(--orange)}
ul{margin:10px 0 0 20px;padding:0}li{margin:5px 0}li::marker{color:var(--ink3)}
b{font-weight:600}
"""


def _png(fig) -> str:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=130, bbox_inches="tight", facecolor=SURF)
    plt.close(fig)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def _ok(x):
    return isinstance(x, (int, float)) and math.isfinite(x)


def fmt(unit: str, v) -> str:
    if not _ok(v):
        return "—"
    if unit == "%":
        return f"{v * 100:.0f} %"
    if unit == "ms":
        return f"{v * 1000:.0f} ms"
    if unit == "px":
        return f"{v:.2f} px"
    if unit == "bits/s":
        return f"{v:.2f} bits/s"
    if unit == "×":
        return f"{v:.2f}×"
    return f"{v:.2f}"


def _track_fmt(key, unit, v):
    if not _ok(v):
        return "—"
    if key == "lag_ms":
        return f"{v:.0f} ms"
    if key == "reversal_rt":
        return f"{v * 1000:.0f} ms"
    return fmt(unit, v)


def _esc(x) -> str:
    return html.escape(str(x))


# ---------------------------------------------------------------------------
# Graphiques de session
# ---------------------------------------------------------------------------
def chart_profile(flicks) -> str | None:
    trajs = [f["_traj"] for f in flicks if "_traj" in f]
    if len(trajs) < 10:
        return None
    T = np.arange(81) * 5
    A = np.vstack(trajs)
    fig, ax = plt.subplots(figsize=(7.2, 3.2))
    rng = np.random.default_rng(0)
    pick = rng.choice(len(A), min(60, len(A)), replace=False)
    for i in pick:
        ax.plot(T, A[i], color=C1, alpha=0.18, lw=1)
    med = np.nanmedian(A, axis=0)
    cnt = np.sum(np.isfinite(A), axis=0)
    med[cnt < 5] = np.nan
    ax.plot(T, med, color=INK, lw=2, label="Ton geste médian")
    ax.axhline(1.0, color=C2, lw=1.5, ls="--", label="Centre de la cible")
    ax.set_ylim(-0.05, 1.5)
    ax.set_xlabel("Temps depuis le début du geste (ms)")
    ax.set_ylabel("Distance parcourue\n(1 = centre de la cible)")
    ax.set_title("Forme de tes flicks : au-dessus de la ligne = dépassement")
    ax.legend(frameon=False, loc="lower right")
    return _png(fig)


def chart_click_errors(flicks) -> str | None:
    pts = [(f["click_ex_r"], f["click_ey_r"], f.get("hit")) for f in flicks
           if _ok(f.get("click_ex_r")) and _ok(f.get("click_ey_r"))]
    if len(pts) < 10:
        return None
    P = np.array([(p[0], p[1]) for p in pts])
    P = np.clip(P, -3, 3)
    fig, ax = plt.subplots(figsize=(3.6, 3.6))
    th = np.linspace(0, 2 * np.pi, 200)
    ax.fill(np.cos(th), np.sin(th), color=SURF2, zorder=0)
    ax.plot(np.cos(th), np.sin(th), color="#48484a", lw=1)
    ax.scatter(P[:, 0], P[:, 1], s=14, color=C1, alpha=0.55, edgecolors=SURF, linewidths=0.6)
    mx, my = np.median(P[:, 0]), np.median(P[:, 1])
    ax.scatter([mx], [my], s=60, color=C2, edgecolors=SURF, linewidths=1.5, zorder=5, label="Point moyen")
    ax.set_xlim(-2.2, 2.2)
    ax.set_ylim(2.2, -2.2)
    ax.set_aspect("equal")
    ax.set_xlabel("← gauche   |   droite →")
    ax.set_ylabel("haut ↑   |   bas ↓")
    ax.set_title("Où part ton tir (cercle = cible)")
    ax.legend(frameon=False, loc="upper right", fontsize=8)
    return _png(fig)


def chart_directions(fl_summary) -> str | None:
    bd = {k: v for k, v in (fl_summary.get("by_direction") or {}).items() if v.get("n", 0) >= 5}
    if len(bd) < 3:
        return None
    order = ["haut", "haut-droite", "droite", "bas-droite", "bas", "bas-gauche", "gauche", "haut-gauche"]
    names = [o for o in order if o in bd]
    vals = [bd[n]["n_corrections"] for n in names]
    fig, ax = plt.subplots(figsize=(7.2, 2.8))
    bars = ax.bar(names, vals, color=C1, width=0.6)
    for b, n in zip(bars, names):
        ax.text(b.get_x() + b.get_width() / 2, b.get_height(), f"{bd[n]['n']} tirs",
                ha="center", va="bottom", fontsize=7.5, color=INK2)
    base = fl_summary.get("n_corrections")
    if _ok(base):
        ax.axhline(base, color=C2, lw=1.5, ls="--", label="Ta moyenne")
        ax.legend(frameon=False, loc="upper right")
    ax.set_ylabel("Micro-corrections par tir")
    ax.set_title("Micro-corrections selon la direction du flick")
    ax.tick_params(axis="x", labelsize=8)
    return _png(fig)


def chart_fatigue(flicks, track_ps, t0_min=0.0) -> str | None:
    have_f = len(flicks) >= 40
    have_t = len(track_ps) >= 30
    if not (have_f or have_t):
        return None
    n = int(have_f) * 2 + int(have_t)
    fig, axes = plt.subplots(n, 1, figsize=(7.2, 2.0 * n), sharex=True)
    axes = np.atleast_1d(axes)
    i = 0
    if have_f:
        t = np.array([f["t"] for f in flicks]) / 60
        o = np.argsort(t)
        t = t[o]
        for key, label, col in (("n_corrections", "Micro-corrections par tir", C1),
                                ("jitter_px", "Tremblement avant le tir (px)", C3)):
            v = np.array([float(flicks[j].get(key, np.nan)) if flicks[j].get(key) is not None else np.nan for j in o])
            w = 25
            roll = np.array([np.nanmean(v[max(0, k - w):k + 1]) if np.isfinite(v[max(0, k - w):k + 1]).sum() >= 5 else np.nan
                             for k in range(len(v))])
            axes[i].plot(t, roll, color=col, lw=2)
            axes[i].set_ylabel(label, fontsize=8)
            i += 1
    if have_t:
        tp = np.array([p[0] for p in track_ps]) / 60
        on = np.array([p[1] for p in track_ps]) * 100
        o = np.argsort(tp)
        axes[i].plot(tp[o], on[o], color=C2, lw=0, marker="o", ms=3, alpha=0.7)
        axes[i].set_ylabel("Tracking : % sur la cible", fontsize=8)
        axes[i].set_ylim(0, 100)
    axes[0].set_title("Évolution pendant la session (moyenne glissante)")
    axes[-1].set_xlabel("Minutes depuis le début de l'enregistrement")
    return _png(fig)


# ---------------------------------------------------------------------------
# Rapport de session
# ---------------------------------------------------------------------------
def analyze_and_report(folder: Path, settings) -> dict:
    folder = Path(folder)
    data = load_session(folder)
    summ = analyze_session(data, settings)
    series = summ.pop("_series", {"flicks": [], "track_per_second": []})
    hist = previous_summaries(folder)
    findings = diagnose(summ, hist) if not summ.get("empty") else []
    summ["findings"] = findings
    summ["strengths"] = strengths(summ) if not summ.get("empty") else []
    write_json(folder / "summary.json", _clean(summ))
    page = build_report(summ, series, folder)
    (folder / "report.html").write_text(page, encoding="utf-8")
    # éléments rouges fixes à ignorer à l'avenir
    # met à jour l'échelle et la focale mesurées
    k, n, f = scale_update_for_settings(summ)
    if n:
        settings.update_scale(k, n)
        if _ok(f):
            settings.focal_px = f if not settings.focal_px else 0.7 * settings.focal_px + 0.3 * f
        settings.save()
    return summ


def _clean(o):
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items() if not str(k).startswith("_")}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    if isinstance(o, (np.floating, float)):
        return float(o) if math.isfinite(o) else None
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.bool_):
        return bool(o)
    return o


def build_report(summ: dict, series: dict, folder: Path) -> str:
    started = summ.get("started") or folder.name
    try:
        dt = datetime.fromisoformat(str(started)[:19]).strftime("%d/%m/%Y à %Hh%M")
    except Exception:
        dt = str(started)
    parts = [f"<!doctype html><html lang='fr'><head><meta charset='utf-8'>"
             f"<meta name='viewport' content='width=device-width,initial-scale=1'>"
             f"<title>Rapport de visée — {_esc(dt)}</title><style>{CSS}</style></head><body><main>"]
    parts.append(f"<h1>Rapport de visée</h1><p class='sub'>Session du {_esc(dt)} · "
                 f"{summ.get('session_minutes', 0):.0f} min enregistrées · {len(summ.get('runs', []))} scénario(s)</p>")
    if summ.get("empty"):
        parts.append("<div class='card'>Pas assez de données dans cette session.</div></main></body></html>")
        return "".join(parts)

    fl = summ.get("flick") or {}
    tr = summ.get("tracking") or {}
    tiles = []
    if fl:
        tiles += [("Tirs sur la cible", fmt("%", fl.get("hit"))),
                  ("Dépassements", fmt("%", fl.get("overshoot"))),
                  ("Micro-corrections / tir", fmt("", fl.get("n_corrections"))),
                  ("Tremblement avant le tir", fmt("px", fl.get("jitter_px")))]
    if tr:
        tiles += [("Tracking : sur la cible", fmt("%", tr.get("on_target"))),
                  ("Tracking : retard", _track_fmt("lag_ms", "ms", tr.get("lag_ms")))]
    if tiles:
        parts.append("<div class='grid'>" + "".join(
            f"<div class='tile'><div class='v'>{_esc(v)}</div><div class='l'>{_esc(l)}</div></div>" for l, v in tiles) + "</div>")

    # priorités
    findings = summ.get("findings") or []
    parts.append("<h2>Tes priorités</h2>")
    if not findings:
        parts.append("<div class='card'>Aucune faiblesse nette détectée sur cette session.</div>")
    for f in findings[:5]:
        ev = "".join(f"<span class='tag'>{_esc(k)} : {_esc(v)}</span>" for k, v in f["evidence"].items())
        sc = "".join(f"<span class='scn'>{_esc(s)}</span>" for s in f["scenarios"])
        tips = "".join(f"<li>{_esc(t)}</li>" for t in f["tips"])
        ref = ""
        if f.get("personal_ref") is not None:
            ref = "<p class='muted'>Comparé à ta moyenne des sessions précédentes : voir le tableau détaillé.</p>"
        parts.append(
            f"<div class='card'><h3>{_esc(f['title'])}</h3>"
            f"<div class='sev'><i style='width:{max(4, f['severity'])}%'></i></div>"
            f"<p>{_esc(f['detail'])}</p><div>{ev}</div>"
            f"<p class='muted'>Gravité {f['severity']}/100 · confiance {_esc(f['confidence'])} "
            f"(sur {f['n']} mesures)</p>"
            + (f"<div><b>Scénarios Aim Lab conseillés :</b> {sc}</div>" if sc else "")
            + f"<ul>{tips}</ul>{ref}</div>")
    st = summ.get("strengths") or []
    if st:
        parts.append("<h2>Tes points forts</h2><div class='card'><ul>" +
                     "".join(f"<li>{_esc(s)}</li>" for s in st) + "</ul></div>")

    # graphiques
    flicks = series.get("flicks") or []
    imgs = [chart_profile(flicks), chart_directions(fl) if fl else None]
    ce = chart_click_errors(flicks)
    fat = chart_fatigue(flicks, series.get("track_per_second") or [])
    charts = [i for i in imgs if i]
    if charts or ce or fat:
        parts.append("<h2>En images</h2>")
        for c in charts:
            parts.append(f"<div class='card'><img src='{c}' alt=''></div>")
        if ce:
            parts.append(f"<div class='card'><img src='{ce}' alt='' style='max-width:380px'>"
                         f"<p class='muted'>Chaque point est un tir, placé par rapport au centre de la cible. "
                         f"Si le point orange est décalé, tu as tendance à tirer toujours du même côté.</p></div>")
        if fat:
            parts.append(f"<div class='card'><img src='{fat}' alt=''></div>")

    # détail chiffré
    prev = previous_summaries(folder)
    def personal(sec, key):
        vals = [p.get(sec, {}).get(key) for p in prev if isinstance(p.get(sec), dict)]
        vals = [v for v in vals if _ok(v)]
        return float(np.median(vals)) if len(vals) >= 3 else None

    if fl:
        rows = []
        for key, (label, unit, hib) in FLICK_METRICS.items():
            v = fl.get(key)
            ref = personal("flick", key)
            rows.append(f"<tr><td>{_esc(label)}</td><td class='n'>{_esc(fmt(unit, v))}</td>"
                        f"<td class='n'>{_esc(fmt(unit, ref)) if ref is not None else '—'}</td></tr>")
        parts.append("<h2>Détail — flicks</h2><div class='card'><table><tr><th>Mesure</th><th>Cette session</th>"
                     f"<th>Ta moyenne</th></tr>{''.join(rows)}</table>"
                     f"<p class='muted'>{fl.get('n_clicks', 0)} tirs analysés, dont {fl.get('n_flicks', 0)} flicks "
                     "avec cible identifiée. « Ta moyenne » apparaît après 3 sessions.</p></div>")
        bd = fl.get("by_distance") or {}
        if bd:
            rows = "".join(
                f"<tr><td>{_esc(k)}</td><td class='n'>{v['n']}</td><td class='n'>{fmt('%', v.get('hit'))}</td>"
                f"<td class='n'>{fmt('%', v.get('overshoot'))}</td><td class='n'>{fmt('%', v.get('undershoot'))}</td>"
                f"<td class='n'>{fmt('', v.get('n_corrections'))}</td></tr>"
                for k, v in sorted(bd.items(), key=lambda kv: ["courte", "moyenne", "longue"].index(kv[0]) if kv[0] in ("courte", "moyenne", "longue") else 9))
            parts.append("<div class='card'><h3>Selon la distance du flick</h3><table><tr><th>Distance</th><th>Tirs</th>"
                         "<th>Réussite</th><th>Dépassements</th><th>Trop courts</th><th>Corrections</th></tr>"
                         f"{rows}</table><p class='muted'>Courte : moins de 8°, moyenne : 8 à 20°, longue : plus de 20°.</p></div>")
    if tr:
        rows = []
        for key, (label, unit, hib) in TRACK_METRICS.items():
            ref = personal("tracking", key)
            rows.append(f"<tr><td>{_esc(label)}</td><td class='n'>{_esc(_track_fmt(key, unit, tr.get(key)))}</td>"
                        f"<td class='n'>{_esc(_track_fmt(key, unit, ref)) if ref is not None else '—'}</td></tr>")
        parts.append("<h2>Détail — tracking</h2><div class='card'><table><tr><th>Mesure</th><th>Cette session</th>"
                     f"<th>Ta moyenne</th></tr>{''.join(rows)}</table></div>")

    # scénarios joués
    runs = summ.get("runs") or []
    if runs:
        rows = []
        for r in runs:
            st_ = r.get("stats") or {}
            main = ""
            if r.get("flick"):
                main = f"{fmt('%', r['flick'].get('hit'))} sur cible · {fmt('', r['flick'].get('n_corrections'))} corr./tir"
            elif r.get("tracking", {}).get("ok"):
                main = f"{fmt('%', r['tracking'].get('on_target'))} sur la cible"
            aim = " · ".join(f"{k} {v}" for k, v in (("score", st_.get("score")), ("précision", st_.get("accuracy")),
                                                     ("réaction", st_.get("rt_ms"))) if v not in (None, ""))
            rows.append(f"<tr><td>{_esc(r['scenario'])}</td><td class='n'>{r['duration'] / 60:.1f} min</td>"
                        f"<td>{_esc(main)}</td><td>{_esc(aim) or '<span class=muted>non saisi</span>'}</td></tr>")
        parts.append("<h2>Scénarios joués</h2><div class='card'><table><tr><th>Scénario</th><th>Durée</th>"
                     f"<th>Mesures</th><th>Stats Aim Lab</th></tr>{''.join(rows)}</table></div>")

    # fatigue
    fat_d = summ.get("fatigue") or {}
    if fat_d:
        names = {"hit": "Tirs sur la cible", "movement_time": "Temps par cible", "n_corrections": "Micro-corrections",
                 "jitter_px": "Tremblement", "click_err_r": "Erreur au clic", "reaction": "Temps de réaction",
                 "track_on_target": "Tracking : temps sur la cible"}
        rows = "".join(
            f"<tr><td>{_esc(names.get(k, k))}</td><td class='n'>{v['change'] * 100:+.0f} %</td>"
            f"<td>{'<span class=warn>dégradation nette</span>' if (v.get('worse') and v.get('p', 1) < 0.01 and abs(v['change']) >= 0.1) else ('amélioration nette' if (not v.get('worse') and v.get('p', 1) < 0.01 and abs(v['change']) >= 0.1) else 'stable')}</td></tr>"
            for k, v in fat_d.items() if v)
        parts.append("<h2>Fatigue (début vs fin de session)</h2><div class='card'><table><tr><th>Mesure</th>"
                     f"<th>Évolution</th><th>Verdict</th></tr>{rows}</table>"
                     "<p class='muted'>Compare le premier et le dernier tiers de tes tirs. « Nette » = différence "
                     "trop grande pour être due au hasard (test statistique, p &lt; 1 %).</p></div>")

    # qualité de la mesure
    sc = summ.get("scale") or {}
    fov = sc.get("fov") or {}
    q = [("Fréquence souris mesurée", f"{summ.get('polling_hz', float('nan')):.0f} Hz" if _ok(summ.get("polling_hz")) else "—"),
         ("Images analysées par seconde", f"{summ.get('capture_fps', float('nan')):.0f}" if _ok(summ.get("capture_fps")) else "—"),
         ("Échelle", (f"{sc.get('k_used'):.4f} px par unité souris ({_esc(summ.get('scale_source'))})" if _ok(sc.get("k_used")) else "—")),
         ("Retard d'affichage mesuré", f"{sc.get('lag_ms'):.1f} ms" if _ok(sc.get("lag_ms")) else "—"),
         ("FOV réel mesuré", (f"{fov['hfov']:.1f}° horizontal / {fov['vfov']:.1f}° vertical" if fov else "pas encore mesuré")),
         ("Distance souris pour un tour complet", f"{summ['cm_per_360']:.1f} cm" if _ok(summ.get("cm_per_360")) else "—")]
    parts.append("<h2>Qualité de la mesure</h2><div class='card'><table>" +
                 "".join(f"<tr><td>{_esc(a)}</td><td>{_esc(b)}</td></tr>" for a, b in q) + "</table>")
    for w in summ.get("warnings") or []:
        parts.append(f"<p class='warn'>⚠ {_esc(w)}</p>")
    parts.append("</div><p class='muted'>Rapport généré par Aim Analyzer · données 100 % locales.</p></main></body></html>")
    return "".join(parts)


# ---------------------------------------------------------------------------
# Tableau de bord de progression
# ---------------------------------------------------------------------------
METRIC_LABELS = {**{k: v[0] for k, v in FLICK_METRICS.items()}, **{k: v[0] for k, v in TRACK_METRICS.items()}}


def build_dashboard() -> Path:
    wk = weekly()
    parts = [f"<!doctype html><html lang='fr'><head><meta charset='utf-8'>"
             f"<meta name='viewport' content='width=device-width,initial-scale=1'>"
             f"<title>Progression — Aim Analyzer</title><style>{CSS}</style></head><body><main>"
             "<h1>Ta progression</h1><p class='sub'>Médiane de tes sessions, semaine par semaine.</p>"]
    if not wk:
        parts.append("<div class='card'>Pas encore de session analysée.</div>")
    else:
        for path, label, unit, hib, fac in TRACKED:
            if label not in wk:
                continue
            pts = wk[label]["points"]
            fig, ax = plt.subplots(figsize=(7.2, 2.4))
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            ax.plot(xs, ys, color=C1, lw=2, marker="o", ms=5, markeredgecolor=SURF)
            ax.set_title(f"{label}" + (" (plus haut = mieux)" if hib else " (plus bas = mieux)"))
            ax.set_ylabel(unit)
            ax.tick_params(axis="x", labelsize=8)
            if len(xs) > 1:
                ch = (ys[-1] - ys[0])
                rel = abs(ch) / max(abs(ys[0]), 1e-9)
                good = (ch > 0) == hib
                u = "points" if unit == "%" else unit
                txt = f"{'+' if ch >= 0 else ''}{ch:.2f} {u} depuis la semaine {xs[0]}"
                verdict = "Stable" if rel < 0.05 else ("Progrès" if good else "Recul")
                parts.append(f"<div class='card'><img src='{_png(fig)}' alt=''><p class='muted'>"
                             f"{verdict} : {_esc(txt)}</p></div>")
            else:
                parts.append(f"<div class='card'><img src='{_png(fig)}' alt=''></div>")
        links = score_links()
        if links:
            parts.append("<h2>Ce qui fait monter ton score Aim Lab</h2>")
            for L in links:
                if not L["links"]:
                    parts.append(f"<div class='card'><h3>{_esc(L['scenario'])}</h3><p class='muted'>"
                                 f"{L['n']} passage(s) avec score saisi. Il en faut au moins {L.get('need', 8)} "
                                 "pour mesurer le lien.</p></div>")
                    continue
                rows = "".join(
                    f"<tr><td>{_esc(METRIC_LABELS.get(x['metric'], x['metric']))}</td>"
                    f"<td class='n'>{x['rho']:+.2f}</td><td>{'lien net' if x['p'] < 0.05 else 'lien faible'}</td></tr>"
                    for x in L["links"])
                parts.append(f"<div class='card'><h3>{_esc(L['scenario'])} ({L['n']} passages)</h3><table>"
                             f"<tr><th>Mesure</th><th>Lien avec le score</th><th></th></tr>{rows}</table>"
                             "<p class='muted'>+1 : quand cette mesure monte, ton score monte. −1 : l'inverse. "
                             "Proche de 0 : pas de lien.</p></div>")
    parts.append("</main></body></html>")
    out = data_dir() / "progression.html"
    out.write_text("".join(parts), encoding="utf-8")
    return out


# ---------------------------------------------------------------------------
# Analyse d'un scénario dès qu'il est terminé (pour la centrale)
# ---------------------------------------------------------------------------
def analyze_run_live(folder: Path, idx: int, settings) -> dict | None:
    """Analyse seulement le scénario n° idx de la session en cours."""
    folder = Path(folder)
    data = load_session(folder)
    runs = data["runs"] or []
    if not (0 <= idx < len(runs)) or runs[idx].get("end_ns") is None:
        return None
    r = runs[idx]
    a, b = r["start_ns"] - 3_000_000_000, r["end_ns"] + 1_000_000_000
    m = data["mouse"]
    fr = data["frames"]
    sub = {"mouse": m[(m["t"] >= a) & (m["t"] <= b)],
           "keys": data["keys"][(data["keys"]["t"] >= a) & (data["keys"]["t"] <= b)] if len(data["keys"]) else data["keys"],
           "frames": fr[(fr["t"] >= a) & (fr["t"] <= b)] if len(fr) else fr,
           "runs": [dict(r)], "meta": data["meta"]}
    summ = analyze_session(sub, settings)
    summ.pop("_series", None)
    ro = (summ.get("runs") or [{}])[0]
    ro["index"] = idx
    out = {"index": idx, "scenario": r.get("scenario"), "run": _clean(ro),
           "scale_source": summ.get("scale_source"), "warnings": summ.get("warnings", [])}
    (folder / "live").mkdir(exist_ok=True)
    write_json(folder / "live" / f"run_{idx:03d}.json", out)
    return out


# ---------------------------------------------------------------------------
# Centrale
# ---------------------------------------------------------------------------
KEY_FLICK = [("hit", "Tirs sur la cible", "%", True), ("overshoot", "Dépassements", "%", False),
             ("n_corrections", "Micro-corrections / tir", "", False), ("jitter_px", "Tremblement", "px", False),
             ("hesitation", "Hésitation", "ms", False), ("reaction", "Réaction", "ms", False)]
KEY_TRACK = [("on_target", "Temps sur la cible", "%", True), ("lag_ms", "Retard", "ms*", False),
             ("reversal_rt", "Réaction aux virages", "ms", False), ("jitter_px", "Tremblement", "px", False)]


def _fmtk(unit, v):
    if unit == "ms*":
        return f"{v:.0f} ms" if _ok(v) else "—"
    return fmt(unit, v)


def _all_runs(current: Path | None) -> list:
    """Tous les scénarios joués, du plus ancien au plus récent."""
    from .history import list_sessions
    from .storage import read_json
    out = []
    for s in list_sessions():
        d = s["dir"]
        try:
            day = datetime.fromisoformat(str(s["started"])[:19])
        except Exception:
            day = None
        stats_now = read_json(d / "runs.json", []) or []
        summ = s["summary"]
        got = False
        if summ and summ.get("runs") and not (current is not None and Path(d) == Path(current)):
            for r in summ["runs"]:
                if r.get("scenario") == "Non précisé":
                    continue
                st = stats_now[r["index"]].get("stats") if r["index"] < len(stats_now) else r.get("stats")
                out.append({"day": day, "session": d.name, "scenario": r["scenario"], "mode": r.get("mode"),
                            "flick": r.get("flick"), "tracking": r.get("tracking"), "stats": st or {},
                            "index": r["index"], "live": False})
                got = True
        if not got and (d / "live").exists():
            for f in sorted((d / "live").glob("run_*.json")):
                lr = read_json(f, None)
                if not lr:
                    continue
                r = lr["run"]
                i = lr["index"]
                sc = (stats_now[i].get("scenario") if i < len(stats_now) else None) or r.get("scenario")
                st = stats_now[i].get("stats") if i < len(stats_now) else {}
                out.append({"day": day, "session": d.name, "scenario": sc, "mode": r.get("mode"),
                            "flick": r.get("flick"), "tracking": r.get("tracking"), "stats": st or {},
                            "index": i, "live": True})
    return out


def build_centrale(current: Path | None) -> str:
    from .history import list_sessions, score_links
    runs = _all_runs(current)
    parts = [f"<!doctype html><html lang='fr'><head><meta charset='utf-8'>"
             f"<meta name='viewport' content='width=device-width,initial-scale=1'>"
             f"<title>Centrale — Aim Analyzer</title><style>{CSS}</style></head><body><main>"
             "<h1>Centrale</h1><p class='sub'>Mise à jour automatique après chaque scénario.</p>"]

    # référence personnelle par scénario (médiane de tous les passages précédents)
    def ref(scen, sec, key, before):
        vals = []
        for r in runs[:before]:
            if r["scenario"] == scen and isinstance(r.get(sec), dict) and _ok(r[sec].get(key)):
                vals.append(r[sec][key])
        return float(np.median(vals)) if len(vals) >= 3 else None

    # --- session en cours ---
    cur = [i for i, r in enumerate(runs) if current is not None and r["session"] == Path(current).name]
    if current is not None:
        parts.append("<h2>Session en cours</h2>")
        if not cur:
            parts.append("<div class='card'>Appuie sur ton raccourci (J par défaut) au début et à la fin d'un scénario : "
                         "ses résultats apparaîtront ici quelques secondes après.</div>")
        for i in cur:
            r = runs[i]
            sec = "tracking" if r["mode"] == "tracking" else "flick"
            keys = KEY_TRACK if sec == "tracking" else KEY_FLICK
            data = r.get(sec) or {}
            tiles = []
            for key, label, unit, hib in keys:
                v = data.get(key)
                rv = ref(r["scenario"], sec, key, i)
                delta = ""
                if rv is not None and _ok(v) and rv != 0:
                    ch = (v - rv) / abs(rv)
                    good = (ch > 0) == hib
                    if abs(ch) >= 0.05:
                        delta = f"<div class='l' style='color:{'#30d158' if good else '#ff9f0a'}'>{'▲' if ch > 0 else '▼'} {abs(ch) * 100:.0f} % vs ta moyenne</div>"
                    else:
                        delta = "<div class='l'>≈ ta moyenne</div>"
                tiles.append(f"<div class='tile'><div class='v'>{_esc(_fmtk(unit, v))}</div>"
                             f"<div class='l'>{_esc(label)}</div>{delta}</div>")
            st = r.get("stats") or {}
            aim = " · ".join(f"{k} {v}" for k, v in (("score", st.get("score")), ("précision", st.get("accuracy")),
                                                     ("réaction", st.get("rt_ms"))) if v not in (None, ""))
            parts.append(f"<div class='card'><h3>Scénario n°{r['index'] + 1} — {_esc(r['scenario'] or 'à préciser')}</h3>"
                         f"<p class='muted'>Stats Aim Lab : {_esc(aim) if aim else 'pas encore saisies'}</p>"
                         f"<div class='grid'>{''.join(tiles)}</div></div>")

    # --- dernières priorités ---
    sess = [s for s in list_sessions() if s["summary"] and s["summary"].get("findings") is not None]
    if sess:
        last = sess[-1]
        f = last["summary"]["findings"][:3]
        parts.append(f"<h2>Tes priorités du moment</h2>")
        if f:
            for x in f:
                sc = "".join(f"<span class='scn'>{_esc(s)}</span>" for s in x["scenarios"])
                parts.append(f"<div class='card'><h3>{_esc(x['title'])}</h3>"
                             f"<div class='sev'><i style='width:{max(4, x['severity'])}%'></i></div>"
                             f"<p>{_esc(x['detail'])}</p>{('<div>' + sc + '</div>') if sc else ''}</div>")
        else:
            parts.append("<div class='card'>Aucune faiblesse nette sur ta dernière session.</div>")
        parts.append(f"<p class='muted'><a href='/report/{_esc(last['dir'].name)}'>Ouvrir le rapport complet de la dernière session →</a></p>")

    # --- évolution scénario par scénario ---
    by_scen = {}
    for r in runs:
        if r["scenario"]:
            by_scen.setdefault(r["scenario"], []).append(r)
    if by_scen:
        parts.append("<h2>Ton évolution, scénario par scénario</h2>")
    for scen, rs in sorted(by_scen.items(), key=lambda kv: -len(kv[1])):
        rs = rs[-40:]
        sec = "tracking" if rs[-1]["mode"] == "tracking" else "flick"
        keys = KEY_TRACK if sec == "tracking" else KEY_FLICK
        if len(rs) < 2:
            parts.append(f"<div class='card'><h3>{_esc(scen)}</h3><p class='muted'>1 passage pour l'instant : "
                         "la courbe apparaît dès le 2e.</p></div>")
            continue
        series = []
        for key, label, unit, hib in keys[:4]:
            ys = [(r.get(sec) or {}).get(key) for r in rs]
            ys = [y if _ok(y) else np.nan for y in ys]
            if np.isfinite(ys).sum() >= 2:
                series.append((key, label, unit, hib, ys))
        scores = [r["stats"].get("score") for r in rs]
        scores = [float(s) if isinstance(s, (int, float)) else np.nan for s in scores]
        if np.isfinite(scores).sum() >= 2:
            series.insert(0, ("score", "Score Aim Lab", "", True, scores))
        if not series:
            continue
        n = len(series)
        fig, axes = plt.subplots(n, 1, figsize=(7.2, 1.55 * n + 0.5), sharex=True)
        axes = np.atleast_1d(axes)
        x = np.arange(len(rs))
        for ax, (key, label, unit, hib, ys) in zip(axes, series):
            y = np.array(ys, float)
            if unit == "%":
                y = y * 100
            elif unit == "ms":
                y = y * 1000
            ax.plot(x, y, color=C1, lw=1.6, marker="o", ms=3.5, markeredgecolor=SURF, markeredgewidth=0.8)
            if np.isfinite(y).sum() >= 4:
                k = min(5, np.isfinite(y).sum())
                yy = np.array([np.nanmean(y[max(0, i - k + 1):i + 1]) for i in range(len(y))])
                ax.plot(x, yy, color=INK, lw=1.2, alpha=0.6)
            u = unit.replace("*", "")
            arrow = "↑ mieux" if hib else "↓ mieux"
            ax.set_ylabel(f"{label}\n{u + ' · ' if u else ''}{arrow}", fontsize=7.5)
        lab = [f"{r['day'].strftime('%d/%m') if r['day'] else ''}" for r in rs]
        step = max(1, len(rs) // 10)
        axes[-1].set_xticks(x[::step])
        axes[-1].set_xticklabels(lab[::step], fontsize=7.5)
        axes[0].set_title(f"{scen} — {len(rs)} derniers passages (trait gris : moyenne des 5 derniers)")
        parts.append(f"<div class='card'><img src='{_png(fig)}' alt=''></div>")

    # --- lien avec le score ---
    links = [L for L in score_links() if L["links"]]
    if links:
        parts.append("<h2>Ce qui fait monter ton score Aim Lab</h2>")
        for L in links:
            rows = "".join(
                f"<tr><td>{_esc(METRIC_LABELS.get(x['metric'], x['metric']))}</td>"
                f"<td class='n'>{x['rho']:+.2f}</td><td>{'lien net' if x['p'] < 0.05 else 'lien faible'}</td></tr>"
                for x in L["links"])
            parts.append(f"<div class='card'><h3>{_esc(L['scenario'])} ({L['n']} passages)</h3><table>"
                         f"<tr><th>Mesure</th><th>Lien avec le score</th><th></th></tr>{rows}</table></div>")

    # --- sessions ---
    all_s = [s for s in list_sessions() if (s["dir"] / "report.html").exists()]
    if all_s:
        rows = []
        for s in reversed(all_s[-30:]):
            try:
                dt = datetime.fromisoformat(str(s["started"])[:19]).strftime("%d/%m/%Y %Hh%M")
            except Exception:
                dt = s["dir"].name
            n = len((s["summary"] or {}).get("runs") or [])
            rows.append(f"<tr><td><a href='/report/{_esc(s['dir'].name)}'>{_esc(dt)}</a></td>"
                        f"<td class='n'>{n} scénario(s)</td></tr>")
        parts.append("<h2>Toutes tes sessions</h2><div class='card'><table>" + "".join(rows) + "</table></div>")
    if not runs and not all_s:
        parts.append("<div class='card'>Rien pour l'instant : lance Aim Lab et joue un scénario avec J (ou F9) au début et à la fin.</div>")
    parts.append("</main></body></html>")
    return "".join(parts)
