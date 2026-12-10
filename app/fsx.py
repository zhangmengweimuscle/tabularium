"""Workspace filesystem: safe paths, encoding/EOL detection, atomic writes."""
from __future__ import annotations

import codecs
import hashlib
import json
import mimetypes
import os
import posixpath
import re
import shutil
import stat
import tempfile
import time
from datetime import datetime
from typing import Any

from . import meta, office, paths

MAX_EDIT_BYTES = 8 * 1024 * 1024
MOUNT_PREFIX = "@mount/"
SKIP_DIRS = {".git", "node_modules", "__pycache__", ".tabularium", ".idea"}
SKIP_NAMES = {".DS_Store", "Thumbs.db"}


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "bad_request") -> None:
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code


def _norm_rel(rel: str | None) -> str:
    rel = (rel or "").replace("\\", "/").strip()
    if rel in ("", ".", "/"):
        return ""
    if rel.startswith("/") or (len(rel) >= 2 and rel[1] == ":"):
        raise ApiError("只接受工作区内的相对路径", 400, "bad_path")
    rel = posixpath.normpath(rel)
    if rel == ".." or rel.startswith("../"):
        raise ApiError("路径越界", 403, "path_escape")
    return rel


def _is_readonly(abs_path: str) -> bool:
    try:
        st = os.stat(abs_path)
    except OSError:
        return False
    return not bool(st.st_mode & stat.S_IWRITE)


def decode_bytes(data: bytes) -> tuple[str, str]:
    if data.startswith(codecs.BOM_UTF8):
        return data[3:].decode("utf-8", "replace"), "utf-8-sig"
    if data.startswith(codecs.BOM_UTF16_LE):
        return data[2:].decode("utf-16-le", "replace"), "utf-16-le"
    if data.startswith(codecs.BOM_UTF16_BE):
        return data[2:].decode("utf-16-be", "replace"), "utf-16-be"
    try:
        return data.decode("utf-8"), "utf-8"
    except UnicodeDecodeError:
        pass
    try:
        return data.decode("gb18030"), "gb18030"
    except UnicodeDecodeError:
        pass
    return data.decode("latin-1"), "latin-1"


def detect_eol(text: str) -> str:
    crlf = text.count("\r\n")
    lf = text.count("\n") - crlf
    return "crlf" if crlf > lf else "lf"


def compile_path_filter(pattern: str | None):
    """Return a matcher for workspace-relative paths.

    Default syntax is a glob where ``*`` may cross directories (so
    ``2026/*.md`` also finds ``2026/项目/x.md``).  A pattern starting with
    ``re:`` (or wrapped with ^ / $) is treated as a regular expression.
    """
    pattern = (pattern or "").strip()
    if not pattern:
        return None
    lower = pattern.lower()
    if lower.startswith("re:"):
        expr = pattern[3:].strip()
        try:
            return ("re", re.compile(expr, re.IGNORECASE))
        except re.error as exc:
            raise ApiError("文件正则无效：%s" % exc, 400, "bad_filter")
    if pattern.startswith("^") or pattern.endswith("$"):
        try:
            return ("re", re.compile(pattern, re.IGNORECASE))
        except re.error as exc:
            raise ApiError("文件正则无效：%s" % exc, 400, "bad_filter")
    glob = pattern.replace("\\", "/")
    parts = ["^"]
    for ch in glob:
        if ch == "*":
            parts.append(".*")
        elif ch == "?":
            parts.append(".")
        else:
            parts.append(re.escape(ch))
    parts.append("$")
    return ("glob", re.compile("".join(parts), re.IGNORECASE))


def path_matches(matcher, rel: str) -> bool:
    if matcher is None:
        return True
    kind, regex = matcher
    if kind == "re":
        return bool(regex.search(rel))
    return bool(regex.match(rel))


META_FILTER_RE = re.compile(r"(tag|dialect|status|year|project|path):(?:\"([^\"]*)\"|(\S+))", re.IGNORECASE)


def parse_search_query(query: str) -> tuple[str, dict[str, list[str]]]:
    filters: dict[str, list[str]] = {}
    for match in META_FILTER_RE.finditer(query or ""):
        key = match.group(1).lower()
        value = (match.group(2) if match.group(2) is not None else match.group(3) or "").strip()
        if value:
            filters.setdefault(key, []).append(value)
    text = META_FILTER_RE.sub(" ", query or "").strip()
    return text, filters


