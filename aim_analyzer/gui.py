"""Fenêtre principale d'Aim Analyzer."""
from __future__ import annotations

import json
import os
import sys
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

# Thème sombre inspiré d'Apple (mêmes couleurs que les rapports). Jamais de rouge vif : c'est la couleur des cibles.
from .ui_kit import (ACCENT, ACCENT_HI, ACCENT_LO, BG, GOOD, GRAY, INDIGO, INK, INK2, INK3, LINE, PAUSE,  # noqa: E402
                     SURF, SURF2, SURF3, TEAL, WARN, Card, GroupedList, PillButton)


def pick_font(root, *names) -> str:
    try:
        import tkinter.font as tkfont
        fams = set(tkfont.families(root))
        for n in names:
            if n in fams:
                return n
    except Exception:
        pass
    return names[-1]


def dark_titlebar(win) -> None:
    """Barre de titre sombre (Windows 10/11) : ne touche qu'aux fenêtres d'Aim Analyzer."""
    if os.name != "nt":
        return
    try:
        import ctypes
        win.update_idletasks()
        hwnd = ctypes.windll.user32.GetParent(win.winfo_id()) or win.winfo_id()
        val = ctypes.c_int(1)
        for attr in (20, 19):  # DWMWA_USE_IMMERSIVE_DARK_MODE (nouveau, puis ancien numéro)
            if ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, attr, ctypes.byref(val), ctypes.sizeof(val)) == 0:
                break
        # coins arrondis + couleur de la bordure (Windows 11, ignoré ailleurs)
        corner = ctypes.c_int(2)
        ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, 33, ctypes.byref(corner), ctypes.sizeof(corner))
        border = ctypes.c_int(0x003A3838)  # COLORREF = 0x00BBGGRR -> #38383a
        ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, 34, ctypes.byref(border), ctypes.sizeof(border))
    except Exception:
        pass


def _pct(v) -> str:
    return f"{v * 100:.0f} %" if isinstance(v, (int, float)) and v == v else "—"


def _num(v, d=1) -> str:
    return f"{v:.{d}f}" if isinstance(v, (int, float)) and v == v else "—"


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

    tones = {"start": [(880, 0.09), (1320, 0.14)], "end": [(1320, 0.09), (660, 0.18)],
             "session": [(1000, 0.12)], "error": [(400, 0.15), (0, 0.05), (400, 0.15), (0, 0.05), (400, 0.15)]}
    seq = tones.get(kind, tones["error"])

    def play():
        try:
            import winsound
            winsound.PlaySound(_wav(seq), winsound.SND_MEMORY)
        except Exception:
            try:
                import winsound
                for f, d in seq:
                    if f:
                        winsound.Beep(f, int(d * 1000))
            except Exception:
                pass
    threading.Thread(target=play, daemon=True).start()


def _wav(seq, rate=44100) -> bytes:
    """Petit son (bips) fabriqué en mémoire : passe par la sortie audio normale."""
    import io
    import math
    import struct
    import wave
    frames = bytearray()
    for f, d in seq:
        n = int(rate * d)
        for i in range(n):
            env = min(1.0, i / (0.005 * rate), (n - i) / (0.01 * rate))
            v = 0.35 * env * math.sin(2 * math.pi * f * i / rate) if f else 0.0
            frames += struct.pack("<h", int(v * 32767))
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(frames))
    return buf.getvalue()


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
        self.w.configure(bg=SURF3)
        box = tk.Frame(self.w, bg=SURF)
        box.pack(padx=1, pady=1)
        self.dot = tk.Label(box, text="●", font=("Segoe UI", 14), fg=ACCENT, bg=SURF, padx=0)
        self.dot.pack(side="left", padx=(14, 8), pady=6)
        self.lbl = tk.Label(box, text="Aim Analyzer", font=("Segoe UI", 12, "bold"), fg=INK,
                            bg=SURF, pady=8)
        self.lbl.pack(side="left")
        self.sub = tk.Label(box, text="", font=("Segoe UI", 10), fg=INK2, bg=SURF, padx=0)
        self.sub.pack(side="left", padx=(10, 16))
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

    def set(self, text: str, color: str, sub: str = ""):
        # jamais de rouge : c'est la couleur des cibles
        if self.lbl.cget("text") != text or self.lbl.cget("fg") != color or self.sub.cget("text") != sub:
            self.lbl.config(text=text, fg=color)
            self.dot.config(fg=color)
            self.sub.config(text=sub)
        if time.time() - self._last_top > 1.0:
            self._last_top = time.time()
            self._topmost()

    def show(self, on: bool):
        if on != self.visible:
            self.w.geometry("+12+12" if on else "+-3000+-3000")
            self.visible = on
            if on:
                self._topmost()


