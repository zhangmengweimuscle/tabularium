"""Read the Windows clipboard file list (CF_HDROP) without extra dependencies."""
from __future__ import annotations

import ctypes
import sys
import time
from ctypes import wintypes


def read_file_paths() -> list[str]:
    if sys.platform != "win32":
        return []
    user32 = ctypes.windll.user32
    shell32 = ctypes.windll.shell32
    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.CloseClipboard.restype = wintypes.BOOL
    user32.GetClipboardData.argtypes = [wintypes.UINT]
    user32.GetClipboardData.restype = wintypes.HANDLE
    shell32.DragQueryFileW.argtypes = [wintypes.HANDLE, wintypes.UINT, wintypes.LPWSTR, wintypes.UINT]
    shell32.DragQueryFileW.restype = wintypes.UINT

    opened = False
    for _ in range(6):
        try:
            if user32.OpenClipboard(None):
                opened = True
                break
        except Exception:
            break
        time.sleep(0.05)
    if not opened:
        return []
    try:
        handle = user32.GetClipboardData(15)  # CF_HDROP
        if not handle:
            return []
        count = shell32.DragQueryFileW(handle, 0xFFFFFFFF, None, 0)
        paths: list[str] = []
        for index in range(min(count, 100)):
            length = shell32.DragQueryFileW(handle, index, None, 0)
            if length <= 0:
                continue
            buf = ctypes.create_unicode_buffer(length + 1)
            shell32.DragQueryFileW(handle, index, buf, length + 1)
            if buf.value:
                paths.append(buf.value)
        return paths
    except Exception:
        return []
    finally:
        try:
            user32.CloseClipboard()
        except Exception:
            pass
