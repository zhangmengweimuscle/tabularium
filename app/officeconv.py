"""Convert WPS / legacy Office files to OOXML through the locally installed WPS
or Microsoft Office COM interface.  Results are cached next to the app data.
"""
from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Any

from . import paths

CACHE_DIR = os.path.join(paths.DATA_DIR, "cache", "office")
FAIL_TTL = 10 * 60


def _mark_failed(path: str) -> None:
    try:
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(str(int(time.time())))
    except OSError:
        pass


def _recently_failed(path: str) -> bool:
    try:
        return os.path.isfile(path) and time.time() - os.path.getmtime(path) < FAIL_TTL
    except OSError:
        return False


class ConvertError(Exception):
    pass


def _key(path: str, kind: str) -> str:
    st = os.stat(path)
    raw = "%s|%s|%s|%s" % (os.path.normcase(os.path.abspath(path)), st.st_mtime, st.st_size, kind)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def _powershell() -> str:
    exe = shutil.which("powershell")
    if exe:
        return exe
    candidate = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"),
                             "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    if os.path.isfile(candidate):
        return candidate
    raise ConvertError("找不到 PowerShell")


def convert(path: str, kind: str) -> str:
    ext = {"docx": ".docx", "xlsx": ".xlsx", "pptx": ".pptx"}.get(kind, ".docx")
    os.makedirs(CACHE_DIR, exist_ok=True)
    key = _key(path, kind)
    target = os.path.join(CACHE_DIR, key + ext)
    failed = os.path.join(CACHE_DIR, key + ".failed")
    if os.path.isfile(target) and os.path.getsize(target) > 0:
        return target
    if _recently_failed(failed):
        raise ConvertError("这个文件的 Office 转换上次失败了，10 分钟内不重复尝试")
    fd, tmp = tempfile.mkstemp(prefix="conv-", suffix=ext, dir=CACHE_DIR)
    os.close(fd)
    os.unlink(tmp)
    script = os.path.join(paths.BASE_DIR, "tools", "convert_office.ps1")
    if getattr(sys, "frozen", False):
        # In a frozen build the script lives in _MEIPASS/tools.
        script = os.path.join(getattr(sys, "_MEIPASS"), "tools", "convert_office.ps1")
    if not os.path.isfile(script):
        raise ConvertError("缺少转换脚本 tools/convert_office.ps1")
    cmd = [
        _powershell(), "-NoProfile", "-NonInteractive", "-Sta",
        "-ExecutionPolicy", "Bypass", "-File", script,
        "-InputPath", path, "-OutputPath", tmp, "-Kind", kind,
    ]
    creationflags = 0x08000000 if os.name == "nt" else 0
    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=90,
            creationflags=creationflags,
        )
    except subprocess.TimeoutExpired:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        _mark_failed(failed)
        raise ConvertError("WPS 转换超时（90 秒）")
    except OSError as exc:
        _mark_failed(failed)
        raise ConvertError("无法启动 WPS/Office 转换：%s" % exc)
    if proc.returncode != 0 or not os.path.isfile(tmp) or os.path.getsize(tmp) == 0:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        _mark_failed(failed)
        msg = (proc.stderr or proc.stdout or b"").decode("utf-8", "replace").strip()
        raise ConvertError(msg or "WPS/Office 转换失败")
    os.replace(tmp, target)
    try:
        os.remove(failed)
    except OSError:
        pass
    return target
