"""Preview and apply front-matter to existing Markdown files (opt-in only)."""
from __future__ import annotations

import json
import os
import re
import shutil
import time
from datetime import datetime
from typing import Any

from . import meta, paths
from .fsx import ApiError, Workspace, decode_bytes, detect_eol

MD_EXTS = {".md", ".markdown"}
MAX_CANDIDATES = 300
MAX_APPLY = 200


def _yaml_value(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _infer(rel: str, text: str, mtime: float) -> dict[str, Any]:
    parts = rel.split("/")
    stem = os.path.splitext(parts[-1])[0]
    year = ""
    project = ""
    if parts and re.fullmatch(r"20\d{2}", parts[0]):
        year = parts[0]
        if len(parts) >= 3:
            project = parts[1]
    date_text = ""
    match = re.search(r"(20\d{2})[-_]?(\d{2})[-_]?(\d{2})", stem)
    if match:
        try:
            date_text = datetime(int(match.group(1)), int(match.group(2)), int(match.group(3))).strftime("%Y-%m-%d")
        except ValueError:
            date_text = ""
    if not date_text:
        date_text = datetime.fromtimestamp(mtime).strftime("%Y-%m-%d")
    if not year:
        year = date_text[:4]
    title = ""
    in_fence = False
    for line in text.splitlines():
        if re.match(r"^\s*```", line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        match = re.match(r"^#\s+(.+?)\s*#*\s*$", line)
        if match:
            title = match.group(1).strip()
            break
    if not title:
        title = re.sub(r"^20\d{2}[-_]?\d{2}[-_]?\d{2}[-_]?", "", stem).strip(" _-") or stem
    dialect = "gbase"
    fence = re.search(r"```\s*sql[- ]?(oracle|mysql|gbase|gauss)", text, re.IGNORECASE)
    if fence:
        dialect = fence.group(1).lower()
    elif re.search(r"\b(oracle|mysql|gauss|gbase)\b", text, re.IGNORECASE):
        dialect = re.search(r"\b(oracle|mysql|gauss|gbase)\b", text, re.IGNORECASE).group(1).lower()
    status = "archived" if project else "draft"
    tags = [project] if project else []
    summary = ""
    for line in text.splitlines():
        value = line.strip()
        if not value or value.startswith("#") or value.startswith("```"):
            continue
        summary = value[:100]
        break
    fields: list[tuple[str, str]] = [
        ("title", _yaml_value(title)),
        ("date", _yaml_value(date_text)),
        ("dialect", _yaml_value(dialect)),
    ]
    if tags:
        fields.append(("tags", _yaml_value(tags)))
    fields.append(("status", _yaml_value(status)))
    if summary:
        fields.append(("summary", _yaml_value(summary)))
    preview = "---\n" + "\n".join("%s: %s" % (key, value) for key, value in fields) + "\n---\n\n"
    return {
        "title": title,
        "date": date_text,
        "year": year,
        "project": project,
        "dialect": dialect,
        "status": status,
        "tags": tags,
        "summary": summary,
        "preview": preview,
    }


def scan(workspace: Workspace, limit: int = MAX_CANDIDATES) -> dict[str, Any]:
    files: list[dict[str, Any]] = []
    total = 0
    for rel in workspace.all_files(limit=30000):
        if workspace.is_mount_path(rel):
            continue
        if os.path.splitext(rel)[1].lower() not in MD_EXTS:
            continue
        try:
            abs_path, _ = workspace.resolve(rel)
            st = os.stat(abs_path)
            if st.st_size > 2 * 1024 * 1024:
                continue
            with open(abs_path, "rb") as fh:
                text, _encoding = decode_bytes(fh.read())
            front = meta.parse_front_matter(text)
            if front is not None:
                continue
            item = _infer(rel, text, st.st_mtime)
            item["path"] = rel
            total += 1
            if len(files) < limit:
                files.append(item)
        except (OSError, ValueError):
            continue
    return {"files": files, "total": total, "truncated": total > len(files)}


def preview_one(workspace: Workspace, rel: str) -> dict[str, Any]:
    """Preview the front-matter that would be added to one Markdown file."""
    rel = str(rel or "").strip()
    if not rel:
        raise ApiError("请先打开一个 Markdown 文件", 400, "bad_path")
    if workspace.is_mount_path(rel):
        raise ApiError("挂载目录只读，不能写入 front-matter", 403, "mount_readonly")
    if os.path.splitext(rel)[1].lower() not in MD_EXTS:
        raise ApiError("只支持 Markdown 文件", 400, "bad_ext")
    abs_path, rel = workspace.resolve(rel)
    if not os.path.isfile(abs_path):
        raise ApiError("文件不存在", 404, "not_found")
    st = os.stat(abs_path)
    if st.st_size > 2 * 1024 * 1024:
        raise ApiError("文件超过 2MB，不预览", 413, "too_large")
    with open(abs_path, "rb") as fh:
        text, _encoding = decode_bytes(fh.read())
    if meta.parse_front_matter(text) is not None:
        raise ApiError("这个文件已经有 front-matter", 409, "has_frontmatter")
    item = _infer(rel, text, st.st_mtime)
    item["path"] = rel
    return item


def apply(workspace: Workspace, selected: list[str]) -> dict[str, Any]:
    if not isinstance(selected, list):
        raise ApiError("请选择要补 front-matter 的文件", 400, "bad_paths")
    unique: list[str] = []
    seen: set[str] = set()
    for value in selected[:MAX_APPLY]:
        rel = str(value or "").strip()
        if rel and rel not in seen:
            seen.add(rel)
            unique.append(rel)
    if not unique:
        raise ApiError("请选择要补 front-matter 的文件", 400, "bad_paths")
    stamp = time.strftime("%Y%m%d-%H%M%S")
    backup_root = os.path.join(paths.HISTORY_DIR, "frontmatter", stamp)
    applied: list[str] = []
    errors: list[dict[str, str]] = []
    for rel in unique:
        try:
            if workspace.is_mount_path(rel):
                raise ApiError("挂载目录只读", 403, "mount_readonly")
            if os.path.splitext(rel)[1].lower() not in MD_EXTS:
                raise ApiError("只支持 Markdown 文件", 400, "bad_ext")
            abs_path, rel = workspace.resolve(rel)
            if not os.path.isfile(abs_path):
                raise ApiError("文件不存在", 404, "not_found")
            st = os.stat(abs_path)
            if st.st_size > 2 * 1024 * 1024:
                raise ApiError("文件超过 2MB，跳过", 413, "too_large")
            with open(abs_path, "rb") as fh:
                raw = fh.read()
            text, encoding = decode_bytes(raw)
            if meta.parse_front_matter(text) is not None:
                raise ApiError("已经有 front-matter", 409, "has_frontmatter")
            item = _infer(rel, text, st.st_mtime)
            backup = os.path.join(backup_root, *rel.split("/"))
            os.makedirs(os.path.dirname(backup), exist_ok=True)
            shutil.copy2(abs_path, backup)
            workspace.write_file(
                rel,
                item["preview"] + text,
                encoding,
                detect_eol(text),
                int(st.st_mtime * 1000),
            )
            applied.append(rel)
        except (ApiError, OSError, UnicodeError) as exc:
            errors.append({"path": rel, "error": str(exc)})
    return {
        "applied": applied,
        "errors": errors,
        "backup_dir": backup_root,
    }