class Toasts:
    """Notifications en haut à droite de l'écran, par-dessus Aim Lab.

    Les fenêtres sont créées une fois au démarrage, hors de l'écran, et ne
    prennent jamais le focus : Aim Lab reste au premier plan. On clique
    dessus pour agir.
    """
    W, H = 380, 86

    def __init__(self, root: tk.Tk, n: int = 3):
        self.root = root
        self.slots = []
        for _ in range(n):
            w = tk.Toplevel(root)
            w.overrideredirect(True)
            w.configure(bg=LINE)
            fr = tk.Frame(w, bg=SURF, padx=16, pady=11, cursor="hand2")
            fr.pack(fill="both", expand=True, padx=1, pady=1)
            t = tk.Label(fr, text="", font=("Segoe UI", 11, "bold"), fg=INK, bg=SURF,
                         anchor="w", justify="left", cursor="hand2")
            t.pack(fill="x")
            b = tk.Label(fr, text="", font=("Segoe UI", 9), fg=INK2, bg=SURF, anchor="w",
                         justify="left", wraplength=self.W - 40, cursor="hand2")
            b.pack(fill="x", pady=(2, 0))
            x = tk.Label(fr, text="✕", font=("Segoe UI", 9), fg=INK3, bg=SURF, cursor="hand2")
            x.place(relx=1.0, x=-2, y=-4, anchor="ne")
            w.geometry(f"{self.W}x{self.H}+-4000+-4000")
            w.update_idletasks()
            slot = {"w": w, "t": t, "b": b, "x": x, "fr": fr, "busy": False, "cb": None, "job": None, "hwnd": None}
            for wid in (fr, t, b):
                wid.bind("<Button-1>", lambda e, sl=slot: self._click(sl))
            x.bind("<Button-1>", lambda e, sl=slot: self.hide(sl))
            slot["hwnd"] = self._noactivate(w)
            self.slots.append(slot)

    def _noactivate(self, w):
        if os.name != "nt":
            return None
        try:
            import ctypes
            u = ctypes.windll.user32
            hwnd = u.GetParent(w.winfo_id()) or w.winfo_id()
            st = u.GetWindowLongW(hwnd, -20)
            u.SetWindowLongW(hwnd, -20, st | 0x80 | 0x08000000 | 0x8)  # TOOLWINDOW | NOACTIVATE | TOPMOST
            return hwnd
        except Exception:
            return None

    def _topmost(self, slot):
        if slot["hwnd"]:
            try:
                import ctypes
                ctypes.windll.user32.SetWindowPos(slot["hwnd"], -1, 0, 0, 0, 0, 0x1 | 0x2 | 0x10 | 0x40)
            except Exception:
                pass
        else:
            try:
                slot["w"].attributes("-topmost", True)
            except Exception:
                pass

    def _place(self):
        sw = self.root.winfo_screenwidth()
        k = 0
        for sl in self.slots:
            if sl["busy"]:
                sl["w"].geometry(f"{self.W}x{self.H}+{sw - self.W - 16}+{16 + k * (self.H + 10)}")
                self._topmost(sl)
                k += 1

    quiet = None  # fonction : True quand un jeu protégé tourne -> aucune fenêtre par-dessus

    def show(self, title: str, body: str, on_click=None, seconds: int = 25):
        if self.quiet and self.quiet():
            return
        free = [s for s in self.slots if not s["busy"]]
        slot = free[0] if free else self.slots[0]
        if slot["job"]:
            self.root.after_cancel(slot["job"])
        slot["t"].config(text=title)
        slot["b"].config(text=body)
        slot["cb"] = on_click
        slot["busy"] = True
        slot["job"] = self.root.after(seconds * 1000, lambda: self.hide(slot))
        self._place()

    def hide(self, slot):
        slot["busy"] = False
        if slot["job"]:
            try:
                self.root.after_cancel(slot["job"])
            except Exception:
                pass
            slot["job"] = None
        slot["w"].geometry(f"{self.W}x{self.H}+-4000+-4000")
        self._place()

    def _click(self, slot):
        cb = slot["cb"]
        self.hide(slot)
        if cb:
            try:
                cb()
            except Exception:
                log(traceback.format_exc())


