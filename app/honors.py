"""Local writing honors: quarterly ranks, medals and writing streaks.

Everything lives in ``data/honors.db`` next to the exe.  The feature is
deliberately small and private: no network, no leaderboard, no images.

The current season is a rolling 90-day window.  Starting a new season
archives the previous final rank and starts a fresh ladder; medals earned
in earlier seasons stay in the database and are shown as history.
"""
from __future__ import annotations

import os
import re
import sqlite3
import threading
from datetime import date, datetime, timedelta
from typing import Any

from . import meta, paths

SEASON_DAYS = 90
DAILY_CHAR_CAP = 3000
CHARS_PER_MERIT = 20
MIN_WRITING_DAY_CHARS = 100
PROJECT_BONUS = 100

# 19 levels (未入流 + 九品十八级).  Thresholds are compressed so a steady
# writer can reach 正一品 within one 90-day season.  At the daily cap that
# is 150 文功/day; 8,000 points needs 54 full days, or ~89 days at
# 1,800 characters/day.
RANKS: list[dict[str, Any]] = [
    {"label": "未入流", "title": "典史", "merit": 0,
     "note": "初入案牍，先把第一份需求写下来"},
    {"label": "从九品", "title": "吏目", "merit": 80,
     "note": "开始留下稳定的写作记录"},
    {"label": "正九品", "title": "主簿", "merit": 180,
     "note": "能独立整理一份材料"},
    {"label": "从八品", "title": "国子监学录", "merit": 320,
     "note": "开始形成自己的模板"},
    {"label": "正八品", "title": "县丞", "merit": 500,
     "note": "能协助处理一个项目"},
    {"label": "从七品", "title": "中书舍人", "merit": 720,
     "note": "能独立起草常用文档"},
    {"label": "正七品", "title": "知县", "merit": 1000,
     "note": "能独立负责一个项目"},
    {"label": "从六品", "title": "翰林院修撰", "merit": 1350,
     "note": "开始沉淀可复用的方法"},
    {"label": "正六品", "title": "六部主事", "merit": 1750,
     "note": "进入核心业务，能独立顶一块"},
    {"label": "从五品", "title": "知州", "merit": 2200,
     "note": "能带一个小方向"},
    {"label": "正五品", "title": "六部郎中", "merit": 2700,
     "note": "能统筹一条业务线"},
    {"label": "从四品", "title": "国子监祭酒", "merit": 3300,
     "note": "能把自己的方法教给别人"},
    {"label": "正四品", "title": "大理寺少卿", "merit": 4000,
     "note": "能审核复杂口径和结果"},
    {"label": "从三品", "title": "太仆寺卿", "merit": 4800,
     "note": "能同时管理多条线"},
    {"label": "正三品", "title": "六部侍郎", "merit": 5700,
     "note": "能主导跨项目交付"},
    {"label": "从二品", "title": "布政使", "merit": 6600,
     "note": "能设计一整套流程"},
    {"label": "正二品", "title": "六部尚书", "merit": 7200,
     "note": "能定标准、定口径"},
    {"label": "从一品", "title": "少保", "merit": 7600,
     "note": "能影响一个部门的工作方式"},
    {"label": "正一品", "title": "太保", "merit": 8000,
     "note": "功成名就，仍在一线"},
]

# Two-character seal forms used by the official-seal avatar.
RANK_SEALS = [
    "典史", "吏目", "主簿", "学录", "县丞", "舍人", "知县", "修撰", "主事",
    "知州", "郎中", "祭酒", "少卿", "寺卿", "侍郎", "布政", "尚书", "少保",
    "太保",
]

MEDALS: list[dict[str, str]] = [
    {"id": "kaijuan", "name": "开卷", "motto": "案牍初开",
     "desc": "本季第一次保存正文"},
    {"id": "qianzi", "name": "千字", "motto": "下笔有物",
     "desc": "本季累计新增 1,000 字"},
    {"id": "rike", "name": "日课", "motto": "三日不辍",
     "desc": "连续 3 个工作日写作"},
    {"id": "xunxiu", "name": "旬修", "motto": "旬日有功",
     "desc": "连续 10 个工作日写作"},
    {"id": "yueke", "name": "月课", "motto": "月无虚日",
     "desc": "连续 30 个工作日写作"},
    {"id": "shiwanyan", "name": "十万言", "motto": "文积十万",
     "desc": "本季累计新增 100,000 字"},
    {"id": "anwuliandu", "name": "案无留牍", "motto": "案上无尘",
     "desc": "本季归档 20 次"},
    {"id": "yigaoguo", "name": "一稿过", "motto": "卷宗告成",
     "desc": "本季完成 1 个项目"},
    {"id": "wujuan", "name": "五卷成", "motto": "五卷皆成",
     "desc": "本季完成 5 个项目"},
]

