"""User configuration (portable, next to the exe)."""
from __future__ import annotations

import json
import os
from typing import Any

from . import paths

DEFAULTS: dict[str, Any] = {
    "schema_version": 1,
    "workspace": "",
    "recent": [],
    "theme": "system",
    "font_size": 15,
    "minimap": True,
    "sync_scroll": True,
    "pin_top": False,
    "backup_keep": 10,
    "sidebar": True,
    "sidebar_width": 320,
    "search": {"include": "", "exclude": "", "sql": False, "office": True, "history": []},
    "tree_filter": {"include": "", "exclude": ""},
    "mounts": [],
    "vss": {"username": "", "password_enc": ""},
    "sessions": {},
    "bookmarks": {},
}

MAX_BOOKMARK_FILES = 1200
MAX_BOOKMARKS_PER_FILE = 2000
MAX_BOOKMARK_PATH = 500


def clean_bookmark_lines(raw: Any) -> list[int]:
    """Normalise a bookmark line list: unique, sorted, non-negative, capped."""
    if not isinstance(raw, list):
        return []
    lines: list[int] = []
    for value in raw:
        if isinstance(value, bool):
            continue
        try:
            line = int(value)
        except (TypeError, ValueError):
            continue
        if line < 0 or line > 10_000_000:
            continue
        if line not in lines:
            lines.append(line)
        if len(lines) >= MAX_BOOKMARKS_PER_FILE:
            break
    lines.sort()
    return lines


def bookmarks_for(cfg: dict[str, Any], workspace: str) -> dict[str, list[int]]:
    """Return the bookmark map for one workspace (path -> zero-based lines)."""
    if not workspace:
        return {}
    all_marks = cfg.get("bookmarks")
    if not isinstance(all_marks, dict):
        return {}
    files = all_marks.get(workspace)
    if not isinstance(files, dict):
        return {}
    result: dict[str, list[int]] = {}
    for path, lines in files.items():
        name = str(path or "")[:MAX_BOOKMARK_PATH]
        cleaned = clean_bookmark_lines(lines)
        if name and cleaned:
            result[name] = cleaned
        if len(result) >= MAX_BOOKMARK_FILES:
            break
    return result


def set_bookmarks(cfg: dict[str, Any], workspace: str, path: str, lines: Any) -> list[int]:
    """Replace one file's bookmarks; an empty list removes the file entry."""
    name = str(path or "")[:MAX_BOOKMARK_PATH]
    if not workspace or not name:
        return []
    cleaned = clean_bookmark_lines(lines)
    all_marks = cfg.get("bookmarks")
    if not isinstance(all_marks, dict):
        all_marks = {}
        cfg["bookmarks"] = all_marks
    files = all_marks.get(workspace)
    if not isinstance(files, dict):
        files = {}
    if cleaned:
        files[name] = cleaned
        all_marks[workspace] = files
    else:
        files.pop(name, None)
        if files:
            all_marks[workspace] = files
        else:
            all_marks.pop(workspace, None)
    return cleaned


