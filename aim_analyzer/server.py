"""Petit serveur local (127.0.0.1 uniquement) pour afficher la centrale et les
rapports dans une fenêtre d'appli, avec mise à jour automatique."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

from .config import data_dir, sessions_dir

RELOAD_JS = """
<script>
(function(){
  var key='scroll:'+location.pathname;
  try{var y=sessionStorage.getItem(key); if(y) window.scrollTo(0, parseInt(y,10));}catch(e){}
  var v=null;
  function poll(){
    fetch('/version',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
      if(v===null){v=d.v;} else if(d.v!==v){
        try{sessionStorage.setItem(key, String(window.scrollY));}catch(e){}
        location.reload();
      }
    }).catch(function(){});
  }
  setInterval(poll, 2000); poll();
})();
</script>
"""


class Hub:
    """Garde la version des données et fabrique les pages à la demande."""

    def __init__(self, settings, current_session_fn):
        self.settings = settings
        self.current_session_fn = current_session_fn
        self.version = 1
        self.lock = threading.Lock()
        self._cache = {}
        self.port = None

    def bump(self):
        with self.lock:
            self.version += 1
            self._cache.clear()

    def centrale_html(self) -> str:
        with self.lock:
            v = self.version
            if self._cache.get("centrale_v") == v:
                return self._cache["centrale"]
        from .report import build_centrale
        page = build_centrale(self.current_session_fn())
        page = page.replace("</body>", RELOAD_JS + "</body>")
        with self.lock:
            self._cache["centrale"] = page
            self._cache["centrale_v"] = v
        return page


def news_html() -> str:
    """Page « Nouveautés » : notes de la dernière mise à jour."""
    import html as _h
    from .report import CSS
    from .storage import read_json
    info = read_json(data_dir() / "derniere_mise_a_jour.json", {}) or {}
    notes = info.get("notes") or "Pas de notes pour cette version."
    body = []
    for line in notes.splitlines():
        t = line.strip()
        if not t:
            continue
        if t.startswith("#"):
            body.append(f"<h2>{_h.escape(t.lstrip('#').strip())}</h2>")
        elif t.startswith(("-", "*", "•")):
            body.append(f"<li>{_h.escape(t.lstrip('-*• ').strip())}</li>")
        else:
            body.append(f"<p>{_h.escape(t)}</p>")
    html_body = "".join(body).replace("</h2><li>", "</h2><ul><li>")
    return (f"<!doctype html><html lang='fr'><head><meta charset='utf-8'><title>Nouveautés</title>"
            f"<style>{CSS}</style></head><body><main><h1>Nouveautés — v{_h.escape(str(info.get('version', '')))}</h1>"
            f"<p class='sub'>Mise à jour depuis la v{_h.escape(str(info.get('from', '?')))}.</p>"
            f"<div class='card'>{html_body}</div><p><a href='/centrale'>← Centrale</a></p></main></body></html>")


def _handler(hub: Hub):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code, body: bytes, ctype="text/html; charset=utf-8"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            p = unquote(self.path.split("?")[0])
            try:
                if p == "/version":
                    self._send(200, json.dumps({"v": hub.version}).encode(), "application/json")
                elif p in ("/", "/centrale"):
                    self._send(200, hub.centrale_html().encode("utf-8"))
                elif p == "/nouveautes":
                    self._send(200, news_html().encode("utf-8"))
                elif p.startswith("/report/"):
                    name = p[len("/report/"):].strip("/")
                    f = sessions_dir() / name / "report.html"
                    if "/" in name or "\\" in name or ".." in name or not f.exists():
                        self._send(404, "Rapport introuvable".encode("utf-8"))
                        return
                    html = f.read_text(encoding="utf-8")
                    html = html.replace("<main>", "<main><p><a href='/centrale'>← Centrale</a></p>", 1)
                    self._send(200, html.replace("</body>", RELOAD_JS + "</body>").encode("utf-8"))
                else:
                    self._send(404, b"404")
            except Exception as e:  # pragma: no cover
                import traceback
                self._send(500, ("Erreur : " + traceback.format_exc()).encode("utf-8"))
    return H


def start_server(hub: Hub) -> int:
    srv = ThreadingHTTPServer(("127.0.0.1", 0), _handler(hub))
    hub.port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return hub.port


def _edge_path() -> str | None:
    cands = [
        os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%LocalAppData%\Microsoft\Edge\Application\msedge.exe"),
    ]
    for c in cands:
        if c and os.path.exists(c):
            return c
    return shutil.which("msedge")


def open_app_window(url: str, size=(1150, 950)) -> None:
    """Ouvre une page dans une fenêtre d'appli (Edge en mode application :
    pas d'onglets ni de barre d'adresse). Repli : navigateur par défaut."""
    edge = _edge_path() if os.name == "nt" else None
    if edge:
        prof = data_dir() / "fenetre"
        prof.mkdir(exist_ok=True)
        try:
            subprocess.Popen([edge, f"--app={url}", f"--window-size={size[0]},{size[1]}",
                              f"--user-data-dir={prof}", "--no-first-run", "--no-default-browser-check",
                              "--disable-features=Translate"],
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            return
        except Exception:
            pass
    webbrowser.open(url)
