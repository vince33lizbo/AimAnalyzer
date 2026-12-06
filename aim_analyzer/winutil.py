"""Petits outils Windows : quel programme est au premier plan, Aim Lab tourne-t-il ?"""
from __future__ import annotations

import os
from typing import Iterable, Optional

import psutil

IS_WINDOWS = os.name == "nt"

if IS_WINDOWS:
    import ctypes
    import ctypes.wintypes as wt

    _user32 = ctypes.WinDLL("user32", use_last_error=True)
    _user32.GetForegroundWindow.restype = wt.HWND
    _user32.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
    _user32.GetWindowThreadProcessId.restype = wt.DWORD
    _user32.GetWindowRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
    _user32.GetSystemMetrics.argtypes = [ctypes.c_int]

    def set_dpi_aware() -> None:
        """Évite que Windows « mette à l'échelle » les coordonnées d'écran."""
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            try:
                _user32.SetProcessDPIAware()
            except Exception:
                pass

    def foreground_pid() -> Optional[int]:
        hwnd = _user32.GetForegroundWindow()
        if not hwnd:
            return None
        pid = wt.DWORD()
        _user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        return int(pid.value) or None

    def screen_size() -> tuple[int, int]:
        return int(_user32.GetSystemMetrics(0)), int(_user32.GetSystemMetrics(1))

    def enable_high_res_timer() -> None:
        try:
            ctypes.windll.winmm.timeBeginPeriod(1)
        except Exception:
            pass
else:  # pour les tests hors Windows
    def set_dpi_aware() -> None:
        pass

    def foreground_pid() -> Optional[int]:
        return None

    def screen_size() -> tuple[int, int]:
        return 1920, 1080

    def enable_high_res_timer() -> None:
        pass


def find_process(names: Iterable[str]) -> Optional[int]:
    wanted = {n.lower() for n in names}
    for p in psutil.process_iter(["name"]):
        try:
            if (p.info.get("name") or "").lower() in wanted:
                return p.pid
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue
    return None


def pid_alive(pid: Optional[int]) -> bool:
    if not pid:
        return False
    try:
        return psutil.pid_exists(pid) and psutil.Process(pid).is_running()
    except Exception:
        return False
