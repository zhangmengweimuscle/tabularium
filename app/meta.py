"""Minimal front-matter parser shared by the indexer.

Only the small YAML subset used by Tabularium is supported: ``key: value``,
quoted strings, and one-line lists such as ``tags: [对账, 订单]``.  Unknown
or malformed lines are ignored; parsing never blocks opening a file.
"""
from __future__ import annotations

import csv
import re
from typing import Any

FRONT_RE = re.compile(
    r"^\ufeff?---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|$)",
    re.DOTALL,
)
COMMENT_RE = re.compile(r"\s+#.*$")


def _unquote(value: str) -> str:
    value = (value or "").strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
        inner = value[1:-1]
        if value[0] == '"':
            inner = inner.replace('\\"', '"').replace("\\\\", "\\")
        return inner.strip()
    return value


def _list_value(value: str) -> list[str]:
    body = value.strip()
    if len(body) < 2 or body[0] != "[" or body[-1] != "]":
        return []
    body = body[1:-1].strip()
    if not body:
        return []
    try:
        row = next(csv.reader([body], skipinitialspace=True))
    except (csv.Error, StopIteration):
        row = body.split(",")
    result: list[str] = []
    for item in row:
        cleaned = _unquote(item)
        if cleaned:
            result.append(cleaned)
    return result


def parse_front_matter(text: str | None) -> dict[str, Any] | None:
    """Return the front-matter mapping, or None when there is no header."""
    match = FRONT_RE.match(text or "")
    if not match:
        return None
    meta: dict[str, Any] = {}
    for line in match.group(1).splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        colon = line.find(":")
        if colon <= 0:
            continue
        key = line[:colon].strip().lower()
        value = line[colon + 1:].strip()
        if not key or not value:
            continue
        if value[0] not in ("'", '"'):
            value = COMMENT_RE.sub("", value).strip()
        if not value:
            continue
        if value.startswith("["):
            meta[key] = _list_value(value)
        else:
            meta[key] = _unquote(value)
    return meta


def as_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, str) and value.strip():
        return [value.strip()]
    return []
