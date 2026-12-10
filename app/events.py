"""Append-only local activity log and weekly Markdown report."""
from __future__ import annotations

import csv
import io
import os
import re
import sqlite3
import tempfile
import time
from collections import Counter
from datetime import date, datetime, time as dtime, timedelta
from typing import Any

from . import indexdb, meta, paths
from .fsx import Workspace, decode_bytes

SCHEMA_VERSION = "1"
SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts_epoch REAL NOT NULL,
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  added INTEGER NOT NULL DEFAULT 0,
  removed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS events_time ON events(ts_epoch);
CREATE INDEX IF NOT EXISTS events_kind ON events(kind);
CREATE INDEX IF NOT EXISTS events_path ON events(path);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


def line_count(text: str) -> int:
    if not text:
        return 0
    return text.count("\n") + (0 if text.endswith("\n") else 1)


class EventStore:
    def __init__(self, workspace: Workspace) -> None:
        os.makedirs(paths.EVENTS_DIR, exist_ok=True)
        self.workspace = workspace
        self.db_path = os.path.join(paths.EVENTS_DIR, "%s.db" % workspace.key)
        self._ensure()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=8)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout = 4000")
        conn.execute("PRAGMA journal_mode = WAL")
        return conn

    def _ensure(self) -> None:
        conn = self._connect()
        try:
            conn.executescript(SCHEMA)
            conn.execute(
                "INSERT OR REPLACE INTO meta(key, value) VALUES('schema_version', ?)",
                (SCHEMA_VERSION,),
            )
            conn.commit()
        finally:
            conn.close()

    def record(self, kind: str, path: str = "", detail: str = "", added: int = 0,
               removed: int = 0, dedupe_seconds: int = 0) -> None:
        kind = str(kind or "")[:24]
        path = str(path or "")[:500]
        detail = str(detail or "")[:500]
        now = time.time()
        try:
            conn = self._connect()
            try:
                if dedupe_seconds and path:
                    row = conn.execute(
                        "SELECT ts_epoch FROM events WHERE kind = ? AND path = ? ORDER BY id DESC LIMIT 1",
                        (kind, path),
                    ).fetchone()
                    if row and now - float(row["ts_epoch"]) < dedupe_seconds:
                        return
                conn.execute(
                    "INSERT INTO events(ts_epoch, ts, kind, path, detail, added, removed) "
                    "VALUES(?, ?, ?, ?, ?, ?, ?)",
                    (now, time.strftime("%Y-%m-%d %H:%M:%S"), kind, path, detail,
                     max(0, int(added)), max(0, int(removed))),
                )
                conn.commit()
            finally:
                conn.close()
        except sqlite3.Error:
            # Activity logging must never break editing.
            pass

    def record_save(self, path: str, old_text: str, new_text: str) -> None:
        if old_text == new_text:
            return
        old_lines = line_count(old_text)
        new_lines = line_count(new_text)
        added = max(0, new_lines - old_lines)
        removed = max(0, old_lines - new_lines)
        self.record("save", path, "%+d/%d 行" % (added, removed), added, removed)
        old_status = self._completion_status(old_text)
        new_status = self._completion_status(new_text)
        if new_status and new_status != old_status:
            self.record("complete", path, new_status)

    @staticmethod
    def _completion_status(text: str) -> str:
        try:
            front = meta.parse_front_matter(text) or {}
        except Exception:
            return ""
        raw = str(front.get("status") or "").strip().lower()
        if raw in ("done", "完成", "completed", "finished"):
            return "done"
        return ""

    def _week_bounds(self, offset: int) -> tuple[datetime, datetime, date]:
        today = date.today()
        monday = today - timedelta(days=today.weekday()) + timedelta(weeks=int(offset))
        start = datetime.combine(monday, dtime.min)
        return start, start + timedelta(days=7), monday

    def weekly(self, offset: int = 0) -> dict[str, Any]:
        offset = max(-520, min(52, int(offset)))
        start, end, monday = self._week_bounds(offset)
        sunday = monday + timedelta(days=6)
        iso_year, iso_week, _ = monday.isocalendar()
        label = "%d 第 %02d 周（%s ~ %s）" % (
            iso_year, iso_week, monday.strftime("%m-%d"), sunday.strftime("%m-%d")
        )
        report_id = "%d-W%02d" % (iso_year, iso_week)
        events: list[dict[str, Any]] = []
        if os.path.exists(self.db_path):
            try:
                conn = self._connect()
                try:
                    rows = conn.execute(
                        "SELECT kind, path, detail, added, removed, ts, ts_epoch FROM events "
                        "WHERE ts_epoch >= ? AND ts_epoch < ? ORDER BY ts_epoch DESC",
                        (start.timestamp(), end.timestamp()),
                    ).fetchall()
                    events = [
                        {
                            "kind": row["kind"],
                            "path": row["path"],
                            "detail": row["detail"],
                            "added": row["added"],
                            "removed": row["removed"],
                            "ts": row["ts"],
                            "epoch": row["ts_epoch"],
                        }
                        for row in rows
                    ]
                finally:
                    conn.close()
            except sqlite3.Error:
                events = []

        saves = [event for event in events if event["kind"] == "save"]
        opens = [event for event in events if event["kind"] == "open"]
        archives = [event for event in events if event["kind"] == "archive"]
        imports = [event for event in events if event["kind"] == "import"]
        deletes = [event for event in events if event["kind"] == "delete"]
        task_events = [event for event in events if event["kind"] == "task"]
        notes = [event for event in events if event["kind"] == "note"]
        searches = [event for event in events if event["kind"] == "search"]
        completes = [event for event in events if event["kind"] == "complete"]
        search_counts = Counter(
            str(event["detail"]).strip()
            for event in searches
            if str(event["detail"]).strip()
        )
        top_searches = [{"name": name, "count": count} for name, count in search_counts.most_common(5)]
        added = sum(event["added"] for event in saves)
        removed = sum(event["removed"] for event in saves)
        save_times: dict[str, list[float]] = {}
        for event in saves:
            if event["path"]:
                save_times.setdefault(event["path"], []).append(float(event["epoch"]))
        total_seconds = 0.0
        for times in save_times.values():
            times.sort()
            daily: dict[str, float] = {}
            previous = None
            for stamp in times:
                day = time.strftime("%Y-%m-%d", time.localtime(stamp))
                if previous is not None:
                    gap = stamp - previous
                    if 0 < gap <= 300:
                        daily[day] = min(8 * 3600, daily.get(day, 0.0) + gap)
                previous = stamp
            total_seconds += sum(daily.values())
        minutes = int(round(min(total_seconds, 12 * 3600) / 60))
        files: dict[str, dict[str, Any]] = {}
        for event in events:
            if not event["path"] or event["kind"] not in ("save", "archive", "import"):
                continue
            item = files.setdefault(event["path"], {
                "path": event["path"],
                "saves": 0,
                "added": 0,
                "removed": 0,
                "last": event["ts"],
            })
            if event["kind"] == "save":
                item["saves"] += 1
                item["added"] += event["added"]
                item["removed"] += event["removed"]
            if event["ts"] > item["last"]:
                item["last"] = event["ts"]
        file_list = sorted(
            files.values(),
            key=lambda item: (-item["saves"], item["path"].casefold()),
        )
        tag_counts: Counter[str] = Counter()
        table_counts: Counter[str] = Counter()
        for item in file_list[:40]:
            try:
                abs_path, _ = self.workspace.resolve(item["path"])
                if not os.path.isfile(abs_path) or os.path.getsize(abs_path) > 2 * 1024 * 1024:
                    continue
                with open(abs_path, "rb") as fh:
                    text, _encoding = decode_bytes(fh.read())
                front = meta.parse_front_matter(text) or {}
                for tag in meta.as_list(front.get("tags")):
                    tag_counts[tag] += 1
                payload = indexdb.analyze_text(item["path"], text, os.path.splitext(item["path"])[1].lower())
                for table in payload.get("tables", []):
                    table_counts[table] += 1
            except (OSError, ValueError):
                continue
        top_tags = [{"name": name, "count": count} for name, count in tag_counts.most_common(5)]
        top_tables = [{"name": name, "count": count} for name, count in table_counts.most_common(5)]
        day_counts: dict[str, int] = {}
        for event in saves:
            day_counts[event["ts"][:10]] = day_counts.get(event["ts"][:10], 0) + 1
        days = []
        for index in range(7):
            day = monday + timedelta(days=index)
            key = day.isoformat()
            days.append({"date": key, "weekday": "一二三四五六日"[index], "saves": day_counts.get(key, 0)})
        stats = {
            "saves": len(saves),
            "opens": len(opens),
            "files": len({
                event["path"] for event in events
                if event["path"] and event["kind"] in ("save", "archive", "import")
            }),
            "added": added,
            "removed": removed,
            "archives": len(archives),
            "imports": len(imports),
            "deletes": len(deletes),
            "tasks": len(task_events),
            "searches": len(searches),
            "completes": len(completes),
            "minutes": minutes,
            "notes": len(notes),
        }
        markdown = self._markdown(label, stats, file_list, archives, imports, days, notes, top_tags, top_tables, top_searches, completes)
        return {
            "offset": offset,
            "report_id": report_id,
            "label": label,
            "range": monday.strftime("%Y-%m-%d") + " ~ " + sunday.strftime("%Y-%m-%d"),
            "is_current": offset == 0,
            "stats": stats,
            "files": file_list[:20],
            "events": events[:30],
            "archives": archives[:20],
            "imports": imports[:20],
            "days": days,
            "top_tags": top_tags,
            "top_tables": top_tables,
            "top_searches": top_searches,
            "markdown": markdown,
        }

    def _markdown(self, label: str, stats: dict[str, Any], files: list[dict[str, Any]],
                  archives: list[dict[str, Any]], imports: list[dict[str, Any]],
                  days: list[dict[str, Any]], notes: list[dict[str, Any]] | None = None,
                  top_tags: list[dict[str, Any]] | None = None,
                  top_tables: list[dict[str, Any]] | None = None,
                  top_searches: list[dict[str, Any]] | None = None,
                  completes: list[dict[str, Any]] | None = None) -> str:
        notes = notes or []
        top_tags = top_tags or []
        top_tables = top_tables or []
        top_searches = top_searches or []
        completes = completes or []
        lines = ["# " + label, "", "## 概览"]
        if not any(stats.get(key) for key in ("saves", "opens", "archives", "imports", "deletes", "tasks", "searches", "completes", "notes")):
            lines.append("本周没有记录。")
            return "\n".join(lines) + "\n"
        lines.append("- 保存 %d 次，涉及 %d 个文件" % (stats["saves"], stats["files"]))
        lines.append("- 行数 +%d / -%d" % (stats["added"], stats["removed"]))
        if stats.get("minutes"):
            lines.append("- 编辑约 %d 分钟" % stats["minutes"])
        if stats["archives"]:
            lines.append("- 归档 %d 个" % stats["archives"])
        if stats["imports"]:
            lines.append("- 导入 %d 个" % stats["imports"])
        if stats["deletes"]:
            lines.append("- 删除 %d 个" % stats["deletes"])
        if stats.get("tasks"):
            lines.append("- 拉取任务 %d 次" % stats["tasks"])
        if stats.get("searches"):
            lines.append("- 搜索 %d 次" % stats["searches"])
        if stats.get("completes"):
            lines.append("- 完成标记 %d 个" % stats["completes"])
        if files:
            lines += ["", "## 动过的文件"]
            for item in files[:12]:
                extra = ""
                if item["saves"]:
                    extra = "，保存 %d 次，+%d/-%d 行" % (item["saves"], item["added"], item["removed"])
                lines.append("- `%s`%s" % (item["path"], extra))
        if archives:
            lines += ["", "## 归档"]
            for event in archives[:12]:
                target = event["path"]
                source = event["detail"] or ""
                lines.append("- `%s`%s" % (target, (" ← `%s`" % source) if source else ""))
        if imports:
            lines += ["", "## 导入"]
            for event in imports[:12]:
                lines.append("- `%s`" % event["path"])
        if notes:
            lines += ["", "## 备注"]
            for event in notes[:20]:
                lines.append("- %s（%s）" % (event["detail"], event["ts"][5:16]))
        if top_tags:
            lines += ["", "## Top 标签", "- " + "、".join("%s（%d）" % (item["name"], item["count"]) for item in top_tags)]
        if top_tables:
            lines += ["", "## Top 表", "- " + "、".join("%s（%d）" % (item["name"], item["count"]) for item in top_tables)]
        if top_searches:
            lines += ["", "## 常用搜索", "- " + "、".join("%s（%d）" % (item["name"], item["count"]) for item in top_searches)]
        if completes:
            lines += ["", "## 完成标记"]
            for event in completes[:20]:
                lines.append("- `%s`（%s）" % (event["path"], event["ts"][5:16]))
        lines += ["", "## 每日保存", "| 日期 | 保存 |", "|---|---|"]
        for item in days:
            lines.append("| %s 周%s | %d |" % (item["date"][5:], item["weekday"], item["saves"]))
        return "\n".join(lines) + "\n"

    def save_report(self, report_id: str, markdown: str) -> str:
        safe = re.sub(r"[^0-9A-Za-z_-]", "", report_id or "")[:80]
        if not safe:
            safe = "week"
        if not isinstance(markdown, str):
            markdown = ""
        markdown = markdown[:500000]
        os.makedirs(paths.REPORT_DIR, exist_ok=True)
        target = os.path.join(paths.REPORT_DIR, safe + ".md")
        fd, tmp = tempfile.mkstemp(prefix=".week-", suffix=".tmp", dir=paths.REPORT_DIR)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(markdown)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, target)
        except OSError:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
        return target

    def weekly_csv(self, offset: int = 0) -> tuple[str, str]:
        offset = max(-520, min(52, int(offset)))
        start, end, monday = self._week_bounds(offset)
        iso_year, iso_week, _ = monday.isocalendar()
        report_id = "%d-W%02d" % (iso_year, iso_week)
        rows = []
        if os.path.exists(self.db_path):
            try:
                conn = self._connect()
                try:
                    rows = conn.execute(
                        "SELECT ts, kind, path, detail, added, removed FROM events "
                        "WHERE ts_epoch >= ? AND ts_epoch < ? ORDER BY ts_epoch",
                        (start.timestamp(), end.timestamp()),
                    ).fetchall()
                finally:
                    conn.close()
            except sqlite3.Error:
                rows = []
        output = io.StringIO()
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["time", "kind", "path", "added", "removed", "detail"])
        for row in rows:
            writer.writerow([row["ts"], row["kind"], row["path"], row["added"], row["removed"], row["detail"]])
        return report_id, "\ufeff" + output.getvalue()