def load() -> dict[str, Any]:
    data: dict[str, Any] = {}
    try:
        with open(paths.CONFIG_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        data = {}
    cfg = dict(DEFAULTS)
    cfg.update({k: v for k, v in data.items() if k in DEFAULTS})
    if not isinstance(cfg.get("recent"), list):
        cfg["recent"] = []
    if not isinstance(cfg.get("sessions"), dict):
        cfg["sessions"] = {}
    if not isinstance(cfg.get("font_size"), int) or not 10 <= cfg["font_size"] <= 40:
        cfg["font_size"] = DEFAULTS["font_size"]
    cfg["minimap"] = bool(cfg.get("minimap", True))
    cfg["sync_scroll"] = bool(cfg.get("sync_scroll", True))
    cfg["pin_top"] = bool(cfg.get("pin_top", False))
    if not isinstance(cfg.get("backup_keep"), int) or not 1 <= cfg["backup_keep"] <= 100:
        cfg["backup_keep"] = 10
    if not isinstance(cfg.get("sidebar_width"), int) or not 240 <= cfg["sidebar_width"] <= 560:
        cfg["sidebar_width"] = DEFAULTS["sidebar_width"]
    if cfg.get("theme") not in ("light", "dark", "system"):
        cfg["theme"] = "system"
    search = cfg.get("search")
    if not isinstance(search, dict):
        search = {}
    history_raw = search.get("history") if isinstance(search.get("history"), list) else []
    history: list[str] = []
    for item in history_raw:
        text = str(item or "").strip()[:120]
        if text and text.casefold() not in {value.casefold() for value in history}:
            history.append(text)
        if len(history) >= 8:
            break
    cfg["search"] = {
        "include": str(search.get("include") or "")[:500],
        "exclude": str(search.get("exclude") or "")[:500],
        "sql": bool(search.get("sql")),
        "office": bool(search.get("office", True)),
        "history": history,
    }
    tree_filter = cfg.get("tree_filter")
    if not isinstance(tree_filter, dict):
        tree_filter = {}
    cfg["tree_filter"] = {
        "include": str(tree_filter.get("include") or "")[:500],
        "exclude": str(tree_filter.get("exclude") or "")[:500],
    }
    mounts_raw = cfg.get("mounts") if isinstance(cfg.get("mounts"), list) else []
    mounts: list[str] = []
    seen_mounts: set[str] = set()
    for item in mounts_raw:
        path = str(item or "").strip()[:500]
        if not path:
            continue
        key = os.path.normcase(os.path.abspath(path))
        if key in seen_mounts:
            continue
        seen_mounts.add(key)
        mounts.append(os.path.abspath(path))
        if len(mounts) >= 8:
            break
    cfg["mounts"] = mounts
    vss = cfg.get("vss")
    if not isinstance(vss, dict):
        vss = {}
    cfg["vss"] = {
        "username": str(vss.get("username") or "")[:200],
        "password_enc": str(vss.get("password_enc") or "")[:20000],
    }
    marks_raw = cfg.get("bookmarks")
    marks: dict[str, dict[str, list[int]]] = {}
    if isinstance(marks_raw, dict):
        for workspace, files in marks_raw.items():
            ws = str(workspace or "")[:1000]
            if not ws or not isinstance(files, dict):
                continue
            clean_files: dict[str, list[int]] = {}
            for path, lines in files.items():
                name = str(path or "")[:MAX_BOOKMARK_PATH]
                cleaned = clean_bookmark_lines(lines)
                if name and cleaned:
                    clean_files[name] = cleaned
                if len(clean_files) >= MAX_BOOKMARK_FILES:
                    break
            if clean_files:
                marks[ws] = clean_files
    cfg["bookmarks"] = marks
    return cfg


def save(cfg: dict[str, Any]) -> None:
    os.makedirs(paths.DATA_DIR, exist_ok=True)
    tmp = paths.CONFIG_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, paths.CONFIG_FILE)


def add_recent(cfg: dict[str, Any], path: str) -> None:
    target = os.path.normcase(os.path.abspath(path))
    recent = [p for p in cfg.get("recent", []) if os.path.normcase(os.path.abspath(p)) != target]
    recent.insert(0, os.path.abspath(path))
    cfg["recent"] = recent[:8]


def session_for(cfg: dict[str, Any], workspace: str) -> dict[str, Any]:
    if not workspace:
        return {"tabs": [], "active": ""}
    sess = cfg.setdefault("sessions", {}).get(workspace)
    if not isinstance(sess, dict):
        sess = {"tabs": [], "active": ""}
        cfg["sessions"][workspace] = sess
    tabs = [t for t in sess.get("tabs", []) if isinstance(t, str)][:12]
    return {"tabs": tabs, "active": sess.get("active", "") if isinstance(sess.get("active"), str) else ""}


def set_session(cfg: dict[str, Any], workspace: str, tabs: list[str], active: str) -> None:
    if not workspace:
        return
    clean: list[str] = []
    for tab in tabs[:12]:
        if isinstance(tab, str) and tab not in clean:
            clean.append(tab)
    cfg.setdefault("sessions", {})[workspace] = {"tabs": clean, "active": active if isinstance(active, str) else ""}


def get_vss_credentials(cfg: dict[str, Any]) -> tuple[str, str]:
    from . import secrets as secret_store

    vss = cfg.get("vss") if isinstance(cfg.get("vss"), dict) else {}
    username = str(vss.get("username") or "")
    password = ""
    encrypted = str(vss.get("password_enc") or "")
    if encrypted:
        try:
            password = secret_store.unprotect_text(encrypted)
        except (OSError, ValueError, UnicodeDecodeError):
            password = ""
    return username, password


def set_vss_credentials(cfg: dict[str, Any], username: str, password: str | None) -> None:
    from . import secrets as secret_store

    vss = cfg.setdefault("vss", {})
    if not isinstance(vss, dict):
        vss = {}
        cfg["vss"] = vss
    vss["username"] = str(username or "")[:200]
    if password is not None:
        vss["password_enc"] = secret_store.protect_text(password) if password else ""
