"""Moteur d'analyse de la visée.

Unités
------
- Position de visée « A » : en pixels-au-centre (px). 1 px = l'angle qui fait
  bouger l'image d'un pixel au centre de l'écran. On convertit en degrés quand
  la focale de la caméra du jeu est connue (mesurée automatiquement).
- Temps en secondes.

Principe
--------
1. La souris (1000 Hz) donne la trajectoire exacte du viseur, rééchantillonnée
   à 1 ms.
2. Les images (jusqu'à 240/s) donnent la position des cibles rouges par
   rapport au viseur. En ajoutant la position du viseur, on obtient la
   position de chaque cible « dans le monde ».
3. L'échelle (pixels par unité souris), la focale (FOV réel) et le retard
   d'affichage sont mesurés directement à partir de tes propres données.
4. Pour chaque tir : temps de réaction, vitesse, dépassement, nombre de
   micro-corrections, tremblement, temps d'hésitation, erreur au clic.
   Pour le tracking : erreur de suivi, retard, réaction aux changements de
   direction, tremblement.
"""
from __future__ import annotations

import math
from typing import Optional

import numpy as np
from scipy import ndimage, signal, stats

from .config import TRACKING_SCENARIOS
from .storage import BTN_LEFT_DOWN, MOVE_KEYS

FS = 1000.0  # grille de 1 ms
DT = 1.0 / FS
NS = 1e-9
TREMOR_BAND = (6.0, 15.0)  # Hz, bande des tremblements / micro-oscillations


# ---------------------------------------------------------------------------
# 1. Trajectoire du viseur
# ---------------------------------------------------------------------------
class Aim:
    """Trajectoire du viseur sur une grille de 1 ms."""

    def __init__(self, mouse: np.ndarray, t_ref_ns: int):
        self.t_ref_ns = t_ref_ns
        t_ev = (mouse["t"] - t_ref_ns) * NS
        order = np.argsort(t_ev, kind="stable")
        mouse = mouse[order]
        t_ev = t_ev[order]
        self.ev_t = t_ev
        self.ev_btn = mouse["btn"].astype(np.int64)
        cx = np.cumsum(mouse["dx"].astype(np.float64))
        cy = np.cumsum(mouse["dy"].astype(np.float64))
        self.ev_cx, self.ev_cy = cx, cy
        if len(t_ev) == 0:
            self.t = np.zeros(1)
            self.cx = np.zeros(1)
            self.cy = np.zeros(1)
            self.t0 = 0.0
            return
        # Entre deux rapports de la souris espacés de plus de 2,5 ms, la souris
        # était immobile : on maintient la position jusqu'à 1 ms avant le rapport
        # suivant (et non une interpolation qui inventerait un mouvement lent).
        gap = np.diff(t_ev, prepend=t_ev[0])
        hold = gap > 0.0025
        hold[0] = False
        t_pts = np.concatenate([t_ev, t_ev[hold] - 0.001])
        prev_cx = np.concatenate([[0.0], cx[:-1]])
        prev_cy = np.concatenate([[0.0], cy[:-1]])
        x_pts = np.concatenate([cx, prev_cx[hold]])
        y_pts = np.concatenate([cy, prev_cy[hold]])
        o = np.argsort(t_pts, kind="stable")
        t_pts, x_pts, y_pts = t_pts[o], x_pts[o], y_pts[o]
        self.t0 = float(t_pts[0])
        n = int(math.ceil((t_pts[-1] - self.t0) * FS)) + 2
        self.t = self.t0 + np.arange(n) * DT
        self.cx = np.interp(self.t, t_pts, x_pts)
        self.cy = np.interp(self.t, t_pts, y_pts)

    def idx(self, t):
        i = np.rint((np.asarray(t) - self.t0) * FS).astype(np.int64)
        return np.clip(i, 0, len(self.t) - 1)

    def counts_at(self, t):
        t = np.asarray(t, dtype=np.float64)
        return np.interp(t, self.t, self.cx), np.interp(t, self.t, self.cy)

    def clicks(self) -> np.ndarray:
        return self.ev_t[(self.ev_btn & BTN_LEFT_DOWN) != 0]

    def polling_rate(self) -> float:
        d = np.diff(self.ev_t)
        d = d[(d > 0) & (d < 0.0025)]
        if len(d) < 50:
            return float("nan")
        return float(1.0 / np.median(d))


# ---------------------------------------------------------------------------
# 2. Images -> cibles
# ---------------------------------------------------------------------------
class Frames:
    def __init__(self, frames: np.ndarray, t_ref_ns: int):
        order = np.argsort(frames["t"], kind="stable")
        frames = frames[order]
        self.t = (frames["t"] - t_ref_ns) * NS
        self.n = frames["n"].astype(np.int64)
        b = frames["b"].astype(np.float64)
        self.x, self.y, self.r, self.a = b[..., 0], b[..., 1], b[..., 2], b[..., 3]
        self.valid = np.arange(b.shape[1])[None, :] < self.n[:, None]
        self.proc_us = frames["proc_us"]

    def __len__(self):
        return len(self.t)

    def find_static(self, aim: "Aim") -> list:
        """Repère les éléments rouges qui ne bougent pas quand le viseur tourne
        (interface du jeu, viseur rouge...) : ce ne sont pas des cibles."""
        if len(self.t) < 200:
            return []
        rng = np.random.default_rng(1)
        idx = rng.choice(len(self.t), min(3000, len(self.t)), replace=False)
        cx, _ = aim.counts_at(self.t[idx])
        if np.std(cx) < 200:  # le viseur n'a presque pas bougé : impossible à dire
            return []
        xs, ys, rs = self.x[idx][self.valid[idx]], self.y[idx][self.valid[idx]], self.r[idx][self.valid[idx]]
        if len(xs) == 0:
            return []
        key = np.round(xs / 4).astype(np.int64) * 100000 + np.round(ys / 4).astype(np.int64)
        u, inv, cnt = np.unique(key, return_inverse=True, return_counts=True)
        zones = []
        for ui in np.nonzero(cnt > 0.25 * len(idx))[0]:
            m = inv == ui
            x0, y0, r0 = float(np.median(xs[m])), float(np.median(ys[m])), float(np.max(rs[m]))
            pad = r0 + 6
            zones.append([x0 - pad, y0 - pad, x0 + pad, y0 + pad])
        return zones

    def drop_zones(self, zones: list) -> None:
        for (x0, y0, x1, y1) in zones:
            inz = (self.x >= x0) & (self.x <= x1) & (self.y >= y0) & (self.y <= y1)
            self.valid &= ~inz
        # réordonne pour garder les cibles valides en premier
        d = np.where(self.valid, self.x ** 2 + self.y ** 2, np.inf)
        o = np.argsort(d, axis=1, kind="stable")
        for arr in ("x", "y", "r", "a", "valid"):
            setattr(self, arr, np.take_along_axis(getattr(self, arr), o, 1))
        self.n = self.valid.sum(axis=1)

    def fps(self) -> float:
        d = np.diff(self.t)
        d = d[(d > 0) & (d < 0.1)]
        return float(1.0 / np.median(d)) if len(d) > 20 else float("nan")


def ang(v, f):
    """Décalage écran (px) -> angle exprimé en px-au-centre (correction de perspective)."""
    if not f or not np.isfinite(f):
        return v
    return f * np.arctan(v / f)


