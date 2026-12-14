"""Réglages de l'appli et emplacements des fichiers.

Tout est stocké en local dans %LOCALAPPDATA%\\AimAnalyzer (Windows)
ou ~/.aim_analyzer (autres systèmes, pour les tests).
"""
from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path


def data_dir() -> Path:
    base = os.environ.get("AIM_ANALYZER_HOME")
    if base:
        p = Path(base)
    elif os.name == "nt":
        p = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "AimAnalyzer"
    else:
        p = Path.home() / ".aim_analyzer"
    p.mkdir(parents=True, exist_ok=True)
    (p / "sessions").mkdir(exist_ok=True)
    return p


def sessions_dir() -> Path:
    return data_dir() / "sessions"


PROTECTED_GAMES = [
    # Riot (Vanguard)
    "VALORANT-Win64-Shipping.exe", "League of Legends.exe",
    # Epic / EasyAntiCheat
    "FortniteClient-Win64-Shipping.exe", "FortniteClient-Win64-Shipping_EAC.exe",
    "FortniteClient-Win64-Shipping_EAC_EOS.exe", "FortniteClient-Win64-Shipping_BE.exe",
    "EasyAntiCheat.exe", "EasyAntiCheat_EOS.exe", "start_protected_game.exe",
    # BattlEye
    "BEService.exe", "BEService_x64.exe",
    # Call of Duty (Ricochet)
    "cod.exe", "cod23-cod.exe", "cod24-cod.exe", "cod25-cod.exe", "ModernWarfare.exe", "BlackOps6.exe",
    # Battlefield (Javelin)
    "bf6.exe", "BF6.exe", "bf2042.exe", "BF2042.exe",
    # Marvel Rivals, Overwatch, Apex, CS2, Rainbow Six, PUBG, The Finals, Deadlock, Tarkov, Rust
    "Marvel-Win64-Shipping.exe", "Overwatch.exe", "r5apex.exe", "r5apex_dx12.exe", "cs2.exe",
    "RainbowSix.exe", "RainbowSix_BE.exe", "RainbowSix_Vulkan.exe", "TslGame.exe", "Discovery.exe",
    "project8.exe", "EscapeFromTarkov.exe", "RustClient.exe", "FragPunk.exe",
    # FACEIT (client de partie)
    "faceit-ac-client.exe",
]

SCENARIOS = [
    "Gridshot",
    "Strafetrack",
    "Sixshot",
    "Spidershot",
    "Microshot",
    "Circletrack",
    "Motionshot",
    "Autre (flick)",
    "Autre (tracking)",
]

# Scénarios analysés comme du tracking (suivi continu). Les autres = flicks.
TRACKING_SCENARIOS = {"Strafetrack", "Circletrack", "Autre (tracking)"}


# Raccourcis proposés : code de touche virtuelle -> nom, et position physique (scancode)
HOTKEY_NAMES = {0x4A: "J", 0x4B: "K", 0x48: "H", 0x47: "G",
                0x75: "F6", 0x76: "F7", 0x77: "F8", 0x78: "F9", 0x79: "F10"}
HOTKEY_SCANCODES = {0x75: 0x40, 0x76: 0x41, 0x77: 0x42, 0x78: 0x43, 0x79: 0x44,
                    0x4A: 0x24, 0x4B: 0x25, 0x48: 0x23, 0x47: 0x22}


def hotkey_matcher(*vks: int):
    """Renvoie une fonction (vk, scancode, e0) -> vrai si la touche est l'un des raccourcis.
    Une touche est reconnue par son code ou par sa position physique sur le clavier."""
    vk_set = {v for v in vks if v}
    scan_set = {HOTKEY_SCANCODES[v] for v in vk_set if v in HOTKEY_SCANCODES}

    def match(vk: int, scan: int, e0: bool = False) -> bool:
        return vk in vk_set or (scan in scan_set and not e0)
    return match


