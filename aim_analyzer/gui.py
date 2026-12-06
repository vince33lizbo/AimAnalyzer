"""Fenêtre principale d'Aim Analyzer."""
from __future__ import annotations

import json
import os
import queue
import threading
import time
import tkinter as tk
import traceback
import webbrowser
from pathlib import Path
from tkinter import messagebox, ttk

from .config import SCENARIOS, Settings, data_dir, sessions_dir
from .storage import read_json, write_json

BG = "#f6f7f9"
ACCENT = "#257de0"


def log(msg: str) -> None:
    try:
        with open(data_dir() / "journal.txt", "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except Exception:
        pass


def open_file(path: Path) -> None:
    path = Path(path)
    try:
        if os.name == "nt":
            os.startfile(str(path))  # type: ignore[attr-defined]
        else:
            webbrowser.open(path.as_uri())
    except Exception:
        webbrowser.open(path.as_uri())


def beep(kind: str) -> None:
    """Petit son pour confirmer une action sans quitter le jeu."""
    if os.name != "nt":
        return

    def play():
        try:
            import winsound
            if kind == "start":
                winsound.Beep(880, 90)
                winsound.Beep(1320, 140)
            elif kind == "end":
                winsound.Beep(1320, 90)
                winsound.Beep(660, 180)
            elif kind == "session":
                winsound.Beep(1000, 120)
            else:  # erreur
                for _ in range(3):
                    winsound.Beep(400, 150)
        except Exception:
            pass
    threading.Thread(target=play, daemon=True).start()


class Overlay:
    """Petit bandeau toujours visible par-dessus Aim Lab.

    Il ne prend jamais le focus (sinon Aim Lab passerait en arrière-plan) et
    laisse passer les clics. Pour le cacher, on le déplace hors de l'écran au
    lieu de le fermer : réafficher une fenêtre peut lui donner le focus.
    """

    def __init__(self, root: tk.Tk):
        self.w = tk.Toplevel(root)
        self.w.overrideredirect(True)
        try:
            self.w.attributes("-alpha", 0.88)
        except Exception:
            pass
        self.w.configure(bg="#111111")
        self.lbl = tk.Label(self.w, text="Aim Analyzer", font=("Segoe UI", 11, "bold"), fg="#ffffff",
                            bg="#111111", padx=12, pady=6)
        self.lbl.pack()
        self.w.geometry("+-3000+-3000")
        self.w.update_idletasks()
        self.hwnd = None
        self._setup_win()
        self.visible = False
        self._last_top = 0.0

    def _setup_win(self):
        if os.name != "nt":
            return
        try:
            import ctypes
            u = ctypes.windll.user32
            self.hwnd = u.GetParent(self.w.winfo_id()) or self.w.winfo_id()
            GWL_EXSTYLE = -20
            WS_EX_LAYERED, WS_EX_TRANSPARENT = 0x80000, 0x20
            WS_EX_TOOLWINDOW, WS_EX_NOACTIVATE, WS_EX_TOPMOST = 0x80, 0x08000000, 0x8
            st = u.GetWindowLongW(self.hwnd, GWL_EXSTYLE)
            u.SetWindowLongW(self.hwnd, GWL_EXSTYLE, st | WS_EX_LAYERED | WS_EX_TRANSPARENT
                             | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST)
            self._topmost()
        except Exception:
            self.hwnd = None

    def _topmost(self):
        if not self.hwnd:
            return
        try:
            import ctypes
            HWND_TOPMOST = -1
            SWP_NOSIZE, SWP_NOMOVE, SWP_NOACTIVATE, SWP_SHOWWINDOW = 0x1, 0x2, 0x10, 0x40
            ctypes.windll.user32.SetWindowPos(self.hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                                              SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_SHOWWINDOW)
        except Exception:
            pass

    def set(self, text: str, color: str):
        # jamais de rouge : c'est la couleur des cibles
        if self.lbl.cget("text") != text or self.lbl.cget("fg") != color:
            self.lbl.config(text=text, fg=color)
        if time.time() - self._last_top > 1.0:
            self._last_top = time.time()
            self._topmost()

    def show(self, on: bool):
        if on != self.visible:
            self.w.geometry("+12+12" if on else "+-3000+-3000")
            self.visible = on
            if on:
                self._topmost()


class App:
    def __init__(self):
        self.settings = Settings.load()
        self.events: queue.Queue = queue.Queue()
        from .recorder import Recorder
        self.rec = Recorder(self.settings, self.events)
        self.root = tk.Tk()
        self.root.title("Aim Analyzer")
        self.root.geometry("560x600")
        self.root.minsize(520, 560)
        self.root.configure(bg=BG)
        self.root.protocol("WM_DELETE_WINDOW", self.on_close)
        self._style()
        self._build()
        self.pending_forms: list = []
        self.analyzing = False
        self.capture_error = None
        self.session_wall = None
        self.overlay = Overlay(self.root)
        self.rec.start()
        self.root.after(100, self._poll)
        self.root.after(1000, self._refresh_status)
        self.root.after(250, self._refresh_overlay)
        if not self.settings.calibrated:
            self.root.after(600, self.open_calibration)

    # ------------------------------------------------------------------ UI
    def _style(self):
        st = ttk.Style(self.root)
        try:
            st.theme_use("clam")
        except Exception:
            pass
        st.configure("TFrame", background=BG)
        st.configure("Card.TFrame", background="white", relief="solid", borderwidth=1)
        st.configure("TLabel", background=BG, font=("Segoe UI", 10))
        st.configure("Card.TLabel", background="white", font=("Segoe UI", 10))
        st.configure("Title.TLabel", background=BG, font=("Segoe UI", 16, "bold"))
        st.configure("Big.TLabel", background="white", font=("Segoe UI", 12, "bold"))
        st.configure("Muted.TLabel", background="white", foreground="#666", font=("Segoe UI", 9))
        st.configure("TButton", font=("Segoe UI", 10), padding=6)
        st.configure("Accent.TButton", font=("Segoe UI", 10, "bold"), padding=8, foreground="white",
                     background=ACCENT)
        st.map("Accent.TButton", background=[("active", "#1b67bd")])

    def _build(self):
        r = self.root
        ttk.Label(r, text="Aim Analyzer", style="Title.TLabel").pack(anchor="w", padx=18, pady=(16, 2))
        ttk.Label(r, text=f"Lance Aim Lab : l'enregistrement démarre tout seul. "
                          f"{self.settings.hotkey_name} = début / fin d'un scénario.",
                  wraplength=520).pack(anchor="w", padx=18)

        card = ttk.Frame(r, style="Card.TFrame", padding=14)
        card.pack(fill="x", padx=18, pady=12)
        self.v_aimlab = tk.StringVar(value="Aim Lab : en attente…")
        self.v_rec = tk.StringVar(value="Enregistrement : arrêté")
        self.v_run = tk.StringVar(value="")
        self.v_cap = tk.StringVar(value="")
        ttk.Label(card, textvariable=self.v_aimlab, style="Big.TLabel").pack(anchor="w")
        ttk.Label(card, textvariable=self.v_rec, style="Card.TLabel").pack(anchor="w", pady=(4, 0))
        ttk.Label(card, textvariable=self.v_run, style="Card.TLabel").pack(anchor="w")
        ttk.Label(card, textvariable=self.v_cap, style="Muted.TLabel").pack(anchor="w", pady=(4, 0))
        row = ttk.Frame(card, style="Card.TFrame")
        row.pack(fill="x", pady=(10, 0))
        self.btn_manual = ttk.Button(row, text="Démarrer à la main", command=self.toggle_manual)
        self.btn_manual.pack(side="left")
        self.btn_run = ttk.Button(row, text=f"Début / fin de scénario ({self.settings.hotkey_name})",
                                  command=lambda: self.rec._on_hotkey(time.perf_counter_ns()))
        self.btn_run.pack(side="left", padx=8)

        grid = ttk.Frame(r)
        grid.pack(fill="x", padx=18)
        buttons = [
            ("Dernier rapport", self.open_last_report, "Accent.TButton"),
            ("Ma progression", self.open_dashboard, "TButton"),
            ("Mes sessions", self.open_sessions, "TButton"),
            ("Calibrage", self.open_calibration, "TButton"),
            ("Réglages", self.open_settings, "TButton"),
            ("Dossier des données", lambda: open_file(data_dir()), "TButton"),
        ]
        for i, (txt, cmd, sty) in enumerate(buttons):
            b = ttk.Button(grid, text=txt, command=cmd, style=sty)
            b.grid(row=i // 2, column=i % 2, sticky="ew", padx=4, pady=4)
        grid.columnconfigure(0, weight=1)
        grid.columnconfigure(1, weight=1)

        self.v_info = tk.StringVar(value=self._calib_text())
        ttk.Label(r, textvariable=self.v_info, wraplength=520, foreground="#666").pack(anchor="w", padx=18, pady=(12, 0))

    def _calib_text(self) -> str:
        s = self.settings
        parts = [f"{s.dpi} DPI · {s.polling_hz} Hz · sensi Aim Lab {s.aimlab_sens} · FOV {s.fov}"]
        if s.px_per_count > 0:
            parts.append(f"échelle mesurée : {s.px_per_count:.4f} px/unité")
        else:
            parts.append("échelle : mesurée automatiquement à ta première session de Gridshot")
        if s.calibrated:
            parts.append("calibrage au repos : fait")
        return " · ".join(parts)

    # ------------------------------------------------------------ événements
    def _poll(self):
        try:
            while True:
                ev, val = self.events.get_nowait()
                self._handle(ev, val)
        except queue.Empty:
            pass
        self.root.after(100, self._poll)

    def _handle(self, ev, val):
        if ev == "session_started":
            self.capture_error = None
            self.session_wall = time.time()
            beep("session")
            self.v_rec.set("Enregistrement : EN COURS")
            self.btn_manual.config(text="Arrêter la session")
            log(f"session démarrée {val}")
        elif ev == "session_ended":
            self.v_rec.set("Enregistrement : arrêté — analyse en cours…")
            self.btn_manual.config(text="Démarrer à la main")
            self.v_run.set("")
            log(f"session terminée {val}")
            self.analyze(Path(val), open_after=True)
        elif ev == "run_started":
            beep("start")
            self.v_run.set(f"Scénario n°{val} en cours… ({self.settings.hotkey_name} pour le terminer)")
        elif ev == "run_ended":
            beep("end")
            self.v_run.set(f"Scénario n°{val + 1} terminé : saisis tes stats")
            self.stats_form(self.rec.last_dir, val, live=True)
        elif ev == "focus":
            pass
        elif ev == "capture_died":
            self.capture_error = "la capture d'écran s'est arrêtée"
            log(f"processus de capture arrêté (code {val})")
            beep("error")
        elif ev == "error":
            log(val)
            messagebox.showerror("Aim Analyzer", val)

    def _capture_state(self):
        """(texte, problème ?) de la capture d'écran."""
        d = self.rec.session_dir
        if d is None:
            return "", False
        st = read_json(d / "capture_status.json", None)
        if st is None:
            if self.session_wall and time.time() - self.session_wall > 8:
                return "capture écran : ne démarre pas", True
            return "capture écran : démarrage…", False
        if st.get("state") == "erreur":
            return "capture écran : erreur (voir journal.txt)", True
        if self.capture_error:
            return f"capture écran : {self.capture_error}", True
        if st.get("paused"):
            return "capture écran : en pause", False
        fps = st.get("fps", 0) or 0
        if st.get("state") == "ok" and fps == 0:
            return "capture écran : prête", False
        return f"écran {fps:.0f} img/s", fps < 60

    def _refresh_overlay(self):
        try:
            on = self.rec.session_dir is not None and self.rec.focused
            self.overlay.show(on)
            if on:
                cap, bad = self._capture_state()
                if self.rec.run_open is not None:
                    el = int(time.time() - (self.rec.run_started_wall or time.time()))
                    n = len(self.rec.runs) + 1
                    txt = f"● SCÉNARIO {n} ENREGISTRÉ  {el // 60}:{el % 60:02d}   ({self.settings.hotkey_name} = fin)"
                    col = "#4ade80"
                else:
                    txt = f"Aim Analyzer prêt — {self.settings.hotkey_name} au début du scénario"
                    col = "#e5e7eb"
                if bad:
                    txt += f"   ⚠ {cap}"
                    col = "#fbbf24"
                self.overlay.set(txt, col)
        except Exception:
            pass
        self.root.after(250, self._refresh_overlay)

    def _refresh_status(self):
        try:
            if self.rec.session_dir is not None:
                foc = "au premier plan" if self.rec.focused else "en arrière-plan (pause)"
                self.v_aimlab.set(f"Aim Lab : ouvert, {foc}")
                st = read_json(self.rec.session_dir / "capture_status.json", {})
                cap, bad = self._capture_state()
                if bad:
                    self.v_cap.set(f"Souris : {self.rec.counts['mouse']} mouvements · ⚠ {cap}")
                elif st and st.get("backend"):
                    self.v_cap.set(f"Souris : {self.rec.counts['mouse']} mouvements · Écran : "
                                   f"{st.get('fps', 0):.0f} images/s analysées ({st.get('backend')}, "
                                   f"{st.get('proc_ms', 0):.1f} ms par image)")
                else:
                    self.v_cap.set(f"Souris : {self.rec.counts['mouse']} mouvements")
                if self.rec.listener is not None and self.rec.listener.absolute_warning:
                    self.v_cap.set(self.v_cap.get() + " · ⚠ souris en mode absolu (bureau à distance ?)")
            else:
                self.v_aimlab.set("Aim Lab : fermé (en attente)")
                if not self.analyzing:
                    self.v_cap.set("")
        except Exception:
            pass
        self.root.after(1000, self._refresh_status)

    # ------------------------------------------------------------- actions
    def toggle_manual(self):
        if self.rec.session_dir is None:
            self.rec.begin_session()
        else:
            self.rec.end_session()

    def analyze(self, folder: Path, open_after=False):
        if self.analyzing:
            self.root.after(1500, lambda: self.analyze(folder, open_after))
            return
        self.analyzing = True
        self.v_cap.set("Analyse en cours… (quelques secondes à une minute)")

        def work():
            try:
                from .report import analyze_and_report
                analyze_and_report(folder, self.settings)
                self.root.after(0, lambda: self._analysis_done(folder, open_after, None))
            except Exception:
                err = traceback.format_exc()
                log(err)
                self.root.after(0, lambda: self._analysis_done(folder, open_after, err))

        threading.Thread(target=work, daemon=True).start()

    def _analysis_done(self, folder, open_after, err):
        self.analyzing = False
        self.v_info.set(self._calib_text())
        if err:
            self.v_rec.set("Enregistrement : arrêté — l'analyse a échoué (voir journal.txt)")
            return
        self.v_rec.set("Enregistrement : arrêté — rapport prêt")
        self.v_cap.set("")
        if open_after and (folder / "report.html").exists():
            open_file(folder / "report.html")

    def open_last_report(self):
        sess = sorted([d for d in sessions_dir().iterdir() if (d / "report.html").exists()]) if sessions_dir().exists() else []
        if not sess:
            messagebox.showinfo("Aim Analyzer", "Pas encore de rapport : joue une session dans Aim Lab.")
            return
        open_file(sess[-1] / "report.html")

    def open_dashboard(self):
        from .report import build_dashboard
        open_file(build_dashboard())

    # ---------------------------------------------------- formulaire de stats
    def stats_form(self, folder: Path, idx: int, live=False, on_save=None):
        runs = read_json(folder / "runs.json", []) if not live else self.rec.runs
        if not (0 <= idx < len(runs)):
            return
        run = runs[idx]
        w = tk.Toplevel(self.root)
        w.title(f"Scénario n°{idx + 1}")
        w.configure(bg=BG)
        w.attributes("-topmost", True)
        w.resizable(False, False)
        frm = ttk.Frame(w, padding=16)
        frm.pack(fill="both")
        dur = ((run.get("end_ns") or 0) - (run.get("start_ns") or 0)) / 1e9
        ttk.Label(frm, text=f"Scénario n°{idx + 1} ({dur:.0f} s)", style="Title.TLabel").grid(row=0, column=0, columnspan=2, sticky="w")
        ttk.Label(frm, text="Recopie les stats affichées par Aim Lab (laisse vide si tu ne les as pas).",
                  wraplength=320).grid(row=1, column=0, columnspan=2, sticky="w", pady=(2, 10))
        last = getattr(self, "_last_scenario", SCENARIOS[0])
        v_sc = tk.StringVar(value=run.get("scenario") or last)
        st = run.get("stats") or {}
        v_score = tk.StringVar(value=str(st.get("score", "")))
        v_acc = tk.StringVar(value=str(st.get("accuracy", "")))
        v_rt = tk.StringVar(value=str(st.get("rt_ms", "")))
        rows = [("Scénario", None), ("Score", v_score), ("Précision (%)", v_acc), ("Temps de réaction (ms)", v_rt)]
        for i, (lab, var) in enumerate(rows):
            ttk.Label(frm, text=lab).grid(row=2 + i, column=0, sticky="w", pady=4, padx=(0, 10))
            if var is None:
                cb = ttk.Combobox(frm, textvariable=v_sc, values=SCENARIOS, state="readonly", width=22)
                cb.grid(row=2 + i, column=1, sticky="w")
            else:
                ttk.Entry(frm, textvariable=var, width=24).grid(row=2 + i, column=1, sticky="w")

        def num(s):
            s = s.strip().replace(",", ".").replace(" ", "").replace("%", "")
            if not s:
                return None
            try:
                return float(s)
            except ValueError:
                return "x"

        def save():
            vals = {"score": num(v_score.get()), "accuracy": num(v_acc.get()), "rt_ms": num(v_rt.get())}
            if "x" in vals.values():
                messagebox.showwarning("Aim Analyzer", "Merci de n'entrer que des nombres.", parent=w)
                return
            vals = {k: v for k, v in vals.items() if v is not None}
            self._last_scenario = v_sc.get()
            if live and self.rec.last_dir == folder:
                self.rec.set_run_info(idx, v_sc.get(), vals)
                if self.rec.session_dir is None:  # session déjà finie : on met le rapport à jour
                    self.analyze(folder, open_after=False)
            else:
                rr = read_json(folder / "runs.json", [])
                if 0 <= idx < len(rr):
                    rr[idx]["scenario"] = v_sc.get()
                    rr[idx]["stats"] = vals
                    write_json(folder / "runs.json", rr)
            w.destroy()
            if on_save:
                on_save()

        bf = ttk.Frame(frm)
        bf.grid(row=7, column=0, columnspan=2, sticky="e", pady=(12, 0))
        ttk.Button(bf, text="Plus tard", command=w.destroy).pack(side="right")
        ttk.Button(bf, text="Enregistrer", style="Accent.TButton", command=save).pack(side="right", padx=8)
        w.bind("<Return>", lambda e: save())

    # ------------------------------------------------------------- sessions
    def open_sessions(self):
        w = tk.Toplevel(self.root)
        w.title("Mes sessions")
        w.geometry("600x420")
        w.configure(bg=BG)
        tree = ttk.Treeview(w, columns=("date", "duree", "scen", "stats"), show="headings", height=14)
        for c, t, wd in (("date", "Date", 150), ("duree", "Durée", 70), ("scen", "Scénarios", 230), ("stats", "Stats saisies", 110)):
            tree.heading(c, text=t)
            tree.column(c, width=wd)
        tree.pack(fill="both", expand=True, padx=10, pady=10)
        dirs = sorted([d for d in sessions_dir().iterdir() if d.is_dir()], reverse=True) if sessions_dir().exists() else []

        def fill():
            tree.delete(*tree.get_children())
            for d in dirs:
                meta = read_json(d / "meta.json", {})
                runs = read_json(d / "runs.json", [])
                dur = ""
                if meta.get("t0_ns") and meta.get("t1_ns"):
                    dur = f"{(meta['t1_ns'] - meta['t0_ns']) / 6e10:.0f} min"
                sc = ", ".join(sorted({r.get('scenario') or '?' for r in runs})) or "—"
                ns = sum(1 for r in runs if r.get("stats"))
                tree.insert("", "end", iid=str(d), values=(d.name.replace("_", " "), dur, sc, f"{ns}/{len(runs)}"))
        fill()

        def sel():
            s = tree.selection()
            return Path(s[0]) if s else None

        def open_rep():
            d = sel()
            if d and (d / "report.html").exists():
                open_file(d / "report.html")
            elif d:
                self.analyze(d, open_after=True)

        def complete():
            d = sel()
            if not d:
                return
            runs = read_json(d / "runs.json", [])
            todo = [i for i, r in enumerate(runs)]
            if not todo:
                messagebox.showinfo("Aim Analyzer", "Aucun scénario marqué dans cette session.", parent=w)
                return

            def chain(k=0):
                if k >= len(todo):
                    fill()
                    self.analyze(d, open_after=False)
                    return
                self.stats_form(d, todo[k], on_save=lambda: chain(k + 1))
            chain()

        bf = ttk.Frame(w)
        bf.pack(fill="x", padx=10, pady=(0, 10))
        ttk.Button(bf, text="Ouvrir le rapport", style="Accent.TButton", command=open_rep).pack(side="left")
        ttk.Button(bf, text="Saisir / corriger les stats", command=complete).pack(side="left", padx=8)
        ttk.Button(bf, text="Réanalyser", command=lambda: sel() and self.analyze(sel(), open_after=True)).pack(side="left")

    # ------------------------------------------------------------- calibrage
    def open_calibration(self):
        w = tk.Toplevel(self.root)
        w.title("Calibrage")
        w.configure(bg=BG)
        w.geometry("520x560")
        frm = ttk.Frame(w, padding=16)
        frm.pack(fill="both", expand=True)
        ttk.Label(frm, text="Calibrage", style="Title.TLabel").pack(anchor="w")
        steps = (
            "1. Dans Aim Lab, mets la couleur des cibles en ROUGE et garde-la toujours.\n"
            "2. Choisis un viseur d'une autre couleur que le rouge (vert ou cyan par exemple).\n"
            "3. Affichage : « Fenêtré sans bordure » (borderless), en 1920×1080.\n"
            "4. Limite d'images par seconde : 240 ou plus.\n"
            "5. Sensibilité 1.4 et FOV 70, sans les changer ensuite.\n"
            "6. Ta première session : un Gridshot complet (F9 au début, F9 à la fin). "
            "L'appli y mesure toute seule l'échelle, le retard d'affichage et ton vrai FOV."
        )
        ttk.Label(frm, text=steps, wraplength=480, justify="left").pack(anchor="w", pady=(8, 14))
        ttk.Label(frm, text="Test de repos (15 secondes)", font=("Segoe UI", 12, "bold")).pack(anchor="w")
        ttk.Label(frm, text="Pose ta main sur la souris comme en jeu, puis ne bouge plus du tout. "
                            "On mesure ton tremblement naturel.", wraplength=480).pack(anchor="w", pady=(2, 8))
        v = tk.StringVar(value="")
        ttk.Label(frm, textvariable=v, wraplength=480, foreground=ACCENT).pack(anchor="w", pady=4)
        pb = ttk.Progressbar(frm, length=460, maximum=150)
        pb.pack(anchor="w", pady=6)
        events = []

        def start():
            events.clear()
            btn.config(state="disabled")
            v.set("Prépare-toi… le test démarre dans 3 secondes.")

            def go():
                v.set("Ne bouge plus…")
                self.rec.calib_sink = lambda t, dx, dy, b: events.append((t, dx, dy, b))
                tick(0)
            w.after(3000, go)

        def tick(i):
            pb["value"] = i
            if i < 150:
                w.after(100, lambda: tick(i + 1))
            else:
                self.rec.calib_sink = None
                finish()

        def finish():
            from .calibration import rest_tremor
            res = rest_tremor(list(events))
            btn.config(state="normal")
            if not res.get("ok"):
                v.set(f"Test à refaire : {res.get('reason', '')}.")
                return
            self.settings.rest_jitter_counts = res["jitter_counts"]
            self.settings.rest_tremor_peak_hz = res.get("peak_hz") or 0.0
            self.settings.calibrated = True
            self.settings.save()
            self.v_info.set(self._calib_text())
            if res["events"] < 5:
                v.set("Terminé. Ta souris n'a capté aucun mouvement : main très stable.")
            else:
                v.set(f"Terminé. Tremblement au repos : {res['jitter_counts']:.2f} unités souris "
                      f"({res['events']} micro-mouvements captés). C'est ta référence.")

        btn = ttk.Button(frm, text="Lancer le test de repos", style="Accent.TButton", command=start)
        btn.pack(anchor="w", pady=8)
        if os.name != "nt":
            ttk.Label(frm, text="(Le test nécessite Windows.)").pack(anchor="w")

    # -------------------------------------------------------------- réglages
    def open_settings(self):
        s = self.settings
        w = tk.Toplevel(self.root)
        w.title("Réglages")
        w.configure(bg=BG)
        frm = ttk.Frame(w, padding=16)
        frm.pack(fill="both")
        fields = [
            ("DPI de la souris", "dpi", int),
            ("Fréquence de la souris (Hz)", "polling_hz", int),
            ("Sensibilité Aim Lab", "aimlab_sens", float),
            ("FOV Aim Lab", "fov", float),
        ]
        vars_ = {}
        for i, (lab, key, typ) in enumerate(fields):
            ttk.Label(frm, text=lab).grid(row=i, column=0, sticky="w", pady=4, padx=(0, 12))
            v = tk.StringVar(value=str(getattr(s, key)))
            ttk.Entry(frm, textvariable=v, width=14).grid(row=i, column=1, sticky="w")
            vars_[key] = (v, typ)
        r0 = len(fields)
        ttk.Label(frm, text="Raccourci début/fin de scénario").grid(row=r0, column=0, sticky="w", pady=4)
        keys = {"F6": 0x75, "F7": 0x76, "F8": 0x77, "F9": 0x78, "F10": 0x79}
        v_hk = tk.StringVar(value=s.hotkey_name)
        ttk.Combobox(frm, textvariable=v_hk, values=list(keys), state="readonly", width=8).grid(row=r0, column=1, sticky="w")
        ttk.Label(frm, text="Nom du programme Aim Lab").grid(row=r0 + 1, column=0, sticky="w", pady=4)
        v_proc = tk.StringVar(value=", ".join(s.process_names))
        ttk.Entry(frm, textvariable=v_proc, width=26).grid(row=r0 + 1, column=1, sticky="w")
        ttk.Label(frm, text="Si tu changes la sensibilité, le FOV ou le DPI, l'échelle sera remesurée "
                            "automatiquement à la prochaine session.", wraplength=360, foreground="#666").grid(
            row=r0 + 2, column=0, columnspan=2, sticky="w", pady=(10, 0))

        def save():
            changed_scale = False
            try:
                for key, (v, typ) in vars_.items():
                    new = typ(v.get().strip().replace(",", "."))
                    if new != getattr(s, key):
                        changed_scale = True
                    setattr(s, key, new)
            except ValueError:
                messagebox.showwarning("Réglages", "Valeur invalide.", parent=w)
                return
            if changed_scale:
                s.px_per_count = 0.0
                s.px_per_count_samples = 0
                s.focal_px = 0.0
            if v_hk.get() != s.hotkey_name:
                s.hotkey_name = v_hk.get()
                s.hotkey_vk = keys[v_hk.get()]
                messagebox.showinfo("Réglages", "Le nouveau raccourci sera actif au prochain lancement.", parent=w)
            s.process_names = [p.strip() for p in v_proc.get().split(",") if p.strip()]
            s.save()
            self.v_info.set(self._calib_text())
            w.destroy()

        ttk.Button(frm, text="Enregistrer", style="Accent.TButton", command=save).grid(
            row=r0 + 3, column=1, sticky="e", pady=(14, 0))

    # ---------------------------------------------------------------- sortie
    def on_close(self):
        if self.rec.session_dir is not None:
            if not messagebox.askyesno("Aim Analyzer", "Une session est en cours. Arrêter et quitter ?"):
                return
        try:
            self.rec.shutdown()
        except Exception:
            pass
        self.root.destroy()

    def run(self):
        self.root.mainloop()
