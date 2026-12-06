"""Diagnostic : transforme les mesures en faiblesses classées et en conseils.

Chaque faiblesse a :
- une gravité (0-100) pour classer les priorités,
- les chiffres qui la prouvent,
- un niveau de confiance (selon le nombre de tirs / de secondes mesurés),
- des scénarios Aim Lab conseillés et un conseil concret.

Les seuils de départ sont des repères généraux. Dès que tu as quelques
sessions, chaque mesure est aussi comparée à TA propre moyenne.
"""
from __future__ import annotations

import math

import numpy as np

from .analysis import wilson


def _ok(x) -> bool:
    return x is not None and isinstance(x, (int, float)) and math.isfinite(x)


def _pct(x) -> str:
    return f"{x * 100:.0f} %" if _ok(x) else "—"


def _ms(x) -> str:
    return f"{x * 1000:.0f} ms" if _ok(x) else "—"


def _conf(n: int) -> str:
    if n >= 80:
        return "élevée"
    if n >= 30:
        return "moyenne"
    return "faible"


def _sev(value, threshold, worst) -> float:
    """0 au seuil, 100 au niveau « worst »."""
    if not _ok(value):
        return 0.0
    if worst == threshold:
        return 100.0
    return float(np.clip((value - threshold) / (worst - threshold) * 100, 0, 100))