def ang_xy(x, y, f):
    if not f or not np.isfinite(f):
        return x, y
    ax = f * np.arctan(x / f)
    ay = f * np.arctan2(y, np.sqrt(f * f + x * x))
    return ax, ay


# ---------------------------------------------------------------------------
# 3. Échelle, focale, retard d'affichage
# ---------------------------------------------------------------------------
def estimate_scale(aim: Aim, fr: Frames, mask_frames: Optional[np.ndarray] = None,
                   k_prior: float = 0.0) -> dict:
    """Mesure px/unité souris (k), le retard image (L) et la focale (f).

    Quand le viseur tourne de ΔC unités souris, une cible immobile se déplace
    à l'écran de -k·ΔC pixels (près du centre). On cherche la valeur de k qui
    explique le mieux tous les déplacements observés, en testant plusieurs
    retards d'affichage possibles.
    """
    res = {"k": float("nan"), "lag_ms": float("nan"), "f": float("nan"), "n": 0, "spread": float("nan")}
    if len(fr) < 50 or len(aim.t) < 100:
        return res
    j = np.arange(len(fr) - 1)
    dtf = fr.t[1:] - fr.t[:-1]
    ok = (dtf > 0) & (dtf < 0.03) & (fr.n[1:] > 0) & (fr.n[:-1] > 0)
    if mask_frames is not None:
        ok &= mask_frames[1:] & mask_frames[:-1]
    j = j[ok]
    if len(j) < 30:
        return res
    rng = np.random.default_rng(0)
    if len(j) > 40000:
        j = np.sort(rng.choice(j, 40000, replace=False))

    def deltas(L):
        c0x, c0y = aim.counts_at(fr.t[j] - L)
        c1x, c1y = aim.counts_at(fr.t[j + 1] - L)
        return c1x - c0x, c1y - c0y

    near = 110.0

    def ratios(L, k_guess=None):
        with np.errstate(divide="ignore", invalid="ignore"):
            return _ratios(L, k_guess)

    def _ratios(L, k_guess=None):
        dcx, dcy = deltas(L)
        out = []
        M = fr.x.shape[1]
        for axis, dc in ((0, dcx), (1, dcy)):
            P = fr.x if axis == 0 else fr.y
            p1 = P[j + 1]           # (m, M)
            p0 = P[j]
            v1 = fr.valid[j + 1] & (np.abs(p1) < near)
            v0 = fr.valid[j] & (np.abs(p0) < near)
            big = np.abs(dc) >= 4
            # toutes les paires (cible à l'image j+1, cible à l'image j)
            d = p1[:, :, None] - p0[:, None, :]          # (m, M, M)
            vv = v1[:, :, None] & v0[:, None, :] & big[:, None, None]
            if k_guess is not None:
                pred = -k_guess * dc[:, None, None]
                err = np.abs(d - pred)
                err = np.where(vv, err, np.inf)
                best = np.argmin(err, axis=2)
                d = np.take_along_axis(d, best[:, :, None], 2)[..., 0]
                errb = np.take_along_axis(err, best[:, :, None], 2)[..., 0]
                vv = np.isfinite(errb) & (errb < 0.5 * np.abs(pred[..., 0]) + 3)
                r = -d / dc[:, None]
                out.append(r[vv])
            else:
                r = -d / dc[:, None, None]
                out.append(r[vv])
        return np.concatenate(out) if out else np.zeros(0)

    # passe 1 : histogramme de toutes les paires possibles -> pic = k
    r = ratios(0.008)
    r = r[(r > 0.005) & (r < 20)]
    if len(r) < 30:
        return res
    bins = np.geomspace(0.005, 20, 600)
    h, e = np.histogram(r, bins)
    hs = np.convolve(h, np.ones(5) / 5, mode="same")
    i = int(np.argmax(hs))
    k0 = math.sqrt(e[i] * e[i + 1])
    if k_prior and k_prior > 0 and abs(math.log(k_prior / k0)) > math.log(1.5):
        # pic ambigu : on regarde s'il existe aussi un pic près de la valeur connue
        ip = int(np.clip(np.searchsorted(e, k_prior) - 1, 0, len(hs) - 1))
        lo, hi = max(0, ip - 15), min(len(hs), ip + 15)
        if hs[lo:hi].max() > 0.5 * hs[i]:
            i = lo + int(np.argmax(hs[lo:hi]))
            k0 = math.sqrt(e[i] * e[i + 1])

    # passe 2 : on teste les retards d'affichage de 0 à 50 ms
    best = None
    for L in np.arange(0.0, 0.0505, 0.002):
        rr = ratios(L, k0)
        rr = rr[(rr > k0 * 0.5) & (rr < k0 * 2)]
        if len(rr) < 30:
            continue
        med = np.median(rr)
        spread = np.median(np.abs(rr - med)) / med
        if best is None or spread < best[0]:
            best = (spread, L, med, len(rr))
    if best is None:
        return res
    spread, L, k, n = best
    # affinage autour du meilleur retard (pas de 0,5 ms)
    for L2 in np.arange(max(0.0, L - 0.002), L + 0.0021, 0.0005):
        rr = ratios(L2, k)
        rr = rr[(rr > k * 0.5) & (rr < k * 2)]
        if len(rr) < 30:
            continue
        med = np.median(rr)
        sp = np.median(np.abs(rr - med)) / med
        if sp < spread:
            spread, L, k, n = sp, L2, med, len(rr)
    res.update(k=float(k), lag_ms=float(L * 1000), n=int(n), spread=float(spread))

    # passe 3 : focale (perspective) avec les cibles éloignées du centre.
    # On fait tourner la caméra virtuelle du jeu du même angle que la souris et
    # on cherche la focale qui reproduit le mieux le déplacement des cibles.
    dcx, dcy = deltas(L)
    X0, Y0, X1, Y1, V0, V1 = fr.x[j], fr.y[j], fr.x[j + 1], fr.y[j + 1], fr.valid[j], fr.valid[j + 1]
    mov = (np.hypot(dcx, dcy) * k >= 3)
    V = V1[:, :, None] & V0[:, None, :] & mov[:, None, None]
    mag = np.hypot(dcx, dcy)[:, None] * k

    def rotate(x0, y0, DX, DY, f):
        a_ = k * DX / f
        b_ = k * DY / f
        Zc = np.full_like(x0, f)
        X2 = x0 * np.cos(a_) - Zc * np.sin(a_)
        Z2 = x0 * np.sin(a_) + Zc * np.cos(a_)
        Y3 = y0 * np.cos(b_) - Z2 * np.sin(b_)
        Z3 = y0 * np.sin(b_) + Z2 * np.cos(b_)
        Z3 = np.where(Z3 > 1e-3, Z3, np.nan)
        return f * X2 / Z3, f * Y3 / Z3

    f_cur = None
    for it in range(3):
        DXb = np.broadcast_to(dcx[:, None, None], V.shape)
        DYb = np.broadcast_to(dcy[:, None, None], V.shape)
        X0b = np.broadcast_to(X0[:, None, :], V.shape)
        Y0b = np.broadcast_to(Y0[:, None, :], V.shape)
        if f_cur is None:
            px_, py_ = X0b - k * DXb, Y0b - k * DYb
            lim = 0.9 * mag + 8
        else:
            with np.errstate(invalid="ignore"):
                px_, py_ = rotate(X0b, Y0b, DXb, DYb, f_cur)
            lim = 0.15 * mag + 6
        err = np.hypot(X1[:, :, None] - px_, Y1[:, :, None] - py_)
        err = np.where(V & np.isfinite(err), err, np.inf)
        q = np.argmin(err, axis=2)
        e_best = np.take_along_axis(err, q[:, :, None], 2)[..., 0]
        # appariement sans ambiguïté : la 2e meilleure doit être nettement pire
        err2 = np.sort(err, axis=2)[..., 1] if err.shape[2] > 1 else np.full(e_best.shape, np.inf)
        x0m = np.take_along_axis(X0, q, 1)
        y0m = np.take_along_axis(Y0, q, 1)
        good = (np.isfinite(e_best) & (e_best < lim) & (err2 > 2 * e_best + 10)
                & (np.hypot(x0m, y0m) > 150))
        if good.sum() <= 200:
            break
        sx0, sy0 = x0m[good], y0m[good]
        sx1, sy1 = X1[good], Y1[good]
        DX = np.broadcast_to(dcx[:, None], X1.shape)[good]
        DY = np.broadcast_to(dcy[:, None], X1.shape)[good]
        if len(sx0) > 20000:
            pick = rng.choice(len(sx0), 20000, replace=False)
            sx0, sy0, sx1, sy1, DX, DY = sx0[pick], sy0[pick], sx1[pick], sy1[pick], DX[pick], DY[pick]

        def proj_err(f):
            with np.errstate(invalid="ignore"):
                qx, qy = rotate(sx0, sy0, DX, DY, f)
            return float(np.nanmedian(np.hypot(qx - sx1, qy - sy1)))

        fs_ = np.arange(300.0, 3000.0, 20.0)
        errs = np.array([proj_err(f) for f in fs_])
        i0 = int(np.argmin(errs))
        fine = np.arange(max(300.0, fs_[i0] - 30), fs_[i0] + 31, 2.0)
        ef = np.array([proj_err(f) for f in fine])
        f_new = float(fine[int(np.argmin(ef))])
        err_lin = float(np.median(np.hypot(sx0 - k * DX - sx1, sy0 - k * DY - sy1)))
        if ef.min() >= err_lin * 0.97:
            f_cur = None
            break
        if f_cur is not None and abs(f_new - f_cur) < 3:
            f_cur = f_new
            break
        f_cur = f_new
    if f_cur is not None:
        res["f"] = f_cur
    return res


