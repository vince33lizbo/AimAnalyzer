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

# 4) mise à jour au démarrage : l'enregistreur (donc la séance) attend la 1re vérification,
#    et n'est pas lancé tant qu'une mise à jour est en cours (bug : restée en v1.0.6 car la
#    séance démarrait avec Aim Lab déjà ouvert et la mise à jour attendait sa fin)
import threading  # noqa: E402
import time  # noqa: E402
try:
    from aim_analyzer import gui  # noqa: E402

    class FakeRoot:
        def __init__(self):
            self.calls = []

        def after(self, ms, fn):
            self.calls.append(fn)

    app = gui.App.__new__(gui.App)
    app.root = FakeRoot()
    started = []
    app.rec = type("R", (), {"start": lambda self_: started.append(1)})()
    app._rec_wait_t0 = time.time()
    app._pending_update, app._updating, app._first_check = None, False, threading.Event()
    app._start_recorder_when_ready()
    ok &= not started and len(app.root.calls) == 1          # vérification pas encore faite : on attend
    app._pending_update = {"version": "9.9.9"}
    app._first_check.set()
    app._start_recorder_when_ready()
    ok &= not started                                        # mise à jour trouvée : on attend son installation
    app._pending_update, app._updating = None, False         # installation ratée : on démarre quand même
    app._start_recorder_when_ready()
    ok &= started == [1]
    print("mise à jour avant la séance :", "OK" if started == [1] else "ÉCHEC")
except ImportError as e:  # pas de tkinter sur cette machine
    print("test mise à jour ignoré :", e)

print("ANTI-BAN :", "OK" if ok else "ÉCHEC")
sys.exit(0 if ok else 1)