def matches_search_meta(fm: dict[str, Any] | None, rel: str, filters: dict[str, list[str]]) -> bool:
    if not filters:
        return True
    tags = {str(tag).casefold() for tag in meta.as_list((fm or {}).get("tags"))}
    dialect = str((fm or {}).get("dialect") or "").lower()
    status = str((fm or {}).get("status") or "").casefold()
    parts = rel.split("/")
    for key, values in filters.items():
        if key == "tag":
            if not all(value.casefold() in tags for value in values):
                return False
        elif key == "dialect":
            for value in values:
                needle = value.lower()
                if needle == "gbase":
                    needle = "gbase"
                if not any(word in dialect for word in [needle] if word):
                    return False
        elif key == "status":
            if not all(value.casefold() == status for value in values):
                return False
        elif key == "year":
            if not parts or not all(value in parts[0] for value in values):
                return False
        elif key == "project":
            if not any(value.casefold() in part.casefold() for value in values for part in parts[1:]):
                return False
        elif key == "path":
            low = rel.casefold()
            if not all(value.casefold() in low for value in values):
                return False
    return True


def metadata_snippet(fm: dict[str, Any] | None, rel: str) -> str:
    fm = fm or {}
    title = str(fm.get("title") or "").strip()
    summary = str(fm.get("summary") or "").strip()
    if title and summary:
        return (title + " · " + summary)[:240]
    if title:
        return title
    if summary:
        return summary
    return os.path.splitext(os.path.basename(rel))[0]


def make_search_result(rel: str, index: int, line: str, lines: list[str], ext: str,
                       pattern, needle: str) -> dict[str, Any]:
    raw = line
    start = end = None
    if pattern:
        match = pattern.search(raw)
        if match:
            start, end = match.span()
    elif needle:
        pos = raw.lower().find(needle)
        if pos >= 0:
            start, end = pos, pos + len(needle)
    left = len(raw) - len(raw.lstrip())
    snippet = raw.strip()
    if len(snippet) > 240:
        snippet = snippet[:240] + "…"
    match_start = match_end = None
    if start is not None and end is not None:
        s = start - left
        e = end - left
        if 0 <= s < len(snippet) and e <= len(snippet):
            match_start, match_end = s, e
    before = []
    after = []
    for pos in range(max(0, index - 2), index):
        text = lines[pos].strip()
        if text:
            before.append({"line": pos + 1, "text": text[:240]})
    for pos in range(index + 1, min(len(lines), index + 3)):
        text = lines[pos].strip()
        if text:
            after.append({"line": pos + 1, "text": text[:240]})
    return {
        "path": rel,
        "line": index + 1,
        "text": snippet,
        "ext": ext.lstrip("."),
        "before": before,
        "after": after,
        "match_start": match_start,
        "match_end": match_end,
    }



def encode_text(text: str, encoding: str, eol: str) -> bytes:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if eol == "crlf":
        text = text.replace("\n", "\r\n")
    encoding = encoding if encoding in (
        "utf-8", "utf-8-sig", "gb18030", "utf-16-le", "utf-16-be", "latin-1"
    ) else "utf-8"
    if encoding == "utf-8-sig":
        return text.encode("utf-8-sig")
    if encoding == "utf-16-le":
        return codecs.BOM_UTF16_LE + text.encode("utf-16-le")
    if encoding == "utf-16-be":
        return codecs.BOM_UTF16_BE + text.encode("utf-16-be")
    return text.encode(encoding)


def _entry(abs_path: str, root: str, prefix: str = "") -> dict[str, Any]:
    st = os.stat(abs_path)
    rel = os.path.relpath(abs_path, root).replace("\\", "/")
    name = os.path.basename(abs_path)
    path = prefix + rel if rel != "." else prefix.rstrip("/")
    return {
        "name": name,
        "path": path,
        "dir": os.path.isdir(abs_path),
        "size": st.st_size,
        "mtime": int(st.st_mtime * 1000),
        "ext": os.path.splitext(name)[1].lower().lstrip("."),
    }


