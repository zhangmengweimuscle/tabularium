"""Launch Tabularium: one local server + a Chrome app window."""
from __future__ import annotations

import argparse
import ctypes
import json
import logging
import logging.handlers
import os
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

from . import config, fsx, paths, server

LOG = logging.getLogger("tabularium")

BASE_PORT = 7788


def setup_logging() -> None:
    paths.ensure_dirs()
    LOG.setLevel(logging.INFO)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    try:
        fh = logging.handlers.RotatingFileHandler(
            os.path.join(paths.LOG_DIR, "app.log"), maxBytes=2 * 1024 * 1024, backupCount=3, encoding="utf-8"
        )
        fh.setFormatter(fmt)
        LOG.addHandler(fh)
    except OSError:
        pass
    ch = logging.StreamHandler()
    ch.setFormatter(fmt)
    LOG.addHandler(ch)


def read_runtime() -> dict:
    try:
        with open(paths.RUNTIME_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    return {}


def write_runtime(port: int, token: str) -> None:
    os.makedirs(paths.DATA_DIR, exist_ok=True)
    payload = {
        "port": port,
        "token": token,
        "pid": os.getpid(),
        "started": time.strftime("%Y-%m-%d %H:%M:%S"),
        "version": paths.VERSION,
        "release": paths.RELEASE,
    }
    tmp = paths.RUNTIME_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    os.replace(tmp, paths.RUNTIME_FILE)


def remove_runtime() -> None:
    try:
        os.unlink(paths.RUNTIME_FILE)
    except OSError:
        pass


def probe(port: int, token: str) -> bool:
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/health",
            headers={"X-Token": token},
        )
        with urllib.request.urlopen(req, timeout=0.9) as resp:
            return resp.status == 200
    except Exception:
        return False