SCHEMA = """
CREATE TABLE IF NOT EXISTS state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily (
  day TEXT PRIMARY KEY,
  chars INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS medals (
  season TEXT NOT NULL,
  medal_id TEXT NOT NULL,
  earned_at TEXT NOT NULL,
  PRIMARY KEY(season, medal_id)
);
CREATE TABLE IF NOT EXISTS projects (
  season TEXT NOT NULL,
  project_key TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY(season, project_key)
);
CREATE TABLE IF NOT EXISTS project_closures (
  project_key TEXT PRIMARY KEY,
  closed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  final_rank INTEGER NOT NULL DEFAULT 0,
  final_label TEXT NOT NULL DEFAULT '',
  final_title TEXT NOT NULL DEFAULT '',
  merit INTEGER NOT NULL DEFAULT 0,
  chars INTEGER NOT NULL DEFAULT 0,
  medals INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT NOT NULL
);
"""


def _nonws(text: str) -> int:
    return sum(1 for ch in (text or "") if not ch.isspace())


def _status_done(text: str) -> bool:
    try:
        front = meta.parse_front_matter(text or "") or {}
    except Exception:
        return False
    raw = str(front.get("status") or "").strip().lower()
    return raw in ("done", "完成", "completed", "finished")


def _parse_day(value: str) -> date | None:
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def _missed_workday(last: date, today: date) -> bool:
    """True when at least one Mon-Fri day was skipped between two dates."""
    cursor = last + timedelta(days=1)
    while cursor < today:
        if cursor.weekday() < 5:
            return True
        cursor += timedelta(days=1)
    return False


PROJECT_OFFICE_EXT = {
    ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".pdf",
    ".wps", ".et", ".dps",
}
PROJECT_SQL_FENCE = re.compile(
    r"^\s{0,3}(?:```|~~~)\s*(?:sql|gbase|oracle|mysql|gauss|postgres|"
    r"postgresql|db2|hive|spark|clickhouse|sqlite|mssql)\b",
    re.IGNORECASE | re.MULTILINE,
)


def _read_project_text(path: str) -> str:
    try:
        with open(path, "rb") as fh:
            data = fh.read(2_000_000)
    except OSError:
        return ""
    for encoding in ("utf-8-sig", "gb18030", "utf-16"):
        try:
            return data.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            continue
    return data.decode("utf-8", "ignore")


def _requirements_ok(text: str) -> bool:
    if not text:
        return False
    body = re.sub(r"^\uFEFF?---[ \t]*\r?\n.*?\r?\n---[ \t]*(?:\r?\n|$)",
                  "", text, count=1, flags=re.DOTALL)
    match = PROJECT_SQL_FENCE.search(body)
    before = body[:match.start()] if match else body
    return _nonws(before) >= 10


def _has_sql_fence(text: str) -> bool:
    return bool(PROJECT_SQL_FENCE.search(text or ""))


