"""VSCode task import and the local VSS task runner.

Read-only import of ``.vscode/tasks.json``, saved VSS presets, safe argument
assembly, GBK output decoding, streaming logs, stop/timeout, a snapshot before
a task overwrites its ``-GL`` directory, and whole-directory rollback.
"""
from __future__ import annotations

import codecs
import json
import os
import re
import shlex
import shutil
import stat
import subprocess
import tempfile
import threading
import time
from datetime import datetime
from typing import Any

from . import paths
from .fsx import ApiError, Workspace

MAX_BACKUP_BYTES = 2 * 1024 * 1024 * 1024
MAX_BACKUP_FILES = 200000
MAX_LOG_LINES = 3000
DEFAULT_TIMEOUT = 600
DEFAULT_BACKUP_KEEP = 10
MAX_BACKUP_KEEP = 100


class TaskError(ApiError):
    pass


class VssPresetStore:
    """Small JSON store for yearly VSS presets; secrets are never stored."""

    def __init__(self, path: str = paths.VSS_PRESETS_FILE) -> None:
        self.path = path

    def list(self) -> list[dict[str, Any]]:
        try:
            with open(self.path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError):
            return []
        items = data.get("presets") if isinstance(data, dict) else None
        if not isinstance(items, list):
            return []
        result = [item for item in items if isinstance(item, dict) and item.get("id")]
        return sorted(result, key=lambda item: str(item.get("name") or "").casefold())

    def get(self, preset_id: str) -> dict[str, Any] | None:
        return next((item for item in self.list() if item.get("id") == preset_id), None)

    def save(self, body: dict[str, Any], preset_id: str = "") -> dict[str, Any]:
        name = str(body.get("name") or "").strip()
        project = str(body.get("project") or "").strip()
        local_dir = str(body.get("local_dir") or "").strip()
        if not name or len(name) > 80:
            raise TaskError("预设名称不能为空，且不超过 80 字", 400, "bad_preset")
        if not project or not project.startswith("$"):
            raise TaskError("VSS 项目路径必须以 $ 开头，例如 $/数据中心/...", 400, "bad_preset")
        if not local_dir or len(local_dir) > 400:
            raise TaskError("本地目录不能为空", 400, "bad_preset")
        encoding = str(body.get("encoding") or "gbk")
        try:
            codecs.lookup(encoding)
        except LookupError:
            raise TaskError("编码不可用：%s" % encoding, 400, "bad_preset")
        try:
            timeout = max(5, min(3600, int(body.get("timeout") or DEFAULT_TIMEOUT)))
        except (TypeError, ValueError):
            timeout = DEFAULT_TIMEOUT
        item = {
            "id": preset_id or ("v%d" % int(time.time() * 1000)),
            "name": name,
            "project": project,
            "local_dir": local_dir,
            "ss_exe": str(body.get("ss_exe") or "").strip(),
            "ssdir": str(body.get("ssdir") or "").strip(),
            "recursive": bool(body.get("recursive", True)),
            "echo_n": bool(body.get("echo_n", True)),
            "overwrite": bool(body.get("overwrite", False)),
            "extra": str(body.get("extra") or "").strip()[:1000],
            "encoding": encoding,
            "timeout": timeout,
        }
        items = self.list()
        found = False
        for index, existing in enumerate(items):
            if existing.get("id") == item["id"]:
                items[index] = item
                found = True
                break
        if not found:
            items.append(item)
        self._write(items)
        return item

    def delete(self, preset_id: str) -> None:
        items = [item for item in self.list() if item.get("id") != preset_id]
        self._write(items)

    def _write(self, items: list[dict[str, Any]]) -> None:
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"presets": items}, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, self.path)


def strip_json_comments(text: str) -> str:
    out: list[str] = []
    in_string = False
    escaped = False
    line_comment = False
    block_comment = False
    index = 0
    while index < len(text):
        ch = text[index]
        nxt = text[index + 1] if index + 1 < len(text) else ""
        if line_comment:
            if ch == "\n":
                line_comment = False
                out.append(ch)
            index += 1
            continue
        if block_comment:
            if ch == "*" and nxt == "/":
                block_comment = False
                index += 2
            else:
                index += 1
            continue
        if in_string:
            out.append(ch)
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
            index += 1
            continue
        if ch == '"':
            in_string = True
            out.append(ch)
            index += 1
            continue
        if ch == "/" and nxt == "/":
            line_comment = True
            index += 2
            continue
        if ch == "/" and nxt == "*":
            block_comment = True
            index += 2
            continue
        out.append(ch)
        index += 1
    cleaned = "".join(out)
    return re.sub(r",(\s*[}\]])", r"\1", cleaned)


