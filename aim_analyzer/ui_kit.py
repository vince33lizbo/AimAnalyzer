"""Petits composants d'interface au style Apple (mode sombre) pour Tkinter.

- Couleurs « système » d'Apple en mode sombre (fond noir, cartes #1C1C1E, bleu #0A84FF…).
- Coins arrondis lissés : dessinés avec Pillow (image suréchantillonnée puis réduite),
  avec repli sur un polygone Tk si Pillow n'est pas disponible.
"""
from __future__ import annotations

import tkinter as tk

# Palette Apple (mode sombre). Jamais de rouge vif : c'est la couleur des cibles d'Aim Lab.
BG = "#000000"
SURF = "#1c1c1e"      # secondarySystemBackground
SURF2 = "#2c2c2e"     # tertiarySystemBackground
SURF3 = "#3a3a3c"
LINE = "#38383a"      # separator
INK = "#ffffff"
INK2 = "#98989f"      # secondaryLabel
INK3 = "#636366"      # tertiaryLabel
ACCENT = "#0a84ff"    # systemBlue
ACCENT_HI = "#409cff"
ACCENT_LO = "#0071e3"
GOOD = "#30d158"      # systemGreen
WARN = "#ff9f0a"      # systemOrange
PAUSE = "#bf5af2"     # systemPurple
INDIGO = "#5e5ce6"
TEAL = "#40c8e0"
GRAY = "#8e8e93"

_cache: dict = {}


def _hex(c: str):
    c = c.lstrip("#")
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def round_image(w: int, h: int, r: int, fill: str, bg: str):
    """Image d'un rectangle arrondi lissé (None si Pillow est absent)."""
    w, h = max(int(w), 2), max(int(h), 2)
    key = (w, h, r, fill, bg)
    if key in _cache:
        return _cache[key]
    try:
        from PIL import Image, ImageDraw, ImageTk
    except Exception:
        return None
    s = 4
    im = Image.new("RGB", (w * s, h * s), _hex(bg))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, w * s - 1, h * s - 1), radius=r * s, fill=_hex(fill))
    im = im.resize((w, h), Image.LANCZOS)
    try:
        ph = ImageTk.PhotoImage(im)
    except Exception:
        return None
    if len(_cache) > 300:
        _cache.clear()
    _cache[key] = ph
    return ph


def draw_round(cv: tk.Canvas, w: int, h: int, r: int, fill: str, bg: str, tag="bgshape"):
    cv.delete(tag)
    img = round_image(w, h, r, fill, bg)
    if img is not None:
        cv.create_image(0, 0, image=img, anchor="nw", tags=tag)
    else:
        x1, y1, x2, y2 = 0, 0, w - 1, h - 1
        pts = [x1 + r, y1, x2 - r, y1, x2, y1, x2, y1 + r, x2, y2 - r, x2, y2, x2 - r, y2,
               x1 + r, y2, x1, y2, x1, y2 - r, x1, y1 + r, x1, y1]
        cv.create_polygon(pts, smooth=True, fill=fill, outline="", tags=tag)
    cv.tag_lower(tag)


class Card(tk.Canvas):
    """Carte aux coins arrondis. Mettre le contenu dans `card.body` (un tk.Frame)."""

    def __init__(self, parent, bg_parent=BG, fill=SURF, radius=14, pad=(18, 16)):
        super().__init__(parent, bg=bg_parent, highlightthickness=0, bd=0, height=40)
        self.fill, self.radius, self.bgp = fill, radius, bg_parent
        self.padx, self.pady = pad
        self.body = tk.Frame(self, bg=fill)
        self._win = self.create_window(self.padx, self.pady, window=self.body, anchor="nw")
        self.bind("<Configure>", self._redraw)
        self.body.bind("<Configure>", self._fit)

    def _fit(self, _e=None):
        h = self.body.winfo_reqheight() + 2 * self.pady
        if int(float(self.cget("height"))) != h:
            self.configure(height=h)
        self._redraw()

    def _redraw(self, _e=None):
        w, h = self.winfo_width(), self.winfo_height()
        if w < 4:
            return
        self.itemconfigure(self._win, width=max(w - 2 * self.padx, 10))
        draw_round(self, w, h, self.radius, self.fill, self.bgp)

    def set_fill(self, fill: str):
        self.fill = fill
        self.body.configure(bg=fill)
        self._redraw()


