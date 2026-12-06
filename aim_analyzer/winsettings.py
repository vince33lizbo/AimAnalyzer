"""Réglage Windows 11 : limite de la souris pour les logiciels en arrière-plan.

Depuis 2023, Windows 11 regroupe les mouvements de souris envoyés aux
logiciels en arrière-plan et ne les transmet qu'environ 125 fois par seconde
(au lieu de 1000). Les mouvements restent complets, mais avec 8 fois moins de
détails dans le temps. Ce réglage (HKCU\\Control Panel\\Mouse,
RawMouseThrottleEnabled) le désactive. Il faut redémarrer le PC pour qu'il
s'applique. Réversible à tout moment.
"""
from __future__ import annotations

import os

KEY = r"Control Panel\Mouse"
NAME = "RawMouseThrottleEnabled"


def throttle_state() -> str:
    """'on' (limite active, défaut de Windows 11), 'off' (désactivée) ou 'unknown'."""
    if os.name != "nt":
        return "unknown"
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY) as k:
            v, _ = winreg.QueryValueEx(k, NAME)
            return "off" if int(v) == 0 else "on"
    except FileNotFoundError:
        return "on"
    except Exception:
        return "unknown"


def set_throttle(enabled: bool) -> bool:
    if os.name != "nt":
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY, 0, winreg.KEY_SET_VALUE) as k:
            winreg.SetValueEx(k, NAME, 0, winreg.REG_DWORD, 1 if enabled else 0)
        return True
    except Exception:
        return False
