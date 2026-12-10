"""Windows DPAPI helpers for the local VSS credentials.

Only the encrypted blob is written to config.json; the plain password exists
in memory for the duration of a task.  On non-Windows (development only) the
same interface falls back to an explicitly marked base64 blob.
"""
from __future__ import annotations

import base64
import ctypes
import os
from ctypes import wintypes

_IS_WINDOWS = os.name == "nt"


class _Blob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


def _blob(data: bytes) -> tuple[_Blob, ctypes.Array]:
    buf = ctypes.create_string_buffer(data, len(data))
    return _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), buf


def protect_text(text: str) -> str:
    raw = text.encode("utf-8")
    if not _IS_WINDOWS:
        return "plain:" + base64.b64encode(raw).decode("ascii")
    source, source_buf = _blob(raw)
    out = _Blob()
    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    ok = crypt32.CryptProtectData(
        ctypes.byref(source),
        "Tabularium VSS",
        None,
        None,
        None,
        0,
        ctypes.byref(out),
    )
    _ = source_buf
    if not ok:
        raise OSError("DPAPI 加密失败")
    try:
        data = ctypes.string_at(out.pbData, out.cbData)
        return base64.b64encode(data).decode("ascii")
    finally:
        kernel32.LocalFree(out.pbData)


def unprotect_text(value: str) -> str:
    if not value:
        return ""
    if value.startswith("plain:"):
        try:
            return base64.b64decode(value[6:]).decode("utf-8")
        except (ValueError, UnicodeDecodeError):
            return ""
    raw = base64.b64decode(value)
    if not _IS_WINDOWS:
        return ""
    source, source_buf = _blob(raw)
    out = _Blob()
    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    ok = crypt32.CryptUnprotectData(
        ctypes.byref(source),
        None,
        None,
        None,
        None,
        0,
        ctypes.byref(out),
    )
    _ = source_buf
    if not ok:
        return ""
    try:
        return ctypes.string_at(out.pbData, out.cbData).decode("utf-8", "replace")
    finally:
        kernel32.LocalFree(out.pbData)
