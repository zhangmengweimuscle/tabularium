"""Editable local DBLINK quick reference.

Link names and hosts differ between intranet environments, so Tabularium only
ships placeholders.  ``data/dblink.md`` is deliberately a plain editable file;
nothing here scrapes a database or hardcodes a link name.
"""
from __future__ import annotations

import os
import re
import tempfile
from typing import Any

from . import paths
from .fsx import ApiError

MAX_DBLINK_TEXT = 512 * 1024

QUICK_INSERT_SECTION = """## 快速插入列表

> 每行一个：名字 | @dblink | 说明（可省略）。名字只用于区分，
> 按回车插入的是 `@dblink`，不插入名字；把下面的示例改成当前内网的条目。

| 名字 | @dblink | 说明 |
| --- | --- | --- |
| 表名_或_别名 | @DBLINK_NAME | 示例：改成当前库的远程对象 |
| 另一个对象 | @DBLINK_NAME | 示例：不需要就删掉 |
"""

DEFAULT_TEXT = """# DBLINK 速查（本地可编辑）

> 内网 DBLINK 的名称、主机、用户名会变。下面只有占位模板和通用写法，
> 请按当前环境手工修改 `data/dblink.md`，Tabularium 不会自动探测或硬编码。

## 使用 DBLINK

```sql
SELECT ...
  FROM <SCHEMA>.<TABLE>@<DBLINK_NAME>
 WHERE ...;
```

## 查看当前库的 DBLINK（按数据库版本选用，不要混用）

```sql
-- Oracle 常见写法
SELECT OWNER, DB_LINK, USERNAME, HOST
  FROM ALL_DB_LINKS;

-- GBase / 其他版本请用当前库的系统视图或管理工具确认；
-- 不同版本的系统表名不一样，不要直接套 Oracle 的视图名。
```

""" + QUICK_INSERT_SECTION + """
## 本机备注

- 当前环境：
- 链接名：
- 目标主机：
- 用户名 / 用途：
- 最近核对日期：

保存位置：`data/dblink.md`（只在本机，不上传）。
"""


def _mtime(path: str) -> int:
    try:
        return int(os.stat(path).st_mtime * 1000)
    except OSError:
        return 0


def _clean_cell(value: str) -> str:
    value = value.strip()
    value = value.strip("`").strip()
    return value


def parse_links(text: str) -> list[dict[str, str]]:
    """Read the editable quick-insert table under a ``快速插入`` heading.

    The free-form Markdown is the source of truth.  A missing section simply
    means the picker has no entries; it never falls back to hardcoded links.
    """
    links: list[dict[str, str]] = []
    in_section = False
    for raw_line in str(text or "").splitlines():
        line = raw_line.strip()
        heading = re.match(r"^#{1,6}\s+(.*)$", line)
        if heading:
            in_section = "快速插入" in heading.group(1)
            continue
        if not in_section or not line.startswith("|"):
            continue
        cells = [_clean_cell(cell) for cell in line.strip("|").split("|")]
        if len(cells) < 2:
            continue
        name, link = cells[0], cells[1]
        if not name or not link:
            continue
        if name.lower() in ("名字", "name") or link.lower() in ("@dblink", "dblink"):
            continue
        if re.fullmatch(r"[-: ]+", name) or re.fullmatch(r"[-: ]+", link):
            continue
        if link.startswith("@"):
            link = link[1:].strip()
        if not link:
            continue
        note = cells[2] if len(cells) > 2 else ""
        links.append({"name": name, "dblink": link, "note": note})
        if len(links) >= 500:
            break
    return links


def read_text() -> dict[str, Any]:
    path = paths.DBLINK_FILE
    if not os.path.exists(path):
        write_text(DEFAULT_TEXT)
    try:
        with open(path, "r", encoding="utf-8") as fh:
            text = fh.read()
    except OSError as exc:
        raise ApiError("DBLINK 速查读取失败：%s" % exc, 500, "dblink_read_failed") from exc
    if "快速插入" not in text:
        # Existing v0.7.13 files have only the prose template.  Append the
        # parser section once, preserving all user-written content above it.
        text = text.rstrip() + "\n\n" + QUICK_INSERT_SECTION
        write_text(text)
    return {
        "text": text,
        "links": parse_links(text),
        "mtime": _mtime(path),
        "path": "data/dblink.md",
    }


def write_text(text: Any) -> dict[str, Any]:
    if not isinstance(text, str):
        raise ApiError("DBLINK 内容格式不正确", 400, "bad_dblink")
    raw = text.encode("utf-8")
    if len(raw) > MAX_DBLINK_TEXT:
        raise ApiError("DBLINK 速查不能超过 512KB", 413, "dblink_too_large")
    path = paths.DBLINK_FILE
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".dblink-", suffix=".tmp", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(raw)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    except OSError as exc:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise ApiError("DBLINK 速查保存失败：%s" % exc, 500, "dblink_write_failed") from exc
    return {"text": text, "links": parse_links(text), "mtime": _mtime(path), "path": "data/dblink.md"}