def diagnose(summary: dict, history: list | None = None) -> list:
    findings = []
    fl = summary.get("flick") or {}
    tr = summary.get("tracking") or {}
    hist = history or []

    def personal(metric_path, value):
        """Ta moyenne sur les sessions précédentes (si au moins 3)."""
        vals = []
        for h in hist:
            cur = h
            for p in metric_path:
                cur = (cur or {}).get(p) if isinstance(cur, dict) else None
            if _ok(cur):
                vals.append(cur)
        if len(vals) >= 3 and _ok(value):
            return float(np.median(vals))
        return None

    def add(fid, title, sev, detail, evidence, n, scenarios, tips, metric=None):
        if sev <= 0:
            return
        f = {"id": fid, "title": title, "severity": round(sev), "detail": detail,
             "evidence": evidence, "confidence": _conf(n), "n": n,
             "scenarios": scenarios, "tips": tips}
        if metric:
            ref = personal(*metric)
            if ref is not None:
                f["personal_ref"] = ref
        findings.append(f)

    n_fl = int(fl.get("n_flicks") or 0)
    n_cl = int(fl.get("n_clicks") or 0)

    # --- 1. Dépassement ---
    ov = fl.get("overshoot")
    if _ok(ov) and n_fl >= 10:
        lo, hi = wilson(ov, n_fl)
        add("overshoot", "Tu dépasses la cible", _sev(ov, 0.25, 0.6),
            f"Sur {n_fl} flicks, ton geste passe au-delà du centre de la cible de plus d'un "
            f"demi-rayon dans {_pct(ov)} des cas (intervalle de confiance : {_pct(lo)} à {_pct(hi)}). "
            "Tu dois ensuite revenir en arrière, ce qui coûte du temps et des micro-corrections.",
            {"Dépassements": _pct(ov), "Distance couverte par le 1er geste": _pct(fl.get("primary_ratio"))},
            n_fl, ["Spidershot", "Sixshot"],
            ["Freine avant d'arriver : vise le bord proche de la cible, pas son centre.",
             "Si le problème reste après 2 semaines, baisse ta sensibilité de 5 à 10 %."],
            (("flick", "overshoot"), ov))

    # --- 2. Flicks trop courts ---
    un = fl.get("undershoot")
    if _ok(un) and n_fl >= 10:
        add("undershoot", "Tes flicks s'arrêtent trop tôt", _sev(un, 0.35, 0.75),
            f"Dans {_pct(un)} des flicks, ton premier geste s'arrête avant le bord de la cible. "
            f"En moyenne il ne couvre que {_pct(fl.get('primary_ratio'))} de la distance.",
            {"Flicks trop courts": _pct(un), "Distance couverte": _pct(fl.get("primary_ratio"))},
            n_fl, ["Gridshot", "Spidershot"],
            ["Engage davantage le bras (et pas seulement le poignet) pour les longues distances.",
             "Travaille des flicks amples à vitesse moyenne avant d'accélérer."],
            (("flick", "undershoot"), un))

    # --- 3. Micro-corrections ---
    nc = fl.get("n_corrections")
    ct = fl.get("correction_time")
    if _ok(nc) and n_cl >= 10:
        sev = max(_sev(nc, 1.2, 3.0), _sev(ct, 0.15, 0.40))
        add("corrections", "Trop de micro-corrections", sev,
            f"Après ton geste principal, tu fais en moyenne {nc:.1f} petits réajustements avant de tirer, "
            f"pendant {_ms(ct)}. Un bon flick en demande 0 à 1.",
            {"Micro-corrections par tir": f"{nc:.2f}", "Temps de correction": _ms(ct)},
            n_cl, ["Microshot", "Sixshot"],
            ["Ralentis volontairement ton premier geste pour qu'il soit juste, puis réaccélère.",
             "Regarde la cible, pas ton viseur, au moment du flick."],
            (("flick", "n_corrections"), nc))

    # --- 4. Tremblement avant le tir ---
    jr = fl.get("jitter_r")
    jp = fl.get("jitter_px")
    rest = summary.get("rest_jitter_px")
    if _ok(jr) and n_cl >= 10:
        sev = _sev(jr, 0.08, 0.30)
        extra = ""
        if _ok(rest) and rest > 0 and _ok(jp):
            ratio = jp / rest
            extra = f" C'est {ratio:.1f} fois ton tremblement au repos mesuré au calibrage."
            sev = max(sev, _sev(ratio, 2.0, 6.0))
        hz = summary.get("tremor_hz")
        hz_txt = f" La fréquence dominante est d'environ {hz:.0f} Hz." if _ok(hz) else ""
        add("tremor", "Le viseur tremble juste avant le tir", sev,
            f"Juste avant chaque tir, une fois le viseur posé, il oscille de {jp:.1f} px en moyenne, "
            f"soit {jr * 100:.0f} % du rayon de la cible.{extra}{hz_txt}",
            {"Tremblement avant le tir": f"{jp:.2f} px", "En % du rayon de la cible": _pct(jr)},
            n_cl, ["Microshot", "Sixshot"],
            ["Détends ta prise : une main crispée amplifie les tremblements.",
             "Pose bien le poignet ou l'avant-bras sur le bureau, et fais une pause toutes les 15 min."],
            (("flick", "jitter_px"), jp))

    # --- 5. Hésitation ---
    he = fl.get("hesitation")
    if _ok(he) and n_cl >= 10:
        add("hesitation", "Tu hésites avant de tirer", _sev(he, 0.12, 0.35),
            f"Une fois le viseur sur la cible, tu attends {_ms(he)} avant de cliquer.",
            {"Hésitation": _ms(he)},
            n_cl, ["Gridshot", "Motionshot"],
            ["Entraîne-toi à tirer dès que le viseur entre dans la cible, sans chercher le centre parfait."],
            (("flick", "hesitation"), he))

    # --- 6. Tir en mouvement ---
    ms = fl.get("moving_shot")
    if _ok(ms) and n_cl >= 10:
        add("moving_shot", "Tu tires avant que le viseur soit stabilisé", _sev(ms, 0.25, 0.6),
            f"{_pct(ms)} de tes tirs partent alors que le viseur bouge encore vite. "
            "Ça marche sur les grosses cibles, mais ça rate sur les petites.",
            {"Tirs en mouvement": _pct(ms), "Taux de tirs sur la cible": _pct(fl.get("hit"))},
            n_cl, ["Sixshot", "Microshot"],
            ["Marque un micro-arrêt avant le clic sur les cibles petites ou éloignées."],
            (("flick", "moving_shot"), ms))

    # --- 7. Temps de réaction ---
    rt = fl.get("reaction")
    if _ok(rt) and n_cl >= 10:
        add("reaction", "Démarrage lent vers la cible suivante", _sev(rt, 0.26, 0.45),
            f"Entre l'apparition d'une cible (ou ton tir précédent) et le début de ton geste, "
            f"il s'écoule {_ms(rt)} (médiane).",
            {"Temps de réaction": _ms(rt)},
            n_cl, ["Gridshot", "Motionshot"],
            ["Repère la cible suivante pendant que tu tires sur la cible actuelle."],
            (("flick", "reaction"), rt))

    # --- 8. Directions et distances faibles ---
    for key, label in (("by_direction", "vers la direction"), ("by_distance", "sur les distances")):
        groups = {k: v for k, v in (fl.get(key) or {}).items() if v.get("n", 0) >= 8}
        if len(groups) >= 3:
            base_hit = fl.get("hit")
            base_nc = fl.get("n_corrections")
            worst = None
            for name, g in groups.items():
                score = 0.0
                if _ok(g.get("hit")) and _ok(base_hit):
                    score += max(0.0, base_hit - g["hit"]) * 200
                if _ok(g.get("n_corrections")) and _ok(base_nc) and base_nc > 0:
                    score += max(0.0, g["n_corrections"] / base_nc - 1) * 60
                if worst is None or score > worst[0]:
                    worst = (score, name, g)
            if worst and worst[0] >= 15:
                _, name, g = worst
                add(f"weak_{key}", f"Point faible {label} « {name} »", min(100, worst[0]) * min(1.0, g["n"] / 30),
                    f"Sur {g['n']} flicks {label} {name}, ton taux de réussite est de {_pct(g.get('hit'))} "
                    f"(contre {_pct(base_hit)} en moyenne) avec {g.get('n_corrections', float('nan')):.1f} "
                    "micro-corrections par tir.",
                    {"Réussite (ce groupe)": _pct(g.get("hit")), "Réussite (moyenne)": _pct(base_hit),
                     "Dépassements (ce groupe)": _pct(g.get("overshoot"))},
                    g["n"], ["Spidershot", "Sixshot"],
                    [f"Ajoute des répétitions ciblées {label} {name}, lentement au début."])

    # --- Tracking ---
    if tr:
        dur = tr.get("duration") or 0
        n_t = int(dur)  # secondes de suivi
        on = tr.get("on_target")
        if _ok(on) and n_t >= 20:
            add("track_on", "Suivi de cible imprécis", _sev(1 - on, 0.35, 0.75),
                f"Pendant le tracking, ton viseur est sur la cible {_pct(on)} du temps. "
                f"Erreur moyenne : {tr.get('err_mean_r', float('nan')):.2f} rayon de cible.",
                {"Temps sur la cible": _pct(on)}, n_t, ["Strafetrack", "Circletrack"],
                ["Suis la cible avec un mouvement continu du bras, sans à-coups."],
                (("tracking", "on_target"), on))
        lag = tr.get("lag_ms")
        if _ok(lag) and n_t >= 20:
            add("track_lag", "Tu suis la cible avec du retard", _sev(lag, 60, 160),
                f"Ton viseur reproduit les mouvements de la cible avec {lag:.0f} ms de retard.",
                {"Retard de suivi": f"{lag:.0f} ms"}, n_t, ["Strafetrack"],
                ["Anticipe : regarde où va la cible, pas où elle est."],
                (("tracking", "lag_ms"), lag))
        g = tr.get("gain")
        if _ok(g) and n_t >= 20:
            if g < 1:
                add("track_under", "Tu suis la cible trop lentement", _sev(1 - g, 0.12, 0.4),
                    f"Ton viseur va à {g * 100:.0f} % de la vitesse de la cible : tu restes derrière.",
                    {"Vitesse relative": f"{g:.2f}×"}, n_t, ["Strafetrack", "Circletrack"],
                    ["Accélère légèrement ton suivi, quitte à être un peu devant."])
            else:
                add("track_over", "Tu suis la cible trop vite", _sev(g - 1, 0.12, 0.4),
                    f"Ton viseur va à {g * 100:.0f} % de la vitesse de la cible : tu la dépasses.",
                    {"Vitesse relative": f"{g:.2f}×"}, n_t, ["Strafetrack", "Circletrack"],
                    ["Calme ton geste : colle à la cible plutôt que de la devancer."])
        rr = tr.get("reversal_rt")
        nrev = int(tr.get("n_reversals") or 0)
        if _ok(rr) and nrev >= 8:
            add("track_reversal", "Réaction lente quand la cible change de direction", _sev(rr, 0.20, 0.40),
                f"Quand la cible repart dans l'autre sens, tu mets {_ms(rr)} à changer de direction "
                f"(sur {nrev} changements), et tu continues d'environ "
                f"{tr.get('reversal_overshoot_r', float('nan')):.1f} rayon de cible dans le mauvais sens.",
                {"Réaction aux changements": _ms(rr)}, nrev, ["Strafetrack"],
                ["Garde un suivi souple, sans bloquer le poignet, pour pouvoir repartir vite."],
                (("tracking", "reversal_rt"), rr))
        tj = tr.get("jitter_px")
        tgr = tr.get("target_r") or tr.get("err_mean_r")
        if _ok(tj) and n_t >= 20:
            rel = tj / max(1.0, (tr.get("err_mean") or 0) or 1.0)
            add("track_tremor", "Le viseur tremble pendant le suivi", _sev(tj, 2.5, 8.0),
                f"Ton viseur oscille de {tj:.1f} px autour de sa trajectoire pendant le tracking.",
                {"Tremblement pendant le suivi": f"{tj:.2f} px"}, n_t, ["Circletrack", "Strafetrack"],
                ["Détends la prise et appuie-toi davantage sur l'avant-bras."],
                (("tracking", "jitter_px"), tj))

    # --- Fatigue ---
    fat = summary.get("fatigue") or {}
    worse = [(k, v) for k, v in fat.items()
             if v.get("worse") and _ok(v.get("p")) and v["p"] < 0.01 and abs(v.get("change", 0)) >= 0.10]
    if worse:
        names = {"hit": "réussite", "movement_time": "temps par cible", "n_corrections": "micro-corrections",
                 "jitter_px": "tremblement", "click_err_r": "erreur au clic", "reaction": "temps de réaction",
                 "track_on_target": "temps sur la cible (tracking)"}
        parts = [f"{names.get(k, k)} {v['change'] * 100:+.0f} %" for k, v in worse]
        sev = min(100, 30 + 20 * len(worse) + max(abs(v["change"]) for _, v in worse) * 100)
        add("fatigue", "Ta visée se dégrade en fin de session", sev,
            "Entre le premier et le dernier tiers de la session : " + ", ".join(parts) +
            " (différence statistiquement nette).",
            {names.get(k, k): f"{v['change'] * 100:+.0f} %" for k, v in worse}, 100,
            [], ["Fais des blocs de 15-20 min avec 3-5 min de pause.",
                 "Mets les scénarios les plus exigeants en début de session."])

    findings = [f for f in findings if f["severity"] >= 10]
    findings.sort(key=lambda f: -f["severity"])
    return findings


def strengths(summary: dict) -> list:
    out = []
    fl = summary.get("flick") or {}
    if _ok(fl.get("overshoot")) and fl["overshoot"] < 0.12 and (fl.get("n_flicks") or 0) >= 20:
        out.append("Tu contrôles bien l'arrêt de tes flicks (peu de dépassements).")
    if _ok(fl.get("n_corrections")) and fl["n_corrections"] < 0.8:
        out.append("Ton premier geste est souvent juste : peu de micro-corrections.")
    if _ok(fl.get("hesitation")) and fl["hesitation"] < 0.06:
        out.append("Tu tires sans hésiter une fois sur la cible.")
    tr = summary.get("tracking") or {}
    if _ok(tr.get("on_target")) and tr["on_target"] > 0.75:
        out.append("Bon suivi de cible en tracking.")
    return out