def estimate_focal(aim: "Aim", fr: "Frames", k: float, lag: float, t_ranges: list,
                   f_init: float = 900.0) -> dict:
    """Mesure la focale du jeu (donc le vrai FOV) sur des flicks entiers.

    Une cible immobile garde la même position « dans le monde » pendant tout
    le flick, alors que sa position à l'écran traverse une grande partie de
    l'écran. Seule la bonne focale rend cette position constante.
    """
    out = {"f": float("nan"), "n_tracks": 0}
    if not (k > 0) or len(fr) < 100:
        return out
    clicks = aim.clicks()
    tracks = []
    f_cur = f_init
    for it in range(3):
        tracks = []
        for (t0, t1) in t_ranges:
            cl = clicks[(clicks >= t0) & (clicks <= t1)]
            prev = t0
            for tc in cl:
                jj = np.nonzero((fr.t - lag > prev + 0.02) & (fr.t - lag <= tc) & (fr.n > 0))[0]
                prev = tc
                if len(jj) < 12:
                    continue
                tt = fr.t[jj] - lag
                axx = np.interp(tt, aim.t, aim.cx) * k
                ayy = np.interp(tt, aim.t, aim.cy) * k
                bx, by = ang_xy(fr.x[jj], fr.y[jj], f_cur)
                wx = axx[:, None] + bx
                wy = ayy[:, None] + by
                v = fr.valid[jj]
                last = len(jj) - 1
                d = np.hypot(fr.x[jj[last]], fr.y[jj[last]])
                d[~v[last]] = np.inf
                b = int(np.argmin(d))
                if not np.isfinite(d[b]) or d[b] > 3 * fr.r[jj[last], b] + 40:
                    continue
                cx0, cy0 = wx[last, b], wy[last, b]
                dd = np.hypot(wx - cx0, wy - cy0)
                dd[~v] = np.inf
                m = dd.argmin(axis=1)
                md = dd[np.arange(len(jj)), m]
                ok = md < (0.5 * fr.r[jj[last], b] + 25)
                sel = np.nonzero(ok)[0]
                if len(sel) < 10:
                    continue
                xs = fr.x[jj[sel], m[sel]]
                ys = fr.y[jj[sel], m[sel]]
                if np.ptp(np.hypot(xs, ys)) < 150:  # la cible doit traverser l'écran
                    continue
                tracks.append((axx[sel], ayy[sel], xs, ys))
        if len(tracks) < 15:
            return out

        def spread(f):
            tot = []
            for (ax_, ay_, xs, ys) in tracks:
                bx, by = ang_xy(xs, ys, f)
                wx = ax_ + bx
                wy = ay_ + by
                tot.append(np.median(np.hypot(wx - np.median(wx), wy - np.median(wy))))
            return float(np.mean(tot))

        grid = np.arange(300.0, 3000.0, 20.0)
        sp = np.array([spread(f) for f in grid])
        i0 = int(np.argmin(sp))
        fine = np.arange(max(300.0, grid[i0] - 24), grid[i0] + 25, 2.0)
        spf = np.array([spread(f) for f in fine])
        f_new = float(fine[int(np.argmin(spf))])
        # sans perspective (f infini) : est-ce vraiment mieux avec ?
        flat = float(np.mean([np.median(np.hypot((a + x) - np.median(a + x), (b_ + y) - np.median(b_ + y)))
                              for (a, b_, x, y) in tracks]))
        if spf.min() > flat * 0.95:
            return out
        done = abs(f_new - f_cur) < 4
        f_cur = f_new
        if done:
            break
    out.update(f=f_cur, n_tracks=len(tracks))
    return out


def fov_from_f(f: float, w: int, h: int) -> dict:
    if not f or not np.isfinite(f):
        return {}
    return {"hfov": math.degrees(2 * math.atan((w / 2) / f)),
            "vfov": math.degrees(2 * math.atan((h / 2) / f))}


# ---------------------------------------------------------------------------
# 4. Outils de signal
# ---------------------------------------------------------------------------
def velocity(p: np.ndarray, win_ms: int = 15) -> np.ndarray:
    w = win_ms | 1
    if len(p) < w + 2:
        return np.gradient(p, DT)
    return signal.savgol_filter(p, w, 3, deriv=1, delta=DT)


def bandpass(p: np.ndarray, lo=TREMOR_BAND[0], hi=TREMOR_BAND[1]) -> np.ndarray:
    if len(p) < 200:
        return np.zeros_like(p)
    sos = signal.butter(4, [lo, hi], btype="bandpass", fs=FS, output="sos")
    return signal.sosfiltfilt(sos, p)


def lowpass(p: np.ndarray, fc: float = 7.0) -> np.ndarray:
    """Garde les mouvements volontaires, retire les tremblements (> ~8 Hz)."""
    if len(p) < 200:
        return p.copy()
    sos = signal.butter(4, fc, btype="lowpass", fs=FS, output="sos")
    return signal.sosfiltfilt(sos, p)