class App:
    def __init__(self):
        self.settings = Settings.load()
        self.events: queue.Queue = queue.Queue()
        from .recorder import Recorder
        self.rec = Recorder(self.settings, self.events)
        self.root = tk.Tk()
        self.root.title("Aim Analyzer")
        self.root.geometry("600x810")
        self.root.minsize(560, 770)
        self.root.configure(bg=BG)
        self.root.protocol("WM_DELETE_WINDOW", self.on_close)
        self._style()
        self._build()
        self.pending_forms: list = []
        self.analyzing = False
        self.capture_error = None
        self.session_wall = None
        self.overlay = Overlay(self.root)
        self.toasts = Toasts(self.root)
        self.toasts.quiet = lambda: bool(getattr(self.rec, "game_running", False))
        from .server import Hub, start_server
        self.hub = Hub(self.settings, lambda: self.rec.session_dir)
        try:
            start_server(self.hub)
        except Exception:
            log(traceback.format_exc())
        self.live_running = False
        self.live_queue: list = []
        self._start_updater()
        # on vérifie d'abord les mises à jour (10 s max) : si Aim Lab est déjà ouvert, la séance
        # démarrerait tout de suite et la mise à jour attendrait sa fin (parfois jamais)
        self._rec_wait_t0 = time.time()
        self.root.after(200, self._start_recorder_when_ready)
        self.root.after(100, self._poll)
        self.root.after(1000, self._refresh_status)
        self.root.after(250, self._refresh_overlay)
        if not self.settings.calibrated:
            self.root.after(600, self.open_calibration)

    # ------------------------------------------------------------------ UI
    def _style(self):
        r = self.root
        self.F = pick_font(r, "Segoe UI Variable Text", "Segoe UI", "Helvetica")
        self.FD = pick_font(r, "Segoe UI Variable Display", "Segoe UI Semibold", "Segoe UI", "Helvetica")
        F, FD = self.F, self.FD
        st = ttk.Style(r)
        try:
            st.theme_use("clam")
        except Exception:
            pass
        st.configure(".", background=BG, foreground=INK, font=(F, 10), bordercolor=LINE,
                     lightcolor=LINE, darkcolor=LINE, troughcolor=SURF, focuscolor=ACCENT,
                     selectbackground=ACCENT, selectforeground="white", insertcolor=INK)
        st.configure("TFrame", background=BG)
        st.configure("Card.TFrame", background=SURF, relief="flat", borderwidth=0)
        st.configure("TLabel", background=BG, foreground=INK, font=(F, 10))
        st.configure("Card.TLabel", background=SURF, foreground=INK2, font=(F, 10))
        st.configure("Title.TLabel", background=BG, foreground=INK, font=(FD, 20, "bold"))
        st.configure("Eyebrow.TLabel", background=BG, foreground=ACCENT_HI, font=(F, 8, "bold"))
        st.configure("Sub.TLabel", background=BG, foreground=INK2, font=(F, 10))
        st.configure("Pill.TLabel", background=SURF2, foreground=INK2, font=(F, 8), padding=(8, 2))
        st.configure("Big.TLabel", background=SURF, foreground=INK, font=(FD, 14, "bold"))
        st.configure("Run.TLabel", background=SURF, foreground=ACCENT_HI, font=(F, 10, "bold"))
        st.configure("Muted.TLabel", background=SURF, foreground=INK3, font=(F, 9))
        st.configure("Foot.TLabel", background=BG, foreground=INK3, font=(F, 9))
        st.configure("Warn.TFrame", background="#211a0d")
        st.configure("Warn.TLabel", background="#211a0d", foreground="#f8cf83", font=(F, 9))

        common = dict(borderwidth=0, relief="flat", focusthickness=0, anchor="center")
        st.configure("TButton", background=SURF2, foreground=INK, font=(F, 10), padding=(14, 9),
                     bordercolor=LINE, lightcolor=SURF2, darkcolor=SURF2, **common)
        st.map("TButton", background=[("disabled", SURF), ("pressed", SURF), ("active", SURF3)],
               foreground=[("disabled", INK3)], lightcolor=[("active", SURF3)], darkcolor=[("active", SURF3)])
        st.configure("Accent.TButton", background=ACCENT, foreground="white", font=(F, 10, "bold"),
                     padding=(16, 11), lightcolor=ACCENT, darkcolor=ACCENT, bordercolor=ACCENT, **common)
        st.map("Accent.TButton", background=[("pressed", ACCENT_LO), ("active", ACCENT_HI)],
               lightcolor=[("active", ACCENT_HI)], darkcolor=[("active", ACCENT_HI)])
        st.configure("Tile.TButton", background=SURF, foreground=INK, font=(F, 10, "bold"), padding=(16, 14),
                     lightcolor=SURF, darkcolor=SURF, bordercolor=LINE, anchor="w", borderwidth=0,
                     relief="flat", focusthickness=0)
        st.map("Tile.TButton", background=[("pressed", SURF2), ("active", SURF2)],
               lightcolor=[("active", SURF2)], darkcolor=[("active", SURF2)])
        st.configure("Ghost.TButton", background=BG, foreground=INK2, font=(F, 9), padding=(6, 4),
                     lightcolor=BG, darkcolor=BG, bordercolor=BG, **common)
        st.map("Ghost.TButton", foreground=[("active", INK)], background=[("active", BG)])

        st.configure("TEntry", fieldbackground=SURF2, foreground=INK, bordercolor=LINE, lightcolor=SURF2,
                     darkcolor=SURF2, padding=6, insertcolor=INK)
        st.map("TEntry", bordercolor=[("focus", ACCENT)], lightcolor=[("focus", ACCENT)])
        st.configure("TCombobox", fieldbackground=SURF2, background=SURF2, foreground=INK, arrowcolor=INK2,
                     bordercolor=LINE, lightcolor=SURF2, darkcolor=SURF2, padding=5)
        st.map("TCombobox", fieldbackground=[("readonly", SURF2)], foreground=[("readonly", INK)],
               selectbackground=[("readonly", SURF2)], selectforeground=[("readonly", INK)],
               bordercolor=[("focus", ACCENT)], arrowcolor=[("active", INK)])
        r.option_add("*TCombobox*Listbox.background", SURF2)
        r.option_add("*TCombobox*Listbox.foreground", INK)
        r.option_add("*TCombobox*Listbox.selectBackground", ACCENT)
        r.option_add("*TCombobox*Listbox.selectForeground", "white")
        r.option_add("*TCombobox*Listbox.font", (F, 10))
        st.configure("Treeview", background=SURF, fieldbackground=SURF, foreground=INK, rowheight=30,
                     bordercolor=LINE, lightcolor=SURF, darkcolor=SURF, font=(F, 10))
        st.map("Treeview", background=[("selected", SURF3)], foreground=[("selected", INK)])
        st.configure("Treeview.Heading", background=BG, foreground=INK3, font=(F, 9, "bold"), relief="flat",
                     bordercolor=LINE, lightcolor=BG, darkcolor=BG, padding=(8, 8))
        st.map("Treeview.Heading", background=[("active", BG)])
        st.configure("Vertical.TScrollbar", background=SURF2, troughcolor=BG, bordercolor=BG,
                     lightcolor=SURF2, darkcolor=SURF2, arrowcolor=INK3)

    def _build(self):
        r = self.root
        dark_titlebar(r)
        pad = 24
        F, FD = self.F, self.FD
        from . import updater

        # --- grand titre (comme les apps Apple) ---
        head = tk.Frame(r, bg=BG)
        head.pack(fill="x", padx=pad, pady=(26, 0))
        tk.Label(head, text="Aim Analyzer", bg=BG, fg=INK, font=(FD, 24, "bold")).pack(side="left")
        tk.Label(head, text=f"v{updater.current_version()}", bg=BG, fg=INK3, font=(F, 9)).pack(
            side="left", padx=(10, 0), pady=(12, 0))
        tk.Label(r, text=f"Lance Aim Lab : l'enregistrement démarre tout seul.\n"
                         f"{self.settings.hotkey_label()} = début / fin d'un scénario.",
                 bg=BG, fg=INK2, font=(F, 10), justify="left", anchor="w").pack(fill="x", padx=pad, pady=(4, 0))

        # --- état ---
        self.v_aimlab = tk.StringVar(value="Aim Lab : en attente…")
        self.v_rec = tk.StringVar(value="Enregistrement : arrêté")
        self.v_run = tk.StringVar(value="")
        self.v_cap = tk.StringVar(value="")
        card = Card(r, pad=(18, 16), radius=16)
        card.pack(fill="x", padx=pad, pady=(20, 0))
        b = card.body
        top = tk.Frame(b, bg=SURF)
        top.pack(fill="x")
        self.dot = tk.Canvas(top, width=10, height=10, bg=SURF, highlightthickness=0)
        self.dot.pack(side="left", padx=(0, 10), pady=(3, 0))
        self._dot_id = self.dot.create_oval(1, 1, 9, 9, fill=INK3, outline="")
        tk.Label(top, textvariable=self.v_aimlab, bg=SURF, fg=INK, font=(FD, 13, "bold"), anchor="w").pack(side="left")
        tk.Label(b, textvariable=self.v_rec, bg=SURF, fg=INK2, font=(F, 10), anchor="w", justify="left",
                 wraplength=510).pack(fill="x", pady=(6, 0))
        tk.Label(b, textvariable=self.v_run, bg=SURF, fg=GOOD, font=(F, 10, "bold"), anchor="w").pack(fill="x")
        tk.Label(b, textvariable=self.v_cap, bg=SURF, fg=INK3, font=(F, 9), anchor="w", justify="left",
                 wraplength=510).pack(fill="x")
        btns = tk.Frame(b, bg=SURF)
        btns.pack(fill="x", pady=(12, 0))
        self.btn_manual = PillButton(btns, "Démarrer à la main", self.toggle_manual, font=(F, 10))
        self.btn_manual.pack(side="left")
        self.btn_run = PillButton(btns, f"Début / fin de scénario", self._manual_run_toggle, font=(F, 10))
        self.btn_run.pack(side="left", padx=8)

        # --- action principale ---
        PillButton(r, "Ouvrir la centrale", self.open_centrale, kind="filled", bg_parent=BG,
                   font=(F, 11, "bold"), height=46, radius=12, width="fill").pack(fill="x", padx=pad, pady=(16, 0))

        # --- liste groupée façon Réglages ---
        icf = pick_font(r, "Segoe Fluent Icons", "Segoe MDL2 Assets", "")
        g = (lambda code, alt: code) if icf else (lambda code, alt: alt)
        lst = GroupedList(r, F, icf or None)
        lst.add("Dernier rapport", "Les résultats de ta dernière séance", ACCENT, g("\ue9d9", "≡"), self.open_last_report)
        lst.add("Mes sessions", "Historique et stats Aim Lab", WARN, g("\ue81c", "◷"), self.open_sessions)
        lst.add("Calibrage", "Test de repos de 20 secondes", GOOD, g("\ue7b7", "◎"), self.open_calibration)
        lst.add("Réglages", "DPI, sensibilité, FOV, raccourci", GRAY, g("\ue713", "⚙"), self.open_settings)
        lst.add("Dossier des données", "Tes enregistrements, 100 % sur ton PC", INDIGO, g("\ue8b7", "▤"),
                lambda: open_file(data_dir()))
        lst.pack(fill="x", padx=pad, pady=(16, 0))

        # limite de la souris à 125 Hz en arrière-plan (Windows 11)
        self.hz_frame = Card(r, pad=(18, 14), radius=14)
        self.v_hz = tk.StringVar(value="")
        tk.Label(self.hz_frame.body, textvariable=self.v_hz, bg=SURF, fg=WARN, font=(F, 9), anchor="w",
                 justify="left", wraplength=510).pack(fill="x")
        self.btn_hz = PillButton(self.hz_frame.body, "", self.toggle_throttle, font=(F, 9), height=30)
        self.btn_hz.pack(anchor="w", pady=(8, 0))

        # --- pied de page ---
        self.v_info = tk.StringVar(value=self._calib_text())
        tk.Label(r, textvariable=self.v_info, bg=BG, fg=INK3, font=(F, 8), anchor="w", justify="left",
                 wraplength=550).pack(side="bottom", fill="x", padx=pad, pady=(0, 16))
        self._refresh_hz()

    def _set_dot(self, color: str) -> None:
        try:
            self.dot.itemconfigure(self._dot_id, fill=color)
        except Exception:
            pass

    def _refresh_hz(self):
        from .winsettings import throttle_state
        st = throttle_state()
        if st == "on":
            self.v_hz.set("⚠ Windows 11 limite ta souris à 125 Hz pour Aim Analyzer (logiciel en arrière-plan). "
                          "Débloque-la pour mesurer à 1000 Hz (redémarrage du PC nécessaire).")
            self.btn_hz.config(text="Débloquer la mesure à 1000 Hz")
            self.hz_frame.pack(fill="x", padx=24, pady=(14, 0))
        elif st == "off":
            self.v_hz.set("Mesure souris à pleine fréquence : activée "
                          "(si tu viens de la débloquer, redémarre le PC si ce n'est pas déjà fait).")
            self.btn_hz.config(text="Remettre la limite de Windows")
            self.hz_frame.pack(fill="x", padx=24, pady=(14, 0))
        else:
            self.hz_frame.pack_forget()

    def toggle_throttle(self):
        from .winsettings import set_throttle, throttle_state
        on = throttle_state() == "on"
        if set_throttle(not on):
            log(f"limite souris arrière-plan : {'désactivée' if on else 'réactivée'}")
            messagebox.showinfo("Aim Analyzer", "C'est fait. Redémarre le PC pour que le changement s'applique.")
        else:
            messagebox.showerror("Aim Analyzer", "Impossible de modifier ce réglage Windows.")
        self._refresh_hz()

    # ------------------------------------------------------- mises à jour
    def _start_updater(self):
        from . import updater
        updater.cleanup_old()
        self.root.title(f"Aim Analyzer v{updater.current_version()}")
        if "--updated" in sys.argv:
            info = read_json(data_dir() / "derniere_mise_a_jour.json", {}) or {}
            notes = (info.get("notes") or "").strip()
            first = next((l.strip("-• ").strip() for l in notes.splitlines() if l.strip() and not l.startswith("#")), "")
            self.root.after(1500, lambda: self.toasts.show(
                f"Mis à jour en v{updater.current_version()} ✓",
                (first[:110] + ("…" if len(first) > 110 else "")) + "\nClique pour lire toutes les nouveautés.",
                self.open_news, 60))
        self._pending_update = None
        self._updating = False
        self._first_check = threading.Event()

        def loop():
            while True:
                try:
                    info = updater.check_latest()
                    if info:
                        if not self._pending_update:
                            log(f"mise à jour disponible : v{info['version']}")
                        self._pending_update = info
                        self.root.after(0, self._try_update)
                except Exception as e:
                    log(f"vérification de mise à jour impossible : {e}")
                self._first_check.set()
                time.sleep(1800)
        if updater.is_frozen():
            threading.Thread(target=loop, daemon=True).start()
        else:
            self._first_check.set()

    def _start_recorder_when_ready(self):
        """Démarre l'enregistreur après la première vérification des mises à jour."""
        waited = time.time() - self._rec_wait_t0
        if self._updating or self._pending_update:
            if waited < 120:
                self.root.after(300, self._start_recorder_when_ready)
                return
        elif not self._first_check.is_set() and waited < 10:
            self.root.after(200, self._start_recorder_when_ready)
            return
        self.rec.start()

    def _try_update(self):
        info = self._pending_update
        if not info:
            return
        if (self.rec.session_dir is not None or self.analyzing or self.live_running
                or getattr(self.rec, "game_running", False) or self.rec.game_guard_active()):
            self.root.after(15000, self._try_update)  # on attend la fin de la session
            return
        self._pending_update = None
        self._updating = True
        self.toasts.show("Mise à jour en cours…", f"Version {info['version']} : l'appli va redémarrer toute seule.", None, 30)

        def work():
            from . import updater
            try:
                ok = updater.download_and_install(info, log)
            except Exception:
                log(traceback.format_exc())
                ok = False
            if ok:
                self.root.after(0, self._restart_after_update)
            else:
                self._updating = False
                self.root.after(0, lambda: self.toasts.show("Mise à jour impossible",
                                                            "Détails dans journal.txt. Réessai plus tard.", None, 12))
        threading.Thread(target=work, daemon=True).start()

    def _restart_after_update(self):
        from . import updater
        try:
            self.rec.shutdown()
        except Exception:
            pass
        updater.relaunch(["--updated"])
        self.root.destroy()
        os._exit(0)

    def open_news(self):
        from .server import open_app_window
        if self.hub.port:
            open_app_window(f"http://127.0.0.1:{self.hub.port}/nouveautes", size=(760, 720))

    def open_centrale(self):
        from .server import open_app_window
        if self.hub.port:
            open_app_window(f"http://127.0.0.1:{self.hub.port}/centrale")

    def open_report(self, folder: Path):
        from .server import open_app_window
        if self.hub.port:
            open_app_window(f"http://127.0.0.1:{self.hub.port}/report/{Path(folder).name}")
        else:
            open_file(Path(folder) / "report.html")

    def live_analyze(self, folder: Path, idx: int, notify: bool = True):
        """Analyse un scénario terminé, en arrière-plan, puis met la centrale à jour."""
        self.live_queue.append((folder, idx, notify))
        if self.live_running:
            return
        self.live_running = True

        def work():
            while self.live_queue:
                f, i, nt = self.live_queue.pop(0)
                try:
                    from .report import analyze_run_live
                    res = analyze_run_live(f, i, self.settings)
                    self.root.after(0, lambda r=res, nt=nt: self._live_done(r, nt))
                except Exception:
                    log(traceback.format_exc())
            self.live_running = False

        threading.Thread(target=work, daemon=True).start()

    def _live_done(self, res, notify):
        self.hub.bump()
        if not res or not notify:
            return
        r = res.get("run") or {}
        sc = res.get("scenario") or r.get("scenario") or "Scénario"
        if r.get("flick"):
            fl = r["flick"]
            body = (f"{_pct(fl.get('hit'))} sur la cible · {_num(fl.get('n_corrections'))} micro-corrections/tir · "
                    f"tremblement {_num(fl.get('jitter_px'))} px")
        elif (r.get("tracking") or {}).get("ok"):
            tr = r["tracking"]
            body = f"{_pct(tr.get('on_target'))} du temps sur la cible · retard {_num(tr.get('lag_ms'), 0)} ms"
        else:
            body = "Pas assez de données sur ce scénario."
        name = sc if sc not in (None, "Non précisé") else f"Scénario n°{res['index'] + 1}"
        self.toasts.show(f"{name} analysé ✓", body + "\nClique pour ouvrir la centrale.", self.open_centrale, 20)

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
            self.v_run.set(f"Scénario n°{val} en cours — {self.settings.hotkey_label()} pour le terminer")
        elif ev == "run_ended":
            beep("end")
            self.v_run.set(f"Scénario n°{val + 1} terminé")
            folder = self.rec.last_dir
            self.toasts.show(f"Scénario n°{val + 1} terminé",
                             "Clique ici pour noter le scénario joué et tes stats Aim Lab.",
                             lambda f=folder, i=val: self.stats_form(f, i, live=True), 40)
            self.live_analyze(folder, val)
        elif ev == "focus":
            pass
        elif ev == "game_guard":
            if val:
                log("jeu protégé détecté : pause complète (anti-ban)")
                self.overlay.show(False)
                for sl in self.toasts.slots:
                    if sl["busy"]:
                        self.toasts.hide(sl)
                self.v_aimlab.set("⏸ En pause : un jeu protégé par un anti-triche est lancé")
                self.v_rec.set("Aucune lecture de la souris ni de l'écran tant que le jeu tourne.")
            else:
                log("jeu protégé fermé : reprise")
                self.v_rec.set("Enregistrement : arrêté")
        elif ev == "hotkey_no_session":
            beep("error")
            self.toasts.show("Pas de session en cours", "Ouvre Aim Lab d'abord : l'enregistrement démarre avec lui.", None, 8)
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
            on = (self.rec.session_dir is not None and self.rec.focused
                  and not getattr(self.rec, "game_running", False))
            self.overlay.show(on)
            if on:
                cap, bad = self._capture_state()
                hk = self.settings.hotkey_label()
                if self.rec.run_open is not None:
                    n = len(self.rec.runs) + 1
                    if self.rec.run_live(capture_ok=not bad):
                        live_wall = self.rec.run_open.setdefault("_live_wall", time.time())
                        el = int(time.time() - live_wall)
                        txt, col = f"ENREGISTREMENT  ·  scénario {n}  ·  {el // 60}:{el % 60:02d}", GOOD
                        sub = f"{hk} = fin"
                    else:
                        txt, col = "EN ATTENTE DU DÉBUT", WARN
                        sub = "passe au vert à ton premier tir"
                else:
                    txt, col, sub = "PRÊT", ACCENT_HI, f"{hk} au début du scénario"
                if bad:
                    sub = f"⚠ {cap}"
                    if self.rec.run_open is None:
                        col = WARN
                self.overlay.set(txt, col, sub)
        except Exception:
            pass
        self.root.after(250, self._refresh_overlay)

    def _refresh_status(self):
        if getattr(self.rec, "game_running", False):
            self._set_dot(PAUSE)
            self.root.after(1000, self._refresh_status)
            return
        try:
            if self.rec.session_dir is not None:
                foc = "au premier plan" if self.rec.focused else "en arrière-plan (pause)"
                self.v_aimlab.set(f"Aim Lab : ouvert, {foc}")
                self._set_dot(GOOD if self.rec.focused else WARN)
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
                self._set_dot(ACCENT if self.analyzing else INK3)
                if not self.analyzing:
                    self.v_cap.set("")
        except Exception:
            pass
        self.root.after(1000, self._refresh_status)

    # ------------------------------------------------------------- actions
    def _manual_run_toggle(self):
        # bouton de la fenêtre : pas besoin qu'Aim Lab soit au premier plan
        foc = self.rec.focused
        self.rec.focused = True
        try:
            self.rec._on_hotkey(time.perf_counter_ns())
        finally:
            self.rec.focused = foc

    def toggle_manual(self):
        if self.rec.session_dir is None:
            if not self.rec.begin_session():
                # pas de notification (elle s'afficherait par-dessus le jeu) : simple texte dans la fenêtre
                self.v_rec.set("Démarrage impossible : un jeu protégé par un anti-triche est lancé. "
                               "Aim Analyzer reste en pause jusqu'à sa fermeture.")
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
        self.hub.bump()
        if err:
            self.v_rec.set("Enregistrement : arrêté — l'analyse a échoué (voir journal.txt)")
            self.toasts.show("Analyse impossible", "Une erreur est notée dans journal.txt.", None, 20)
            return
        self.v_rec.set("Enregistrement : arrêté — rapport prêt")
        self.v_cap.set("")
        if open_after and (folder / "report.html").exists():
            summ = read_json(folder / "summary.json", {}) or {}
            f = (summ.get("findings") or [])
            body = f"Priorité n°1 : {f[0]['title']}" if f else "Aucune faiblesse nette sur cette session."
            self.toasts.show("Ton rapport est prêt", body + "\nClique pour l'ouvrir.",
                             lambda: self.open_report(folder), 60)

    def open_last_report(self):
        sess = sorted([d for d in sessions_dir().iterdir() if (d / "report.html").exists()]) if sessions_dir().exists() else []
        if not sess:
            messagebox.showinfo("Aim Analyzer", "Pas encore de rapport : joue une session dans Aim Lab.")
            return
        self.open_report(sess[-1])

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
        dark_titlebar(w)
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
            self.hub.bump()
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
        dark_titlebar(w)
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
                self.open_report(d)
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
        # anti-ban : aucune fenêtre ni lecture de la souris pendant un jeu protégé
        if getattr(self.rec, "game_running", False) or self.rec.game_guard_active():
            self.root.after(30000, lambda: None if self.settings.calibrated else self.open_calibration())
            return
        w = tk.Toplevel(self.root)
        w.title("Calibrage")
        w.configure(bg=BG)
        dark_titlebar(w)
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
            f"6. Ta première session : un Gridshot complet ({self.settings.hotkey_label()} au début, {self.settings.hotkey_name} à la fin). "
            "L'appli y mesure toute seule l'échelle, le retard d'affichage et ton vrai FOV."
        )
        ttk.Label(frm, text=steps, wraplength=480, justify="left").pack(anchor="w", pady=(8, 14))
        ttk.Label(frm, text="Test de repos (15 secondes)", font=("Segoe UI", 12, "bold")).pack(anchor="w")
        ttk.Label(frm, text="Pose ta main sur la souris comme en jeu, puis ne bouge plus du tout. "
                            "On mesure ton tremblement naturel.", wraplength=480).pack(anchor="w", pady=(2, 8))
        v = tk.StringVar(value="")
        ttk.Label(frm, textvariable=v, wraplength=480, foreground=ACCENT_HI).pack(anchor="w", pady=4)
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
        dark_titlebar(w)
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
        keys = {"J": 0x4A, "K": 0x4B, "H": 0x48, "G": 0x47, "F6": 0x75, "F7": 0x76, "F8": 0x77, "F9": 0x78, "F10": 0x79}
        v_hk = tk.StringVar(value=s.hotkey_name)
        ttk.Combobox(frm, textvariable=v_hk, values=list(keys), state="readonly", width=8).grid(row=r0, column=1, sticky="w")
        ttk.Label(frm, text="Nom du programme Aim Lab").grid(row=r0 + 1, column=0, sticky="w", pady=4)
        v_proc = tk.StringVar(value=", ".join(s.process_names))
        ttk.Entry(frm, textvariable=v_proc, width=26).grid(row=r0 + 1, column=1, sticky="w")
        ttk.Label(frm, text="Si tu changes la sensibilité, le FOV ou le DPI, l'échelle sera remesurée "
                            "automatiquement à la prochaine session.", wraplength=360, foreground=INK2).grid(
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