class Workspace:
    def __init__(self, root: str, mounts: list[str] | None = None) -> None:
        root = os.path.abspath(os.path.expandvars(os.path.expanduser(root)))
        if not os.path.isdir(root):
            raise ApiError("目录不存在或不是文件夹", 400, "no_workspace")
        self.root = os.path.realpath(root)
        self.key = hashlib.sha1(os.path.normcase(self.root).encode("utf-8")).hexdigest()[:12]
        self.mounts: dict[str, dict[str, str]] = {}
        self.set_mounts(mounts or [])

    def set_mounts(self, paths: list[str]) -> None:
        mounts: dict[str, dict[str, str]] = {}
        for raw in paths[:8]:
            try:
                path = os.path.abspath(os.path.expandvars(os.path.expanduser(str(raw))))
                if not os.path.isdir(path):
                    continue
                real = os.path.realpath(path)
                if os.path.normcase(real) == os.path.normcase(self.root):
                    continue
            except OSError:
                continue
            mount_id = hashlib.sha1(os.path.normcase(real).encode("utf-8")).hexdigest()[:8]
            label = os.path.basename(real.rstrip("\\/")) or real
            mounts[mount_id] = {"id": mount_id, "path": real, "label": label}
        self.mounts = mounts

    def mount_list(self) -> list[dict[str, Any]]:
        return [
            {"id": mount["id"], "path": mount["path"], "label": mount["label"], "readonly": True}
            for mount in sorted(self.mounts.values(), key=lambda item: item["label"].casefold())
        ]

    def is_mount_path(self, rel: str | None) -> bool:
        return _norm_rel(rel).startswith(MOUNT_PREFIX)

    def _mount_for(self, rel: str) -> tuple[dict[str, str], str] | None:
        if not rel.startswith(MOUNT_PREFIX):
            return None
        rest = rel[len(MOUNT_PREFIX):]
        mount_id, _, sub = rest.partition("/")
        mount = self.mounts.get(mount_id)
        if mount is None:
            return None
        return mount, sub

    def resolve(self, rel: str | None) -> tuple[str, str]:
        rel = _norm_rel(rel)
        mounted = self._mount_for(rel)
        if mounted is not None:
            mount, sub = mounted
            root = mount["path"]
            candidate = root if not sub else os.path.join(root, *sub.split("/"))
            real = os.path.realpath(candidate)
            try:
                inside = os.path.commonpath([os.path.normcase(root), os.path.normcase(real)]) == os.path.normcase(root)
            except ValueError:
                inside = False
            if not inside:
                raise ApiError("路径越界", 403, "path_escape")
            return real, rel
        candidate = self.root if not rel else os.path.join(self.root, *rel.split("/"))
        real = os.path.realpath(candidate)
        try:
            inside = os.path.commonpath([os.path.normcase(self.root), os.path.normcase(real)]) == os.path.normcase(self.root)
        except ValueError:
            inside = False
        if not inside:
            raise ApiError("路径越界", 403, "path_escape")
        return real, rel

    def _require_writable(self, rel: str | None) -> str:
        rel = _norm_rel(rel)
        if rel.startswith(MOUNT_PREFIX):
            raise ApiError("挂载目录是只读的，请另存到 _inbox", 403, "mount_readonly")
        return rel

    def tree(self, rel: str | None) -> list[dict[str, Any]]:
        rel = _norm_rel(rel)
        mounted = self._mount_for(rel)
        if mounted is not None:
            mount, sub = mounted
            abs_dir, _ = self.resolve(rel)
            if not os.path.isdir(abs_dir):
                raise ApiError("不是文件夹", 400, "not_dir")
            prefix = MOUNT_PREFIX + mount["id"] + "/"
            entries: list[dict[str, Any]] = []
            try:
                with os.scandir(abs_dir) as it:
                    for de in it:
                        name = de.name
                        if name in SKIP_NAMES:
                            continue
                        if de.is_dir() and (name in SKIP_DIRS or name.startswith(".")):
                            continue
                        if not de.is_dir() and name.startswith("."):
                            continue
                        try:
                            item = _entry(de.path, mount["path"], prefix)
                            item["readonly"] = True
                            entries.append(item)
                        except OSError:
                            continue
            except PermissionError:
                raise ApiError("没有权限读取该目录", 403, "permission")
            entries.sort(key=lambda e: (not e["dir"], e["name"].casefold()))
            return entries[:3000]
        abs_dir, _ = self.resolve(rel)
        if not os.path.isdir(abs_dir):
            raise ApiError("不是文件夹", 400, "not_dir")
        entries: list[dict[str, Any]] = []
        if not rel:
            for mount in sorted(self.mounts.values(), key=lambda item: item["label"].casefold()):
                entries.append({
                    "name": mount["label"],
                    "path": MOUNT_PREFIX + mount["id"],
                    "dir": True,
                    "size": 0,
                    "mtime": 0,
                    "ext": "",
                    "readonly": True,
                    "mount": True,
                })
        try:
            with os.scandir(abs_dir) as it:
                for de in it:
                    name = de.name
                    if name in SKIP_NAMES:
                        continue
                    if de.is_dir() and (name in SKIP_DIRS or name.startswith(".")):
                        continue
                    if not de.is_dir() and name.startswith("."):
                        continue
                    try:
                        entries.append(_entry(de.path, self.root))
                    except OSError:
                        continue
        except PermissionError:
            raise ApiError("没有权限读取该目录", 403, "permission")
        entries.sort(key=lambda e: (not e["dir"], e["name"].casefold()))
        return entries[:3000]

    def all_files(self, limit: int = 30000) -> list[str]:
        result: list[str] = []
        for dirpath, dirnames, filenames in os.walk(self.root):
            dirnames[:] = sorted(
                d for d in dirnames
                if d not in SKIP_DIRS and not d.startswith(".")
            )
            for name in sorted(filenames):
                if name in SKIP_NAMES or name.startswith("."):
                    continue
                rel = os.path.relpath(os.path.join(dirpath, name), self.root).replace("\\", "/")
                result.append(rel)
                if len(result) >= limit:
                    return result
        for mount in sorted(self.mounts.values(), key=lambda item: item["label"].casefold()):
            prefix = MOUNT_PREFIX + mount["id"] + "/"
            for dirpath, dirnames, filenames in os.walk(mount["path"]):
                dirnames[:] = sorted(
                    d for d in dirnames
                    if d not in SKIP_DIRS and not d.startswith(".")
                )
                for name in sorted(filenames):
                    if name in SKIP_NAMES or name.startswith("."):
                        continue
                    rel = os.path.relpath(os.path.join(dirpath, name), mount["path"]).replace("\\", "/")
                    result.append(prefix + rel)
                    if len(result) >= limit:
                        return result
        return result

    def filtered_files(self, include: str = "", exclude: str = "") -> list[str]:
        include_match = compile_path_filter(include)
        exclude_match = compile_path_filter(exclude)
        if include_match is None and exclude_match is None:
            return self.all_files()
        result: list[str] = []
        for rel in self.all_files():
            if not path_matches(include_match, rel):
                continue
            if exclude_match is not None and path_matches(exclude_match, rel):
                continue
            result.append(rel)
        return result

    def search(self, query: str, sql_only: bool = False, regex: bool = False, limit: int = 200,
               include: str = "", exclude: str = "", offset: int = 0,
               include_office: bool = True) -> dict[str, Any]:
        query = (query or "").strip()
        started = time.perf_counter()
        if not query:
            return {"results": [], "scanned": 0, "truncated": False, "offset": 0, "files": 0,
                    "elapsed_ms": 0}
        text_query, filters = parse_search_query(query)
        if not text_query and not filters:
            return {"results": [], "scanned": 0, "truncated": False, "offset": 0, "files": 0,
                    "elapsed_ms": 0}
        include_match = compile_path_filter(include)
        exclude_match = compile_path_filter(exclude)
        pattern = None
        if regex and text_query:
            try:
                pattern = re.compile(text_query, re.IGNORECASE)
            except re.error as exc:
                raise ApiError("正则无效：%s" % exc, 400, "bad_regex")
        needle = text_query.lower()
        results: list[dict[str, Any]] = []
        scanned = 0
        truncated = False
        offset = max(0, int(offset))
        matched = 0

        def add_result(result: dict[str, Any]) -> bool:
            """Collect one page, but look one match ahead to report more pages."""
            nonlocal matched, truncated
            if matched < offset:
                matched += 1
                return False
            if len(results) >= limit:
                truncated = True
                return True
            results.append(result)
            matched += 1
            return False

        entries: list[tuple[float, str, str, int]] = []
        for rel in self.all_files(limit=40000):
            if not path_matches(include_match, rel):
                continue
            if exclude_match is not None and path_matches(exclude_match, rel):
                continue
            ext = os.path.splitext(rel)[1].lower()
            if ext not in (".md", ".markdown", ".sql", ".txt",
                           ".docx", ".xlsx", ".pptx", ".wps", ".et", ".doc", ".xls", ".ppt", ".dps"):
                continue
            try:
                abs_path, _ = self.resolve(rel)
                st = os.stat(abs_path)
            except OSError:
                continue
            entries.append((st.st_mtime, rel, abs_path, int(st.st_size)))
        entries.sort(key=lambda item: item[0], reverse=True)
        for mtime, rel, abs_path, size in entries:
            ext = os.path.splitext(rel)[1].lower()
            if ext in (".docx", ".xlsx", ".pptx", ".wps", ".et", ".doc", ".xls", ".ppt", ".dps"):
                if sql_only or not include_office:
                    continue
                if any(key in filters for key in ("tag", "dialect", "status")):
                    continue
                if not matches_search_meta(None, rel, filters):
                    continue
                if not text_query:
                    continue
                try:
                    lines = office.extract_text(abs_path)
                except Exception:
                    continue
                scanned += 1
                for index, line in enumerate(lines):
                    haystack = line.lower()
                    hit = bool(pattern.search(line)) if pattern else (needle in haystack)
                    if not hit:
                        continue
                    result = make_search_result(rel, index, line, lines, ext, pattern, needle)
                    result["mtime"] = int(mtime * 1000)
                    if add_result(result):
                        break
                if truncated:
                    break
                continue
            if ext not in (".md", ".markdown", ".sql", ".txt"):
                continue
            try:
                if size > 2 * 1024 * 1024:
                    continue
                with open(abs_path, "rb") as fh:
                    text, _encoding = decode_bytes(fh.read())
            except OSError:
                continue
            scanned += 1
            try:
                fm = meta.parse_front_matter(text)
            except Exception:
                fm = None
            if not matches_search_meta(fm, rel, filters):
                continue
            if not text_query:
                if add_result({
                    "path": rel,
                    "line": 1,
                    "text": metadata_snippet(fm, rel),
                    "ext": ext.lstrip("."),
                    "mtime": int(mtime * 1000),
                    "meta": True,
                }):
                    break
                continue
            lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
            in_sql = ext == ".sql"
            for index, line in enumerate(lines):
                if sql_only and ext != ".sql":
                    fence = re.match(r"^\s*```\s*([\w-]*)", line)
                    if fence:
                        info = (fence.group(1) or "").lower()
                        if in_sql:
                            in_sql = False
                        elif re.search(r"sql|oracle|mysql|gbase|gauss|plsql", info):
                            in_sql = True
                        continue
                if sql_only and not in_sql:
                    continue
                haystack = line.lower()
                hit = bool(pattern.search(line)) if pattern else (needle in haystack)
                if not hit:
                    continue
                result = make_search_result(rel, index, line, lines, ext, pattern, needle)
                result["mtime"] = int(mtime * 1000)
                if add_result(result):
                    break
            if truncated:
                break
        return {
            "results": results,
            "scanned": scanned,
            "truncated": truncated,
            "offset": offset,
            "files": len({item["path"] for item in results}),
            "elapsed_ms": int((time.perf_counter() - started) * 1000),
        }

    def read_file(self, rel: str | None) -> dict[str, Any]:
        abs_path, rel = self.resolve(rel)
        if not os.path.isfile(abs_path):
            raise ApiError("文件不存在", 404, "not_found")
        size = os.path.getsize(abs_path)
        if size > MAX_EDIT_BYTES:
            raise ApiError("文件超过 8MB，M0 暂不支持编辑", 413, "too_large")
        try:
            with open(abs_path, "rb") as fh:
                raw = fh.read()
        except PermissionError:
            raise ApiError("没有权限读取该文件", 403, "permission")
        text, encoding = decode_bytes(raw)
        eol = detect_eol(text)
        text = text.replace("\r\n", "\n").replace("\r", "\n")
        st = os.stat(abs_path)
        return {
            "path": rel,
            "text": text,
            "encoding": encoding,
            "eol": eol,
            "mtime": int(st.st_mtime * 1000),
            "size": size,
            "readonly": self.is_mount_path(rel) or _is_readonly(abs_path),
            "mount": self.is_mount_path(rel),
        }

    def write_file(
        self,
        rel: str | None,
        text: str,
        encoding: str | None,
        eol: str | None,
        expected_mtime: int | None,
    ) -> dict[str, Any]:
        rel = self._require_writable(rel)
        abs_path, rel = self.resolve(rel)
        if not os.path.isfile(abs_path):
            raise ApiError("文件不存在", 404, "not_found")
        if _is_readonly(abs_path):
            raise ApiError("文件是只读的，请先解除只读", 403, "readonly")
        if not isinstance(text, str):
            raise ApiError("内容格式错误", 400, "bad_content")
        raw = encode_text(text, encoding or "utf-8", eol or "lf")
        if len(raw) > MAX_EDIT_BYTES:
            raise ApiError("内容超过 8MB", 413, "too_large")
        st = os.stat(abs_path)
        current_mtime = int(st.st_mtime * 1000)
        if expected_mtime is not None and abs(int(expected_mtime) - current_mtime) > 2:
            # A sync tool/antivirus can touch mtime without changing bytes, and
            # two rapid saves can race on the same content. Treat identical
            # bytes as a successful no-op instead of a false conflict.
            try:
                with open(abs_path, "rb") as fh:
                    current_raw = fh.read()
            except OSError:
                current_raw = None
            if current_raw != raw:
                raise ApiError("文件已被其他程序修改，请重新加载", 409, "conflict")
            return {
                "path": rel,
                "mtime": current_mtime,
                "size": len(current_raw),
                "encoding": encoding or "utf-8",
                "eol": eol or "lf",
            }
        parent = os.path.dirname(abs_path)
        fd, tmp = tempfile.mkstemp(prefix=".tab-", suffix=".tmp", dir=parent)
        try:
            with os.fdopen(fd, "wb") as fh:
                fh.write(raw)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, abs_path)
        except PermissionError:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise ApiError("没有权限写入该文件", 403, "permission")
        except OSError:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise ApiError("写入失败，文件可能被占用", 500, "write_failed")
        new_mtime = int(os.stat(abs_path).st_mtime * 1000)
        return {
            "path": rel,
            "mtime": new_mtime,
            "size": os.path.getsize(abs_path),
            "encoding": encoding or "utf-8",
            "eol": eol or "lf",
        }

    def save_to_inbox(self, rel: str | None, text: str | None = None,
                      encoding: str | None = None, eol: str | None = None) -> dict[str, Any]:
        """Copy a read-only file into the writable _inbox, optionally with edited text."""
        abs_path, rel = self.resolve(rel)
        if not os.path.isfile(abs_path):
            raise ApiError("文件不存在", 404, "not_found")
        inbox = os.path.join(self.root, "_inbox")
        try:
            os.makedirs(inbox, exist_ok=True)
        except OSError as exc:
            raise ApiError("创建 _inbox 失败：%s" % exc, 500, "mkdir_failed")
        name = os.path.basename(abs_path)
        dest = self._unique_target(inbox, name)
        try:
            if text is None:
                shutil.copy2(abs_path, dest)
            else:
                if not isinstance(text, str):
                    raise ApiError("内容格式错误", 400, "bad_content")
                raw = encode_text(text, encoding or "utf-8", eol or "lf")
                if len(raw) > MAX_EDIT_BYTES:
                    raise ApiError("内容超过 8MB", 413, "too_large")
                with open(dest, "wb") as fh:
                    fh.write(raw)
        except PermissionError:
            raise ApiError("没有权限写入 _inbox", 403, "permission")
        except OSError as exc:
            raise ApiError("另存失败：%s" % exc, 500, "write_failed")
        new_rel = posixpath.join("_inbox", os.path.basename(dest))
        return self.read_file(new_rel)

    def new_entry(self, parent: str | None, name: str, kind: str) -> dict[str, Any]:
        self._require_writable(parent)
        name = (name or "").strip()
        if not name or name in (".", "..") or any(ch in name for ch in '\\/:*?"<>|'):
            raise ApiError("文件名不合法", 400, "bad_name")
        if len(name) > 120:
            raise ApiError("文件名太长", 400, "bad_name")
        parent_abs, parent_rel = self.resolve(parent)
        if not os.path.isdir(parent_abs):
            raise ApiError("父目录不存在", 404, "not_found")
        target = os.path.join(parent_abs, name)
        if os.path.exists(target):
            raise ApiError("同名文件已存在", 409, "exists")
        try:
            if kind == "dir":
                os.mkdir(target)
            else:
                with open(target, "x", encoding="utf-8"):
                    pass
        except PermissionError:
            raise ApiError("没有权限创建", 403, "permission")
        except OSError as exc:
            raise ApiError("创建失败：%s" % exc, 500, "create_failed")
        rel = posixpath.join(parent_rel, name) if parent_rel else name
        return _entry(target, self.root)

    def _unique_target(self, parent_abs: str, name: str) -> str:
        base, ext = os.path.splitext(name)
        candidate = os.path.join(parent_abs, name)
        index = 2
        while os.path.exists(candidate):
            candidate = os.path.join(parent_abs, "%s_%d%s" % (base, index, ext))
            index += 1
        return candidate

    def import_paths(self, parent: str | None, sources: list[str]) -> dict[str, Any]:
        self._require_writable(parent)
        parent_abs, parent_rel = self.resolve(parent)
        if not os.path.isdir(parent_abs):
            raise ApiError("目标目录不存在", 404, "not_found")
        entries: list[dict[str, Any]] = []
        errors: list[dict[str, str]] = []
        for raw in sources[:50]:
            src = os.path.abspath(os.path.expandvars(os.path.expanduser(str(raw).strip())))
            if not src or not os.path.exists(src):
                errors.append({"path": str(raw), "error": "不存在"})
                continue
            if os.path.normcase(src) == os.path.normcase(self.root):
                errors.append({"path": src, "error": "不能把工作区根目录粘贴到自身"})
                continue
            name = os.path.basename(src.rstrip("\\/")) or "untitled"
            dest = self._unique_target(parent_abs, name)
            if os.path.normcase(dest) == os.path.normcase(src):
                errors.append({"path": src, "error": "源和目标相同"})
                continue
            if os.path.isdir(src) and os.path.normcase(dest).startswith(os.path.normcase(src) + os.sep):
                errors.append({"path": src, "error": "不能把文件夹复制到自身里面"})
                continue
            try:
                if os.path.isdir(src):
                    shutil.copytree(src, dest)
                else:
                    shutil.copy2(src, dest)
                entries.append(_entry(dest, self.root))
            except PermissionError:
                errors.append({"path": src, "error": "没有权限"})
            except (OSError, shutil.Error) as exc:
                errors.append({"path": src, "error": str(exc)})
        return {"entries": entries, "errors": errors}

    def save_upload(self, parent: str | None, name: str, data: bytes, mkdirs: bool = False) -> dict[str, Any]:
        self._require_writable(parent)
        name = (name or "").strip()
        if not name or name in (".", "..") or any(ch in name for ch in '\\/:*?"<>|'):
            raise ApiError("文件名不合法", 400, "bad_name")
        if len(name) > 160:
            raise ApiError("文件名太长", 400, "bad_name")
        parent_abs, parent_rel = self.resolve(parent)
        if not os.path.isdir(parent_abs):
            if not mkdirs:
                raise ApiError("目标目录不存在", 404, "not_found")
            try:
                os.makedirs(parent_abs, exist_ok=True)
            except OSError as exc:
                raise ApiError("创建目录失败：%s" % exc, 500, "mkdir_failed")
        if len(data) > 80 * 1024 * 1024:
            raise ApiError("文件超过 80MB", 413, "too_large")
        dest = self._unique_target(parent_abs, name)
        try:
            with open(dest, "wb") as fh:
                fh.write(data)
        except PermissionError:
            raise ApiError("没有权限写入", 403, "permission")
        except OSError as exc:
            raise ApiError("写入失败：%s" % exc, 500, "write_failed")
        return _entry(dest, self.root)

    def rename(self, rel: str | None, new_name: str) -> dict[str, Any]:
        rel = self._require_writable(rel)
        abs_path, rel = self.resolve(rel)
        if abs_path == self.root:
            raise ApiError("不能重命名工作区根目录", 400, "bad_name")
        new_name = (new_name or "").strip()
        if not new_name or new_name in (".", "..") or any(ch in new_name for ch in '\\/:*?"<>|'):
            raise ApiError("文件名不合法", 400, "bad_name")
        dest = os.path.join(os.path.dirname(abs_path), new_name)
        if os.path.exists(dest):
            raise ApiError("同名文件已存在", 409, "exists")
        try:
            os.rename(abs_path, dest)
        except PermissionError:
            raise ApiError("没有权限重命名", 403, "permission")
        except OSError as exc:
            raise ApiError("重命名失败：%s" % exc, 500, "rename_failed")
        new_rel = posixpath.join(posixpath.dirname(rel), new_name)
        return {"old": rel, "new": new_rel, "entry": _entry(dest, self.root)}

    def read_asset(self, rel: str | None) -> tuple[bytes, str]:
        abs_path, rel = self.resolve(rel)
        if not os.path.isfile(abs_path):
            raise ApiError("资源不存在", 404, "not_found")
        ext = os.path.splitext(abs_path)[1].lower()
        allowed = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp"}
        if ext not in allowed:
            raise ApiError("只允许预览图片资源", 415, "unsupported_type")
        if os.path.getsize(abs_path) > 20 * 1024 * 1024:
            raise ApiError("图片超过 20MB", 413, "too_large")
        ctype = mimetypes.guess_type(abs_path)[0] or "application/octet-stream"
        with open(abs_path, "rb") as fh:
            return fh.read(), ctype

    def archive(self, rel: str | None, year: str, project: str) -> dict[str, Any]:
        rel = self._require_writable(rel)
        abs_path, rel = self.resolve(rel)
        if not os.path.isfile(abs_path):
            raise ApiError("只能归档文件", 400, "not_file")
        year = (year or "").strip()
        project = (project or "").strip()
        if not re.match(r"^\d{4}$", year):
            raise ApiError("年份必须是四位数字", 400, "bad_year")
        if not project or project in (".", "..") or any(ch in project for ch in '\\/:*?"<>|'):
            raise ApiError("项目名不合法", 400, "bad_project")
        target_dir = os.path.join(self.root, year, project)
        try:
            os.makedirs(target_dir, exist_ok=True)
        except OSError as exc:
            raise ApiError("创建归档目录失败：%s" % exc, 500, "mkdir_failed")
        name = os.path.basename(abs_path)
        dest = self._unique_target(target_dir, name)
        try:
            shutil.move(abs_path, dest)
        except PermissionError:
            raise ApiError("没有权限移动文件", 403, "permission")
        except (OSError, shutil.Error) as exc:
            raise ApiError("归档失败：%s" % exc, 500, "archive_failed")
        new_rel = posixpath.join(year, project, os.path.basename(dest))
        return {"old": rel, "new": new_rel, "entry": _entry(dest, self.root)}

    def set_readonly(self, rel: str | None, readonly: bool) -> dict[str, Any]:
        rel = self._require_writable(rel)
        abs_path, rel = self.resolve(rel)
        if not os.path.isfile(abs_path):
            raise ApiError("文件不存在", 404, "not_found")
        st = os.stat(abs_path)
        mode = st.st_mode
        if readonly:
            mode = mode & ~stat.S_IWRITE
        else:
            mode = mode | stat.S_IWRITE
        try:
            os.chmod(abs_path, mode)
        except OSError:
            raise ApiError("修改只读属性失败", 500, "chmod_failed")
        return {"path": rel, "readonly": _is_readonly(abs_path)}

    def trash(self, rel: str | None) -> dict[str, Any]:
        rel = self._require_writable(rel)
        abs_path, rel = self.resolve(rel)
        if abs_path == self.root:
            raise ApiError("不能删除工作区根目录", 400, "bad_path")
        if not os.path.exists(abs_path):
            raise ApiError("文件不存在", 404, "not_found")
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        dest_root = os.path.join(paths.TRASH_DIR, self.key, stamp)
        dest = os.path.join(dest_root, *rel.split("/"))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        try:
            shutil.move(abs_path, dest)
        except PermissionError:
            raise ApiError("没有权限删除", 403, "permission")
        except OSError as exc:
            raise ApiError("删除失败：%s" % exc, 500, "delete_failed")
        manifest = os.path.join(dest_root, "manifest.json")
        try:
            with open(manifest, "a", encoding="utf-8") as fh:
                fh.write(json.dumps({
                    "workspace": self.root,
                    "path": rel,
                    "deleted_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                }, ensure_ascii=False) + "\n")
        except OSError:
            pass
        return {"trashed": rel, "to": dest}

    def trash_list(self) -> list[dict[str, Any]]:
        root = os.path.join(paths.TRASH_DIR, self.key)
        if not os.path.isdir(root):
            return []
        items: list[dict[str, Any]] = []
        for stamp in os.listdir(root):
            folder = os.path.join(root, stamp)
            manifest = os.path.join(folder, "manifest.json")
            if not os.path.isdir(folder) or not os.path.isfile(manifest):
                continue
            try:
                with open(manifest, "r", encoding="utf-8") as fh:
                    lines = [line.strip() for line in fh if line.strip()]
            except OSError:
                continue
            for index, line in enumerate(lines):
                try:
                    meta = json.loads(line)
                except ValueError:
                    continue
                rel = str(meta.get("path") or "")
                if not rel:
                    continue
                source = os.path.join(folder, *rel.split("/"))
                items.append({
                    "id": stamp + ":" + str(index),
                    "path": rel,
                    "deleted_at": meta.get("deleted_at", ""),
                    "exists": os.path.exists(source),
                })
        items.sort(key=lambda item: item.get("deleted_at", ""), reverse=True)
        return items

    def restore_trash(self, ident: str) -> dict[str, Any]:
        raw = str(ident or "")
        if not re.fullmatch(r"\d{8}-\d{6}(?:-\d+)?:\d{1,5}", raw):
            raise ApiError("回收站记录无效", 400, "bad_id")
        stamp, index_text = raw.rsplit(":", 1)
        folder = os.path.join(paths.TRASH_DIR, self.key, stamp)
        manifest = os.path.join(folder, "manifest.json")
        try:
            with open(manifest, "r", encoding="utf-8") as fh:
                lines = [line for line in fh if line.strip()]
        except OSError:
            raise ApiError("回收站记录不存在", 404, "not_found")
        index = int(index_text)
        if index < 0 or index >= len(lines):
            raise ApiError("回收站记录不存在", 404, "not_found")
        try:
            meta = json.loads(lines[index])
        except ValueError:
            raise ApiError("回收站记录损坏", 500, "bad_manifest")
        rel = self._require_writable(str(meta.get("path") or ""))
        source = os.path.join(folder, *rel.split("/"))
        if not os.path.exists(source):
            raise ApiError("回收站里的文件已经不存在", 404, "not_found")
        dest, rel = self.resolve(rel)
        if os.path.exists(dest):
            raise ApiError("目标位置已经有同名文件，先移走再恢复", 409, "exists")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        try:
            shutil.move(source, dest)
        except OSError as exc:
            raise ApiError("恢复失败：%s" % exc, 500, "restore_failed")
        del lines[index]
        try:
            if lines:
                with open(manifest, "w", encoding="utf-8") as fh:
                    fh.writelines(lines)
            else:
                shutil.rmtree(folder, ignore_errors=True)
        except OSError:
            pass
        return {"path": rel}


def list_drives() -> list[dict[str, str]]:
    drives = []
    for letter in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        root = f"{letter}:\\"
        if os.path.exists(root):
            drives.append({"name": root, "path": root, "label": f"{letter}: 本地磁盘" if letter == "C" else root})
    return drives


def list_dirs(path: str | None) -> dict[str, Any]:
    if not path:
        return {"path": "", "parent": None, "dirs": list_drives()}
    raw = os.path.expandvars(os.path.expanduser(path))
    if not os.path.isabs(raw):
        raise ApiError("请输入绝对路径", 400, "bad_path")
    abs_path = os.path.abspath(raw)
    if not os.path.isdir(abs_path):
        raise ApiError("目录不存在", 404, "not_found")
    dirs: list[dict[str, str]] = []
    try:
        with os.scandir(abs_path) as it:
            for de in it:
                try:
                    if de.is_dir():
                        dirs.append({"name": de.name, "path": os.path.join(abs_path, de.name)})
                except OSError:
                    continue
    except PermissionError:
        raise ApiError("没有权限读取该目录", 403, "permission")
    dirs.sort(key=lambda d: d["name"].casefold())
    parent = os.path.dirname(abs_path)
    if os.path.normcase(parent) == os.path.normcase(abs_path):
        parent = None
    return {"path": abs_path, "parent": parent, "dirs": dirs[:3000]}
