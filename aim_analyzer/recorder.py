"""Enregistreur de session.

- Surveille Aim Lab : la session démarre quand Aim Lab s'ouvre et se termine
  quand il se ferme.
- N'enregistre que lorsque la fenêtre d'Aim Lab est au premier plan.
- Le raccourci (J par défaut) marque le début puis la fin d'un scénario.
"""
from __future__ import annotations

import multiprocessing as mp
import queue
import threading
import time
from dataclasses import asdict
from datetime import datetime
from pathlib import Path
from typing import Optional

import psutil

from .config import Settings, sessions_dir
from .storage import KEY_DT, MOUSE_DT, BinWriter, read_json, write_json
from . import winutil


class Recorder:
    def __init__(self, settings: Settings, events: "queue.Queue"):
        self.settings = settings
        self.events = events  # messages pour l'interface
        self.session_dir: Optional[Path] = None
        self.last_dir: Optional[Path] = None
        self.mouse_w: Optional[BinWriter] = None
        self.key_w: Optional[BinWriter] = None
        self.capture_proc: Optional[mp.Process] = None
        self.stop_evt = None
        self.focus_flag = mp.Value("b", 0)
        # heure (horloge haute précision) de la dernière image où les cibles ont bougé
        self.activity_ns = mp.Value("q", 0)
        self.last_click_ns = 0  # dernier clic gauche dans Aim Lab (pour savoir quand le scénario a commencé)
        self.focused = False
        self.aimlab_pid: Optional[int] = None
        self.runs: list = []
        self.run_open: Optional[dict] = None
        self.lock = threading.Lock()
        self._keys_down: set = set()
        self._name_cache: dict = {}
        self.listener = None
        self.calib_sink = None  # pour le calibrage : reçoit la souris même hors Aim Lab
        self.auto = True
        self._stop = threading.Event()
        self.counts = {"mouse": 0, "keys": 0}
        self.run_started_wall = None
        self.capture_alive = False
        self.game_running = False

    # ---------- démarrage ----------
    def start(self) -> None:
        self.game_running = winutil.find_process(self.settings.protected_games) is not None
        if self.game_running:
            self.events.put(("game_guard", True))
        else:
            self._start_listener()
        threading.Thread(target=self._watch, name="Watch", daemon=True).start()

    def _start_listener(self) -> None:
        if winutil.IS_WINDOWS:
            from .rawinput import RawInputListener
            self.listener = RawInputListener(self._on_mouse, self._on_key, self._on_hotkey,
                                             self.settings.hotkey_vk,
                                             getattr(self.settings, "hotkey_alt_vk", 0))
            self._dbg_n = 0

            def dbg(msg):
                if self._dbg_n < 40:
                    self._dbg_n += 1
                    from .config import data_dir
                    try:
                        with open(data_dir() / "journal.txt", "a", encoding="utf-8") as f:
                            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
                    except Exception:
                        pass
            self.listener.on_debug = dbg
            self.listener.start()
            if self.listener.error:
                self.events.put(("error", f"Lecture souris impossible : {self.listener.error}"))

    def _stop_listener(self) -> None:
        li = self.listener
        self.listener = None
        if li is not None:
            li.stop()
            for _ in range(50):
                if li.stopped:
                    break
                time.sleep(0.02)

    def shutdown(self) -> None:
        self._stop.set()
        if self.session_dir:
            self.end_session()
        if self.listener:
            self.listener.stop()

    # ---------- callbacks Raw Input (fil haute priorité) ----------
    def _on_mouse(self, t: int, dx: int, dy: int, btn: int) -> None:
        sink = self.calib_sink
        if sink is not None:
            sink(t, dx, dy, btn)
        w = self.mouse_w
        if w is not None and self.focused:
            if btn & 0x0001:
                self.last_click_ns = t
            w.append(t, dx, dy, btn, 0)
            self.counts["mouse"] += 1

    def _on_key(self, t: int, code: int, down: int) -> None:
        # ignore la répétition automatique quand la touche reste enfoncée
        if down:
            if code in self._keys_down:
                return
            self._keys_down.add(code)
        else:
            self._keys_down.discard(code)
        w = self.key_w
        if w is not None and self.focused:
            w.append(t, code, down, 0)
            self.counts["keys"] += 1

    def _on_hotkey(self, t: int) -> None:
        if self.game_running:
            return
        if not self.focused:  # seulement dans Aim Lab (pour pouvoir écrire ailleurs)
            return
        if self.session_dir is None:
            self.events.put(("hotkey_no_session", None))
            return
        with self.lock:
            if self.run_open is None:
                self.run_open = {"start_ns": t, "end_ns": None, "scenario": None, "stats": {}}
                self.run_started_wall = time.time()
                self._save_runs()
                self.events.put(("run_started", len(self.runs) + 1))
            else:
                self.run_open["end_ns"] = t
                self.runs.append(self.run_open)
                idx = len(self.runs) - 1
                self.run_open = None
                self.run_started_wall = None
                self._save_runs()
                self.events.put(("run_ended", idx))

    # ---------- surveillance d'Aim Lab ----------
    def _proc_name(self, pid: int) -> str:
        n = self._name_cache.get(pid)
        if n is None:
            try:
                n = psutil.Process(pid).name()
            except Exception:
                n = ""
            self._name_cache[pid] = n
        return n

    def _watch(self) -> None:
        names = {n.lower() for n in self.settings.process_names}
        last_scan = 0.0
        while not self._stop.is_set():
            now = time.time()
            if now - last_scan > 1.5:
                last_scan = now
                # protection anti-ban : un jeu protégé tourne -> pause complète
                game = winutil.find_process(self.settings.protected_games) is not None
                if game and not self.game_running:
                    self.game_running = True
                    if self.session_dir is not None:
                        self.end_session()
                    self._stop_listener()
                    self.events.put(("game_guard", True))
                elif not game and self.game_running:
                    self.game_running = False
                    self._start_listener()
                    self.events.put(("game_guard", False))
                if self.game_running:
                    time.sleep(0.5)
                    continue
                running = winutil.find_process(self.settings.process_names)
                if running and self.session_dir is None and self.auto:
                    self.aimlab_pid = running
                    self.begin_session()
                elif not running and self.session_dir is not None and self.aimlab_pid:
                    self.end_session()
            if now - getattr(self, "_last_flush", 0) > 1.0:
                self._last_flush = now
                for w_ in (self.mouse_w, self.key_w):
                    if w_ is not None:
                        try:
                            w_.flush()
                        except Exception:
                            pass
                cp = self.capture_proc
                alive = bool(cp is not None and cp.is_alive())
                if self.session_dir is not None and cp is not None and self.capture_alive and not alive:
                    self.events.put(("capture_died", cp.exitcode))
                self.capture_alive = alive
            fg = winutil.foreground_pid()
            foc = bool(fg) and self._proc_name(fg).lower() in names
            if foc != self.focused:
                self.focused = foc
                self.focus_flag.value = 1 if (foc and self.session_dir) else 0
                self.events.put(("focus", foc))
            time.sleep(0.1)

    # ---------- session ----------
    def game_guard_active(self) -> bool:
        """Vrai si un jeu protégé tourne (vérifié à l'instant, pas seulement au dernier scan)."""
        if self.game_running:
            return True
        return winutil.find_process(self.settings.protected_games) is not None

    def begin_session(self) -> bool:
        # protection anti-ban : jamais de session (souris + capture d'écran) pendant un jeu protégé,
        # même si on la demande à la main
        if self.game_guard_active():
            return False
        stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        d = sessions_dir() / stamp
        d.mkdir(parents=True, exist_ok=True)
        self.runs = []
        self.run_open = None
        self.activity_ns.value = 0
        self.counts = {"mouse": 0, "keys": 0}
        meta = {"started": datetime.now().isoformat(timespec="seconds"),
                "t0_ns": time.perf_counter_ns(), "settings": asdict(self.settings)}
        w, h = winutil.screen_size()
        meta["screen"] = [w, h]
        write_json(d / "meta.json", meta)
        self.mouse_w = BinWriter(d / "mouse.bin", MOUSE_DT)
        self.key_w = BinWriter(d / "keys.bin", KEY_DT)
        self.session_dir = d
        self.last_dir = d
        # capture d'écran dans un processus séparé
        if winutil.IS_WINDOWS:
            from .capture import capture_main
            self.stop_evt = mp.Event()
            self.capture_proc = mp.Process(
                target=capture_main,
                args=(str(d / "frames.bin"), str(d / "capture_status.json"),
                      asdict(self.settings), self.stop_evt, self.focus_flag, self.activity_ns),
                daemon=True)
            self.capture_proc.start()
        self.focus_flag.value = 1 if self.focused else 0
        self.events.put(("session_started", str(d)))
        return True

    def end_session(self) -> None:
        d = self.session_dir
        if d is None:
            return
        with self.lock:
            if self.run_open is not None:
                self.run_open["end_ns"] = time.perf_counter_ns()
                self.runs.append(self.run_open)
                self.run_open = None
            self.run_started_wall = None
            self._save_runs()
        self.focus_flag.value = 0
        self.session_dir = None
        mw, kw = self.mouse_w, self.key_w
        self.mouse_w = self.key_w = None
        time.sleep(0.05)
        for w in (mw, kw):
            if w:
                w.close()
        if self.stop_evt is not None:
            self.stop_evt.set()
        if self.capture_proc is not None:
            self.capture_proc.join(5)
            if self.capture_proc.is_alive():
                self.capture_proc.terminate()
        self.capture_proc = None
        self.aimlab_pid = None
        meta = read_json(d / "meta.json", {})
        meta["ended"] = datetime.now().isoformat(timespec="seconds")
        meta["t1_ns"] = time.perf_counter_ns()
        write_json(d / "meta.json", meta)
        self.events.put(("session_ended", str(d)))

    def run_live(self, capture_ok: bool = True) -> bool:
        """Vrai quand le scénario marqué a vraiment commencé : premier tir après l'appui sur le
        raccourci (le compte à rebours d'Aim Lab est passé), et cibles qui bougent à l'écran.
        Une fois commencé, le reste jusqu'à la fin du scénario."""
        ro = self.run_open
        if not ro:
            return False
        if ro.get("live"):
            return True
        start = ro["start_ns"]
        clicked = self.last_click_ns > start
        seen = self.activity_ns.value > start
        if clicked and (seen or not capture_ok):
            ro["live"] = True
        return bool(ro.get("live"))

    def set_run_info(self, idx: int, scenario: str, stats: dict) -> None:
        with self.lock:
            if 0 <= idx < len(self.runs):
                self.runs[idx]["scenario"] = scenario
                self.runs[idx]["stats"] = stats
                self._save_runs()

    def _save_runs(self) -> None:
        d = self.session_dir or self.last_dir
        if d is not None:
            runs = list(self.runs)
            if self.run_open is not None:
                runs = runs + [dict(self.run_open)]
            write_json(d / "runs.json", runs)
