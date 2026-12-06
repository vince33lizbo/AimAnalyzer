"""Point d'entrée de l'appli."""
from __future__ import annotations

import multiprocessing as mp
import sys
import traceback


def selftest(out_path: str) -> int:
    """Vérification automatique du .exe (utilisée lors de sa fabrication)."""
    lines = []
    code = 0
    try:
        import numpy as np
        from .capture import TargetDetector
        from .config import Settings
        from dataclasses import asdict
        img = np.zeros((1080, 1920, 3), np.uint8)
        img[520:561, 940:981, 2] = 230
        b = TargetDetector(asdict(Settings()), 1920, 1080).detect(img)
        lines.append(f"detection: {b.tolist()}")
        assert len(b) == 1
        from . import analysis, diagnosis, history, report, recorder, gui  # noqa: F401
        lines.append("imports: ok")
        from .winutil import IS_WINDOWS
        if IS_WINDOWS:
            import time
            from .rawinput import RawInputListener
            li = RawInputListener(lambda *a: None, lambda *a: None, lambda *a: None)
            li.start()
            lines.append(f"rawinput: {'erreur ' + li.error if li.error else 'ok'}")
            time.sleep(0.3)
            li.stop()
            # le processus de capture doit pouvoir démarrer depuis le .exe
            import json
            import multiprocessing as mp
            import os
            import tempfile
            from .capture import capture_main
            tmp = tempfile.mkdtemp()
            fpath, spath = os.path.join(tmp, "frames.bin"), os.path.join(tmp, "status.json")
            stop, flag = mp.Event(), mp.Value("b", 1)
            pr = mp.Process(target=capture_main, args=(fpath, spath, asdict(Settings()), stop, flag), daemon=True)
            pr.start()
            st = {}
            for _ in range(60):
                time.sleep(0.25)
                if os.path.exists(spath):
                    try:
                        st = json.load(open(spath, encoding="utf-8"))
                    except Exception:
                        continue
                    if st.get("state") in ("ok", "erreur"):
                        break
            time.sleep(1.5)
            stop.set()
            pr.join(5)
            n = os.path.getsize(fpath) if os.path.exists(fpath) else -1
            lines.append(f"capture: {st.get('state')} backend={st.get('backend')} bytes={n} "
                         f"err={(st.get('error') or '')[-300:]}")
            if not st:
                raise RuntimeError("le processus de capture ne démarre pas")
        lines.append("SELFTEST OK")
    except Exception:
        import traceback
        lines.append(traceback.format_exc())
        code = 1
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    return code


def main() -> None:
    mp.freeze_support()  # indispensable pour le .exe (processus de capture)
    if len(sys.argv) >= 3 and sys.argv[1] == "--selftest":
        sys.exit(selftest(sys.argv[2]))
    from .winutil import enable_high_res_timer, set_dpi_aware

    set_dpi_aware()
    enable_high_res_timer()
    try:
        from .gui import App
        App().run()
    except Exception:
        err = traceback.format_exc()
        try:
            from .gui import log
            log(err)
        except Exception:
            pass
        try:
            import tkinter.messagebox as mb
            mb.showerror("Aim Analyzer", "Erreur au démarrage :\n\n" + err[-1500:])
        except Exception:
            print(err, file=sys.stderr)
        raise


if __name__ == "__main__":
    main()