@dataclass
class Settings:
    # Matériel / jeu
    dpi: int = 800
    polling_hz: int = 1000
    aimlab_sens: float = 1.4
    fov: float = 70.0
    screen_w: int = 1920
    screen_h: int = 1080

    # Détection d'Aim Lab
    process_names: list = field(default_factory=lambda: ["AimLab_tb.exe", "AimLab.exe"])

    # Jeux protégés par un anti-triche : quand l'un d'eux tourne, Aim Analyzer
    # se met en pause complète (aucune lecture souris/clavier, aucune capture,
    # aucun affichage par-dessus le jeu, aucune mise à jour).
    protected_games: list = field(default_factory=lambda: list(PROTECTED_GAMES))

    # Raccourci début / fin de scénario (code de touche virtuelle Windows, J = 0x4A).
    # Pris en compte seulement quand Aim Lab est au premier plan.
    hotkey_vk: int = 0x4A
    hotkey_name: str = "J"
    hk_v2: bool = True  # raccourci passé de F9 à J (déc. 2026)
    # Second raccourci accepté en plus du principal (F9 = l'ancien raccourci, 0 = aucun)
    hotkey_alt_vk: int = 0x78

    # Détection de la cible rouge (HSV OpenCV : teinte 0-180)
    red_hue_low: int = 10       # rouge = teinte <= red_hue_low ...
    red_hue_high: int = 170     # ... ou teinte >= red_hue_high
    red_sat_min: int = 120
    red_val_min: int = 70
    min_target_area_px: int = 40  # aire minimale (pixels pleine résolution)
    capture_stride: int = 2       # 2 = analyse 1 pixel sur 2 (auto-ajusté)
    max_capture_fps: int = 240

    # Zones d'écran à ignorer (éléments rouges fixes de l'interface), en
    # coordonnées relatives au centre : [x0, y0, x1, y1]
    ignore_zones: list = field(default_factory=list)

    # Échelle mesurée : pixels d'écran (près du centre) par unité de souris.
    # 0 = pas encore mesurée (mesurée automatiquement aux premières sessions).
    px_per_count: float = 0.0
    px_per_count_samples: int = 0
    # Focale de la caméra du jeu en pixels (mesurée) -> donne le vrai FOV
    focal_px: float = 0.0

    # Calibrage au repos (tremblement de base, en unités souris RMS)
    rest_jitter_counts: float = 0.0
    rest_tremor_peak_hz: float = 0.0
    calibrated: bool = False

    def hotkey_label(self) -> str:
        """Texte affiché pour le raccourci, ex. « J (ou F9) »."""
        alt = HOTKEY_NAMES.get(self.hotkey_alt_vk or 0)
        if alt and self.hotkey_alt_vk != self.hotkey_vk:
            return f"{self.hotkey_name} (ou {alt})"
        return self.hotkey_name

    def save(self) -> None:
        path = data_dir() / "settings.json"
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(asdict(self), indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(path)

    @classmethod
    def load(cls) -> "Settings":
        path = data_dir() / "settings.json"
        s = cls()
        if path.exists():
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                for k, v in raw.items():
                    if hasattr(s, k):
                        setattr(s, k, v)
                if not raw.get("hk_v2") and raw.get("hotkey_name") == "F9":
                    s.hotkey_vk, s.hotkey_name = 0x4A, "J"
                s.hk_v2 = True
                # complète la liste des jeux protégés avec les nouveaux noms connus
                s.protected_games = sorted(set(s.protected_games) | set(PROTECTED_GAMES), key=str.lower)
                # les zones fixes sont repérées session par session (jamais mémorisées)
                s.ignore_zones = []
            except Exception:
                pass
        return s

    def update_scale(self, new_value: float, n_samples: int) -> None:
        """Moyenne pondérée de l'échelle mesurée au fil des sessions."""
        if new_value <= 0 or n_samples <= 0:
            return
        if self.px_per_count <= 0:
            self.px_per_count = new_value
            self.px_per_count_samples = n_samples
            return
        w_old = min(self.px_per_count_samples, 20000)
        total = w_old + n_samples
        self.px_per_count = (self.px_per_count * w_old + new_value * n_samples) / total
        self.px_per_count_samples = total
