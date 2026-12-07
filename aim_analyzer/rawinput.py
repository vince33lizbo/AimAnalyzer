"""Lecture brute de la souris et du clavier sous Windows (Raw Input).

Raw Input donne les déplacements exacts du capteur (unités souris, sans
accélération ni arrondi de Windows), à la fréquence réelle de la souris
(1000 Hz pour une Superlight). Chaque événement est horodaté avec
QueryPerformanceCounter dès sa réception.

Seules les touches de déplacement (position WASD/ZQSD) et le raccourci
de début/fin de scénario sont transmis : aucune autre touche n'est lue.
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import threading
import time
from typing import Callable, Optional

from .storage import MOVE_KEYS

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

WM_INPUT = 0x00FF
WM_QUIT = 0x0012
WM_CLOSE = 0x0010
RIM_TYPEMOUSE = 0
RIM_TYPEKEYBOARD = 1
RIDEV_INPUTSINK = 0x00000100
RIDEV_REMOVE = 0x00000001
RID_INPUT = 0x10000003
RI_KEY_BREAK = 0x01
MOUSE_MOVE_ABSOLUTE = 0x01
HWND_MESSAGE = wt.HWND(-3)

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)


# position physique des touches proposées comme raccourci
HOTKEY_SCANCODES = {0x75: 0x40, 0x76: 0x41, 0x77: 0x42, 0x78: 0x43, 0x79: 0x44,
                    0x4A: 0x24, 0x4B: 0x25, 0x48: 0x23, 0x47: 0x22}


class RAWINPUTDEVICE(ctypes.Structure):
    _fields_ = [("usUsagePage", wt.USHORT), ("usUsage", wt.USHORT),
                ("dwFlags", wt.DWORD), ("hwndTarget", wt.HWND)]


class RAWINPUTHEADER(ctypes.Structure):
    _fields_ = [("dwType", wt.DWORD), ("dwSize", wt.DWORD),
                ("hDevice", wt.HANDLE), ("wParam", wt.WPARAM)]


class _BTNS(ctypes.Structure):
    _fields_ = [("usButtonFlags", wt.USHORT), ("usButtonData", wt.USHORT)]


class _BTN_UNION(ctypes.Union):
    _anonymous_ = ("s",)
    _fields_ = [("ulButtons", wt.ULONG), ("s", _BTNS)]


class RAWMOUSE(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [("usFlags", wt.USHORT), ("u", _BTN_UNION), ("ulRawButtons", wt.ULONG),
                ("lLastX", wt.LONG), ("lLastY", wt.LONG), ("ulExtraInformation", wt.ULONG)]


class RAWKEYBOARD(ctypes.Structure):
    _fields_ = [("MakeCode", wt.USHORT), ("Flags", wt.USHORT), ("Reserved", wt.USHORT),
                ("VKey", wt.USHORT), ("Message", wt.UINT), ("ExtraInformation", wt.ULONG)]


class _RI_UNION(ctypes.Union):
    _fields_ = [("mouse", RAWMOUSE), ("keyboard", RAWKEYBOARD)]


class RAWINPUT(ctypes.Structure):
    _fields_ = [("header", RAWINPUTHEADER), ("data", _RI_UNION)]


class WNDCLASSW(ctypes.Structure):
    _fields_ = [("style", wt.UINT), ("lpfnWndProc", WNDPROC), ("cbClsExtra", ctypes.c_int),
                ("cbWndExtra", ctypes.c_int), ("hInstance", wt.HINSTANCE), ("hIcon", wt.HICON),
                ("hCursor", wt.HANDLE), ("hbrBackground", wt.HBRUSH),
                ("lpszMenuName", wt.LPCWSTR), ("lpszClassName", wt.LPCWSTR)]


user32.DefWindowProcW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
user32.DefWindowProcW.restype = LRESULT
user32.RegisterClassW.argtypes = [ctypes.POINTER(WNDCLASSW)]
user32.RegisterClassW.restype = wt.ATOM
user32.CreateWindowExW.argtypes = [wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD, ctypes.c_int,
                                   ctypes.c_int, ctypes.c_int, ctypes.c_int, wt.HWND, wt.HMENU,
                                   wt.HINSTANCE, wt.LPVOID]
user32.CreateWindowExW.restype = wt.HWND
user32.RegisterRawInputDevices.argtypes = [ctypes.POINTER(RAWINPUTDEVICE), wt.UINT, wt.UINT]
user32.RegisterRawInputDevices.restype = wt.BOOL
user32.GetRawInputData.argtypes = [wt.HANDLE, wt.UINT, wt.LPVOID, ctypes.POINTER(wt.UINT), wt.UINT]
user32.GetRawInputData.restype = wt.UINT
user32.GetMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT]
user32.GetMessageW.restype = wt.BOOL
user32.TranslateMessage.argtypes = [ctypes.POINTER(wt.MSG)]
user32.DispatchMessageW.argtypes = [ctypes.POINTER(wt.MSG)]
user32.DispatchMessageW.restype = LRESULT
user32.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
user32.DestroyWindow.argtypes = [wt.HWND]
user32.PostQuitMessage.argtypes = [ctypes.c_int]
kernel32.GetModuleHandleW.argtypes = [wt.LPCWSTR]
kernel32.GetModuleHandleW.restype = wt.HMODULE
kernel32.GetCurrentThread.restype = wt.HANDLE
kernel32.SetThreadPriority.argtypes = [wt.HANDLE, ctypes.c_int]
THREAD_PRIORITY_TIME_CRITICAL = 15

# Callbacks (appelés depuis le fil de lecture) :
#   on_mouse(t_ns, dx, dy, button_flags)
#   on_key(t_ns, scancode, down)          -> seulement touches de déplacement
#   on_hotkey(t_ns)                        -> appui sur le raccourci
MouseCb = Callable[[int, int, int, int], None]
KeyCb = Callable[[int, int, int], None]
HotkeyCb = Callable[[int], None]


class RawInputListener:
    _count = 0
    _keep = []  # garde en vie les fonctions de rappel Windows
    def __init__(self, on_mouse: MouseCb, on_key: KeyCb, on_hotkey: HotkeyCb, hotkey_vk: int = 0x78):
        self.on_mouse = on_mouse
        self.on_key = on_key
        self.on_hotkey = on_hotkey
        self.hotkey_vk = hotkey_vk
        self._hwnd: Optional[int] = None
        self._thread: Optional[threading.Thread] = None
        self._ready = threading.Event()
        self.error: Optional[str] = None
        self.absolute_warning = False
        self._hotkey_down = False
        self.on_debug = None
        self.stopped = False
        # même touche repérée par sa position physique (F6..F10 = 0x40..0x44)
        self.hotkey_scan = HOTKEY_SCANCODES.get(hotkey_vk, -1)

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, name="RawInput", daemon=True)
        self._thread.start()
        self._ready.wait(5)

    def stop(self) -> None:
        if self._hwnd:
            user32.PostMessageW(self._hwnd, WM_CLOSE, 0, 0)

    def _wndproc(self, hwnd, msg, wparam, lparam):
        if msg == WM_CLOSE:
            user32.DestroyWindow(hwnd)
            user32.PostQuitMessage(0)
            return 0
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

    def _run(self) -> None:
        try:
            kernel32.SetThreadPriority(kernel32.GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL)
            hinst = kernel32.GetModuleHandleW(None)
            self._proc = WNDPROC(self._wndproc)  # garder une référence
            RawInputListener._keep.append(self._proc)
            wc = WNDCLASSW()
            wc.lpfnWndProc = self._proc
            wc.hInstance = hinst
            RawInputListener._count += 1
            wc.lpszClassName = f"AimAnalyzerRawInput{RawInputListener._count}"
            user32.RegisterClassW(ctypes.byref(wc))
            hwnd = user32.CreateWindowExW(0, wc.lpszClassName, "AimAnalyzer", 0, 0, 0, 0, 0,
                                          HWND_MESSAGE, None, hinst, None)
            if not hwnd:
                raise OSError(f"CreateWindowEx a échoué ({ctypes.get_last_error()})")
            self._hwnd = hwnd
            devs = (RAWINPUTDEVICE * 2)()
            devs[0].usUsagePage, devs[0].usUsage = 0x01, 0x02  # souris
            devs[0].dwFlags, devs[0].hwndTarget = RIDEV_INPUTSINK, hwnd
            devs[1].usUsagePage, devs[1].usUsage = 0x01, 0x06  # clavier
            devs[1].dwFlags, devs[1].hwndTarget = RIDEV_INPUTSINK, hwnd
            if not user32.RegisterRawInputDevices(devs, 2, ctypes.sizeof(RAWINPUTDEVICE)):
                raise OSError(f"RegisterRawInputDevices a échoué ({ctypes.get_last_error()})")
        except Exception as e:  # pragma: no cover - Windows seulement
            self.error = str(e)
            self._ready.set()
            return
        self._ready.set()

        buf = ctypes.create_string_buffer(256)
        size = wt.UINT()
        hdr_size = ctypes.sizeof(RAWINPUTHEADER)
        raw = ctypes.cast(buf, ctypes.POINTER(RAWINPUT)).contents
        msg = wt.MSG()
        perf = time.perf_counter_ns
        move_keys = MOVE_KEYS
        while True:
            r = user32.GetMessageW(ctypes.byref(msg), None, 0, 0)
            if r == 0 or r == -1:
                break
            if msg.message == WM_INPUT:
                t = perf()
                size.value = 256
                n = user32.GetRawInputData(msg.lParam, RID_INPUT, buf, ctypes.byref(size), hdr_size)
                if n != 0xFFFFFFFF and n > 0:
                    typ = raw.header.dwType
                    if typ == RIM_TYPEMOUSE:
                        m = raw.data.mouse
                        if m.usFlags & MOUSE_MOVE_ABSOLUTE:
                            # tablette / bureau à distance : pas des unités capteur
                            self.absolute_warning = True
                        else:
                            try:
                                self.on_mouse(t, m.lLastX, m.lLastY, m.usButtonFlags)
                            except Exception:
                                pass
                    elif typ == RIM_TYPEKEYBOARD:
                        k = raw.data.keyboard
                        down = 0 if (k.Flags & RI_KEY_BREAK) else 1
                        is_hot = k.VKey == self.hotkey_vk or (
                            k.MakeCode == self.hotkey_scan and not (k.Flags & 0x02))
                        if is_hot:
                            if down and not self._hotkey_down:
                                try:
                                    self.on_hotkey(t)
                                except Exception:
                                    pass
                            self._hotkey_down = bool(down)
                        elif down and (0x70 <= k.VKey <= 0x87 or 0xAD <= k.VKey <= 0xB7) and self.on_debug:
                            # touches F1-F24 et multimédia : notées pour diagnostiquer le raccourci
                            try:
                                self.on_debug(f"touche reçue : VK=0x{k.VKey:02X} code=0x{k.MakeCode:02X}")
                            except Exception:
                                pass
                        elif k.MakeCode in move_keys and not (k.Flags & 0x02):  # 0x02 = E0 (flèches)
                            try:
                                self.on_key(t, k.MakeCode, down)
                            except Exception:
                                pass
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))
        # fin d'écoute : on se désinscrit explicitement de la souris et du clavier
        try:
            rm = (RAWINPUTDEVICE * 2)()
            rm[0].usUsagePage, rm[0].usUsage, rm[0].dwFlags, rm[0].hwndTarget = 0x01, 0x02, RIDEV_REMOVE, None
            rm[1].usUsagePage, rm[1].usUsage, rm[1].dwFlags, rm[1].hwndTarget = 0x01, 0x06, RIDEV_REMOVE, None
            user32.RegisterRawInputDevices(rm, 2, ctypes.sizeof(RAWINPUTDEVICE))
        except Exception:
            pass
        self.stopped = True
