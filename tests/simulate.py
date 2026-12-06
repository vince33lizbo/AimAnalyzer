"""Simulateur de session Aim Lab pour tester l'analyse.

On fabrique un joueur virtuel dont on CONNAÎT les défauts (taux de
dépassement, tremblement, retard de suivi...), on génère exactement ce que
l'appli enregistrerait (souris 1000 Hz, images 240/s en vraie perspective,
retard d'affichage), puis on vérifie que l'analyse retrouve ces défauts.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aim_analyzer.storage import FRAME_DT, KEY_DT, MAX_BLOBS, MOUSE_DT, write_json  # noqa: E402

W, H = 1920, 1080


def minjerk(s):
    s = np.clip(s, 0, 1)
    return 10 * s**3 - 15 * s**4 + 6 * s**5


class Truth:
    pass


def simulate(folder: Path, seed=1, f=771.0, k=0.35, lag=0.014, overshoot_p=0.40, undershoot_p=0.20,
             tremor_px=1.2, tremor_hz=9.5, track_lag=0.09, track_gain=0.9, grid_s=150.0, track_s=60.0,
             fatigue=False, fps=240.0):
    rng = np.random.default_rng(seed)
    folder.mkdir(parents=True, exist_ok=True)
    fs = 1000.0
    T = grid_s + 3 + track_s + 2
    n = int(T * fs)
    t = np.arange(n) / fs
    ax = np.zeros(n)  # aim en px-au-centre (yaw)
    ay = np.zeros(n)  # aim en px-au-centre (vers le bas)
    clicks = []
    truth = Truth()
    truth.over = []
    truth.under = []
    truth.n_corr = []
    # ----- Gridshot : cibles fixes -----
    rad = 32.0  # rayon en px
    def new_target():
        return np.array([rng.uniform(-260, 260), rng.uniform(-150, 150)])
    targets = [new_target() for _ in range(3)]
    target_life = []  # (x, y, t_appear, t_hit)
    appear = [0.5, 0.5, 0.5]
    cur = np.zeros(2)
    tc = 1.0
    i_prev = 0
    while tc < grid_s:
        # choix : la plus proche
        d = [np.hypot(*(tt - cur)) for tt in targets]
        ti = int(np.argmin(d))
        tgt = targets[ti]
        fat = (1 + 0.6 * tc / grid_s) if fatigue else 1.0
        rt = rng.normal(0.18, 0.025)
        t0 = tc + rt
        vec = tgt - cur
        D = np.hypot(*vec)
        u = rng.random()
        if u < overshoot_p:
            amp = rng.uniform(1.12, 1.30)
            kind = "over"
        elif u < overshoot_p + undershoot_p:
            amp = rng.uniform(0.65, 0.80)
            kind = "under"
        else:
            amp = rng.uniform(0.97, 1.02)
            kind = "ok"
        # le dépassement doit dépasser un demi-rayon pour compter
        lat = rng.normal(0, 0.03) * D
        perp = np.array([-vec[1], vec[0]]) / max(D, 1e-6)
        p_end = cur + vec * amp + perp * lat
        mt = 0.10 + 0.045 * math.log2(D / (2 * rad) + 1)
        i0 = int(t0 * fs)
        i1 = int((t0 + mt) * fs)
        s = (np.arange(i0, i1) - i0) / max(1, (i1 - i0))
        seg = cur + np.outer(minjerk(s), p_end - cur)
        ax[i_prev:i0] = cur[0]
        ay[i_prev:i0] = cur[1]
        ax[i0:i1] = seg[:, 0]
        ay[i0:i1] = seg[:, 1]
        pos = p_end.copy()
        ii = i1
        ncorr = 0
        # corrections si on n'est pas assez près du centre
        while np.hypot(*(tgt - pos)) > 0.35 * rad:
            ncorr += 1
            gapt = rng.uniform(0.04, 0.07)
            ig = ii + int(gapt * fs)
            ax[ii:ig] = pos[0]
            ay[ii:ig] = pos[1]
            dur = rng.uniform(0.07, 0.10)
            ie = ig + int(dur * fs)
            goal = tgt + rng.normal(0, 0.15 * rad, 2)
            s = (np.arange(ig, ie) - ig) / max(1, ie - ig)
            seg = pos + np.outer(minjerk(s), goal - pos)
            ax[ig:ie] = seg[:, 0]
            ay[ig:ie] = seg[:, 1]
            pos = goal
            ii = ie
        hes = rng.uniform(0.03, 0.07) * fat
        ic = ii + int(hes * fs)
        ax[ii:ic] = pos[0]
        ay[ii:ic] = pos[1]
        tc = ic / fs
        clicks.append(tc)
        if D > rad * 1.2:
            over_px = max(0.0, (amp - 1) * D)
            truth.over.append(over_px > 0.5 * rad)
            truth.under.append(amp * D < D - rad)
        truth.n_corr.append(ncorr)
        target_life.append((tgt[0], tgt[1], appear[ti], tc))
        targets[ti] = new_target()
        appear[ti] = tc
        cur = pos
        i_prev = ic
    for ti in range(3):
        target_life.append((targets[ti][0], targets[ti][1], appear[ti], grid_s + 1))
    ax[i_prev:] = cur[0]
    ay[i_prev:] = cur[1]
    grid_end = tc + 0.2

    # ----- Strafetrack : cible qui va et vient -----
    ts0 = grid_end + 2.0
    i_s0 = int(ts0 * fs)
    i_s1 = min(n, int((ts0 + track_s) * fs))
    m = i_s1 - i_s0
    speed = 330.0  # px/s
    vt = np.zeros(m)
    dirn = 1
    k_ = 0
    reversals = 0
    while k_ < m:
        L = int(rng.uniform(0.45, 1.1) * fs)
        vt[k_:k_ + L] = dirn * speed
        dirn = -dirn
        k_ += L
        reversals += 1
    # adoucit les virages (accélération finie)
    ker = np.ones(60) / 60
    vt = np.convolve(vt, ker, mode="same")
    tx = cur[0] + np.cumsum(vt) / fs
    ty = np.full(m, cur[1] - 20.0)
    lagn = int(track_lag * fs)
    axs = np.zeros(m)
    axs[0] = tx[0]
    for i in range(1, m):
        j = max(0, i - lagn)
        v = track_gain * vt[j] + 3.0 * (tx[j] - axs[i - 1])
        axs[i] = axs[i - 1] + v / fs
    ax[i_s0:i_s1] = axs
    ay[i_s0:i_s1] = cur[1] - 20.0
    ax[i_s1:] = axs[-1]
    ay[i_s1:] = cur[1] - 20.0
    truth.track_radius = 28.0

    # ----- tremblement (oscillation + bruit), présent en permanence -----
    ph = rng.uniform(0, 2 * np.pi, 2)
    env = 1 + 0.15 * np.sin(2 * np.pi * 0.3 * t)
    if fatigue:
        env *= 1 + 1.0 * np.clip(t / grid_s, 0, 1)
    ax_true = ax + tremor_px * env * np.sin(2 * np.pi * tremor_hz * t + ph[0])
    ay_true = ay + tremor_px * env * np.sin(2 * np.pi * tremor_hz * 1.05 * t + ph[1])

    # ----- souris : unités entières, rapport seulement si mouvement -----
    cx = np.round(ax_true / k)
    cy = np.round(ay_true / k)
    dx = np.diff(cx, prepend=cx[0])
    dy = np.diff(cy, prepend=cy[0])
    ev = (dx != 0) | (dy != 0)
    t_ns0 = 50_000_000_000
    ev_t = (t_ns0 + t * 1e9 + rng.normal(0, 40_000, n)).astype(np.int64)
    btn = np.zeros(n, np.uint16)
    ci = np.clip((np.array(clicks) * fs).astype(int), 0, n - 1)
    btn[ci] |= 0x0001
    btn[np.clip(ci + 60, 0, n - 1)] |= 0x0002
    ev |= btn != 0
    mouse = np.zeros(int(ev.sum()), MOUSE_DT)
    mouse["t"] = ev_t[ev]
    mouse["dx"] = dx[ev]
    mouse["dy"] = dy[ev]
    mouse["btn"] = btn[ev]
    mouse.tofile(folder / "mouse.bin")
    np.zeros(0, KEY_DT).tofile(folder / "keys.bin")

    # ----- images : vraie projection perspective, avec retard d'affichage -----
    yaw = (cx * k) / f          # radians
    pitch = -(cy * k) / f       # vers le haut positif
    tf = np.arange(0.3, T - 0.1, 1 / fps)
    frames = np.zeros(len(tf), FRAME_DT)
    for fi, tt in enumerate(tf):
        ia = int(np.clip((tt - lag) * fs, 0, n - 1))
        ps, om = yaw[ia], pitch[ia]
        objs = []
        if tt < grid_end:
            for (x, y, ta, th) in target_life:
                if ta <= tt - lag < th:
                    objs.append((x, y, rad))
        elif ts0 <= tt - lag < ts0 + track_s:
            j = int((tt - lag - ts0) * fs)
            j = min(j, m - 1)
            objs.append((tx[j], ty[j], truth.track_radius))
        blobs = []
        for (x, y, rr) in objs:
            th_, ph_ = x / f, -y / f
            d = np.array([math.cos(ph_) * math.sin(th_), math.sin(ph_), math.cos(ph_) * math.cos(th_)])
            x1 = d[0] * math.cos(ps) - d[2] * math.sin(ps)
            z1 = d[0] * math.sin(ps) + d[2] * math.cos(ps)
            y1 = d[1]
            y2 = y1 * math.cos(om) - z1 * math.sin(om)
            z2 = y1 * math.sin(om) + z1 * math.cos(om)
            if z2 <= 0.05:
                continue
            sx = f * x1 / z2 + rng.normal(0, 0.3)
            sy = -f * y2 / z2 + rng.normal(0, 0.3)
            if abs(sx) > W / 2 or abs(sy) > H / 2:
                continue
            r_s = rr / z2
            blobs.append((sx, sy, r_s, math.pi * r_s * r_s))
        blobs.sort(key=lambda b: b[0] ** 2 + b[1] ** 2)
        blobs = blobs[:MAX_BLOBS]
        frames[fi]["t"] = int(t_ns0 + tt * 1e9)
        frames[fi]["n"] = len(blobs)
        for bi, b in enumerate(blobs):
            frames[fi]["b"][bi] = b
    frames.tofile(folder / "frames.bin")

    runs = [
        {"start_ns": int(t_ns0 + 0.8e9), "end_ns": int(t_ns0 + grid_end * 1e9), "scenario": "Gridshot",
         "stats": {"score": 80000 + int(rng.integers(0, 9000)), "accuracy": 92.0, "rt_ms": 520}},
        {"start_ns": int(t_ns0 + ts0 * 1e9), "end_ns": int(t_ns0 + (ts0 + track_s) * 1e9),
         "scenario": "Strafetrack", "stats": {"score": 4200, "accuracy": 70.0}},
    ]
    write_json(folder / "runs.json", runs)
    write_json(folder / "meta.json", {"started": "2026-12-06T16:30:00", "screen": [W, H],
                                      "t0_ns": t_ns0})
    truth.k, truth.f, truth.lag = k, f, lag
    truth.over_rate = float(np.mean(truth.over))
    truth.under_rate = float(np.mean(truth.under))
    truth.mean_corr = float(np.mean(truth.n_corr))
    truth.n_clicks = len(clicks)
    ci2 = np.clip((np.array(clicks) * fs).astype(int), 0, n - 1)
    truth.tremor_px = float(tremor_px * np.mean(env[ci2]))
    truth.track_lag = track_lag
    truth.reversals = reversals
    return truth


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/sim_session")
    tr = simulate(out)
    print(json.dumps(tr.__dict__, default=lambda o: None, indent=1)[:600])
