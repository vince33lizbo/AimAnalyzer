"""Vérifie que la protection anti-ban bloque aussi les démarrages manuels."""
from __future__ import annotations

import os
import queue
import sys
import tempfile
from pathlib import Path

os.environ["AIM_ANALYZER_HOME"] = tempfile.mkdtemp()
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aim_analyzer import winutil  # noqa: E402
from aim_analyzer.config import Settings  # noqa: E402
from aim_analyzer.recorder import Recorder  # noqa: E402

ok = True
s = Settings()

# 1) jeu protégé déjà repéré : le bouton « Démarrer à la main » ne doit rien lancer
rec = Recorder(s, queue.Queue())
rec.game_running = True
ok &= rec.begin_session() is False and rec.session_dir is None
# le raccourci est ignoré aussi
rec.focused = True
rec._on_hotkey(1)
ok &= rec.run_open is None

# 2) jeu lancé il y a moins d'1,5 s (pas encore vu par la surveillance) : bloqué quand même
rec = Recorder(s, queue.Queue())
orig = winutil.find_process
winutil.find_process = lambda names: 1234 if any(n == "VALORANT-Win64-Shipping.exe" for n in names) else None
try:
    ok &= rec.begin_session() is False and rec.session_dir is None
finally:
    winutil.find_process = orig

# 3) aucun jeu : la session démarre normalement
rec = Recorder(s, queue.Queue())
winutil.find_process = lambda names: None
try:
    ok &= rec.begin_session() is True and rec.session_dir is not None
    rec.end_session()
finally:
    winutil.find_process = orig

print("ANTI-BAN :", "OK" if ok else "ÉCHEC")
sys.exit(0 if ok else 1)