def quote_arg(value: str) -> str:
    if not value:
        return '""'
    if re.search(r"\s", value) or '"' in value:
        return '"' + value.replace('"', '\\"') + '"'
    return value


def expand(text: str, env: dict[str, str], variables: dict[str, str], expand_env: bool = True) -> str:
    def repl(match: re.Match[str]) -> str:
        key = match.group(1).strip()
        if key.startswith("env:"):
            return env.get(key[4:], "") if expand_env else "${" + key + "}"
        return variables.get(key, "")

    return re.sub(r"\$\{([^}]+)\}", repl, str(text or ""))


def find_ss_exe() -> dict[str, str]:
    candidates = []
    found = shutil.which("ss.exe") or shutil.which("ss")
    if found:
        candidates.append(found)
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")):
        if not base:
            continue
        candidates.extend([
            os.path.join(base, "SourceSafe", "ss.exe"),
            os.path.join(base, "Microsoft Visual SourceSafe", "ss.exe"),
            os.path.join(base, "Microsoft Visual SourceSafe", "win32", "ss.exe"),
        ])
    candidates.extend([
        r"C:\Program Files (x86)\SourceSafe\ss.exe",
        r"C:\Program Files\SourceSafe\ss.exe",
        r"C:\Program Files (x86)\Microsoft Visual SourceSafe\ss.exe",
        r"C:\Program Files\Microsoft Visual SourceSafe\ss.exe",
    ])
    path = next((item for item in candidates if item and os.path.isfile(item)), "")
    return {
        "path": path,
        "ssdir": os.environ.get("SSDIR", ""),
        "path_env": os.environ.get("PATH", ""),
    }


