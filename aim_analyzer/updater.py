"""Mise à jour automatique depuis GitHub.

Au démarrage (et toutes les 30 min quand aucune session n'est en cours),
l'appli regarde s'il existe une version plus récente sur la page Releases.
Si oui, elle la télécharge à côté d'elle, remplace son propre .exe et se
relance. Windows autorise à renommer un programme en cours d'exécution :
l'ancien .exe devient AimAnalyzer.old.exe, supprimé au lancement suivant.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

REPO = "vince33lizbo/AimAnalyzer"
API = f"https://api.github.com/repos/{REPO}/releases/latest"


def current_version() -> str:
    try:
        from ._build import VERSION
        return VERSION
    except Exception:
        return "0.0.0"


def _vtuple(v: str):
    v = v.strip().lstrip("vV")
    out = []
    for p in v.split("."):
        try:
            out.append(int(p))
        except ValueError:
            out.append(0)
    return tuple(out)


def is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False)) and os.name == "nt"


def exe_path() -> Path:
    return Path(sys.executable).resolve()


def cleanup_old() -> None:
    if not is_frozen():
        return
    d = exe_path().parent
    for f in d.glob("AimAnalyzer.old*.exe"):
        try:
            f.unlink()
        except Exception:
            pass
    for f in d.glob("AimAnalyzer.update*.tmp"):
        try:
            f.unlink()
        except Exception:
            pass


def check_latest(timeout: float = 8.0) -> dict | None:
    """{'version', 'url', 'size'} si une version plus récente existe, sinon None."""
    req = urllib.request.Request(API, headers={"User-Agent": "AimAnalyzer", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = json.loads(r.read().decode("utf-8"))
    tag = data.get("tag_name") or ""
    if _vtuple(tag) <= _vtuple(current_version()):
        return None
    for a in data.get("assets") or []:
        if a.get("name", "").lower() == "aimanalyzer.exe":
            return {"version": tag.lstrip("vV"), "url": a["browser_download_url"], "size": int(a.get("size") or 0),
                    "notes": data.get("body") or "", "from": current_version()}
    return None


def download_and_install(info: dict, log=lambda m: None) -> bool:
    """Télécharge la nouvelle version et remplace le .exe actuel. Renvoie True
    si l'appli doit se relancer (le nouvel .exe est en place)."""
    if not is_frozen():
        return False
    exe = exe_path()
    d = exe.parent
    tmp = d / f"AimAnalyzer.update{int(time.time())}.tmp"
    req = urllib.request.Request(info["url"], headers={"User-Agent": "AimAnalyzer"})
    with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
    size = tmp.stat().st_size
    if info.get("size") and size != info["size"]:
        tmp.unlink(missing_ok=True)
        log(f"mise à jour : taille incorrecte ({size} au lieu de {info['size']})")
        return False
    with open(tmp, "rb") as f:
        if f.read(2) != b"MZ":
            tmp.unlink(missing_ok=True)
            log("mise à jour : fichier téléchargé invalide")
            return False
    old = d / "AimAnalyzer.old.exe"
    if old.exists():
        try:
            old.unlink()
        except Exception:
            old = d / f"AimAnalyzer.old{int(time.time())}.exe"
    os.replace(exe, old)          # renommer un .exe en cours d'exécution est permis
    try:
        os.replace(tmp, exe)
    except Exception:
        os.replace(old, exe)      # retour en arrière
        raise
    log(f"mise à jour installée : {current_version()} -> {info['version']}")
    try:
        from .config import data_dir
        from .storage import write_json
        write_json(data_dir() / "derniere_mise_a_jour.json", info)
    except Exception:
        pass
    return True


def relaunch(args: list) -> None:
    flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    env = os.environ.copy()
    env["PYINSTALLER_RESET_ENVIRONMENT"] = "1"  # nouvelle instance indépendante
    for k in list(env):
        if k.startswith("_PYI") or k.startswith("_MEI"):
            env.pop(k, None)
    subprocess.Popen([str(exe_path())] + args, close_fds=True, creationflags=flags, env=env)
