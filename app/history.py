"""Per-file local snapshots used by the editor's history panel.

Snapshots live under ``data/history/files`` and are keyed by a hash of the
workspace root and relative path, so moving the portable folder keeps them
local and a workspace rename does not mix histories.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from typing import Any

from . import paths
from .fsx import ApiError, Workspace

MAX_SNAPSHOTS = 40
MAX_ID = re.compile(r"^[0-9A-Za-z_.-]{1,80}$")


def _key(workspace: Workspace, rel: str) -> str:
    raw = (workspace.root.replace("\\", "/") + "\0" + rel).encode("utf-8", "replace")
    return hashlib.sha1(raw).hexdigest()[:20]


def _folder(workspace: Workspace, rel: str) -> str:
    return os.path.join(paths.HISTORY_DIR, "files", _key(workspace, rel))


def _safe_rel(workspace: Workspace, rel: str) -> str:
    if not rel:
        raise ApiError("缺少文件路径", 400, "bad_path")
    _, normal = workspace.resolve(rel)
    return normal


def _metas(folder: str) -> list[dict[str, Any]]:
    if not os.path.isdir(folder):
        return []
    items: list[dict[str, Any]] = []
    for name in os.listdir(folder):
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(folder, name), "r", encoding="utf-8") as fh:
                meta = json.load(fh)
            meta["id"] = name[:-5]
            items.append(meta)
        except (OSError, ValueError):
            continue
    items.sort(key=lambda item: str(item.get("time", "")), reverse=True)
    return items


def snapshot(workspace: Workspace, rel: str, text: str, encoding: str, eol: str, mtime: Any) -> None:
    if not text or len(text) > 4 * 1024 * 1024:
        return
    try:
        rel = _safe_rel(workspace, rel)
    except ApiError:
        return
    folder = _folder(workspace, rel)
    os.makedirs(folder, exist_ok=True)
    digest = hashlib.sha1(text.encode("utf-8", "replace")).hexdigest()
    existing = _metas(folder)
    if existing and existing[0].get("sha1") == digest:
        return
    stamp = time.strftime("%Y%m%d-%H%M%S")
    ident = stamp
    suffix = 1
    while os.path.exists(os.path.join(folder, ident + ".json")):
        suffix += 1
        ident = stamp + "-" + str(suffix)
    meta = {
        "path": rel,
        "time": time.strftime("%Y-%m-%d %H:%M:%S"),
        "sha1": digest,
        "size": len(text.encode("utf-8", "replace")),
        "encoding": encoding or "utf-8",
        "eol": eol or "lf",
        "mtime": mtime,
    }
    with open(os.path.join(folder, ident + ".txt"), "w", encoding="utf-8", newline="") as fh:
        fh.write(text)
    with open(os.path.join(folder, ident + ".json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=2)
    for old in existing[MAX_SNAPSHOTS - 1:]:
        try:
            os.remove(os.path.join(folder, str(old.get("id")) + ".txt"))
            os.remove(os.path.join(folder, str(old.get("id")) + ".json"))
        except OSError:
            pass


def listing(workspace: Workspace, rel: str) -> list[dict[str, Any]]:
    rel = _safe_rel(workspace, rel)
    items = _metas(_folder(workspace, rel))
    return [
        {
            "id": item["id"],
            "time": item.get("time", ""),
            "size": item.get("size", 0),
            "path": item.get("path", rel),
        }
        for item in items[:MAX_SNAPSHOTS]
    ]


def read(workspace: Workspace, rel: str, ident: str) -> dict[str, Any]:
    rel = _safe_rel(workspace, rel)
    if not MAX_ID.fullmatch(str(ident or "")):
        raise ApiError("历史版本无效", 400, "bad_id")
    folder = _folder(workspace, rel)
    meta_path = os.path.join(folder, ident + ".json")
    text_path = os.path.join(folder, ident + ".txt")
    try:
        with open(meta_path, "r", encoding="utf-8") as fh:
            meta = json.load(fh)
        with open(text_path, "r", encoding="utf-8", newline="") as fh:
            text = fh.read()
    except (OSError, ValueError):
        raise ApiError("历史版本不存在", 404, "not_found")
    return {"id": ident, "time": meta.get("time", ""), "text": text, "encoding": meta.get("encoding", "utf-8"), "eol": meta.get("eol", "lf")}
