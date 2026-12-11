"""Editable local SQL snippets.

The eight built-in snippets are only defaults.  Users can add their own LOAD
statements and other commands from the editor, stored in
``data/sql-snippets.json`` so they survive upgrades.
"""
from __future__ import annotations

import json
import os
import secrets
import tempfile
from typing import Any

from . import paths
from .fsx import ApiError

MAX_ITEMS = 300
MAX_TEXT = 20000

DEFAULT_ITEMS: list[dict[str, str]] = [
    {
        "id": "date-range",
        "label": "日期区间",
        "hint": "AND 时间 >= :start_date",
        "text": "AND pay_time >= :start_date\nAND pay_time < :end_date",
    },
    {
        "id": "paging",
        "label": "分页",
        "hint": "LIMIT / OFFSET",
        "text": "LIMIT :page_size OFFSET :offset",
    },
    {
        "id": "count",
        "label": "统计行数",
        "hint": "COUNT(1)",
        "text": "SELECT COUNT(1) AS cnt\n    FROM table_name\n    WHERE 1 = 1;",
    },
    {
        "id": "coalesce",
        "label": "空值处理",
        "hint": "COALESCE",
        "text": "COALESCE(column_name, 0)",
    },
    {
        "id": "concat",
        "label": "字符串拼接",
        "hint": "CONCAT",
        "text": "CONCAT(column_a, '-', column_b)",
    },
    {
        "id": "distinct",
        "label": "去重查询",
        "hint": "DISTINCT",
        "text": "SELECT DISTINCT column_name\n    FROM table_name;",
    },
    {
        "id": "cte",
        "label": "CTE 临时结果",
        "hint": "WITH ... AS",
        "text": "WITH t AS (\n    SELECT column_a, column_b\n        FROM table_name\n        WHERE 1 = 1\n)\nSELECT *\n    FROM t;",
    },
    {
        "id": "row-number",
        "label": "分组排名",
        "hint": "ROW_NUMBER() OVER",
        "text": "ROW_NUMBER() OVER (PARTITION BY group_col ORDER BY sort_col DESC) AS rn",
    },
]


def _clean_items(raw: Any) -> list[dict[str, str]]:
    if not isinstance(raw, list):
        raise ApiError("SQL 模板格式不正确", 400, "bad_sql_snippets")
    items: list[dict[str, str]] = []
    seen: set[str] = set()
    for entry in raw[:MAX_ITEMS]:
        if not isinstance(entry, dict):
            continue
        label = str(entry.get("label") or "").strip()[:80]
        hint = str(entry.get("hint") or "").strip()[:200]
        text = str(entry.get("text") or "")
        if not label or not text.strip():
            continue
        if len(text) > MAX_TEXT:
            raise ApiError("SQL 模板内容不能超过 20000 字", 413, "sql_snippet_too_large")
        ident = str(entry.get("id") or "").strip()
        if not ident or ident in seen:
            ident = "custom-" + secrets.token_hex(5)
        seen.add(ident)
        items.append({"id": ident, "label": label, "hint": hint, "text": text})
    return items


def _write(items: list[dict[str, str]]) -> None:
    path = paths.SQL_SNIPPETS_FILE
    os.makedirs(os.path.dirname(path), exist_ok=True)
    payload = {"schema_version": 1, "items": items}
    fd, tmp = tempfile.mkstemp(prefix=".sql-snippets-", suffix=".tmp", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    except OSError as exc:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise ApiError("SQL 模板保存失败：%s" % exc, 500, "sql_snippets_write_failed") from exc


def read_items() -> list[dict[str, str]]:
    path = paths.SQL_SNIPPETS_FILE
    if not os.path.exists(path):
        _write(DEFAULT_ITEMS)
        return [dict(item) for item in DEFAULT_ITEMS]
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        raise ApiError("SQL 模板读取失败：%s" % exc, 500, "sql_snippets_corrupt") from exc
    if not isinstance(data, dict):
        raise ApiError("SQL 模板格式不正确", 500, "sql_snippets_corrupt")
    return _clean_items(data.get("items"))


def write_items(items: Any) -> list[dict[str, str]]:
    cleaned = _clean_items(items)
    if not cleaned:
        raise ApiError("至少保留一个 SQL 模板", 400, "sql_snippets_empty")
    _write(cleaned)
    return cleaned