def dominant_freq(x: np.ndarray, lo=4.0, hi=20.0) -> float:
    if len(x) < 512:
        return float("nan")
    f, p = signal.welch(x, fs=FS, nperseg=min(2048, len(x)))
    m = (f >= lo) & (f <= hi)
    if not np.any(m) or p[m].max() <= 0:
        return float("nan")
    return float(f[m][np.argmax(p[m])])


def sector(dx: float, dy: float) -> str:
    a = math.degrees(math.atan2(-dy, dx)) % 360  # 0 = droite, 90 = haut
    names = ["droite", "haut-droite", "haut", "haut-gauche", "gauche", "bas-gauche", "bas", "bas-droite"]
    return names[int(((a + 22.5) % 360) // 45)]


def dist_band(d: float, f: float) -> str:
    deg = math.degrees(d / f) if f and np.isfinite(f) else None
    if deg is not None:
        if deg < 8:
            return "courte"
        if deg < 20:
            return "moyenne"
        return "longue"
    if d < 120:
        return "courte"
    if d < 320:
        return "moyenne"
    return "longue"


def _nanmed(x):
    x = np.asarray(x, dtype=float)
    x = x[np.isfinite(x)]
    return float(np.median(x)) if len(x) else float("nan")


def _nanmean(x):
    x = np.asarray(x, dtype=float)
    x = x[np.isfinite(x)]
    return float(np.mean(x)) if len(x) else float("nan")


def _frac(x):
    x = np.asarray(x, dtype=float)
    x = x[np.isfinite(x)]
    return float(np.mean(x)) if len(x) else float("nan")


def wilson(p: float, n: int, z: float = 1.96):
    """Intervalle de confiance à 95 % d'une proportion."""
    if n <= 0 or not np.isfinite(p):
        return (float("nan"), float("nan"))
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


# ---------------------------------------------------------------------------
# 5. Contexte commun d'une session
# ---------------------------------------------------------------------------
class Ctx:
    def __init__(self, aim: Aim, fr: Optional[Frames], k: float, f: float, lag: float):
        self.aim = aim
        self.fr = fr
        self.k = k if (k and np.isfinite(k) and k > 0) else 1.0
        self.has_scale = bool(k and np.isfinite(k) and k > 0)
        self.f = f if (f and np.isfinite(f)) else float("nan")
        self.lag = lag if np.isfinite(lag) else 0.0
        # position du viseur en px-au-centre
        self.ax = aim.cx * self.k
        self.ay = aim.cy * self.k
        self.vx = velocity(self.ax)
        self.vy = velocity(self.ay)
        self.speed = np.hypot(self.vx, self.vy)
        # mouvements volontaires (sans tremblement) et tremblement isolé
        self.lx = lowpass(self.ax)
        self.ly = lowpass(self.ay)
        self.lspeed = np.hypot(velocity(self.lx), velocity(self.ly))
        self.jx = self.ax - self.lx
        self.jy = self.ay - self.ly

    def aim_at(self, t):
        return np.interp(t, self.aim.t, self.ax), np.interp(t, self.aim.t, self.ay)

    def world_blobs(self, jj: np.ndarray):
        """Positions « monde » des cibles des images jj : (x, y, r, valid)."""
        fr = self.fr
        tt = fr.t[jj] - self.lag
        axx, ayy = self.aim_at(tt)
        bx, by = ang_xy(fr.x[jj], fr.y[jj], self.f)
        wx = axx[:, None] + bx
        wy = ayy[:, None] + by
        return wx, wy, fr.r[jj], fr.valid[jj]

    def px_to_deg(self, px):
        if np.isfinite(self.f):
            return np.degrees(np.asarray(px) / self.f)
        return np.full_like(np.asarray(px, dtype=float), np.nan)


# ---------------------------------------------------------------------------
# 6. Analyse des flicks (Gridshot, Sixshot, Spidershot...)
# ---------------------------------------------------------------------------
def active_window(fr: "Frames", t0: float, t1: float, need: float = 0.6):
    """Début et fin réels de l'exercice : la période où des cibles sont à
    l'écran de façon continue (au moins 80 % des images sur 0,6 s)."""
    m = (fr.t >= t0) & (fr.t <= t1)
    tt = fr.t[m]
    has = fr.n[m] > 0
    if len(tt) < 30 or not has.any():
        return None, None
    fps = 1.0 / max(1e-3, np.median(np.diff(tt))) if len(tt) > 2 else 60
    w = max(5, int(need * fps))
    if len(has) < w:
        return None, None
    frac = np.convolve(has.astype(float), np.ones(w) / w, mode="valid")
    ok = np.nonzero(frac >= 0.8)[0]
    if len(ok) == 0:
        return None, None
    a = float(tt[ok[0]]) - 0.05
    b = float(tt[min(len(tt) - 1, ok[-1] + w - 1)]) + 0.1
    return max(t0, a), min(t1, b)


def analyze_flicks(ctx: Ctx, t_start: float, t_end: float, keys_down_fn=None) -> list:
    aim, fr = ctx.aim, ctx.fr
    clicks = aim.clicks()
    clicks = clicks[(clicks >= t_start) & (clicks <= t_end)]
    out = []
    prev = t_start
    noise_speed = np.percentile(ctx.lspeed[aim.idx(t_start):aim.idx(t_end) + 1], 20) if t_end > t_start else 0
    for tc in clicks:
        rec = {"t": float(tc), "prev": float(prev)}
        win0 = max(prev, tc - 2.0)
        ic0, icc = aim.idx(win0), aim.idx(tc)
        # --- cible visée ---
        tgt = None
        if fr is not None and len(fr):
            jj = np.nonzero((fr.t - ctx.lag >= win0 - 0.3) & (fr.t - ctx.lag <= tc))[0]
            if len(jj):
                wx, wy, rr, vv = ctx.world_blobs(jj)
                axc, ayc = ctx.aim_at(tc)
                # dernière image avant le clic : cible la plus proche du viseur
                last = len(jj) - 1
                while last >= 0 and not vv[last].any():
                    last -= 1
                if last >= 0:
                    d = np.hypot(wx[last] - axc, wy[last] - ayc)
                    d[~vv[last]] = np.inf
                    b = int(np.argmin(d))
                    r0 = rr[last, b]
                    if d[b] < 3 * r0 + 60:
                        cx0, cy0 = wx[last, b], wy[last, b]
                        # suit cette cible dans les images précédentes
                        dd = np.hypot(wx - cx0, wy - cy0)
                        dd[~vv] = np.inf
                        m = dd.argmin(axis=1)
                        md = dd[np.arange(len(jj)), m]
                        tol = r0 * 0.6 + 10
                        present = md < tol
                        # apparition = début de la dernière présence continue
                        k_ = last
                        while k_ - 1 >= 0 and present[k_ - 1]:
                            k_ -= 1
                        sel = np.nonzero(present[k_:last + 1])[0] + k_
                        tx = float(np.median(wx[sel, m[sel]]))
                        ty = float(np.median(wy[sel, m[sel]]))
                        tr = float(np.median(rr[sel, m[sel]]))
                        t_app = float(fr.t[jj[k_]])
                        # la cible était-elle déjà là avant la fenêtre ?
                        before_window = (k_ == 0 and fr.t[jj[0]] - ctx.lag <= win0 + 0.02)
                        tgt = (tx, ty, tr, t_app, before_window, len(sel))
        sp = ctx.lspeed[ic0:icc + 1]
        if len(sp) < 5:
            prev = tc
            continue
        tt = aim.t[ic0:icc + 1]
        rec["speed_at_click"] = float(ctx.lspeed[icc])
        # tremblement juste avant le tir : sur les 300 dernières ms, uniquement
        # quand le viseur est posé (pas pendant ni juste après un geste volontaire)
        r_ref = tgt[2] if tgt is not None else (30.0 if ctx.has_scale else 80.0)
        i_j0 = max(0, icc - 300)
        stab = ctx.lspeed[i_j0:icc + 1] < max(1.5 * r_ref, noise_speed * 1.2)
        stab = ndimage.binary_erosion(stab, iterations=15, border_value=1)
        if stab.sum() >= 30:
            rec["jitter_px"] = float(np.sqrt(np.mean(ctx.jx[i_j0:icc + 1][stab] ** 2 + ctx.jy[i_j0:icc + 1][stab] ** 2)))
        else:
            rec["jitter_px"] = float("nan")
        if keys_down_fn is not None:
            rec["moving_keys"] = bool(keys_down_fn(tc))

        ipk = int(np.argmax(sp))
        peak = float(sp[ipk])
        rec["peak_speed"] = peak
        # début du mouvement : dernier instant avant le pic sous 10 % du pic
        thr_on = max(0.10 * peak, noise_speed * 2)
        below = np.nonzero(sp[:ipk + 1] < thr_on)[0]
        i_on = int(below[-1]) if len(below) else 0
        t_on = float(tt[i_on])
        # fin du mouvement principal : premier creux sous 25 % du pic, ou retour en arrière
        i_pe = None
        post = sp[ipk:]
        if len(post) > 3:
            mins = signal.argrelmin(post, order=3)[0]
            for mi in mins:
                if post[mi] < 0.25 * peak:
                    i_pe = ipk + int(mi)
                    break
            if i_pe is None:
                lowi = np.nonzero(post < 0.25 * peak)[0]
                i_pe = ipk + int(lowi[0]) if len(lowi) else len(sp) - 1
        else:
            i_pe = len(sp) - 1
        t_pe = float(tt[i_pe])
        rec["movement_time"] = float(tc - t_on)
        rec["correction_time"] = float(tc - t_pe)
        # micro-corrections = pics de vitesse après le mouvement principal
        corr = sp[i_pe:]
        n_sub = 0
        if len(corr) > 10 and peak > 0:
            h = max(0.06 * peak, noise_speed * 3)
            pk, _ = signal.find_peaks(corr, height=h, prominence=h * 0.5, distance=25)
            n_sub = int(len(pk))
        rec["n_corrections"] = n_sub

        if tgt is not None:
            tx, ty, tr, t_app, before, nf = tgt
            rec.update(target_x=tx, target_y=ty, target_r=tr, n_frames=nf)
            ax_on, ay_on = ctx.ax[ic0 + i_on], ctx.ay[ic0 + i_on]
            dx, dy = tx - ax_on, ty - ay_on
            D = math.hypot(dx, dy)
            rec["distance"] = D
            rec["distance_deg"] = float(ctx.px_to_deg(D))
            rec["direction"] = sector(dx, dy)
            rec["dist_band"] = dist_band(D, ctx.f)
            ex, ey = tx - ctx.ax[icc], ty - ctx.ay[icc]
            err = math.hypot(ex, ey)
            rec["click_err"] = err
            rec["click_err_r"] = err / tr if tr > 0 else float("nan")
            rec["click_ex_r"] = float(-ex / tr) if tr > 0 else float("nan")  # >0 : viseur à droite du centre
            rec["click_ey_r"] = float(-ey / tr) if tr > 0 else float("nan")  # >0 : viseur sous le centre
            rec["hit"] = bool(err <= tr)
            # tir déclenché pendant que le viseur bouge encore vite :
            # en 50 ms il aurait parcouru plus d'un demi-rayon de cible
            rec["moving_shot"] = bool(rec["speed_at_click"] * 0.05 > 0.5 * tr)
            # décision : apparition de la cible (ou tir précédent si elle était déjà là)
            t0 = max(t_app, prev) if not before else prev
            rec["reaction"] = float(t_on - t0) if t_on >= t0 else float("nan")
            if len(out) == 0:  # 1er tir du scénario : pas de vrai temps de réaction
                rec["reaction"] = float("nan")
            rec["pre_moving"] = bool(t_on < t0)
            if D > tr * 1.2:
                ux, uy = dx / D, dy / D
                seg = slice(ic0 + i_on, icc + 1)
                along = (ctx.ax[seg] - ax_on) * ux + (ctx.ay[seg] - ay_on) * uy
                across = -(ctx.ax[seg] - ax_on) * uy + (ctx.ay[seg] - ay_on) * ux
                pe_rel = min(i_pe - i_on, len(along) - 1)
                rec["primary_ratio"] = float(along[pe_rel] / D)
                rec["primary_err_r"] = float(math.hypot(D - along[pe_rel], across[pe_rel]) / tr) if tr > 0 else float("nan")
                over = float(along.max() - D)
                rec["overshoot_px"] = max(0.0, over)
                rec["overshoot"] = bool(over > 0.5 * tr)
                rec["undershoot"] = bool(along[pe_rel] < D - tr)
                rec["lateral_err_r"] = float(abs(across[pe_rel]) / tr) if tr > 0 else float("nan")
                # profil du geste (pour le graphique) : distance parcourue / distance
                # à la cible, toutes les 5 ms pendant 400 ms depuis le départ
                prof = np.full(81, np.nan)
                vals = (along / D)[::5][:81]
                prof[:len(vals)] = vals
                rec["_traj"] = prof
                rec["_click_ms"] = float((tc - t_on) * 1000)
                # temps passé sur la cible avant de tirer (hésitation)
                dist_t = np.hypot(tx - ctx.lx[seg], ty - ctx.ly[seg])
                # « posé » sur la cible : dedans ET quasi immobile
                on = (dist_t <= tr) & (ctx.lspeed[seg] * 0.05 <= 0.5 * tr)
                if on[-1]:
                    k2 = len(on) - 1
                    while k2 - 1 >= 0 and on[k2 - 1]:
                        k2 -= 1
                    rec["hesitation"] = float((len(on) - 1 - k2) * DT)
                else:
                    rec["hesitation"] = float("nan")
                # loi de Fitts : débit d'information (bits/s)
                ide = math.log2(D / (2 * tr) + 1)
                mt = tc - t_on
                rec["fitts_tp"] = float(ide / mt) if mt > 0.02 else float("nan")
        out.append(rec)
        prev = tc
    return out


# ---------------------------------------------------------------------------
# 7. Analyse du tracking (Strafetrack...)
# ---------------------------------------------------------------------------
def analyze_tracking(ctx: Ctx, t_start: float, t_end: float) -> dict:
    fr = ctx.fr
    res = {"ok": False}
    if fr is None or len(fr) == 0:
        return res
    jj = np.nonzero((fr.t - ctx.lag >= t_start) & (fr.t - ctx.lag <= t_end) & (fr.n > 0))[0]
    if len(jj) < 60:
        return res
    wx, wy, rr, vv = ctx.world_blobs(jj)
    # suit une cible de façon continue (la plus proche de la position précédente)
    sel_x, sel_y, sel_r, sel_t = [], [], [], []
    px = py = None
    for i in range(len(jj)):
        if not vv[i].any():
            continue
        if px is None:
            axc, ayc = ctx.aim_at(fr.t[jj[i]] - ctx.lag)
            d = np.hypot(wx[i] - axc, wy[i] - ayc)
        else:
            d = np.hypot(wx[i] - px, wy[i] - py)
        d[~vv[i]] = np.inf
        b = int(np.argmin(d))
        if px is not None and d[b] > 6 * rr[i, b] + 80:  # nouvelle cible
            axc, ayc = ctx.aim_at(fr.t[jj[i]] - ctx.lag)
            d = np.hypot(wx[i] - axc, wy[i] - ayc)
            d[~vv[i]] = np.inf
            b = int(np.argmin(d))
        px, py = wx[i, b], wy[i, b]
        sel_x.append(px)
        sel_y.append(py)
        sel_r.append(rr[i, b])
        sel_t.append(fr.t[jj[i]] - ctx.lag)
    if len(sel_t) < 60:
        return res
    st = np.array(sel_t)
    sx, sy, sr = np.array(sel_x), np.array(sel_y), np.array(sel_r)
    # lissage léger de la trajectoire de la cible (bruit de détection)
    if len(sx) >= 7:
        sx = signal.savgol_filter(sx, 7, 2)
        sy = signal.savgol_filter(sy, 7, 2)
    i0, i1 = ctx.aim.idx(st[0]), ctx.aim.idx(st[-1])
    tg = ctx.aim.t[i0:i1 + 1]
    # ne garde que les instants couverts par des images rapprochées
    gaps = np.diff(st)
    cover = np.ones(len(tg), bool)
    for gi in np.nonzero(gaps > 0.1)[0]:
        cover &= ~((tg > st[gi]) & (tg < st[gi + 1]))
    txg = np.interp(tg, st, sx)
    tyg = np.interp(tg, st, sy)
    trg = np.interp(tg, st, sr)
    ax, ay = ctx.ax[i0:i1 + 1], ctx.ay[i0:i1 + 1]
    ex, ey = txg - ax, tyg - ay
    e = np.hypot(ex, ey)
    c = cover
    res["ok"] = True
    res["duration"] = float(c.sum() * DT)
    res["on_target"] = float(np.mean(e[c] <= trg[c]))
    res["err_mean"] = float(np.mean(e[c]))
    res["err_rms_x"] = float(np.sqrt(np.mean(ex[c] ** 2)))
    res["err_rms_y"] = float(np.sqrt(np.mean(ey[c] ** 2)))
    res["err_mean_r"] = float(np.mean(e[c] / np.maximum(trg[c], 1)))
    res["target_r"] = float(np.median(trg[c]))
    # retard et gain : corrélation entre vitesse de la cible et vitesse du viseur
    vtx = velocity(txg, 31)
    vax = velocity(ax, 31)
    lags = np.arange(-50, 301, 2)
    best = (-np.inf, 0)
    a0 = vax - vax.mean()
    b0 = vtx - vtx.mean()
    for L in lags:
        if L >= 0:
            a, b = a0[L:], b0[:len(b0) - L] if L > 0 else b0
        else:
            a, b = a0[:L], b0[-L:]
        if len(a) < 200:
            continue
        cc = float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))
        if cc > best[0]:
            best = (cc, L)
    res["lag_ms"] = float(best[1])
    res["lag_corr"] = float(best[0])
    L = int(best[1])
    if L >= 0 and len(vax) > L + 200:
        a = vax[L:]
        b = vtx[:len(vtx) - L] if L > 0 else vtx
        m = np.abs(b) > np.percentile(np.abs(b), 30)
        res["gain"] = float(np.sum(a[m] * b[m]) / (np.sum(b[m] ** 2) + 1e-9))
    else:
        res["gain"] = float("nan")
    # changements de direction de la cible
    vt_s = velocity(txg, 61)
    va_s = velocity(ax, 31)
    thr = np.percentile(np.abs(vt_s), 60) * 0.5
    sgn = np.sign(vt_s)
    flips = np.nonzero((sgn[1:] != sgn[:-1]) & (sgn[1:] != 0))[0] + 1
    rts, ovs = [], []
    last_flip = -10_000
    for fi in flips:
        if fi - last_flip < 150:
            continue
        pre = vt_s[max(0, fi - 80):fi]
        post = vt_s[fi:fi + 80]
        if len(pre) < 40 or len(post) < 40 or np.median(np.abs(pre)) < thr or np.median(np.abs(post)) < thr:
            continue
        last_flip = fi
        new_dir = np.sign(np.median(post))
        win = va_s[fi:fi + 500]
        okk = np.nonzero(np.sign(win) == new_dir)[0]
        if len(okk) == 0:
            continue
        # le viseur doit garder la nouvelle direction au moins 30 ms
        rt = None
        for o in okk:
            if o + 30 <= len(win) and np.all(np.sign(win[o:o + 30]) == new_dir):
                rt = o
                break
        if rt is None:
            continue
        rts.append(rt * DT)
        # dépassement : distance parcourue par le viseur dans l'ancienne direction
        seg = ax[fi:fi + rt + 1] - ax[fi]
        ovs.append(float(np.max(-new_dir * seg)) if len(seg) else 0.0)
    res["n_reversals"] = len(rts)
    res["reversal_rt"] = _nanmed(rts)
    res["reversal_overshoot_r"] = _nanmed(np.array(ovs) / max(res["target_r"], 1)) if ovs else float("nan")
    # tremblement pendant le suivi (oscillations 6-15 Hz de l'erreur)
    jx = bandpass(ex)
    jy = bandpass(ey)
    res["jitter_px"] = float(np.sqrt(np.mean(jx[c] ** 2 + jy[c] ** 2)))
    res["tremor_hz"] = dominant_freq(velocity(ex)[c])
    # erreur seconde par seconde (pour la courbe de fatigue)
    per_s = []
    nsec = int(len(tg) // 1000)
    for s_ in range(nsec):
        sl = slice(s_ * 1000, (s_ + 1) * 1000)
        cs = c[sl]
        if cs.mean() > 0.5:
            per_s.append((float(tg[s_ * 1000]), float(np.mean(e[sl][cs] <= trg[sl][cs])), float(np.mean(e[sl][cs]))))
    res["per_second"] = per_s
    return res


# ---------------------------------------------------------------------------
# 8. Session complète
# ---------------------------------------------------------------------------
FLICK_METRICS = {
    # clé : (libellé, unité, « plus haut = mieux ? »)
    "hit": ("Tirs sur la cible", "%", True),
    "reaction": ("Temps de réaction", "ms", False),
    "movement_time": ("Temps par cible", "ms", False),
    "overshoot": ("Dépassements", "%", False),
    "undershoot": ("Flicks trop courts", "%", False),
    "primary_ratio": ("Distance couverte par le 1er geste", "%", None),
    "n_corrections": ("Micro-corrections par tir", "", False),
    "correction_time": ("Temps de correction", "ms", False),
    "hesitation": ("Hésitation sur la cible", "ms", False),
    "jitter_px": ("Tremblement avant le tir", "px", False),
    "click_err_r": ("Erreur au clic (en rayons de cible)", "", False),
    "fitts_tp": ("Débit de visée (loi de Fitts)", "bits/s", True),
}
TRACK_METRICS = {
    "on_target": ("Temps sur la cible", "%", True),
    "err_mean_r": ("Erreur moyenne (en rayons de cible)", "", False),
    "lag_ms": ("Retard de suivi", "ms", False),
    "gain": ("Vitesse du viseur / vitesse de la cible", "×", None),
    "reversal_rt": ("Réaction aux changements de direction", "ms", False),
    "reversal_overshoot_r": ("Dépassement après changement de direction", "rayons", False),
    "jitter_px": ("Tremblement pendant le suivi", "px", False),
}


def summarize_flicks(fl: list) -> dict:
    s = {"n_clicks": len(fl)}
    tg = [f for f in fl if "target_r" in f]
    s["n_with_target"] = len(tg)

    def col(key, src=None):
        src = tg if src is None else src
        return np.array([float(f.get(key, np.nan)) if f.get(key) is not None else np.nan for f in src])

    s["hit"] = _frac(col("hit"))
    s["reaction"] = _nanmed([r for r, pm in zip(col("reaction"), col("pre_moving")) if pm == 0 and 0.08 < r < 1.5]) if tg else float("nan")
    s["movement_time"] = _nanmed(col("movement_time"))
    with_dir = [f for f in tg if "overshoot" in f]
    s["n_flicks"] = len(with_dir)
    s["overshoot"] = _frac(col("overshoot", with_dir))
    s["undershoot"] = _frac(col("undershoot", with_dir))
    s["primary_ratio"] = _nanmed(col("primary_ratio", with_dir))
    s["n_corrections"] = _nanmean(col("n_corrections", fl))
    s["correction_time"] = _nanmed(col("correction_time", fl))
    s["hesitation"] = _nanmed(col("hesitation"))
    s["jitter_px"] = _nanmed(col("jitter_px", fl))
    s["click_err_r"] = _nanmed(col("click_err_r"))
    s["fitts_tp"] = _nanmed(col("fitts_tp", with_dir))
    s["speed_at_click"] = _nanmed(col("speed_at_click", fl))
    s["moving_shot"] = _frac(col("moving_shot"))
    s["jitter_r"] = _nanmed(col("jitter_px") / col("target_r")) if tg else float("nan")
    s["target_r"] = _nanmed(col("target_r"))
    mk = [f["moving_keys"] for f in fl if "moving_keys" in f]
    s["shots_while_moving"] = float(np.mean(mk)) if mk else float("nan")
    # par direction et par distance
    by_dir, by_dist = {}, {}
    for key, grp in (("direction", by_dir), ("dist_band", by_dist)):
        for f in with_dir:
            grp.setdefault(f[key], []).append(f)
    s["by_direction"] = {k: _group_stats(v) for k, v in by_dir.items()}
    s["by_distance"] = {k: _group_stats(v) for k, v in by_dist.items()}
    return s


def _group_stats(v: list) -> dict:
    return {
        "n": len(v),
        "hit": _frac([f.get("hit", np.nan) for f in v]),
        "overshoot": _frac([f.get("overshoot", np.nan) for f in v]),
        "undershoot": _frac([f.get("undershoot", np.nan) for f in v]),
        "n_corrections": _nanmean([f.get("n_corrections", np.nan) for f in v]),
        "movement_time": _nanmed([f.get("movement_time", np.nan) for f in v]),
        "click_err_r": _nanmed([f.get("click_err_r", np.nan) for f in v]),
    }


def fatigue_test(times: np.ndarray, values: np.ndarray, higher_is_better: bool) -> dict:
    """Compare le premier tiers et le dernier tiers de la session."""
    m = np.isfinite(times) & np.isfinite(values)
    t, v = times[m], values[m]
    if len(v) < 30:
        return {}
    o = np.argsort(t)
    t, v = t[o], v[o]
    n3 = len(v) // 3
    a, b = v[:n3], v[-n3:]
    try:
        p = float(stats.mannwhitneyu(a, b, alternative="two-sided").pvalue)
    except Exception:
        p = float("nan")
    ma, mb = float(np.mean(a)), float(np.mean(b))
    change = (mb - ma) / abs(ma) if ma != 0 else float("nan")
    worse = (change < 0) if higher_is_better else (change > 0)
    return {"first": ma, "last": mb, "change": change, "p": p,
            "significant": bool(np.isfinite(p) and p < 0.05), "worse": bool(worse)}


def keys_fn(keys: np.ndarray, t_ref_ns: int):
    if len(keys) == 0:
        return None
    t = (keys["t"] - t_ref_ns) * NS
    o = np.argsort(t, kind="stable")
    t, code, down = t[o], keys["code"][o], keys["down"][o]

    def f(tq):
        i = np.searchsorted(t, tq, side="right")
        state = {}
        for c_, d_ in zip(code[:i][-64:], down[:i][-64:]):
            state[int(c_)] = int(d_)
        return any(v == 1 for c_, v in state.items() if c_ in MOVE_KEYS)
    return f


def _hk_label(settings) -> str:
    try:
        return settings.hotkey_label()
    except Exception:
        return getattr(settings, "hotkey_name", "J")


def analyze_session(data: dict, settings) -> dict:
    """Analyse une session chargée par storage.load_session."""
    mouse, frames, runs, meta = data["mouse"], data["frames"], data["runs"], data["meta"]
    out = {"version": 1, "started": meta.get("started"), "warnings": []}
    if len(mouse) < 100:
        out["warnings"].append("Pas assez de mouvements de souris enregistrés.")
        out["empty"] = True
        return out
    t_ref = int(min(mouse["t"].min(), frames["t"].min() if len(frames) else mouse["t"].min()))
    aim = Aim(mouse, t_ref)
    fr = Frames(frames, t_ref) if len(frames) else None
    screen = meta.get("screen") or [settings.screen_w, settings.screen_h]
    out["static_zones"] = []
    if fr is not None:
        zones = fr.find_static(aim)
        if zones:
            fr.drop_zones(zones)
            out["static_zones"] = zones
            out["warnings"].append(f"{len(zones)} élément(s) rouge(s) fixe(s) à l'écran (interface ou viseur) "
                                   "ont été ignorés.")
    out["polling_hz"] = aim.polling_rate()
    out["capture_fps"] = fr.fps() if fr is not None else float("nan")
    out["n_mouse_events"] = int(len(mouse))
    out["n_frames"] = int(len(frames))

    # runs en secondes
    rr = []
    for i, r in enumerate(runs or []):
        if r.get("start_ns") is None or r.get("end_ns") is None:
            continue
        rr.append({"i": i, "t0": (r["start_ns"] - t_ref) * NS, "t1": (r["end_ns"] - t_ref) * NS,
                   "scenario": r.get("scenario") or "Non précisé", "stats": r.get("stats") or {}})
    if not rr:
        rr = [{"i": 0, "t0": float(aim.t[0]), "t1": float(aim.t[-1]), "scenario": "Non précisé", "stats": {}}]
        out["warnings"].append(f"Aucun scénario marqué avec {_hk_label(settings)} : "
                               "toute la session est analysée d'un bloc.")

    # on ne garde que la partie où le scénario tourne vraiment (cibles à l'écran),
    # pour ignorer les secondes entre F9 et le début de l'exercice
    if fr is not None:
        for r in rr:
            a, b = active_window(fr, r["t0"], r["t1"])
            if a is not None:
                r["t0_marked"], r["t1_marked"] = r["t0"], r["t1"]
                r["t0"], r["t1"] = a, b

    # mode de chaque run
    clicks = aim.clicks()
    for r in rr:
        if r["scenario"] in TRACKING_SCENARIOS:
            r["mode"] = "tracking"
        elif r["scenario"] == "Non précisé":
            dur = max(1e-3, r["t1"] - r["t0"])
            cpm = np.sum((clicks >= r["t0"]) & (clicks <= r["t1"])) / dur * 60
            r["mode"] = "flick" if cpm > 20 else "tracking"
        else:
            r["mode"] = "flick"

    # échelle (sur les scénarios de flick : cibles immobiles)
    scale = {"k": float("nan"), "f": float("nan"), "lag_ms": float("nan"), "n": 0}
    if fr is not None and len(fr) > 50:
        mask = np.zeros(len(fr), bool)
        for r in rr:
            if r["mode"] == "flick":
                mask |= (fr.t >= r["t0"]) & (fr.t <= r["t1"])
        if mask.sum() < 200:
            mask[:] = True
        scale = estimate_scale(aim, fr, mask, settings.px_per_count)
    if fr is not None and np.isfinite(scale.get("k", np.nan)):
        fl_ranges = [(r["t0"], r["t1"]) for r in rr if r["mode"] == "flick"]
        f_init = settings.focal_px if getattr(settings, "focal_px", 0) else 900.0
        foc = estimate_focal(aim, fr, scale["k"], scale["lag_ms"] / 1000, fl_ranges, f_init)
        if np.isfinite(foc["f"]):
            scale["f"] = foc["f"]
            scale["f_tracks"] = foc["n_tracks"]
    k_sess = scale.get("k", float("nan"))
    if _scale_reliable(scale):
        k_use = k_sess
        out["scale_source"] = "mesurée sur cette session"
    elif settings.px_per_count > 0:
        k_use = settings.px_per_count
        out["scale_source"] = "mesurée sur les sessions précédentes"
    else:
        k_use = k_sess if np.isfinite(k_sess) else float("nan")
        out["scale_source"] = "estimation peu fiable" if np.isfinite(k_use) else "inconnue"
    f_use = scale.get("f") if np.isfinite(scale.get("f", np.nan)) else getattr(settings, "focal_px", 0.0) or float("nan")
    lag = scale["lag_ms"] / 1000 if np.isfinite(scale.get("lag_ms", np.nan)) else 0.012
    out["scale"] = {**scale, "k_used": k_use, "f_used": f_use, "fov": fov_from_f(f_use, *screen)}
    if not np.isfinite(k_use):
        out["warnings"].append("Échelle inconnue (pas de cibles détectées) : résultats en unités souris, "
                               "sans analyse par rapport aux cibles.")
    if out["scale"]["fov"]:
        out["px_per_deg"] = float(f_use * math.pi / 180)
    if np.isfinite(k_use) and np.isfinite(f_use):
        # cm pour faire un tour complet
        counts_per_360 = 2 * math.pi * f_use / k_use
        out["cm_per_360"] = float(counts_per_360 / settings.dpi * 2.54)

    ctx = Ctx(aim, fr if np.isfinite(k_use) else None, k_use, f_use, lag)
    kf = keys_fn(data["keys"], t_ref)

    all_flicks, run_out = [], []
    track_ps = []
    for r in rr:
        ro = {"index": r["i"], "scenario": r["scenario"], "mode": r["mode"], "stats": r["stats"],
              "t0": r["t0"], "t1": r["t1"], "duration": r["t1"] - r["t0"]}
        if r["mode"] == "flick":
            fl = analyze_flicks(ctx, r["t0"], r["t1"], kf)
            for f in fl:
                f["run"] = r["i"]
            all_flicks += fl
            ro["flick"] = summarize_flicks(fl)
        else:
            tr = analyze_tracking(ctx, r["t0"], r["t1"])
            track_ps += [(t, on, e, r["i"]) for (t, on, e) in tr.pop("per_second", [])] if tr.get("ok") else []
            ro["tracking"] = tr
            if not tr.get("ok"):
                out["warnings"].append(f"Scénario {r['scenario']} : cible non suivie (pas assez d'images détectées).")
        run_out.append(ro)
    out["runs"] = run_out
    out["flick"] = summarize_flicks(all_flicks) if all_flicks else None
    tr_runs = [ro["tracking"] for ro in run_out if ro.get("tracking", {}).get("ok")]
    if tr_runs:
        w = np.array([t["duration"] for t in tr_runs])
        out["tracking"] = {k: float(np.nansum([t.get(k, np.nan) * wi for t, wi in zip(tr_runs, w)]) / w.sum())
                           for k in TRACK_METRICS}
        out["tracking"]["n_reversals"] = int(sum(t.get("n_reversals", 0) for t in tr_runs))
        out["tracking"]["duration"] = float(w.sum())
    else:
        out["tracking"] = None

    # tremblement : comparaison avec ta main au repos (calibrage)
    rest = settings.rest_jitter_counts * (k_use if np.isfinite(k_use) else 1.0)
    out["rest_jitter_px"] = float(rest) if settings.calibrated else float("nan")
    fine = []
    for f in all_flicks:
        i = aim.idx(f["t"])
        seg = ctx.jx[max(0, i - 250):i]
        if len(seg) == 250:
            fine.append(seg * np.hanning(250))
    if len(fine) >= 10:
        # fréquence dominante du tremblement (moyenne des spectres avant chaque tir)
        F = np.mean([np.abs(np.fft.rfft(x, 1000)) ** 2 for x in fine], axis=0)
        fq = np.fft.rfftfreq(1000, DT)
        m = (fq >= 4) & (fq <= 20)
        out["tremor_hz"] = float(fq[m][np.argmax(F[m])])

    # fatigue
    fat = {}
    if all_flicks:
        t = np.array([f["t"] for f in all_flicks])
        for key in ("hit", "movement_time", "n_corrections", "jitter_px", "click_err_r", "reaction"):
            hib = FLICK_METRICS[key][2]
            v = np.array([float(f.get(key, np.nan)) if f.get(key) is not None else np.nan for f in all_flicks])
            if key == "reaction":
                v[(v < 0.08) | (v > 1.5)] = np.nan
            ft = fatigue_test(t, v, bool(hib))
            if ft:
                fat[key] = ft
    if track_ps:
        t = np.array([p[0] for p in track_ps])
        fat["track_on_target"] = fatigue_test(t, np.array([p[1] for p in track_ps]), True)
    out["fatigue"] = fat
    out["session_minutes"] = float((aim.t[-1] - aim.t[0]) / 60)

    # séries pour les graphiques
    out["_series"] = {
        "flicks": all_flicks,
        "track_per_second": track_ps,
    }
    return out


def _scale_reliable(sc: dict) -> bool:
    """Échelle fiable : assez de mesures et erreur-type de la médiane < 1 %."""
    n = sc.get("n", 0) or 0
    k = sc.get("k", float("nan"))
    sp = sc.get("spread", float("nan"))
    if n < 200 or not np.isfinite(k) or not np.isfinite(sp) or sp > 0.3:
        return False
    return 1.4826 * sp * 1.25 / math.sqrt(n) < 0.01


def scale_update_for_settings(summary: dict) -> tuple:
    sc = summary.get("scale") or {}
    if _scale_reliable(sc):
        return float(sc["k"]), int(sc["n"]), sc.get("f", float("nan"))
    return 0.0, 0, float("nan")
