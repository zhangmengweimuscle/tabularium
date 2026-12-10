"""Preview and apply safe workspace-wide text replacement."""
from __future__ import annotations

import os
import re
import shutil
import time
from typing import Any

from . import paths
from .fsx import ApiError, Workspace, decode_bytes, detect_eol

TEXT_EXTS = {".md", ".markdown", ".sql", ".txt"}
MAX_MATCHES = 500


def _compile(query: str, regex: bool, case_sensitive: bool, whole_word: bool) -> re.Pattern[str]:
    query = str(query or "")
    if not query:
        raise ApiError("请输入要查找的内容", 400, "bad_query")
    if len(query) > 500:
        raise ApiError("查找内容太长", 400, "bad_query")
    pattern = query if regex else re.escape(query)
    if whole_word:
        pattern = r"(?<![\w$#.])" + pattern + r"(?![\w$#.])"
    try:
        return re.compile(pattern, 0 if case_sensitive else re.IGNORECASE)
    except re.error as exc:
        raise ApiError("正则表达式有误：%s" % exc, 400, "bad_regex")


def _replacement_text(value: str, regex: bool) -> str:
    value = str(value or "")
    if not regex:
        return value.replace("\\", "\\\\")
    # Users type JavaScript-style $1 / ${name}; Python wants \g<1> / \g<name>.
    return re.sub(r"\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|(\d+))",
                  lambda m: "\\g<" + (m.group(1) or m.group(2)) + ">", value)


def _files(workspace: Workspace, include: str, exclude: str) -> list[str]:
    result = []
    for rel in workspace.filtered_files(include, exclude):
        if workspace.is_mount_path(rel):
            continue
        if os.path.splitext(rel)[1].lower() not in TEXT_EXTS:
            continue
        result.append(rel)
        if len(result) >= 5000:
            break
    return result


def _read(workspace: Workspace, rel: str) -> tuple[str, str, str, int]:
    abs_path, rel = workspace.resolve(rel)
    st = os.stat(abs_path)
    if st.st_size > 2 * 1024 * 1024:
        raise ApiError("文件超过 2MB", 413, "too_large")
    with open(abs_path, "rb") as fh:
        text, encoding = decode_bytes(fh.read())
    return text, encoding, detect_eol(text), int(st.st_mtime * 1000)


def preview(workspace: Workspace, body: dict[str, Any]) -> dict[str, Any]:
    pattern = _compile(body.get("query"), bool(body.get("regex")), bool(body.get("caseSensitive")), bool(body.get("wholeWord")))
    include = str(body.get("include") or "")
    exclude = str(body.get("exclude") or "")
    groups = []
    total = 0
    for rel in _files(workspace, include, exclude):
        try:
            text, _, _, _ = _read(workspace, rel)
        except (OSError, ApiError, UnicodeError):
            continue
        matches = []
        for m in pattern.finditer(text):
            if len(matches) >= 50:
                break
            start = text.rfind("\n", 0, m.start()) + 1
            end = text.find("\n", m.end())
            if end < 0:
                end = len(text)
            line = text.count("\n", 0, m.start()) + 1
            matches.append({"line": line, "text": text[start:end].strip()[:240]})
            total += 1
            if total >= MAX_MATCHES:
                break
        if matches:
            groups.append({"path": rel, "count": len(matches), "matches": matches})
        if total >= MAX_MATCHES:
            break
    return {"files": groups, "total": total, "truncated": total >= MAX_MATCHES}


def apply(workspace: Workspace, body: dict[str, Any], selected: list[str]) -> dict[str, Any]:
    pattern = _compile(body.get("query"), bool(body.get("regex")), bool(body.get("caseSensitive")), bool(body.get("wholeWord")))
    replacement = _replacement_text(str(body.get("replacement") or ""), bool(body.get("regex")))
    paths_to_change = []
    seen = set()
    for value in (selected or [])[:2000]:
        rel = str(value or "").strip()
        if rel and rel not in seen:
            seen.add(rel)
            paths_to_change.append(rel)
    if not paths_to_change:
        raise ApiError("请选择要替换的文件", 400, "bad_paths")
    stamp = time.strftime("%Y%m%d-%H%M%S")
    backup_root = os.path.join(paths.HISTORY_DIR, "replace", stamp)
    applied = []
    errors = []
    for rel in paths_to_change:
        try:
            if workspace.is_mount_path(rel):
                raise ApiError("挂载目录只读", 403, "mount_readonly")
            if os.path.splitext(rel)[1].lower() not in TEXT_EXTS:
                raise ApiError("只支持文本文件", 400, "bad_ext")
            text, encoding, eol, mtime = _read(workspace, rel)
            if not pattern.search(text):
                continue
            next_text = pattern.sub(replacement, text)
            if next_text == text:
                continue
            abs_path, rel = workspace.resolve(rel)
            backup = os.path.join(backup_root, *rel.split("/"))
            os.makedirs(os.path.dirname(backup), exist_ok=True)
            shutil.copy2(abs_path, backup)
            workspace.write_file(rel, next_text, encoding, eol, mtime)
            applied.append(rel)
        except (ApiError, OSError, UnicodeError) as exc:
            errors.append({"path": rel, "error": str(exc)})
    return {"applied": applied, "errors": errors, "backup_dir": backup_root}