class PillButton(tk.Canvas):
    """Bouton arrondi façon Apple. kind = 'filled' (bleu), 'tinted' (gris, texte bleu) ou 'plain'."""

    def __init__(self, parent, text="", command=None, kind="tinted", bg_parent=SURF, font=None,
                 height=36, radius=10, width=None, padx=16):
        super().__init__(parent, bg=bg_parent, highlightthickness=0, bd=0, height=height,
                         cursor="hand2")
        self.kind, self.command, self.bgp = kind, command, bg_parent
        self.radius, self.padx_, self.h = radius, padx, height
        self.font = font or ("Segoe UI", 10)
        self._text = text
        self._hover = self._down = False
        self._fixed_w = width
        self._tid = self.create_text(0, height // 2, text=text, font=self.font, anchor="center")
        self._autosize()
        self.bind("<Configure>", lambda e: self._redraw())
        self.bind("<Enter>", lambda e: self._state(hover=True))
        self.bind("<Leave>", lambda e: self._state(hover=False, down=False))
        self.bind("<ButtonPress-1>", lambda e: self._state(down=True))
        self.bind("<ButtonRelease-1>", self._release)

    def _autosize(self):
        if self._fixed_w == "fill":
            return
        if self._fixed_w:
            tk.Canvas.configure(self, width=self._fixed_w)
            return
        bb = self.bbox(self._tid)
        tw = (bb[2] - bb[0]) if bb else 80
        tk.Canvas.configure(self, width=tw + 2 * self.padx_)

    def _colors(self):
        if self.kind == "filled":
            base, fg = ACCENT, INK
            fill = ACCENT_LO if self._down else (ACCENT_HI if self._hover else base)
        elif self.kind == "plain":
            fill, fg = self.bgp, (INK if self._hover else INK2)
        else:
            fg = ACCENT_HI if self._hover else ACCENT
            fill = SURF3 if self._down else ("#353538" if self._hover else SURF2)
        return fill, fg

    def _redraw(self):
        w, h = self.winfo_width(), self.winfo_height()
        if w < 4:
            return
        fill, fg = self._colors()
        if self.kind == "plain":
            self.delete("bgshape")
        else:
            draw_round(self, w, h, self.radius, fill, self.bgp)
        self.coords(self._tid, w // 2, h // 2)
        self.itemconfigure(self._tid, fill=fg)

    def _state(self, hover=None, down=None):
        if hover is not None:
            self._hover = hover
        if down is not None:
            self._down = down
        self._redraw()

    def _release(self, e):
        was = self._down
        self._state(down=False)
        if was and 0 <= e.x <= self.winfo_width() and 0 <= e.y <= self.winfo_height() and self.command:
            self.command()

    def configure(self, cnf=None, **kw):  # accepte text=… comme un bouton Tk
        if "text" in kw:
            self._text = kw.pop("text")
            self.itemconfigure(self._tid, text=self._text)
            self._autosize()
            self._redraw()
        if cnf or kw:
            return tk.Canvas.configure(self, cnf, **kw)

    config = configure


class GroupedList:
    """Liste groupée façon Réglages d'Apple : icône colorée, titre, sous-titre, chevron."""

    def __init__(self, parent, font_family="Segoe UI", icon_font=None):
        self.card = Card(parent, pad=(0, 6), radius=14)
        self.F = font_family
        self.icon_font = icon_font
        self.rows = 0

    def pack(self, **kw):
        self.card.pack(**kw)

    def add(self, title, subtitle, color, glyph, command):
        body = self.card.body
        if self.rows:
            sep = tk.Frame(body, bg=SURF, height=1)
            sep.pack(fill="x")
            tk.Frame(sep, bg=LINE, height=1).place(x=62, y=0, relwidth=1.0)
        self.rows += 1
        row = tk.Frame(body, bg=SURF, cursor="hand2")
        row.pack(fill="x")
        ic = tk.Canvas(row, width=30, height=30, bg=SURF, highlightthickness=0, cursor="hand2")
        ic.pack(side="left", padx=(16, 14), pady=10)
        draw_round(ic, 30, 30, 8, color, SURF)
        ic.create_text(15, 15, text=glyph, fill="white",
                       font=(self.icon_font or self.F, 12 if self.icon_font else 11, "bold" if not self.icon_font else "normal"))
        txt = tk.Frame(row, bg=SURF, cursor="hand2")
        txt.pack(side="left", fill="x", expand=True, pady=8)
        t = tk.Label(txt, text=title, bg=SURF, fg=INK, font=(self.F, 10), anchor="w", cursor="hand2")
        t.pack(fill="x")
        s = tk.Label(txt, text=subtitle, bg=SURF, fg=INK2, font=(self.F, 9), anchor="w", cursor="hand2")
        s.pack(fill="x")
        ch = tk.Label(row, text="›", bg=SURF, fg=INK3, font=(self.F, 16), cursor="hand2")
        ch.pack(side="right", padx=(8, 16))
        parts = (row, txt, t, s, ch)

        def press(on):
            col = SURF2 if on else SURF
            for p in parts:
                p.configure(bg=col)
            ic.configure(bg=col)
            draw_round(ic, 30, 30, 8, color, col)

        def hover(on):
            ch.configure(fg=INK2 if on else INK3)

        for p in parts + (ic,):
            p.bind("<Enter>", lambda e: hover(True))
            p.bind("<Leave>", lambda e: (hover(False), press(False)))
            p.bind("<ButtonPress-1>", lambda e: press(True))
            p.bind("<ButtonRelease-1>", lambda e: (press(False), command()))