class TaskManager:
    def __init__(self, workspace: Workspace, on_finish=None) -> None:
        self.workspace = workspace
        self.on_finish = on_finish
        self.lock = threading.RLock()
        self.runs: dict[str, dict[str, Any]] = {}
        self.current: str | None = None
        self.seq = 0
        self.tasks_path = os.path.join(workspace.root, ".vscode", "tasks.json")
        self.tasks: list[dict[str, Any]] = []
        self.presets = VssPresetStore()
        self.preset_error = ""
        self.load_error = ""
        self._load()

    # ---------- import ----------

    def _load(self) -> None:
        self.tasks = []
        self.load_error = ""
        if not os.path.isfile(self.tasks_path):
            self._load_presets()
            return
        try:
            with open(self.tasks_path, "r", encoding="utf-8-sig") as fh:
                raw = fh.read()
            data = json.loads(strip_json_comments(raw))
        except (OSError, ValueError) as exc:
            self.load_error = "读取 tasks.json 失败：%s" % exc
            self._load_presets()
            return
        items = data.get("tasks") if isinstance(data, dict) else None
        if not isinstance(items, list):
            self.load_error = "tasks.json 缺少 tasks 数组"
            self._load_presets()
            return
        for index, item in enumerate(items):
            if not isinstance(item, dict):
                continue
            label = str(item.get("label") or ("任务 %d" % (index + 1)))
            kind = str(item.get("type") or "shell").lower()
            if kind not in ("shell", "process"):
                continue
            command = item.get("command")
            if not isinstance(command, str) or not command.strip():
                continue
            args = item.get("args")
            if not isinstance(args, list):
                args = []
            args = [str(arg) for arg in args]
            options = item.get("options") if isinstance(item.get("options"), dict) else {}
            shell = options.get("shell") if isinstance(options.get("shell"), dict) else {}
            encoding = str(item.get("encoding") or "gbk")
            try:
                codecs.lookup(encoding)
            except LookupError:
                encoding = "gbk"
            try:
                timeout_sec = int(item.get("timeoutSec") or DEFAULT_TIMEOUT)
            except (TypeError, ValueError):
                timeout_sec = DEFAULT_TIMEOUT
            timeout_sec = max(5, min(3600, timeout_sec))
            stdin_text = item.get("stdin")
            stdin_text = str(stdin_text) if stdin_text not in (None, "") else ""
            env = options.get("env") if isinstance(options.get("env"), dict) else {}
            self.tasks.append({
                "id": "t%d" % index,
                "label": label,
                "type": kind,
                "command": command,
                "args": args,
                "options": options,
                "shell": shell,
                "encoding": encoding,
                "timeout": timeout_sec,
                "stdin": stdin_text,
                "env": {str(k): str(v) for k, v in env.items()},
                "raw": item,
            })
        self._load_presets()

    def _load_presets(self) -> None:
        self.preset_error = ""
        try:
            items = self.presets.list()
        except Exception as exc:  # noqa: BLE001 - keep imported tasks usable
            self.preset_error = str(exc)
            return
        for preset in items:
            try:
                self.tasks.append(self._preset_task(preset))
            except Exception:
                continue

    def _preset_task(self, preset: dict[str, Any]) -> dict[str, Any]:
        executable = str(preset.get("ss_exe") or "ss").strip() or "ss"
        if " " in executable and not executable.startswith('"'):
            executable = '"' + executable + '"'
        command = ("echo n | " if preset.get("echo_n", True) else "") + executable + " get"
        args = [str(preset.get("project") or "")]
        if preset.get("recursive", True):
            args.append("-R")
        args.append("-Y${env:SSUSER},${env:SSPWD}")
        args.append("-GL" + str(preset.get("local_dir") or ""))
        if preset.get("overwrite", False):
            args.append("-GWR")
        extra = str(preset.get("extra") or "").strip()
        if extra:
            try:
                args.extend(shlex.split(extra, posix=False))
            except ValueError:
                args.extend(extra.split())
        env = {}
        if preset.get("ssdir"):
            env["SSDIR"] = str(preset["ssdir"])
        return {
            "id": "v:" + str(preset.get("id")),
            "label": str(preset.get("name") or "VSS 预设"),
            "type": "shell",
            "command": command,
            "args": args,
            "options": {},
            "shell": {
                "executable": "C:\\Windows\\System32\\cmd.exe",
                "args": ["/d", "/c"],
            },
            "encoding": str(preset.get("encoding") or "gbk"),
            "timeout": int(preset.get("timeout") or DEFAULT_TIMEOUT),
            "stdin": "",
            "env": env,
            "raw": preset,
            "source": "preset",
            "preset_id": str(preset.get("id") or ""),
        }

    def list_presets(self) -> list[dict[str, Any]]:
        return self.presets.list()

    def save_preset(self, body: dict[str, Any], preset_id: str = "") -> dict[str, Any]:
        item = self.presets.save(body, preset_id)
        self._load()
        return item

    def delete_preset(self, preset_id: str) -> None:
        self.presets.delete(preset_id)
        self._load()

    def list_tasks(self) -> dict[str, Any]:
        env = os.environ.copy()
        variables = self._variables("", "")
        public = []
        for task in self.tasks:
            argv, display = self._build(task, env, variables, display=True)
            public.append({
                "id": task["id"],
                "label": task["label"],
                "type": task["type"],
                "encoding": task["encoding"],
                "timeout": task["timeout"],
                "command": display,
                "backup_target": self._backup_target(task, env, variables),
                "source": task.get("source", "tasks"),
                "preset_id": task.get("preset_id", ""),
            })
        return {
            "path": self.tasks_path,
            "exists": os.path.isfile(self.tasks_path),
            "error": self.load_error or self.preset_error,
            "tasks": public,
            "current": self._snapshot(self.runs[self.current]) if self.current and self.current in self.runs else None,
        }

    def refresh(self) -> dict[str, Any]:
        self._load()
        return self.list_tasks()

    # ---------- run ----------

    def start(self, task_id: str, username: str = "", password: str = "",
              file_path: str = "", selected_text: str = "") -> dict[str, Any]:
        task = next((item for item in self.tasks if item["id"] == task_id), None)
        if task is None:
            raise TaskError("任务不存在", 404, "task_not_found")
        with self.lock:
            if self.current:
                current = self.runs.get(self.current)
                if current and current.get("state") in ("preparing", "backing_up", "running"):
                    raise TaskError("已有任务在运行", 409, "task_running")
        if password and (re.search(r"[,;\s]", password) or not username):
            raise TaskError("VSS 密码含逗号/分号/空格，-Y 会解析错位；请换密码或留空使用环境变量", 400, "bad_credentials")
        variables = self._variables(file_path, selected_text)
        env = os.environ.copy()
        env.update({str(k): create_env_value(str(v), env, variables) for k, v in task["env"].items()})
        if username:
            env["SSUSER"] = username
        if password:
            env["SSPWD"] = password
        try:
            argv, _actual_line = self._build(task, env, variables, display=False)
            _, display = self._build(task, env, variables, display=True)
        except TaskError:
            raise
        except Exception as exc:
            raise TaskError("任务参数构造失败：%s" % exc, 400, "task_build_failed")
        secrets = [secret for secret in (password, env.get("SSPWD", "")) if secret]
        with self.lock:
            self.seq += 1
            run_id = "%s-%d" % (time.strftime("%H%M%S"), self.seq)
            run: dict[str, Any] = {
                "id": run_id,
                "task_id": task_id,
                "label": task["label"],
                "state": "preparing",
                "started": time.time(),
                "ended": 0.0,
                "exit": None,
                "error": "",
                "lines": [],
                "command": "",
                "backup_path": "",
                "backup_mode": "",
                "changes": None,
                "stopped": False,
                "timed_out": False,
                "pid": None,
                "rolled_back": False,
                "_secrets": secrets,
            }
            run["command"] = self._mask(run, display)
            self.runs[run_id] = run
            self.current = run_id
            self._trim_runs()
        thread = threading.Thread(
            target=self._execute,
            args=(run_id, task, argv, env, variables),
            name="tabularium-task",
            daemon=True,
        )
        thread.start()
        return self._snapshot(run)

    def status(self, run_id: str) -> dict[str, Any]:
        run = self.runs.get(run_id)
        if not run:
            raise TaskError("运行记录不存在", 404, "run_not_found")
        return self._snapshot(run)

    def stop(self, run_id: str) -> dict[str, Any]:
        run = self.runs.get(run_id)
        if not run:
            raise TaskError("运行记录不存在", 404, "run_not_found")
        run["stopped"] = True
        pid = run.get("pid")
        if pid:
            self._kill_tree(int(pid))
        return self._snapshot(run)

    def rollback(self, run_id: str) -> dict[str, Any]:
        run = self.runs.get(run_id)
        if not run:
            raise TaskError("运行记录不存在", 404, "run_not_found")
        if run.get("state") in ("preparing", "backing_up", "running"):
            raise TaskError("任务还在运行，不能回滚", 409, "task_running")
        if run.get("backup_mode") != "copy":
            raise TaskError("这次运行没有可用的目录快照（只记了清单）", 400, "no_backup")
        target = run.get("_target") or ""
        backup = os.path.join(run.get("backup_path") or "", "files")
        if not target or not os.path.isdir(backup):
            raise TaskError("找不到备份文件", 404, "backup_missing")
        manifest = run.get("_manifest") or {}
        try:
            os.makedirs(target, exist_ok=True)
            shutil.copytree(backup, target, dirs_exist_ok=True)
            # Remove files created after the snapshot so rollback is complete.
            for root, dirs, names in os.walk(target, topdown=False):
                for name in names:
                    abs_path = os.path.join(root, name)
                    rel = os.path.relpath(abs_path, target).replace("\\", "/")
                    if rel not in manifest:
                        try:
                            os.remove(abs_path)
                        except OSError:
                            pass
                for name in dirs:
                    path = os.path.join(root, name)
                    try:
                        if not os.listdir(path):
                            os.rmdir(path)
                    except OSError:
                        pass
        except OSError as exc:
            raise TaskError("回滚失败：%s" % exc, 500, "rollback_failed")
        with self.lock:
            run["rolled_back"] = True
            self._log(run, "info", "已回滚到运行前快照")
        return self._snapshot(run)

    def changes(self, run_id: str) -> dict[str, Any]:
        """List files changed by a run that still have a file snapshot."""
        run = self.runs.get(run_id)
        if not run:
            raise TaskError("运行记录不存在", 404, "run_not_found")
        if run.get("state") in ("preparing", "backing_up", "running"):
            raise TaskError("任务还在运行，不能查看回滚文件", 409, "task_running")
        if run.get("rolled_back"):
            raise TaskError("这次运行已经整体回滚", 400, "already_rolled_back")
        if run.get("backup_mode") != "copy":
            raise TaskError("这次运行没有可用的目录快照（只记了清单）", 400, "no_backup")
        target = run.get("_target") or ""
        backup = os.path.join(run.get("backup_path") or "", "files")
        if not target or not os.path.isdir(backup):
            raise TaskError("找不到备份文件", 404, "backup_missing")
        before = run.get("_manifest") or {}
        after: dict[str, tuple[int, int]] = {}
        if os.path.isdir(target):
            for root, dirs, names in os.walk(target):
                for name in names:
                    abs_path = os.path.join(root, name)
                    try:
                        st = os.stat(abs_path)
                    except OSError:
                        continue
                    rel = os.path.relpath(abs_path, target).replace("\\", "/")
                    after[rel] = (int(st.st_size), int(st.st_mtime))
        rows: list[dict[str, Any]] = []
        counts = {"added": 0, "updated": 0, "deleted": 0}
        for rel in sorted(set(before) | set(after), key=str.casefold):
            if rel not in before:
                status = "added"
            elif rel not in after:
                status = "deleted"
            elif before[rel]["size"] != after[rel][0] or before[rel]["mtime"] != after[rel][1]:
                status = "updated"
            else:
                continue
            counts[status] += 1
            if len(rows) >= 2000:
                continue
            source = os.path.join(backup, *rel.split("/"))
            rows.append({
                "path": rel,
                "status": status,
                "restorable": status != "added" and os.path.isfile(source),
                "size": after[rel][0] if rel in after else 0,
            })
        return {
            "id": run["id"],
            "target": target,
            "files": rows,
            "counts": counts,
            "truncated": sum(counts.values()) > len(rows),
            "restored": list(run.get("restored_files") or []),
        }

    def restore_file(self, run_id: str, rel: str) -> dict[str, Any]:
        """Restore one file from the run's snapshot without touching the rest."""
        run = self.runs.get(run_id)
        if not run:
            raise TaskError("运行记录不存在", 404, "run_not_found")
        if run.get("state") in ("preparing", "backing_up", "running"):
            raise TaskError("任务还在运行，不能恢复文件", 409, "task_running")
        if run.get("rolled_back"):
            raise TaskError("这次运行已经整体回滚", 400, "already_rolled_back")
        if run.get("backup_mode") != "copy":
            raise TaskError("这次运行没有可用的目录快照（只记了清单）", 400, "no_backup")
        target = run.get("_target") or ""
        backup = os.path.join(run.get("backup_path") or "", "files")
        if not target or not os.path.isdir(backup):
            raise TaskError("找不到备份文件", 404, "backup_missing")

        rel = str(rel or "").replace("\\", "/").strip()
        if not rel or "\x00" in rel or rel.startswith("/") or re.match(r"^[A-Za-z]:", rel):
            raise TaskError("文件路径无效", 400, "bad_path")
        parts = [part for part in rel.split("/") if part not in ("", ".")]
        if not parts or any(part == ".." for part in parts):
            raise TaskError("文件路径无效", 400, "bad_path")
        rel = "/".join(parts)
        source = os.path.join(backup, *parts)
        if not os.path.isfile(source):
            raise TaskError("快照里没有这个文件（新增文件不能单文件恢复）", 404, "not_in_backup")

        target_abs = os.path.join(target, *parts)
        target_real = os.path.realpath(target)
        parent = os.path.dirname(target_abs)
        try:
            parent_real = os.path.realpath(parent)
            if os.path.normcase(os.path.commonpath([target_real, parent_real])) != os.path.normcase(target_real):
                raise ValueError("outside target")
        except (OSError, ValueError):
            raise TaskError("文件路径无效", 400, "bad_path")

        tmp = ""
        try:
            os.makedirs(parent, exist_ok=True)
            fd, tmp = tempfile.mkstemp(prefix=".tabularium-restore-", dir=parent)
            os.close(fd)
            shutil.copy2(source, tmp)
            if os.path.islink(target_abs):
                os.unlink(target_abs)
            elif os.path.exists(target_abs):
                try:
                    os.chmod(target_abs, stat.S_IWRITE)
                except OSError:
                    pass
            os.replace(tmp, target_abs)
            tmp = ""
        except OSError as exc:
            raise TaskError("恢复文件失败：%s" % exc, 500, "restore_failed")
        finally:
            if tmp:
                try:
                    os.remove(tmp)
                except OSError:
                    pass
        with self.lock:
            restored = list(run.get("restored_files") or [])
            if rel not in restored:
                restored.append(rel)
            run["restored_files"] = restored
            self._log(run, "info", "已恢复文件：%s" % rel)
        return self._snapshot(run)

    def backups(self) -> dict[str, Any]:
        """Summarize snapshot directories left under data/backups."""
        root = paths.BACKUP_DIR
        items: list[dict[str, Any]] = []
        total_bytes = 0
        if os.path.isdir(root):
            try:
                entries = list(os.scandir(root))
            except OSError:
                entries = []
            for entry in entries:
                try:
                    if not entry.is_dir() or not entry.name.startswith("vss-"):
                        continue
                except OSError:
                    continue
                size = 0
                files = 0
                for walk_root, dirs, names in os.walk(entry.path):
                    for name in names:
                        try:
                            size += os.stat(os.path.join(walk_root, name)).st_size
                            files += 1
                        except OSError:
                            continue
                target = ""
                manifest_path = os.path.join(entry.path, "manifest.json")
                try:
                    with open(manifest_path, "r", encoding="utf-8") as fh:
                        manifest = json.load(fh)
                    if isinstance(manifest, dict):
                        target = str(manifest.get("target") or "")
                except (OSError, ValueError):
                    pass
                try:
                    mtime = entry.stat().st_mtime
                except OSError:
                    mtime = 0.0
                total_bytes += size
                items.append({
                    "name": entry.name,
                    "path": entry.path,
                    "bytes": size,
                    "files": files,
                    "mtime": int(mtime),
                    "created": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(mtime)) if mtime else "",
                    "target": target,
                })
        items.sort(key=lambda item: (item["mtime"], item["name"]), reverse=True)
        return {
            "backups": items,
            "count": len(items),
            "total_bytes": total_bytes,
            "keep": DEFAULT_BACKUP_KEEP,
        }

    def clean_backups(self, keep: int = DEFAULT_BACKUP_KEEP) -> dict[str, Any]:
        """Delete old snapshots, keeping the newest ``keep`` directories."""
        keep = max(1, min(MAX_BACKUP_KEEP, int(keep or DEFAULT_BACKUP_KEEP)))
        data = self.backups()
        active = {
            run.get("backup_path")
            for run in self.runs.values()
            if run.get("state") in ("preparing", "backing_up", "running")
        }
        removed: list[str] = []
        freed = 0
        for item in data["backups"][keep:]:
            if item["path"] in active:
                continue
            try:
                shutil.rmtree(item["path"])
            except OSError:
                continue
            removed.append(item["name"])
            freed += int(item["bytes"])
        data["removed"] = removed
        data["freed_bytes"] = freed
        data["keep"] = keep
        remaining = [item for item in data["backups"] if item["name"] not in set(removed)]
        data["backups"] = remaining
        data["count"] = len(remaining)
        data["total_bytes"] = sum(int(item["bytes"]) for item in remaining)
        return data

    def stop_all(self) -> None:
        for run in self.runs.values():
            if run.get("state") in ("preparing", "backing_up", "running"):
                run["stopped"] = True
                if run.get("pid"):
                    self._kill_tree(int(run["pid"]))

    # ---------- execution ----------

    def _execute(self, run_id: str, task: dict[str, Any], argv: list[str],
                 env: dict[str, str], variables: dict[str, str]) -> None:
        run = self.runs[run_id]
        proc: subprocess.Popen[bytes] | None = None
        try:
            cwd = self._cwd(task, env, variables)
            self._log(run, "info", "任务：%s" % task["label"])
            self._log(run, "info", "命令：%s" % run["command"])
            if run.get("stopped"):
                self._finish_stopped(run)
                return
            target = self._backup_target(task, env, variables)
            if target:
                self._warn_writable_local(run, task, target, env, variables)
                self._backup(run, target)
            if run.get("stopped"):
                self._finish_stopped(run)
                return
            with self.lock:
                run["state"] = "running"
            stdin_data = task["stdin"].encode(task["encoding"], "replace") if task["stdin"] else None
            creation = 0x08000000 if os.name == "nt" else 0
            popen_args: Any = argv
            if os.name == "nt" and task["type"] == "shell":
                # Build the cmd line manually: Python's list form doubles a
                # trailing backslash before the closing quote, which corrupts
                # -GLD:\...\.  A single outer quote preserves it for cmd.
                popen_args = subprocess.list2cmdline(argv[:-1]) + ' "' + argv[-1] + '"'
            proc = subprocess.Popen(
                popen_args,
                cwd=cwd,
                env=env,
                stdin=subprocess.PIPE if stdin_data is not None else subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                creationflags=creation,
            )
            with self.lock:
                run["pid"] = proc.pid
            if run.get("stopped"):
                self._kill_tree(proc.pid)
            if stdin_data is not None and proc.stdin is not None:
                try:
                    proc.stdin.write(stdin_data)
                    proc.stdin.close()
                except OSError:
                    pass
            readers = []
            for stream, name in ((proc.stdout, "stdout"), (proc.stderr, "stderr")):
                if stream is None:
                    continue
                thread = threading.Thread(
                    target=self._reader,
                    args=(run, stream, name, task["encoding"]),
                    daemon=True,
                )
                thread.start()
                readers.append(thread)
            timed_out = False
            try:
                code = proc.wait(timeout=task["timeout"])
            except subprocess.TimeoutExpired:
                timed_out = True
                self._kill_tree(proc.pid)
                try:
                    code = proc.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    code = -1
            for thread in readers:
                thread.join(timeout=3)
            with self.lock:
                run["exit"] = code
                run["ended"] = time.time()
            # Compute the diff before marking the run finished, so a status poll
            # can never observe a completed run with empty change counts.
            if target:
                self._diff_changes(run, target)
            with self.lock:
                if timed_out:
                    run["state"] = "timeout"
                    run["timed_out"] = True
                    self._log(run, "error", "任务超时，已停止进程树")
                elif run["stopped"]:
                    run["state"] = "stopped"
                    self._log(run, "warn", "任务已手动停止")
                elif code == 0:
                    run["state"] = "success"
                    self._log(run, "info", "任务完成，退出码 0")
                else:
                    run["state"] = "failed"
                    self._log(run, "error", "任务失败，退出码 %s" % code)
        except Exception as exc:  # noqa: BLE001 - surfaced to the task panel
            with self.lock:
                run["state"] = "error"
                run["error"] = str(exc)
                run["ended"] = time.time()
                self._log(run, "error", str(exc))
            if proc is not None and proc.poll() is None:
                self._kill_tree(proc.pid)
        finally:
            with self.lock:
                if not run["ended"]:
                    run["ended"] = time.time()
                if self.current == run_id:
                    self.current = None
            self._trim_runs()
            if self.on_finish is not None:
                try:
                    self.on_finish(self._snapshot(run))
                except Exception:
                    pass

    def _reader(self, run: dict[str, Any], stream, name: str, encoding: str) -> None:
        try:
            for raw in iter(stream.readline, b""):
                text = raw.decode(encoding, "replace").rstrip("\r\n")
                if text:
                    self._log(run, name, text)
        except (OSError, ValueError):
            pass
        finally:
            try:
                stream.close()
            except OSError:
                pass

    def _finish_stopped(self, run: dict[str, Any]) -> None:
        with self.lock:
            run["state"] = "stopped"
            run["ended"] = time.time()
            self._log(run, "warn", "任务已停止")

    def _log(self, run: dict[str, Any], stream: str, text: str) -> None:
        with self.lock:
            lines = run.setdefault("lines", [])
            lines.append({
                "ts": time.strftime("%H:%M:%S"),
                "stream": stream,
                "text": self._mask(run, str(text)),
            })
            if len(lines) > MAX_LOG_LINES:
                del lines[:len(lines) - MAX_LOG_LINES]

    def _mask(self, run: dict[str, Any], text: str) -> str:
        for secret in run.get("_secrets", []):
            if secret:
                text = text.replace(secret, "******")
        return text

    # ---------- environment / command ----------

    def _variables(self, file_path: str, selected_text: str) -> dict[str, str]:
        file_abs = ""
        if file_path:
            try:
                file_abs, _ = self.workspace.resolve(file_path)
            except ApiError:
                file_abs = ""
        return {
            "workspaceFolder": self.workspace.root,
            "file": file_abs,
            "fileDirname": os.path.dirname(file_abs) if file_abs else "",
            "selectedText": selected_text or "",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "time": datetime.now().strftime("%H:%M:%S"),
        }

    def _cwd(self, task: dict[str, Any], env: dict[str, str], variables: dict[str, str]) -> str:
        raw = task["options"].get("cwd")
        if not raw:
            return self.workspace.root
        cwd = expand(str(raw), env, variables, expand_env=True)
        if not os.path.isabs(cwd):
            cwd = os.path.join(self.workspace.root, cwd)
        cwd = os.path.abspath(cwd)
        if not os.path.isdir(cwd):
            raise TaskError("任务工作目录不存在：%s" % cwd, 400, "bad_cwd")
        return cwd

    def _build(self, task: dict[str, Any], env: dict[str, str], variables: dict[str, str],
               display: bool) -> tuple[list[str], str]:
        command = expand(task["command"], env, variables, expand_env=not display)
        args = [expand(arg, env, variables, expand_env=not display) for arg in task["args"]]
        line = command + "".join(" " + quote_arg(arg) for arg in args)
        if task["type"] == "process":
            return [command] + args, line
        shell = task["shell"] or {}
        executable = str(shell.get("executable") or "cmd.exe")
        shell_args = shell.get("args")
        if not isinstance(shell_args, list) or not shell_args:
            shell_args = ["/d", "/c"]
        shell_args = [str(arg) for arg in shell_args]
        return [expand(executable, env, variables, expand_env=not display)] + shell_args + [line], line

    def _backup_target(self, task: dict[str, Any], env: dict[str, str],
                       variables: dict[str, str]) -> str:
        for arg in task["args"]:
            value = expand(arg, env, variables, expand_env=True)
            if value.startswith("-GL") and len(value) > 3:
                path = value[3:]
                if not os.path.isabs(path):
                    path = os.path.join(self.workspace.root, path)
                return os.path.abspath(path)
        return ""

    # ---------- backup / diff ----------

    def _warn_writable_local(self, run: dict[str, Any], task: dict[str, Any], target: str,
                             env: dict[str, str], variables: dict[str, str]) -> None:
        if not os.path.isdir(target):
            return
        for arg in task["args"]:
            expanded = expand(arg, env, variables, expand_env=True).upper()
            if expanded.startswith("-GW"):
                return
        writable = 0
        sample = ""
        checked = 0
        for root, dirs, names in os.walk(target):
            for name in names:
                checked += 1
                if checked > 3000:
                    break
                abs_path = os.path.join(root, name)
                try:
                    mode = os.stat(abs_path).st_mode
                except OSError:
                    continue
                if mode & stat.S_IWRITE:
                    writable += 1
                    if not sample:
                        sample = os.path.relpath(abs_path, target).replace("\\", "/")
            if checked > 3000:
                break
        if writable:
            self._log(
                run,
                "warn",
                "本地已有 %d 个可写副本（如 %s）；VSS 默认拒绝覆盖，可能报 A writable copy already exists。"
                " 可加 -GWR 直接覆盖，或先把这些文件设为只读。" % (writable, sample),
            )

    def _backup(self, run: dict[str, Any], target: str) -> None:
        if not os.path.isdir(target):
            self._log(run, "warn", "目标目录不存在，跳过备份：%s" % target)
            run["backup_mode"] = "missing"
            return
        with self.lock:
            run["state"] = "backing_up"
        files = 0
        size = 0
        manifest: dict[str, dict[str, int]] = {}
        for root, dirs, names in os.walk(target):
            for name in names:
                abs_path = os.path.join(root, name)
                try:
                    st = os.stat(abs_path)
                except OSError:
                    continue
                rel = os.path.relpath(abs_path, target).replace("\\", "/")
                manifest[rel] = {"size": int(st.st_size), "mtime": int(st.st_mtime)}
                files += 1
                size += st.st_size
        run["_manifest"] = manifest
        run["_target"] = target
        stamp = time.strftime("%Y%m%d-%H%M%S")
        backup_dir = os.path.join(paths.BACKUP_DIR, "vss-%s-%s" % (stamp, run["id"]))
        run["backup_path"] = backup_dir
        self._log(run, "info", "备份目标：%s（%d 个文件，%.1f MB）" % (target, files, size / 1024 / 1024))
        if size > MAX_BACKUP_BYTES or files > MAX_BACKUP_FILES:
            run["backup_mode"] = "manifest"
            self._log(run, "warn", "目录超过 2GB / 20 万文件，只记录清单，不复制文件")
        else:
            try:
                shutil.copytree(target, os.path.join(backup_dir, "files"), dirs_exist_ok=True)
                run["backup_mode"] = "copy"
                self._log(run, "info", "已备份到 %s" % backup_dir)
            except OSError as exc:
                raise TaskError("备份失败，已停止任务：%s" % exc, 500, "backup_failed")
        try:
            os.makedirs(backup_dir, exist_ok=True)
            with open(os.path.join(backup_dir, "manifest.json"), "w", encoding="utf-8") as fh:
                json.dump({"target": target, "files": manifest}, fh, ensure_ascii=False)
        except OSError:
            pass

    def _diff_changes(self, run: dict[str, Any], target: str) -> None:
        before = run.get("_manifest") or {}
        after: dict[str, tuple[int, int]] = {}
        for root, dirs, names in os.walk(target):
            for name in names:
                abs_path = os.path.join(root, name)
                try:
                    st = os.stat(abs_path)
                except OSError:
                    continue
                rel = os.path.relpath(abs_path, target).replace("\\", "/")
                after[rel] = (int(st.st_size), int(st.st_mtime))
        added = [path for path in after if path not in before]
        deleted = [path for path in before if path not in after]
        updated = [
            path for path, (size, mtime) in after.items()
            if path in before and (before[path]["size"] != size or before[path]["mtime"] != mtime)
        ]
        run["changes"] = {"added": len(added), "updated": len(updated), "deleted": len(deleted)}
        self._log(run, "info", "变化：新增 %d / 更新 %d / 删除 %d" % (len(added), len(updated), len(deleted)))

    # ---------- helpers ----------

    def _trim_runs(self) -> None:
        if len(self.runs) <= 20:
            return
        for run_id in list(self.runs):
            if run_id == self.current:
                continue
            run = self.runs[run_id]
            if run.get("state") in ("preparing", "backing_up", "running"):
                continue
            self.runs.pop(run_id, None)
            if len(self.runs) <= 20:
                break

    def _snapshot(self, run: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            data = {
                "id": run["id"],
                "task_id": run["task_id"],
                "label": run["label"],
                "state": run["state"],
                "started": run["started"],
                "ended": run["ended"],
                "exit": run["exit"],
                "error": run["error"],
                "lines": list(run["lines"]),
                "command": run["command"],
                "backup_path": run["backup_path"],
                "backup_mode": run["backup_mode"],
                "changes": run["changes"],
                "stopped": run["stopped"],
                "timed_out": run["timed_out"],
                "rolled_back": bool(run.get("rolled_back")),
                "restored_files": list(run.get("restored_files") or []),
            }
        data["duration"] = round(max(0.0, (run["ended"] or time.time()) - run["started"]), 1)
        return data

    def _kill_tree(self, pid: int) -> None:
        if os.name == "nt":
            try:
                subprocess.run(
                    ["taskkill", "/PID", str(pid), "/T", "/F"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=10,
                )
            except (OSError, subprocess.SubprocessError):
                pass
        else:
            try:
                os.kill(pid, 9)
            except OSError:
                pass


def create_env_value(value: str, env: dict[str, str], variables: dict[str, str]) -> str:
    return expand(value, env, variables, expand_env=True)