def find_chrome() -> str | None:
    env_paths = [
        os.path.join(os.environ.get("ProgramFiles", ""), "Google", "Chrome", "Application", "chrome.exe"),
        os.path.join(os.environ.get("ProgramFiles(x86)", ""), "Google", "Chrome", "Application", "chrome.exe"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Google", "Chrome", "Application", "chrome.exe"),
        os.path.join(os.environ.get("ProgramFiles", ""), "Microsoft", "Edge", "Application", "msedge.exe"),
        os.path.join(os.environ.get("ProgramFiles(x86)", ""), "Microsoft", "Edge", "Application", "msedge.exe"),
    ]
    for candidate in env_paths:
        if candidate and os.path.isfile(candidate):
            return candidate
    return shutil.which("chrome") or shutil.which("msedge")


def open_app_window(url: str) -> bool:
    chrome = find_chrome()
    if chrome:
        try:
            subprocess.Popen(
                [chrome, f"--app={url}", "--window-size=1360,900", "--window-position=120,80"],
                close_fds=True,
            )
            return True
        except OSError:
            LOG.exception("failed to launch Chrome")
    try:
        webbrowser.open(url)
        return True
    except Exception:
        LOG.exception("failed to open browser")
        return False


def notify_launch_failure(url: str) -> None:
    """Give visible feedback when the local server is up but no window appeared."""
    if sys.platform != "win32":
        return
    try:
        ctypes.windll.user32.MessageBoxW(
            None,
            "Tabularium 已经在后台启动，但没能自动打开窗口。\n\n"
            "请手动在浏览器打开：\n" + url + "\n\n"
            "如果浏览器已经打开，请查看任务栏或按 Alt+Tab。",
            "Tabularium 启动提示",
            0x40,
        )
    except Exception:
        LOG.debug("notify_launch_failure failed", exc_info=True)


def open_and_raise(url: str) -> None:
    """Open the app window, then bring it to the foreground once Chrome has drawn it."""
    if not open_app_window(url):
        notify_launch_failure(url)
        return
    time.sleep(0.9)
    raise_window()


def raise_window() -> None:
    """Bring an existing Tabularium Chrome app window to the front."""
    if sys.platform != "win32":
        return
    try:
        user32 = ctypes.windll.user32
        found: list[int] = []

        @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
        def enum_proc(hwnd, _lparam):
            if not user32.IsWindowVisible(hwnd):
                return True
            length = user32.GetWindowTextLengthW(hwnd)
            if length <= 0:
                return True
            buf = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(hwnd, buf, length + 1)
            if "Tabularium" in buf.value:
                found.append(hwnd)
                return False
            return True

        user32.EnumWindows(enum_proc, 0)
        if found:
            user32.ShowWindow(found[0], 9)  # SW_RESTORE
            user32.SetForegroundWindow(found[0])
    except Exception:
        LOG.debug("raise_window failed", exc_info=True)


def windows_polish() -> None:
    if sys.platform != "win32":
        return
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Tabularium.App.0.1")
    except Exception:
        pass
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except Exception:
        pass


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="Tabularium", description="Local data-extraction script editor")
    ap.add_argument("--port", type=int, default=BASE_PORT, help="base port (default 7788)")
    ap.add_argument("--workspace", default="", help="open this workspace on startup")
    ap.add_argument("--no-browser", action="store_true", help="do not open Chrome")
    ap.add_argument("--quit", action="store_true", help="ask the running instance to exit")
    return ap


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    setup_logging()
    windows_polish()
    paths.ensure_dirs()

    cfg = config.load()
    if args.workspace:
        try:
            ws = fsx.Workspace(args.workspace)
            cfg["workspace"] = ws.root
            config.add_recent(cfg, ws.root)
            config.save(cfg)
        except Exception as exc:
            LOG.warning("workspace not opened: %s", exc)

    runtime = read_runtime()
    if runtime.get("port") and runtime.get("token"):
        port = int(runtime["port"])
        token = str(runtime["token"])
        if probe(port, token):
            url = f"http://127.0.0.1:{port}/?t={token}"
            if args.quit:
                try:
                    req = urllib.request.Request(
                        f"http://127.0.0.1:{port}/api/quit",
                        data=b"{}",
                        method="POST",
                        headers={"X-Token": token, "Content-Type": "application/json"},
                    )
                    urllib.request.urlopen(req, timeout=1.5)
                except Exception:
                    pass
                return 0
            LOG.info("Tabularium already running on port %s", port)
            if not args.no_browser:
                open_and_raise(url)
            else:
                raise_window()
            return 0
        remove_runtime()

    if args.quit:
        LOG.info("Tabularium is not running")
        return 0

    token = secrets.token_urlsafe(24)
    ctx = server.AppContext(cfg, token)
    httpd = None
    last_error: Exception | None = None
    for offset in range(0, 20):
        port = args.port + offset
        try:
            httpd = server.create_server("127.0.0.1", port, ctx)
            break
        except OSError as exc:
            last_error = exc
            continue
    if httpd is None:
        LOG.error("no free port near %s: %s", args.port, last_error)
        return 1

    port = ctx.port
    write_runtime(port, token)
    url = f"http://127.0.0.1:{port}/?t={token}"
    LOG.info("Tabularium %s (%s) listening on http://127.0.0.1:%s", paths.VERSION, paths.RELEASE, port)
    LOG.info("workspace: %s", ctx.workspace.root if ctx.workspace else "(none)")

    thread = threading.Thread(target=httpd.serve_forever, name="tabularium-http", daemon=True)
    thread.start()
    if not args.no_browser:
        open_and_raise(url)

    try:
        last_tick = time.time()
        while thread.is_alive():
            now = time.time()
            # A laptop sleep/lock freezes both the browser timer and this loop.
            # On resume, do not count the suspended gap as "browser closed".
            if now - last_tick > 90:
                LOG.info("system resumed after %.1fs; resetting idle heartbeat", now - last_tick)
                ctx.last_seen = now
            last_tick = now
            if now - ctx.last_seen > 2 * 60 * 60:
                LOG.info("no browser heartbeat for 2 hours, shutting down")
                break
            time.sleep(2)
    except KeyboardInterrupt:
        LOG.info("shutting down")
    finally:
        httpd.shutdown()
        httpd.server_close()
        remove_runtime()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