class Honors:
    def __init__(self, db_path: str | None = None) -> None:
        os.makedirs(paths.DATA_DIR, exist_ok=True)
        self.db_path = db_path or os.path.join(paths.DATA_DIR, "honors.db")
        self._lock = threading.RLock()
        self._ensure()

    # ---------- storage ----------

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
            conn.commit()
        finally:
            conn.close()

    @staticmethod
    def _get(conn: sqlite3.Connection, key: str, default: str = "") -> str:
        row = conn.execute("SELECT value FROM state WHERE key = ?", (key,)).fetchone()
        return str(row["value"]) if row is not None else default

    @staticmethod
    def _get_int(conn: sqlite3.Connection, key: str, default: int = 0) -> int:
        try:
            return int(Honors._get(conn, key, str(default)))
        except (TypeError, ValueError):
            return default

    @staticmethod
    def _set(conn: sqlite3.Connection, key: str, value: Any) -> None:
        conn.execute(
            "INSERT OR REPLACE INTO state(key, value) VALUES(?, ?)",
            (key, str(value)),
        )

    @staticmethod
    def _season_dates(conn: sqlite3.Connection) -> tuple[date, date, int, str]:
        start = _parse_day(Honors._get(conn, "season_start")) or date.today()
        end = _parse_day(Honors._get(conn, "season_end"))
        if end is None:
            end = start + timedelta(days=SEASON_DAYS - 1)
        index = Honors._get_int(conn, "season_index", 1)
        sid = Honors._get(conn, "season_id", "S%d" % index)
        return start, end, index, sid

    @staticmethod
    def _merit(conn: sqlite3.Connection) -> int:
        chars = Honors._get_int(conn, "season_chars", 0)
        bonus = Honors._get_int(conn, "season_bonus", 0)
        return chars // CHARS_PER_MERIT + bonus

    @staticmethod
    def _rank_index(merit: int) -> int:
        idx = 0
        for i, item in enumerate(RANKS):
            if merit >= int(item["merit"]):
                idx = i
            else:
                break
        return idx

    @classmethod
    def _rank_payload(cls, merit: int) -> dict[str, Any]:
        idx = cls._rank_index(merit)
        current = RANKS[idx]
        nxt = RANKS[idx + 1] if idx + 1 < len(RANKS) else None
        seal = RANK_SEALS[idx] if idx < len(RANK_SEALS) else current["title"][:2]
        if nxt:
            span = max(1, int(nxt["merit"]) - int(current["merit"]))
            progress = max(0, min(100, int((merit - int(current["merit"])) * 100 / span)))
            remaining = max(0, int(nxt["merit"]) - merit)
        else:
            progress = 100
            remaining = 0
        return {
            "index": idx,
            "label": current["label"],
            "title": current["title"],
            "seal": seal,
            "note": current["note"],
            "merit": merit,
            "threshold": int(current["merit"]),
            "next": None if not nxt else {
                "label": nxt["label"],
                "title": nxt["title"],
                "merit": int(nxt["merit"]),
                "remaining": remaining,
            },
            "progress": progress,
            "remaining": remaining,
            "max": idx == len(RANKS) - 1,
        }

    @staticmethod
    def _init_season(conn: sqlite3.Connection, start: date, end: date,
                     index: int, reset: bool) -> None:
        Honors._set(conn, "season_start", start.isoformat())
        Honors._set(conn, "season_end", end.isoformat())
        Honors._set(conn, "season_index", index)
        Honors._set(conn, "season_id", "S%d" % index)
        if not reset:
            return
        for key in ("season_chars", "season_bonus", "season_saves",
                    "season_archives", "season_projects", "streak",
                    "best_streak", "writing_days"):
            Honors._set(conn, key, 0)
        Honors._set(conn, "last_writing_day", "")

    def _rollover_if_needed(self, conn: sqlite3.Connection, today: date) -> bool:
        start, end, index, sid = self._season_dates(conn)
        if not self._get(conn, "season_start"):
            self._init_season(conn, today, today + timedelta(days=SEASON_DAYS - 1), 1, True)
            return True
        if today <= end:
            return False

        merit = self._merit(conn)
        rank = self._rank_payload(merit)
        medals = conn.execute(
            "SELECT COUNT(*) AS n FROM medals WHERE season = ?", (sid,)
        ).fetchone()["n"]
        chars = self._get_int(conn, "season_chars", 0)
        if merit or chars or medals:
            conn.execute(
                "INSERT OR REPLACE INTO seasons"
                "(id, label, start, end, final_rank, final_label, final_title,"
                " merit, chars, medals, archived_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                (sid, "第 %d 季" % index, start.isoformat(), end.isoformat(),
                 int(rank["index"]), rank["label"], rank["title"], merit, chars,
                 int(medals), datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
            )
        self._init_season(conn, today, today + timedelta(days=SEASON_DAYS - 1),
                          index + 1, True)
        return True

    # ---------- medal helpers ----------

    @staticmethod
    def _earned_medals(conn: sqlite3.Connection, sid: str) -> dict[str, str]:
        rows = conn.execute(
            "SELECT medal_id, earned_at FROM medals WHERE season = ?", (sid,)
        ).fetchall()
        return {str(row["medal_id"]): str(row["earned_at"]) for row in rows}

    def _check_medals(self, conn: sqlite3.Connection, sid: str) -> list[dict[str, Any]]:
        earned = self._earned_medals(conn, sid)
        chars = self._get_int(conn, "season_chars", 0)
        streak = self._get_int(conn, "streak", 0)
        saves = self._get_int(conn, "season_saves", 0)
        archives = self._get_int(conn, "season_archives", 0)
        projects = self._get_int(conn, "season_projects", 0)
        hits: list[dict[str, Any]] = []
        for medal in MEDALS:
            mid = medal["id"]
            if mid in earned:
                continue
            if mid == "kaijuan":
                ok = saves > 0
            elif mid == "qianzi":
                ok = chars >= 1000
            elif mid == "rike":
                ok = streak >= 3
            elif mid == "xunxiu":
                ok = streak >= 10
            elif mid == "yueke":
                ok = streak >= 30
            elif mid == "shiwanyan":
                ok = chars >= 100000
            elif mid == "anwuliandu":
                ok = archives >= 20
            elif mid == "yigaoguo":
                ok = projects >= 1
            elif mid == "wujuan":
                ok = projects >= 5
            else:
                ok = False
            if ok:
                stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                conn.execute(
                    "INSERT OR IGNORE INTO medals(season, medal_id, earned_at) VALUES(?,?,?)",
                    (sid, mid, stamp),
                )
                hits.append({**medal, "earned_at": stamp})
        return hits

    def _check_day(self, conn: sqlite3.Connection, today: date, day_chars: int) -> None:
        if day_chars < MIN_WRITING_DAY_CHARS:
            return
        last_str = self._get(conn, "last_writing_day", "")
        if last_str == today.isoformat():
            return
        last = _parse_day(last_str)
        if last is None or today < last:
            streak = 1
        elif _missed_workday(last, today):
            streak = 1
        else:
            streak = self._get_int(conn, "streak", 0) + 1
        best = max(self._get_int(conn, "best_streak", 0), streak)
        self._set(conn, "streak", streak)
        self._set(conn, "best_streak", best)
        self._set(conn, "last_writing_day", today.isoformat())
        self._set(conn, "writing_days", self._get_int(conn, "writing_days", 0) + 1)

    def _complete_project(self, conn: sqlite3.Connection, sid: str,
                          workspace_root: str, path: str) -> bool:
        if not path:
            return False
        folder = os.path.dirname(path)
        key = os.path.normcase(os.path.abspath(os.path.join(workspace_root, folder)))
        try:
            cur = conn.execute(
                "INSERT OR IGNORE INTO projects(season, project_key, completed_at)"
                " VALUES(?,?,?)",
                (sid, key, datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
            )
        except sqlite3.Error:
            return False
        if cur.rowcount:
            self._set(conn, "season_projects",
                      self._get_int(conn, "season_projects", 0) + 1)
            self._set(conn, "season_bonus",
                      self._get_int(conn, "season_bonus", 0) + PROJECT_BONUS)
            return True
        return False

    # ---------- public API ----------

    def summary(self) -> dict[str, Any] | None:
        with self._lock:
            conn = self._connect()
            try:
                today = date.today()
                self._rollover_if_needed(conn, today)
                result = self._summary(conn, today)
                conn.commit()
                return result
            except sqlite3.Error:
                return None
            finally:
                conn.close()

    def record_save(self, workspace_root: str, path: str, old_text: str,
                    new_text: str) -> dict[str, Any] | None:
        if old_text == new_text:
            return None
        old_text = old_text or ""
        new_text = new_text or ""
        net = max(0, _nonws(new_text) - _nonws(old_text))
        done_before = _status_done(old_text)
        done_after = _status_done(new_text)
        with self._lock:
            conn = self._connect()
            try:
                today = date.today()
                self._rollover_if_needed(conn, today)
                _, _, _, sid = self._season_dates(conn)
                before = self._rank_payload(self._merit(conn))
                counted = 0
                if net > 0:
                    day_key = today.isoformat()
                    row = conn.execute(
                        "SELECT chars, saves FROM daily WHERE day = ?", (day_key,)
                    ).fetchone()
                    day_chars = int(row["chars"]) if row else 0
                    day_saves = int(row["saves"]) if row else 0
                    allowed = max(0, DAILY_CHAR_CAP - day_chars)
                    counted = min(net, allowed)
                    conn.execute(
                        "INSERT INTO daily(day, chars, saves) VALUES(?,?,?) "
                        "ON CONFLICT(day) DO UPDATE SET chars = chars + ?, saves = saves + ?",
                        (day_key, counted, 1, counted, 1),
                    )
                    day_chars += counted
                    day_saves += 1
                    self._set(conn, "season_chars",
                              self._get_int(conn, "season_chars", 0) + counted)
                    self._set(conn, "total_chars",
                              self._get_int(conn, "total_chars", 0) + net)
                    self._set(conn, "season_saves",
                              self._get_int(conn, "season_saves", 0) + 1)
                    self._check_day(conn, today, day_chars)
                if done_after and not done_before:
                    self._complete_project(conn, sid, workspace_root, path)
                new_medals = self._check_medals(conn, sid)
                after = self._rank_payload(self._merit(conn))
                summary = self._summary(conn, today)
                conn.commit()
                return {
                    "honors": summary,
                    "honor_events": {
                        "promoted": int(after["index"]) > int(before["index"]),
                        "before": before,
                        "rank": after,
                        "medals": new_medals,
                        "chars": counted,
                    },
                }
            except sqlite3.Error:
                return None
            finally:
                conn.close()

    def record_archive(self, path: str = "") -> dict[str, Any] | None:
        with self._lock:
            conn = self._connect()
            try:
                today = date.today()
                self._rollover_if_needed(conn, today)
                _, _, _, sid = self._season_dates(conn)
                self._set(conn, "season_archives",
                          self._get_int(conn, "season_archives", 0) + 1)
                new_medals = self._check_medals(conn, sid)
                summary = self._summary(conn, today)
                conn.commit()
                return {
                    "honors": summary,
                    "honor_events": {
                        "promoted": False,
                        "medals": new_medals,
                        "chars": 0,
                    },
                }
            except sqlite3.Error:
                return None
            finally:
                conn.close()

    # ---------- project dossier ----------

    @staticmethod
    def _project_context(workspace_root: str, path: str) -> tuple[str, str, str] | None:
        rel = str(path or "").replace("\\", "/").strip("/")
        parts = [part for part in rel.split("/") if part]
        year_index = None
        for index, part in enumerate(parts[:-2]):
            if re.fullmatch(r"\d{4}", part):
                year_index = index
                break
        if year_index is None or len(parts) < year_index + 3:
            return None
        project_parts = parts[:year_index + 2]
        root = os.path.abspath(workspace_root)
        folder = os.path.abspath(os.path.join(root, *project_parts))
        try:
            if os.path.commonpath([root, folder]) != root:
                return None
        except ValueError:
            return None
        if not os.path.isdir(folder):
            return None
        project_rel = "/".join(project_parts)
        key = os.path.normcase(folder)
        return project_rel, folder, key

    def project_status(self, workspace_root: str, path: str) -> dict[str, Any] | None:
        ctx = self._project_context(workspace_root, path)
        if ctx is None:
            return None
        project_rel, folder, key = ctx
        need = False
        script = False
        done = False
        seen = 0
        for dirpath, dirnames, filenames in os.walk(folder):
            dirnames[:] = [name for name in dirnames if not name.startswith(".")][:24]
            for name in filenames:
                if name.startswith("."):
                    continue
                full = os.path.join(dirpath, name)
                ext = os.path.splitext(name)[1].lower()
                try:
                    size = os.path.getsize(full)
                except OSError:
                    size = 0
                if ext in PROJECT_OFFICE_EXT and size > 0:
                    need = True
                elif ext == ".sql" and size > 0:
                    script = True
                elif ext == ".md":
                    text = _read_project_text(full)
                    if _requirements_ok(text):
                        need = True
                    if _has_sql_fence(text):
                        script = True
                    if _status_done(text):
                        done = True
                seen += 1
                if seen >= 400:
                    break
            if seen >= 400:
                break

        closed_at = ""
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT closed_at FROM project_closures WHERE project_key = ?", (key,)
            ).fetchone()
            if row:
                closed_at = str(row["closed_at"])
        except sqlite3.Error:
            closed_at = ""
        finally:
            conn.close()

        checks = [
            {"id": "req", "label": "需求", "ok": need,
             "hint": "有需求正文，或项目里有需求文件"},
            {"id": "script", "label": "脚本", "ok": script,
             "hint": "有 .sql，或 Markdown 里的 SQL 块"},
            {"id": "done", "label": "完成", "ok": done,
             "hint": "任一 Markdown 的 status 为 done"},
            {"id": "closed", "label": "结卷", "ok": bool(closed_at),
             "hint": "三项齐后手动盖章"},
        ]
        count = sum(1 for item in checks if item["ok"])
        return {
            "key": project_rel,
            "name": project_rel.rsplit("/", 1)[-1],
            "path": project_rel,
            "checks": checks,
            "count": count,
            "total": len(checks),
            "closed_at": closed_at,
        }

    def set_project_closed(self, workspace_root: str, path: str,
                           closed: bool = True) -> dict[str, Any] | None:
        status = self.project_status(workspace_root, path)
        if status is None:
            return None
        if closed and not all(item["ok"] for item in status["checks"][:3]):
            raise ValueError("需求、脚本、完成三项都齐了才能结卷")
        ctx = self._project_context(workspace_root, path)
        if ctx is None:
            return None
        _, _, key = ctx
        with self._lock:
            conn = self._connect()
            try:
                if closed:
                    conn.execute(
                        "INSERT OR REPLACE INTO project_closures(project_key, closed_at)"
                        " VALUES(?,?)",
                        (key, datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
                    )
                else:
                    conn.execute(
                        "DELETE FROM project_closures WHERE project_key = ?", (key,)
                    )
                conn.commit()
            except sqlite3.Error:
                return None
            finally:
                conn.close()
        return self.project_status(workspace_root, path)

    def _summary(self, conn: sqlite3.Connection, today: date) -> dict[str, Any]:
        start, end, index, sid = self._season_dates(conn)
        merit = self._merit(conn)
        rank = self._rank_payload(merit)
        earned = self._earned_medals(conn, sid)
        all_medals = conn.execute("SELECT COUNT(*) AS n FROM medals").fetchone()["n"]
        previous = []
        try:
            rows = conn.execute(
                "SELECT id, label, start, end, final_rank, final_label, final_title,"
                " merit, chars, medals FROM seasons ORDER BY end DESC LIMIT 4"
            ).fetchall()
            previous = [dict(row) for row in rows]
        except sqlite3.Error:
            previous = []
        medals = [
            {
                **medal,
                "earned": medal["id"] in earned,
                "earned_at": earned.get(medal["id"], ""),
            }
            for medal in MEDALS
        ]
        best_merit = max(merit, self._get_int(conn, "best_merit", 0))
        # Persist the all-time high so a new season still shows a past peak.
        if merit > self._get_int(conn, "best_merit", 0):
            self._set(conn, "best_merit", merit)
        best_rank = self._rank_payload(best_merit)
        days_left = max(0, (end - today).days + 1)
        today_row = conn.execute(
            "SELECT chars FROM daily WHERE day = ?", (today.isoformat(),)
        ).fetchone()
        return {
            "season": {
                "id": sid,
                "index": index,
                "label": "第 %d 季" % index,
                "start": start.isoformat(),
                "end": end.isoformat(),
                "days_left": days_left,
                "days": SEASON_DAYS,
            },
            "rank": rank,
            "best_rank": {
                "index": best_rank["index"],
                "label": best_rank["label"],
                "title": best_rank["title"],
                "merit": best_rank["merit"],
            },
            "stats": {
                "chars": self._get_int(conn, "season_chars", 0),
                "lifetime_chars": self._get_int(conn, "total_chars", 0),
                "streak": self._get_int(conn, "streak", 0),
                "best_streak": self._get_int(conn, "best_streak", 0),
                "writing_days": self._get_int(conn, "writing_days", 0),
                "saves": self._get_int(conn, "season_saves", 0),
                "archives": self._get_int(conn, "season_archives", 0),
                "projects": self._get_int(conn, "season_projects", 0),
                "medals": len(earned),
                "medals_all": int(all_medals),
            },
            "medals": medals,
            "previous": previous,
            "today_chars": int(today_row["chars"]) if today_row else 0,
            "daily_cap": DAILY_CHAR_CAP,
            "chars_per_merit": CHARS_PER_MERIT,
        }
