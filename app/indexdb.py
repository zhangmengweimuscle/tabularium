"""Background SQLite index for table references.

The index is deliberately small: one row per text file plus one row for each
``FROM / JOIN / INSERT INTO / UPDATE / MERGE INTO`` table reference found in
SQL blocks.  Full-text search still scans on demand; this index exists so a
table name can be looked up across archived scripts quickly.
"""
from __future__ import annotations

import json
import logging
import os
import re
import sqlite3
import threading
import time
from typing import Any

from . import meta, paths
from .fsx import Workspace, decode_bytes

LOG = logging.getLogger("tabularium.index")

SCHEMA_VERSION = "4"
TEXT_EXTS = {".md", ".markdown", ".sql", ".txt"}
MAX_INDEX_BYTES = 4 * 1024 * 1024
FENCE_OPEN_RE = re.compile(r"^\s*```\s*([^`]*?)\s*$")
FENCE_CLOSE_RE = re.compile(r"^\s*```\s*$")
SQL_LANG_RE = re.compile(r"sql|oracle|mysql|gbase|gauss|plsql", re.IGNORECASE)
_IDENT = r"[`\"\[]?[A-Za-z_\u4e00-\u9fff][A-Za-z0-9_$\u4e00-\u9fff#]*[`\"\]]?"
TABLE_RE = re.compile(
    r"(?:\bFROM|\bJOIN|\bINSERT\s+INTO|\bUPDATE|\bDELETE\s+FROM|\bMERGE\s+INTO)"
    r"\s+(" + _IDENT + r")(?:\s*\.\s*(" + _IDENT + r"))?",
    re.IGNORECASE,
)
TABLE_ALIAS_RE = re.compile(
    r"(?:\bFROM|\bJOIN|\bINSERT\s+INTO|\bUPDATE|\bDELETE\s+FROM|\bMERGE\s+INTO)"
    r"\s+(" + _IDENT + r"(?:\s*\.\s*" + _IDENT + r")?)"
    r"(?:\s+(?:AS\s+)?(" + _IDENT + r"))?",
    re.IGNORECASE,
)
FIELD_REF_RE = re.compile(
    r"(?<![\w$#])(" + _IDENT + r")\s*\.\s*(" + _IDENT + r")(?![\w$#])",
    re.IGNORECASE,
)
FIELD_TOKEN_RE = re.compile(
    r"(?<![\w$#.])(" + _IDENT + r")(?![\w$#.])",
    re.IGNORECASE,
)
SQL_WORDS = {
    "SELECT", "FROM", "WHERE", "GROUP", "ORDER", "BY", "HAVING", "JOIN", "LEFT",
    "RIGHT", "INNER", "OUTER", "FULL", "CROSS", "ON", "AS", "AND", "OR", "NOT",
    "NULL", "IS", "IN", "NOT", "LIKE", "BETWEEN", "EXISTS", "CASE", "WHEN",
    "THEN", "ELSE", "END", "UNION", "ALL", "DISTINCT", "TOP", "LIMIT", "OFFSET",
    "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "MERGE", "USING",
    "WITH", "RECURSIVE", "OVER", "PARTITION", "ASC", "DESC", "PRIMARY", "KEY",
    "CREATE", "ALTER", "DROP", "TABLE", "VIEW", "INDEX", "IF", "BEGIN", "COMMIT",
    "ROLLBACK", "DECLARE", "CURSOR", "FETCH", "LOOP", "RETURN", "RETURNING",
    "SYSDATE", "SYSTIMESTAMP", "ROWNUM", "LEVEL", "CONNECT", "START",
    "DATE", "TIMESTAMP", "INTERVAL", "NUMBER", "VARCHAR", "VARCHAR2", "CHAR",
    "INT", "INTEGER", "DECIMAL", "NUMERIC", "BOOLEAN", "BLOB", "CLOB",
}
ALIAS_RESERVED = {
    "SELECT", "WHERE", "SET", "VALUES", "DUAL", "ON", "AS", "WITH", "USING",
    "LEFT", "RIGHT", "INNER", "OUTER", "FULL", "CROSS", "JOIN", "GROUP",
    "ORDER", "HAVING", "UNION", "MINUS", "INTERSECT", "LIMIT", "OFFSET",
    "RETURNING", "WHEN", "THEN", "END",
}
RESERVED_NAMES = {"SELECT", "WHERE", "SET", "VALUES", "DUAL", "ON", "AS", "WITH"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY,
  mtime INTEGER NOT NULL,
  size INTEGER NOT NULL,
  ext TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  dialect TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  tables TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS refs (
  path TEXT NOT NULL,
  line INTEGER NOT NULL,
  table_name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  dialect TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  block TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (path, line, name_key)
);
CREATE INDEX IF NOT EXISTS refs_name ON refs(name_key);
CREATE TABLE IF NOT EXISTS field_refs (
  path TEXT NOT NULL,
  line INTEGER NOT NULL,
  table_name TEXT NOT NULL,
  table_key TEXT NOT NULL,
  column_name TEXT NOT NULL,
  column_key TEXT NOT NULL,
  dialect TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  block TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (path, line, table_key, column_key)
);
CREATE INDEX IF NOT EXISTS field_refs_name ON field_refs(table_key, column_key);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


def normalize_dialect(value: Any, fallback: str = "gbase") -> str:
    text = str(value or "").lower()
    if "oracle" in text:
        return "oracle"
    if "gauss" in text or "postgres" in text or text == "pg":
        return "gauss"
    if "mysql" in text or "maria" in text:
        return "mysql"
    if "gbase" in text or text == "8a":
        return "gbase"
    return fallback


def clean_table_name(raw: str) -> str:
    name = (raw or "").strip().strip('`"[]')
    if "." in name:
        name = name.split(".")[-1].strip('`"[]')
    if not name or not re.match(r"^[A-Za-z_\u4e00-\u9fff][\w$\u4e00-\u9fff#]*$", name):
        return ""
    return name


def clean_column_name(raw: str) -> str:
    name = (raw or "").strip().strip('`"[]')
    if not name or not re.match(r"^[A-Za-z_\u4e00-\u9fff][\w$\u4e00-\u9fff#]*$", name):
        return ""
    return name


def parse_field_query(raw: str) -> tuple[str, str]:
    text = (raw or "").strip().strip('`"[]')
    if "." not in text:
        return "", ""
    parts = [part for part in re.split(r"\s*\.\s*", text) if part]
    if len(parts) < 2:
        return "", ""
    table = clean_table_name(parts[-2])
    column = clean_column_name(parts[-1])
    return table, column


def sql_blocks(text: str, ext: str, fm_dialect: str) -> list[tuple[int, str, str]]:
    """Return ``(start_line_1_based, sql_text, dialect)`` blocks."""
    if ext == ".sql":
        return [(1, text, normalize_dialect(fm_dialect))]
    lines = text.split("\n")
    blocks: list[tuple[int, str, str]] = []
    in_block = False
    start = 0
    lang = ""
    for index, line in enumerate(lines, 1):
        if not in_block:
            match = FENCE_OPEN_RE.match(line)
            if not match:
                continue
            info = (match.group(1) or "").strip().lower()
            if info and (info.startswith("sql") or SQL_LANG_RE.search(info)):
                in_block = True
                start = index + 1
                lang = info
            continue
        if FENCE_CLOSE_RE.match(line):
            body = "\n".join(lines[start - 1:index - 1])
            blocks.append((start, body, normalize_dialect(lang, normalize_dialect(fm_dialect))))
            in_block = False
    return blocks


def _mask_sql(block: str) -> str:
    """Blank out strings/comments while keeping offsets and newlines stable."""
    chars = list(block)
    i = 0
    size = len(block)
    state = "normal"
    while i < size:
        ch = block[i]
        nxt = block[i + 1] if i + 1 < size else ""
        if state == "line":
            if ch == "\n":
                state = "normal"
            else:
                chars[i] = " "
            i += 1
            continue
        if state == "block":
            if ch == "*" and nxt == "/":
                chars[i] = " "
                chars[i + 1] = " "
                i += 2
                state = "normal"
            else:
                if ch != "\n":
                    chars[i] = " "
                i += 1
            continue
        if state == "string":
            if ch == "'":
                if nxt == "'":
                    chars[i] = " "
                    chars[i + 1] = " "
                    i += 2
                    continue
                chars[i] = " "
                i += 1
                state = "normal"
            else:
                if ch != "\n":
                    chars[i] = " "
                i += 1
            continue
        if ch == "'":
            chars[i] = " "
            i += 1
            state = "string"
        elif ch == "-" and nxt == "-":
            chars[i] = " "
            chars[i + 1] = " "
            i += 2
            state = "line"
        elif ch == "/" and nxt == "*":
            chars[i] = " "
            chars[i + 1] = " "
            i += 2
            state = "block"
        else:
            i += 1
    return "".join(chars)


def analyze_text(path: str, text: str, ext: str) -> dict[str, Any]:
    fm = meta.parse_front_matter(text) or {}
    tags = meta.as_list(fm.get("tags"))
    fm_dialect = normalize_dialect(fm.get("dialect")) if fm.get("dialect") else ""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    refs: list[dict[str, Any]] = []
    field_refs: list[dict[str, Any]] = []
    table_names: dict[str, str] = {}
    for start, block, dialect in sql_blocks(text.replace("\r\n", "\n").replace("\r", "\n"), ext, fm_dialect):
        aliases: dict[str, str] = {}
        for match in TABLE_ALIAS_RE.finditer(block):
            name = clean_table_name(match.group(1))
            if not name or name.upper() in RESERVED_NAMES:
                continue
            aliases[name.casefold()] = name
            alias = (match.group(2) or "").strip().strip('`"[]')
            if alias and alias.upper() not in ALIAS_RESERVED:
                aliases[alias.casefold()] = name
        for match in TABLE_RE.finditer(block):
            raw = match.group(1)
            if match.group(2):
                raw = match.group(1) + "." + match.group(2)
            name = clean_table_name(raw)
            if not name or name.upper() in RESERVED_NAMES:
                continue
            line_no = start + block[:match.start(1)].count("\n")
            snippet = lines[line_no - 1].strip() if 0 < line_no <= len(lines) else ""
            if len(snippet) > 240:
                snippet = snippet[:240] + "…"
            table_names[name.casefold()] = name
            refs.append({
                "line": line_no,
                "table_name": name,
                "name_key": name.casefold(),
                "dialect": dialect,
                "snippet": snippet,
                "block": block.strip(),
            })
        seen_fields: set[tuple[int, str, str]] = set()
        for match in FIELD_REF_RE.finditer(block):
            owner = (match.group(1) or "").strip().strip('`"[]')
            column = clean_column_name(match.group(2))
            table = aliases.get(owner.casefold())
            if not table or not column:
                continue
            line_no = start + block[:match.start(1)].count("\n")
            key = (line_no, table.casefold(), column.casefold())
            if key in seen_fields:
                continue
            seen_fields.add(key)
            snippet = lines[line_no - 1].strip() if 0 < line_no <= len(lines) else ""
            if len(snippet) > 240:
                snippet = snippet[:240] + "…"
            field_refs.append({
                "line": line_no,
                "table_name": table,
                "table_key": table.casefold(),
                "column_name": column,
                "column_key": column.casefold(),
                "dialect": dialect,
                "snippet": snippet,
                "block": block.strip(),
            })
        # Single-table blocks can resolve unqualified columns (SELECT pay_time
        # FROM ORD_ORDER).  Multi-table blocks stay conservative because an
        # unqualified name would be ambiguous.
        distinct_tables = {value for value in aliases.values() if value}
        if len(distinct_tables) == 1:
            table = next(iter(distinct_tables))
            clean_block = _mask_sql(block)
            for match in FIELD_TOKEN_RE.finditer(clean_block):
                raw = match.group(1)
                upper = raw.upper()
                if upper in SQL_WORDS or upper in ALIAS_RESERVED:
                    continue
                if raw.casefold() in aliases or raw.casefold() == table.casefold():
                    continue
                if re.search(r"\bAS\s*$", clean_block[:match.start()], re.IGNORECASE):
                    continue
                if re.match(r"\s*\(", clean_block[match.end():]):
                    continue
                column = clean_column_name(raw)
                if not column:
                    continue
                line_no = start + clean_block[:match.start(1)].count("\n")
                key = (line_no, table.casefold(), column.casefold())
                if key in seen_fields:
                    continue
                seen_fields.add(key)
                snippet = lines[line_no - 1].strip() if 0 < line_no <= len(lines) else ""
                if len(snippet) > 240:
                    snippet = snippet[:240] + "…"
                field_refs.append({
                    "line": line_no,
                    "table_name": table,
                    "table_key": table.casefold(),
                    "column_name": column,
                    "column_key": column.casefold(),
                    "dialect": dialect,
                    "snippet": snippet,
                    "block": block.strip(),
                })
    return {
        "path": path,
        "ext": ext.lstrip("."),
        "title": str(fm.get("title") or ""),
        "status": str(fm.get("status") or ""),
        "date": str(fm.get("date") or ""),
        "dialect": fm_dialect or (normalize_dialect(fm.get("dialect")) if fm.get("dialect") else ""),
        "summary": str(fm.get("summary") or ""),
        "tags": tags,
        "tables": sorted(table_names.values(), key=str.casefold),
        "refs": refs,
        "field_refs": field_refs,
    }


class Indexer:
    def __init__(self, workspace: Workspace) -> None:
        os.makedirs(paths.INDEX_DIR, exist_ok=True)
        self.workspace = workspace
        self.db_path = os.path.join(paths.INDEX_DIR, "%s.db" % workspace.key)
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._queued: set[str] = set()
        self._rescan = False
        self.state = "ready" if os.path.exists(self.db_path) else "idle"
        self.error = ""
        self.done = 0
        self.total = 0
        self.counts = {"files": 0, "tables": 0, "refs": 0}
        self.updated = ""
        self._load_summary()

    # ---------- public ----------

    def status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "state": self.state,
                "done": self.done,
                "total": self.total,
                "files": self.counts.get("files", 0),
                "tables": self.counts.get("tables", 0),
                "refs": self.counts.get("refs", 0),
                "updated": self.updated,
                "error": self.error,
            }

    def start(self, force: bool = False) -> dict[str, Any]:
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return self.status_locked()
            if self.state == "refreshing":
                self._rescan = True
                return self.status_locked()
            self._stop.clear()
            self.state = "indexing"
            self.error = ""
            self.done = 0
            self.total = 0
            self._thread = threading.Thread(
                target=self._run,
                args=(force,),
                name="tabularium-index",
                daemon=True,
            )
            self._thread.start()
            return self.status_locked()

    def stop(self) -> None:
        self._stop.set()

    def request_scan(self) -> None:
        """Request an incremental full scan (cheap when files are unchanged)."""
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                self._rescan = True
                return
            if self.state == "refreshing":
                self._rescan = True
                return
        self.start(force=False)

    def refresh_paths(self, paths: list[str]) -> None:
        """Refresh a handful of files immediately (used after a save)."""
        pending = {path for path in paths if path}
        if not pending:
            return
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                self._queued.update(pending)
                return
            if self.state == "refreshing":
                self._queued.update(pending)
                return
            self.state = "refreshing"
        try:
            conn = self._connect()
            try:
                self._ensure_schema(conn)
                for rel in pending:
                    self._refresh_one(conn, rel)
                conn.execute(
                    "INSERT OR REPLACE INTO meta(key, value) VALUES('updated', ?)",
                    (time.strftime("%Y-%m-%d %H:%M:%S"),),
                )
                conn.commit()
                counts = self._counts(conn)
            finally:
                conn.close()
            with self._lock:
                self.counts = counts
                self.updated = time.strftime("%Y-%m-%d %H:%M:%S")
                self.error = ""
        except Exception as exc:  # noqa: BLE001 - keep the index usable
            LOG.warning("index refresh failed: %s", exc)
            with self._lock:
                self.error = ""
        finally:
            with self._lock:
                self.state = "ready"
                queued = set(self._queued)
                self._queued.clear()
                rescan = self._rescan
                self._rescan = False
            if queued and not self._stop.is_set():
                self.refresh_paths(list(queued))
            if rescan and not self._stop.is_set():
                self.start(force=False)

    def _refresh_one(self, conn: sqlite3.Connection, rel: str) -> None:
        ext = os.path.splitext(rel)[1].lower()
        if ext not in TEXT_EXTS:
            self._delete_path(conn, rel)
            return
        try:
            abs_path, _ = self.workspace.resolve(rel)
            st = os.stat(abs_path)
        except OSError:
            self._delete_path(conn, rel)
            return
        if st.st_size > MAX_INDEX_BYTES:
            self._delete_path(conn, rel)
            return
        try:
            with open(abs_path, "rb") as fh:
                text, _encoding = decode_bytes(fh.read())
        except OSError:
            self._delete_path(conn, rel)
            return
        payload = analyze_text(rel, text, os.path.splitext(rel)[1].lower())
        self._write_payload(conn, payload, int(st.st_mtime * 1000), int(st.st_size))

    def lookup(self, name: str, limit: int = 100, offset: int = 0) -> dict[str, Any]:
        display = clean_table_name(name)
        offset = max(0, int(offset))
        if not display:
            return {"name": "", "count": 0, "refs": [], "truncated": False, "offset": offset, "state": self.state}
        key = display.casefold()
        if not os.path.exists(self.db_path):
            return {"name": display, "count": 0, "refs": [], "truncated": False, "offset": offset, "state": self.state}
        try:
            conn = self._read_conn()
        except sqlite3.Error:
            return {"name": display, "count": 0, "refs": [], "truncated": False, "offset": offset, "state": self.state}
        try:
            total = conn.execute("SELECT COUNT(*) FROM refs WHERE name_key = ?", (key,)).fetchone()[0]
            rows = conn.execute(
                "SELECT r.path, r.line, r.table_name, r.dialect, r.snippet, r.block, "
                "f.mtime, f.title, f.status, f.date, f.summary "
                "FROM refs r LEFT JOIN files f ON f.path = r.path "
                "WHERE r.name_key = ? "
                "ORDER BY COALESCE(f.mtime, 0) DESC, r.path COLLATE NOCASE, r.line "
                "LIMIT ? OFFSET ?",
                (key, max(1, min(500, int(limit))), offset),
            ).fetchall()
        except sqlite3.Error as exc:
            LOG.debug("index lookup failed: %s", exc)
            return {"name": display, "count": 0, "refs": [], "truncated": False, "offset": offset, "state": self.state}
        finally:
            conn.close()
        refs = [
            {
                "path": row["path"],
                "line": row["line"],
                "table": row["table_name"],
                "dialect": row["dialect"],
                "text": row["snippet"],
                "block": row["block"] or row["snippet"],
                "mtime": int(row["mtime"] or 0),
                "title": row["title"] or "",
                "status": row["status"] or "",
                "date": row["date"] or "",
                "summary": row["summary"] or "",
            }
            for row in rows
        ]
        return {
            "name": display,
            "mode": "table",
            "count": total,
            "files": len({item["path"] for item in refs}),
            "refs": refs,
            "truncated": offset + len(refs) < total,
            "offset": offset,
            "state": self.state,
        }

    def lookup_field(self, name: str, limit: int = 100, offset: int = 0) -> dict[str, Any]:
        table, column = parse_field_query(name)
        display = (table + "." + column) if (table and column) else ""
        offset = max(0, int(offset))
        if not table or not column:
            return {"name": display, "mode": "field", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        table_key = table.casefold()
        column_key = column.casefold()
        if not os.path.exists(self.db_path):
            return {"name": display, "mode": "field", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        try:
            conn = self._read_conn()
        except sqlite3.Error:
            return {"name": display, "mode": "field", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        try:
            total = conn.execute(
                "SELECT COUNT(*) FROM field_refs WHERE table_key = ? AND column_key = ?",
                (table_key, column_key),
            ).fetchone()[0]
            rows = conn.execute(
                "SELECT r.path, r.line, r.table_name, r.column_name, r.dialect, r.snippet, r.block, "
                "f.mtime, f.title, f.status, f.date, f.summary "
                "FROM field_refs r LEFT JOIN files f ON f.path = r.path "
                "WHERE r.table_key = ? AND r.column_key = ? "
                "ORDER BY COALESCE(f.mtime, 0) DESC, r.path COLLATE NOCASE, r.line "
                "LIMIT ? OFFSET ?",
                (table_key, column_key, max(1, min(500, int(limit))), offset),
            ).fetchall()
        except sqlite3.Error as exc:
            LOG.debug("field lookup failed: %s", exc)
            return {"name": display, "mode": "field", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        finally:
            conn.close()
        refs = [
            {
                "path": row["path"],
                "line": row["line"],
                "table": row["table_name"],
                "column": row["column_name"],
                "dialect": row["dialect"],
                "text": row["snippet"],
                "block": row["block"] or row["snippet"],
                "mtime": int(row["mtime"] or 0),
                "title": row["title"] or "",
                "status": row["status"] or "",
                "date": row["date"] or "",
                "summary": row["summary"] or "",
            }
            for row in rows
        ]
        return {
            "name": display,
            "mode": "field",
            "table": table,
            "column": column,
            "count": total,
            "files": len({item["path"] for item in refs}),
            "refs": refs,
            "truncated": offset + len(refs) < total,
            "offset": offset,
            "state": self.state,
        }

    def lookup_column(self, name: str, limit: int = 100, offset: int = 0) -> dict[str, Any]:
        column = clean_column_name(name)
        offset = max(0, int(offset))
        if not column:
            return {"name": "", "mode": "column", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        column_key = column.casefold()
        if not os.path.exists(self.db_path):
            return {"name": column, "mode": "column", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        try:
            conn = self._read_conn()
        except sqlite3.Error:
            return {"name": column, "mode": "column", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        try:
            total = conn.execute(
                "SELECT COUNT(*) FROM field_refs WHERE column_key = ?", (column_key,)
            ).fetchone()[0]
            rows = conn.execute(
                "SELECT r.path, r.line, r.table_name, r.column_name, r.dialect, r.snippet, r.block, "
                "f.mtime, f.title, f.status, f.date, f.summary "
                "FROM field_refs r LEFT JOIN files f ON f.path = r.path "
                "WHERE r.column_key = ? "
                "ORDER BY COALESCE(f.mtime, 0) DESC, r.path COLLATE NOCASE, r.line "
                "LIMIT ? OFFSET ?",
                (column_key, max(1, min(500, int(limit))), offset),
            ).fetchall()
        except sqlite3.Error as exc:
            LOG.debug("column lookup failed: %s", exc)
            return {"name": column, "mode": "column", "count": 0, "refs": [],
                    "truncated": False, "offset": offset, "state": self.state}
        finally:
            conn.close()
        refs = [
            {
                "path": row["path"],
                "line": row["line"],
                "table": row["table_name"],
                "column": row["column_name"],
                "dialect": row["dialect"],
                "text": row["snippet"],
                "block": row["block"] or row["snippet"],
                "mtime": int(row["mtime"] or 0),
                "title": row["title"] or "",
                "status": row["status"] or "",
                "date": row["date"] or "",
                "summary": row["summary"] or "",
            }
            for row in rows
        ]
        return {
            "name": column,
            "mode": "column",
            "column": column,
            "count": total,
            "files": len({item["path"] for item in refs}),
            "refs": refs,
            "truncated": offset + len(refs) < total,
            "offset": offset,
            "state": self.state,
        }

    def completions(self) -> dict[str, Any]:
        """Cross-file table/field names for the local completion popup."""
        if not os.path.exists(self.db_path):
            return {"tables": [], "fields": [], "state": self.state}
        try:
            conn = self._read_conn()
        except sqlite3.Error:
            return {"tables": [], "fields": [], "state": self.state}
        try:
            table_rows = conn.execute(
                "SELECT table_name, COUNT(*) AS count FROM refs "
                "GROUP BY name_key ORDER BY count DESC, table_name COLLATE NOCASE LIMIT 3000"
            ).fetchall()
            field_rows = conn.execute(
                "SELECT table_name, column_name, COUNT(*) AS count FROM field_refs "
                "GROUP BY table_key, column_key "
                "ORDER BY count DESC, table_name COLLATE NOCASE, column_name COLLATE NOCASE LIMIT 8000"
            ).fetchall()
        except sqlite3.Error as exc:
            LOG.debug("completion query failed: %s", exc)
            return {"tables": [], "fields": [], "state": self.state}
        finally:
            conn.close()
        return {
            "tables": [{"name": row["table_name"], "count": int(row["count"])} for row in table_rows],
            "fields": [
                {"table": row["table_name"], "column": row["column_name"], "count": int(row["count"])}
                for row in field_rows
            ],
            "state": self.state,
        }

    # ---------- internals ----------

    def status_locked(self) -> dict[str, Any]:
        return {
            "state": self.state,
            "done": self.done,
            "total": self.total,
            "files": self.counts.get("files", 0),
            "tables": self.counts.get("tables", 0),
            "refs": self.counts.get("refs", 0),
            "updated": self.updated,
            "error": self.error,
        }

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout = 5000")
        conn.execute("PRAGMA journal_mode = WAL")
        return conn

    def _read_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=5)
        conn.row_factory = sqlite3.Row
        return conn

    def _load_summary(self) -> None:
        if not os.path.exists(self.db_path):
            return
        try:
            conn = self._read_conn()
            version = conn.execute("SELECT value FROM meta WHERE key = 'schema_version'").fetchone()
            if not version or version[0] != SCHEMA_VERSION:
                conn.close()
                return
            row = conn.execute("SELECT COUNT(*) FROM files").fetchone()
            files = int(row[0]) if row else 0
            refs = conn.execute("SELECT COUNT(*) FROM refs").fetchone()[0]
            tables = conn.execute("SELECT COUNT(DISTINCT name_key) FROM refs").fetchone()[0]
            updated = conn.execute("SELECT value FROM meta WHERE key = 'updated'").fetchone()
            conn.close()
            self.counts = {"files": files, "tables": tables, "refs": refs}
            self.updated = updated[0] if updated else ""
            if files:
                self.state = "ready"
        except sqlite3.Error:
            return

    def _run(self, force: bool) -> None:
        try:
            self._build(force)
            with self._lock:
                self.state = "ready"
                self.error = ""
                self.done = self.total
                self.updated = time.strftime("%Y-%m-%d %H:%M:%S")
        except InterruptedError:
            with self._lock:
                self.state = "idle"
                self.error = ""
        except Exception as exc:  # noqa: BLE001 - surfaced to the UI
            LOG.exception("index build failed")
            with self._lock:
                self.state = "error"
                self.error = str(exc)
        finally:
            with self._lock:
                self._thread = None
                queued = set(self._queued)
                self._queued.clear()
                rescan = self._rescan
                self._rescan = False
            if queued and not self._stop.is_set():
                self.refresh_paths(list(queued))
            if rescan and not self._stop.is_set():
                self.start(force=False)

    def _build(self, force: bool) -> None:
        files = [
            rel for rel in self.workspace.all_files(limit=50000)
            if os.path.splitext(rel)[1].lower() in TEXT_EXTS
        ]
        with self._lock:
            self.total = len(files)
            self.done = 0
            self.state = "indexing"
        conn = self._connect()
        try:
            self._ensure_schema(conn)
            existing = {
                row["path"]: (row["mtime"], row["size"])
                for row in conn.execute("SELECT path, mtime, size FROM files")
            }
            current: set[str] = set()
            pending = 0
            for index, rel in enumerate(files, 1):
                if self._stop.is_set():
                    conn.rollback()
                    raise InterruptedError()
                current.add(rel)
                try:
                    abs_path, _ = self.workspace.resolve(rel)
                    st = os.stat(abs_path)
                except OSError:
                    continue
                mtime = int(st.st_mtime * 1000)
                size = int(st.st_size)
                if not force and existing.get(rel) == (mtime, size):
                    with self._lock:
                        self.done = index
                    continue
                if size > MAX_INDEX_BYTES:
                    self._delete_path(conn, rel)
                    with self._lock:
                        self.done = index
                    continue
                try:
                    with open(abs_path, "rb") as fh:
                        text, _encoding = decode_bytes(fh.read())
                except OSError:
                    self._delete_path(conn, rel)
                    with self._lock:
                        self.done = index
                    continue
                payload = analyze_text(rel, text, os.path.splitext(rel)[1].lower())
                self._write_payload(conn, payload, mtime, size)
                with self._lock:
                    self.done = index
                pending += 1
                if pending >= 100:
                    conn.commit()
                    pending = 0
            missing = set(existing) - current
            for rel in missing:
                self._delete_path(conn, rel)
            conn.execute(
                "INSERT OR REPLACE INTO meta(key, value) VALUES('schema_version', ?)",
                (SCHEMA_VERSION,),
            )
            conn.execute(
                "INSERT OR REPLACE INTO meta(key, value) VALUES('updated', ?)",
                (time.strftime("%Y-%m-%d %H:%M:%S"),),
            )
            conn.commit()
            counts = self._counts(conn)
            with self._lock:
                self.counts = counts
                self.updated = time.strftime("%Y-%m-%d %H:%M:%S")
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _ensure_schema(self, conn: sqlite3.Connection) -> None:
        old = None
        try:
            old = conn.execute("SELECT value FROM meta WHERE key = 'schema_version'").fetchone()
        except sqlite3.Error:
            pass
        if old is not None and old[0] != SCHEMA_VERSION:
            conn.executescript(
                "DROP TABLE IF EXISTS files; DROP TABLE IF EXISTS refs; "
                "DROP TABLE IF EXISTS field_refs; DROP TABLE IF EXISTS meta;"
            )
        conn.executescript(SCHEMA)
        conn.execute(
            "INSERT OR REPLACE INTO meta(key, value) VALUES('schema_version', ?)",
            (SCHEMA_VERSION,),
        )

    def _write_payload(self, conn: sqlite3.Connection, payload: dict[str, Any], mtime: int, size: int) -> None:
        path = payload["path"]
        conn.execute(
            "INSERT INTO files(path, mtime, size, ext, title, status, date, dialect, summary, tags, tables) "
            "VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT(path) DO UPDATE SET mtime=excluded.mtime, size=excluded.size, "
            "ext=excluded.ext, title=excluded.title, status=excluded.status, date=excluded.date, "
            "dialect=excluded.dialect, summary=excluded.summary, tags=excluded.tags, tables=excluded.tables",
            (
                path, mtime, size, payload["ext"], payload["title"], payload["status"],
                payload["date"], payload["dialect"], payload["summary"],
                json.dumps(payload["tags"], ensure_ascii=False),
                json.dumps(payload["tables"], ensure_ascii=False),
            ),
        )
        conn.execute("DELETE FROM refs WHERE path = ?", (path,))
        conn.executemany(
            "INSERT OR IGNORE INTO refs(path, line, table_name, name_key, dialect, snippet, block) "
            "VALUES(?, ?, ?, ?, ?, ?, ?)",
            [
                (path, ref["line"], ref["table_name"], ref["name_key"], ref["dialect"], ref["snippet"], ref["block"])
                for ref in payload["refs"]
            ],
        )
        conn.execute("DELETE FROM field_refs WHERE path = ?", (path,))
        conn.executemany(
            "INSERT OR IGNORE INTO field_refs(path, line, table_name, table_key, column_name, column_key, dialect, snippet, block) "
            "VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (path, ref["line"], ref["table_name"], ref["table_key"], ref["column_name"],
                 ref["column_key"], ref["dialect"], ref["snippet"], ref["block"])
                for ref in payload.get("field_refs", [])
            ],
        )

    def _delete_path(self, conn: sqlite3.Connection, rel: str) -> None:
        conn.execute("DELETE FROM files WHERE path = ?", (rel,))
        conn.execute("DELETE FROM refs WHERE path = ?", (rel,))
        conn.execute("DELETE FROM field_refs WHERE path = ?", (rel,))

    def _counts(self, conn: sqlite3.Connection) -> dict[str, int]:
        files = conn.execute("SELECT COUNT(*) FROM files").fetchone()[0]
        refs = conn.execute("SELECT COUNT(*) FROM refs").fetchone()[0]
        tables = conn.execute("SELECT COUNT(DISTINCT name_key) FROM refs").fetchone()[0]
        return {"files": int(files), "tables": int(tables), "refs": int(refs)}
