"""Local HTTP server: static UI + JSON API, bound to 127.0.0.1 only."""
from __future__ import annotations

import json
import logging
import mimetypes
import os
import posixpath
import re
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from . import clipboard, config, dblink, events, favorites, frontmatter, fsx, history as history_store, honors, indexdb, office, paths, replace, repertorium, sqlsnippets, tasks

LOG = logging.getLogger("tabularium.server")

CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-src 'self'; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)


class AppContext:
    def __init__(self, cfg: dict[str, Any], token: str) -> None:
        self.config = cfg
        self.token = token
        self.port = 0
        self.workspace: fsx.Workspace | None = None
        self.index: indexdb.Indexer | None = None
        self.events: events.EventStore | None = None
        self.tasks: tasks.TaskManager | None = None
        self.honors = honors.Honors()
        self.last_seen = time.time()
        ws = cfg.get("workspace") or ""
        if ws:
            try:
                self.workspace = fsx.Workspace(ws, cfg.get("mounts", []))
            except fsx.ApiError:
                self.workspace = None
        if self.workspace is not None:
            self.start_index()
            self.start_events()
            self.start_tasks()

    def start_index(self) -> None:
        if self.index is not None:
            self.index.stop()
            self.index = None
        if self.workspace is None:
            return
        self.index = indexdb.Indexer(self.workspace)
        self.index.start()

    def start_events(self) -> None:
        self.events = events.EventStore(self.workspace) if self.workspace is not None else None

    def start_tasks(self) -> None:
        if self.tasks is not None:
            self.tasks.stop_all()
        if self.workspace is None:
            self.tasks = None
            return
        store = self.events

        def on_finish(run: dict[str, Any], event_store=store) -> None:
            if event_store is None:
                return
            changes = run.get("changes") or {}
            detail = "%s · %ss · 退出码 %s" % (
                run.get("state") or "unknown",
                run.get("duration") or 0,
                run.get("exit"),
            )
            if changes:
                detail += " · 新增 %s / 更新 %s / 删除 %s" % (
                    changes.get("added", 0), changes.get("updated", 0), changes.get("deleted", 0)
                )
            event_store.record(
                "task",
                path=str(run.get("label") or ""),
                detail=detail,
                added=int(changes.get("added", 0) or 0),
                removed=int(changes.get("deleted", 0) or 0),
            )

        self.tasks = tasks.TaskManager(self.workspace, on_finish=on_finish)


class Handler(BaseHTTPRequestHandler):
    server_version = "Tabularium/0.1"
    protocol_version = "HTTP/1.1"
    ctx: AppContext

    # ---------- helpers ----------

    def log_message(self, fmt: str, *args: Any) -> None:
        LOG.debug("%s - %s", self.address_string(), fmt % args)

    def _headers(self, status: int, ctype: str, length: int, extra: dict[str, str] | None = None,
                 csp: bool = False) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if csp:
            self.send_header("Content-Security-Policy", CSP)
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()

    def _json(self, status: int, obj: Any) -> None:
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self._headers(status, "application/json; charset=utf-8", len(body))
        try:
            self.wfile.write(body)
        except BrokenPipeError:
            pass

    def _error(self, status: int, message: str, code: str = "error") -> None:
        self._json(status, {"error": message, "code": code})

    def _body_json(self) -> dict[str, Any]:
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            raise fsx.ApiError("请求需要 Content-Length", 411, "chunked_unsupported")
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            raise fsx.ApiError("请求体长度无效", 400, "bad_request")
        if length <= 0:
            return {}
        if length > 24 * 1024 * 1024:
            raise fsx.ApiError("请求体太大", 413, "too_large")
        raw = self.rfile.read(length)
        self._body_read = True
        try:
            obj = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise fsx.ApiError("JSON 无效", 400, "bad_json")
        if not isinstance(obj, dict):
            raise fsx.ApiError("JSON 必须是对象", 400, "bad_json")
        return obj

    def _body_raw(self, limit: int) -> bytes:
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            raise fsx.ApiError("请求需要 Content-Length", 411, "chunked_unsupported")
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            raise fsx.ApiError("请求体长度无效", 400, "bad_request")
        if length > limit:
            raise fsx.ApiError("文件太大", 413, "too_large")
        data = self.rfile.read(length) if length else b""
        self._body_read = True
        return data

    def _drain_body(self) -> None:
        """Keep keep-alive connections in sync when a route ignores its body."""
        if getattr(self, "_body_read", True):
            return
        self._body_read = True
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            self.close_connection = True
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            self.close_connection = True
            return
        if length <= 0:
            return
        if length > 24 * 1024 * 1024:
            self.close_connection = True
            return
        try:
            self.rfile.read(length)
        except OSError:
            self.close_connection = True

    def _check_host(self) -> bool:
        host = (self.headers.get("Host") or "").strip().lower()
        port = self.ctx.port
        allowed = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if host not in allowed:
            return False
        origin = (self.headers.get("Origin") or "").strip().lower()
        if origin and origin not in {f"http://127.0.0.1:{port}", f"http://localhost:{port}"}:
            return False
        return True

    def _token_ok(self) -> bool:
        if not self._check_host():
            return False
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        token = self.headers.get("X-Token") or (query.get("t") or [None])[0]
        return bool(token) and token == self.ctx.token

    def _require_workspace(self) -> fsx.Workspace:
        if self.ctx.workspace is None:
            raise fsx.ApiError("尚未打开工作区", 400, "no_workspace")
        return self.ctx.workspace

    def _indexer(self, target: fsx.Workspace) -> indexdb.Indexer:
        current = self.ctx.index
        if current is None or current.workspace.root != target.root:
            self.ctx.start_index()
            current = self.ctx.index
        assert current is not None
        return current

    def _event_store(self, target: fsx.Workspace) -> events.EventStore:
        current = self.ctx.events
        if current is None or current.workspace.root != target.root:
            self.ctx.start_events()
            current = self.ctx.events
        assert current is not None
        return current

    def _task_manager(self, target: fsx.Workspace) -> tasks.TaskManager:
        current = self.ctx.tasks
        if current is None or current.workspace.root != target.root:
            self.ctx.start_tasks()
            current = self.ctx.tasks
        assert current is not None
        return current

    def _refresh_index(self, paths: list[str] | None = None) -> None:
        idx = self.ctx.index
        if idx is None:
            return
        if paths:
            idx.refresh_paths(paths)
        else:
            idx.request_scan()

    # ---------- HTTP verbs ----------

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch("POST")

    def do_PUT(self) -> None:  # noqa: N802
        self._dispatch("PUT")

    def _dispatch(self, method: str) -> None:
        self._body_read = False
        split = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(split.path)
        try:
            if path.startswith("/api/"):
                self.ctx.last_seen = time.time()
                if not self._token_ok():
                    self._error(403, "令牌无效或来源不被允许", "forbidden")
                    return
                if path == "/api/health":
                    self._json(200, {"ok": True, "app": paths.APP_NAME, "version": paths.VERSION, "release": paths.RELEASE, "port": self.ctx.port})
                    return
                if path == "/api/ping":
                    self._json(200, {"ok": True})
                    return
                self._api(method, path, split.query)
                return
            if method == "GET":
                self._static(path)
                return
            self._error(405, "方法不允许", "method_not_allowed")
        except fsx.ApiError as exc:
            self._error(exc.status, exc.message, exc.code)
        except BrokenPipeError:
            return
        except Exception:  # pragma: no cover - defensive
            LOG.exception("unhandled request error")
            try:
                self._error(500, "服务器内部错误", "internal")
            except Exception:
                pass
        finally:
            self._drain_body()

    def _static(self, path: str) -> None:
        root = os.path.realpath(paths.web_dir())
        rel = path.lstrip("/") or "index.html"
        if rel.endswith("/"):
            rel += "index.html"
        target = os.path.realpath(os.path.join(root, *rel.split("/")))
        if os.path.commonpath([root, target]) != root or not os.path.isfile(target):
            self._error(404, "页面不存在", "not_found")
            return
        ext = os.path.splitext(target)[1].lower()
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".ico": "image/x-icon",
            ".json": "application/json; charset=utf-8",
            ".woff2": "font/woff2",
        }.get(ext) or mimetypes.guess_type(target)[0] or "application/octet-stream"
        try:
            with open(target, "rb") as fh:
                body = fh.read()
        except OSError:
            self._error(500, "读取资源失败", "read_failed")
            return
        self._headers(200, ctype, len(body), csp=(ext == ".html"))
        try:
            self.wfile.write(body)
        except BrokenPipeError:
            pass

    def _repertorium(self, method: str, sub: str, params: dict[str, list[str]]) -> None:
        """Same-origin allowlisted gateway; Repertorium tokens stay in Python."""
        if method == "GET" and sub == "config":
            self._json(200, repertorium.public_config())
            return
        if method in ("PUT", "POST") and sub == "config":
            body = self._body_json()
            auto_start = body.get("auto_start") if "auto_start" in body else None
            exe_path = body.get("exe_path") if "exe_path" in body else None
            self._json(200, repertorium.configure(bool(body.get("enabled")), str(body.get("runtime_path") or ""), auto_start, exe_path))
            return
        if method == "POST" and sub == "test":
            body = self._body_json()
            self._json(200, repertorium.test_connection(str(body.get("runtime_path") or "")))
            return
        if method == "POST" and sub == "start":
            self._json(200, repertorium.ensure_started(force=True))
            return
        if method in ("PUT", "POST") and sub == "reader":
            body = self._body_json()
            reader = repertorium.save_reader(body.get("reader") if isinstance(body.get("reader"), dict) else body)
            self._json(200, {"ok": True, "reader": reader})
            return
        if method == "GET" and sub == "browse":
            self._json(200, repertorium.browse((params.get("path") or [""])[0]))
            return
        if method != "GET":
            raise fsx.ApiError("资料阅读接口只读", 405, "method_not_allowed")
        if sub.startswith("assets/"):
            asset_id = sub[len("assets/"):]
            mime, body = repertorium.proxy_asset(asset_id)
            self._headers(200, mime, len(body))
            try:
                self.wfile.write(body)
            except BrokenPipeError:
                pass
            return
        m = re.fullmatch(r"documents/([A-Za-z0-9_.:-]+)/markdown", sub)
        if m:
            self._json(200, repertorium.proxy_markdown(m.group(1), {"version": params.get("version") or []}))
            return
        allowed = {"limit", "cursor", "format", "status", "group_by", "per_document", "q", "version", "start"}
        forwarded = {key: values for key, values in params.items() if key in allowed}
        endpoint = "/" + sub
        self._json(200, repertorium.proxy_json(endpoint, forwarded))

    def _api(self, method: str, path: str, query: str) -> None:
        params = urllib.parse.parse_qs(query)
        ws = self.ctx.workspace

        if path.startswith("/api/repertorium/"):
            self._repertorium(method, path[len("/api/repertorium/"):], params)
            return

        if method == "GET" and path == "/api/favorites":
            self._json(200, {"ok": True, **favorites.list_items()})
            return
        if method == "POST" and path == "/api/favorites":
            self._json(200, {"ok": True, **favorites.upsert(self._body_json())})
            return
        if method == "POST" and path == "/api/favorites/delete":
            body = self._body_json()
            self._json(200, {"ok": True, **favorites.delete(body.get("id"))})
            return
        if method == "POST" and path == "/api/favorites/open":
            body = self._body_json()
            self._json(200, {"ok": True, **favorites.open_item(body.get("id"), str(body.get("token") or ""))})
            return

        if method == "GET" and path == "/api/dblink":
            self._json(200, {"ok": True, **dblink.read_text()})
            return
        if method in ("PUT", "POST") and path == "/api/dblink":
            body = self._body_json()
            self._json(200, {"ok": True, **dblink.write_text(body.get("text"))})
            return

        if method == "GET" and path == "/api/sql-snippets":
            self._json(200, {"ok": True, "items": sqlsnippets.read_items()})
            return
        if method in ("PUT", "POST") and path == "/api/sql-snippets":
            body = self._body_json()
            self._json(200, {"ok": True, "items": sqlsnippets.write_items(body.get("items"))})
            return

        if method == "GET" and path == "/api/bootstrap":
            self._json(200, {
                "ok": True,
                "version": paths.VERSION,
                "release": paths.RELEASE,
                "platform": sys.platform,
                "config": {
                    "workspace": ws.root if ws else "",
                    "recent": self.ctx.config.get("recent", []),
                    "theme": self.ctx.config.get("theme", "system"),
                    "font_size": self.ctx.config.get("font_size", 15),
                    "minimap": self.ctx.config.get("minimap", True),
                    "sync_scroll": self.ctx.config.get("sync_scroll", True),
                    "pin_top": self.ctx.config.get("pin_top", False),
                    "backup_keep": self.ctx.config.get("backup_keep", 10),
                    "sidebar": self.ctx.config.get("sidebar", True),
                    "sidebar_width": self.ctx.config.get("sidebar_width", 320),
                    "search": self.ctx.config.get("search", {"include": "", "exclude": "", "sql": False, "office": True, "history": []}),
                    "tree_filter": self.ctx.config.get("tree_filter", {"include": "", "exclude": ""}),
                    "mounts": self.ctx.config.get("mounts", []),
                },
                "session": config.session_for(self.ctx.config, ws.root if ws else ""),
                "bookmarks": config.bookmarks_for(self.ctx.config, ws.root if ws else ""),
                "index": self.ctx.index.status() if self.ctx.index else None,
                "honors": self.ctx.honors.summary(),
            })
            return

        if method == "GET" and path == "/api/honors":
            self._json(200, {"ok": True, "honors": self.ctx.honors.summary()})
            return

        if method == "GET" and path == "/api/honors/project":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            try:
                project = self.ctx.honors.project_status(target.root, rel)
            except Exception:  # noqa: BLE001 - project panel must not break editing
                LOG.exception("project status failed")
                project = None
            self._json(200, {"ok": True, "project": project})
            return

        if method == "POST" and path == "/api/honors/project/close":
            target = self._require_workspace()
            body = self._body_json()
            rel = str(body.get("path") or "")
            try:
                project = self.ctx.honors.set_project_closed(
                    target.root, rel, bool(body.get("closed", True))
                )
            except ValueError as exc:
                raise fsx.ApiError(str(exc), 400, "project_incomplete")
            self._json(200, {"ok": True, "project": project})
            return

        if method == "POST" and path == "/api/workspace/open":
            body = self._body_json()
            target = str(body.get("path") or "").strip()
            if not target:
                raise fsx.ApiError("请填写工作区路径", 400, "bad_path")
            new_ws = fsx.Workspace(target, self.ctx.config.get("mounts", []))
            self.ctx.workspace = new_ws
            self.ctx.start_index()
            self.ctx.start_events()
            self.ctx.start_tasks()
            self.ctx.config["workspace"] = new_ws.root
            config.add_recent(self.ctx.config, new_ws.root)
            config.save(self.ctx.config)
            self._json(200, {
                "ok": True,
                "workspace": new_ws.root,
                "session": config.session_for(self.ctx.config, new_ws.root),
                "bookmarks": config.bookmarks_for(self.ctx.config, new_ws.root),
                "honors": self.ctx.honors.summary(),
            })
            return

        if method == "GET" and path == "/api/tree":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            self._json(200, {"ok": True, "path": rel, "entries": target.tree(rel)})
            return

        if method == "GET" and path == "/api/files":
            target = self._require_workspace()
            include = (params.get("include") or [""])[0]
            exclude = (params.get("exclude") or [""])[0]
            files = target.filtered_files(include, exclude)
            self._json(200, {"ok": True, "files": files})
            return

        if method == "GET" and path == "/api/frontmatter/scan":
            target = self._require_workspace()
            self._json(200, {"ok": True, **frontmatter.scan(target)})
            return

        if method == "GET" and path == "/api/frontmatter/preview":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            self._json(200, {"ok": True, **frontmatter.preview_one(target, rel)})
            return

        if method == "POST" and path == "/api/frontmatter/apply":
            target = self._require_workspace()
            body = self._body_json()
            paths_to_fill = body.get("paths") or []
            result = frontmatter.apply(target, paths_to_fill)
            for rel in result.get("applied", []):
                self._event_store(target).record("import", rel, "补 front-matter")
            self._refresh_index(result.get("applied", []))
            self._json(200, {"ok": True, **result})
            return

        if method == "POST" and path == "/api/replace/preview":
            target = self._require_workspace()
            self._json(200, {"ok": True, **replace.preview(target, self._body_json())})
            return

        if method == "POST" and path == "/api/replace/apply":
            target = self._require_workspace()
            body = self._body_json()
            result = replace.apply(target, body, body.get("paths") or [])
            for rel in result.get("applied", []):
                self._event_store(target).record("import", rel, "全工作区替换")
            self._refresh_index(result.get("applied", []))
            self._json(200, {"ok": True, **result})
            return

        if method == "GET" and path == "/api/mounts":
            target = self._require_workspace()
            self._json(200, {"ok": True, "mounts": target.mount_list()})
            return

        if method == "POST" and path == "/api/mounts":
            target = self._require_workspace()
            body = self._body_json()
            raw = str(body.get("path") or "").strip()
            if not raw:
                raise fsx.ApiError("请填写挂载目录", 400, "bad_path")
            mount_path = os.path.abspath(os.path.expandvars(os.path.expanduser(raw)))
            if not os.path.isdir(mount_path):
                raise fsx.ApiError("挂载目录不存在", 404, "not_found")
            if os.path.normcase(os.path.realpath(mount_path)) == os.path.normcase(target.root):
                raise fsx.ApiError("不能挂载工作区自身", 400, "bad_path")
            mounts = list(self.ctx.config.get("mounts", []))
            if any(os.path.normcase(os.path.abspath(item)) == os.path.normcase(mount_path) for item in mounts):
                raise fsx.ApiError("这个目录已经挂载", 409, "exists")
            if len(mounts) >= 8:
                raise fsx.ApiError("最多挂载 8 个只读目录", 400, "too_many")
            mounts.append(mount_path)
            self.ctx.config["mounts"] = mounts
            config.save(self.ctx.config)
            target.set_mounts(mounts)
            if self.ctx.index is not None:
                self.ctx.start_index()
            self._json(200, {"ok": True, "mounts": target.mount_list()})
            return

        if method == "POST" and path == "/api/mounts/remove":
            target = self._require_workspace()
            body = self._body_json()
            raw = str(body.get("path") or "").strip()
            mounts = [
                item for item in self.ctx.config.get("mounts", [])
                if os.path.normcase(os.path.abspath(item)) != os.path.normcase(os.path.abspath(raw))
            ]
            self.ctx.config["mounts"] = mounts
            config.save(self.ctx.config)
            target.set_mounts(mounts)
            if self.ctx.index is not None:
                self.ctx.start_index()
            self._json(200, {"ok": True, "mounts": target.mount_list()})
            return

        if method == "GET" and path == "/api/search":
            target = self._require_workspace()
            query = (params.get("q") or [""])[0]
            sql_only = (params.get("sql") or ["0"])[0] in ("1", "true")
            use_regex = (params.get("regex") or ["0"])[0] in ("1", "true")
            include_office = (params.get("office") or ["1"])[0] not in ("0", "false")
            include = (params.get("include") or [""])[0]
            exclude = (params.get("exclude") or [""])[0]
            try:
                limit = min(500, max(1, int((params.get("limit") or ["200"])[0])))
            except ValueError:
                limit = 200
            try:
                search_offset = max(0, int((params.get("offset") or ["0"])[0]))
            except ValueError:
                search_offset = 0
            self._json(200, {"ok": True, **target.search(
                query, sql_only, use_regex, limit, include, exclude, search_offset, include_office)})
            return

        if method == "POST" and path == "/api/events/search":
            target = self._require_workspace()
            body = self._body_json()
            query = str(body.get("q") or "").strip()[:200]
            if query:
                self._event_store(target).record("search", "", query)
            self._json(200, {"ok": True})
            return

        if method == "GET" and path == "/api/completions":
            target = self._require_workspace()
            self._json(200, {"ok": True, **self._indexer(target).completions()})
            return

        if method == "GET" and path == "/api/index/status":
            target = self._require_workspace()
            idx = self._indexer(target)
            self._json(200, {"ok": True, **idx.status()})
            return

        if method == "POST" and path == "/api/index/rebuild":
            target = self._require_workspace()
            self._body_json()
            idx = self._indexer(target)
            self._json(200, {"ok": True, **idx.start(force=True)})
            return

        if method == "GET" and path == "/api/refs":
            target = self._require_workspace()
            name = (params.get("name") or [""])[0]
            try:
                limit = min(500, max(1, int((params.get("limit") or ["100"])[0])))
            except ValueError:
                limit = 100
            try:
                refs_offset = max(0, int((params.get("offset") or ["0"])[0]))
            except ValueError:
                refs_offset = 0
            idx = self._indexer(target)
            if "." in name:
                self._json(200, {"ok": True, **idx.lookup_field(name, limit, refs_offset)})
            else:
                data = idx.lookup(name, limit, refs_offset)
                if not data.get("count"):
                    alt = idx.lookup_column(name, limit, refs_offset)
                    if alt.get("count"):
                        data = alt
                self._json(200, {"ok": True, **data})
            return

        if method == "GET" and path == "/api/weekly":
            target = self._require_workspace()
            try:
                offset = int((params.get("offset") or ["0"])[0])
            except ValueError:
                offset = 0
            self._json(200, {"ok": True, **self._event_store(target).weekly(offset)})
            return

        if method == "POST" and path == "/api/weekly/save":
            target = self._require_workspace()
            body = self._body_json()
            try:
                saved = self._event_store(target).save_report(
                    str(body.get("report_id") or ""),
                    str(body.get("markdown") or ""),
                )
            except OSError as exc:
                raise fsx.ApiError("保存周报失败：%s" % exc, 500, "report_failed")
            self._json(200, {
                "ok": True,
                "path": saved,
                "name": os.path.basename(saved),
            })
            return

        if method == "GET" and path == "/api/weekly/export":
            target = self._require_workspace()
            try:
                offset = int((params.get("offset") or ["0"])[0])
            except ValueError:
                offset = 0
            report_id, csv_text = self._event_store(target).weekly_csv(offset)
            body = csv_text.encode("utf-8")
            self._headers(200, "text/csv; charset=utf-8", len(body), extra={
                "Content-Disposition": "attachment; filename=\"%s.csv\"" % report_id,
            })
            try:
                self.wfile.write(body)
            except BrokenPipeError:
                pass
            return

        if method == "POST" and path == "/api/weekly/note":
            target = self._require_workspace()
            body = self._body_json()
            text = str(body.get("text") or "").strip()[:500]
            if not text:
                raise fsx.ApiError("备注不能为空", 400, "bad_note")
            self._event_store(target).record("note", detail=text)
            self._json(200, {"ok": True})
            return

        if method == "GET" and path == "/api/tasks":
            target = self._require_workspace()
            self._json(200, {"ok": True, **self._task_manager(target).list_tasks()})
            return

        if method == "POST" and path == "/api/tasks/refresh":
            target = self._require_workspace()
            self._body_json()
            self._json(200, {"ok": True, **self._task_manager(target).refresh()})
            return

        if method == "POST" and path == "/api/tasks/run":
            target = self._require_workspace()
            body = self._body_json()
            username = str(body.get("username") or "")
            password = str(body.get("password") or "")
            stored_user, stored_password = config.get_vss_credentials(self.ctx.config)
            if not username:
                username = stored_user
            if not password and (not username or username == stored_user):
                password = stored_password
            snapshot = self._task_manager(target).start(
                str(body.get("id") or ""),
                username,
                password,
                str(body.get("file") or ""),
                str(body.get("selectedText") or ""),
            )
            self._json(200, {"ok": True, "run": snapshot})
            return

        if method == "GET" and path == "/api/tasks/status":
            target = self._require_workspace()
            run_id = (params.get("id") or [""])[0]
            self._json(200, {"ok": True, "run": self._task_manager(target).status(run_id)})
            return

        if method == "POST" and path == "/api/tasks/stop":
            target = self._require_workspace()
            body = self._body_json()
            snapshot = self._task_manager(target).stop(str(body.get("id") or ""))
            self._json(200, {"ok": True, "run": snapshot})
            return

        if method == "POST" and path == "/api/tasks/rollback":
            target = self._require_workspace()
            body = self._body_json()
            snapshot = self._task_manager(target).rollback(str(body.get("id") or ""))
            self._json(200, {"ok": True, "run": snapshot})
            return

        if method == "GET" and path == "/api/tasks/changes":
            target = self._require_workspace()
            run_id = (params.get("id") or [""])[0]
            self._json(200, {"ok": True, **self._task_manager(target).changes(run_id)})
            return

        if method == "POST" and path == "/api/tasks/restore":
            target = self._require_workspace()
            body = self._body_json()
            snapshot = self._task_manager(target).restore_file(
                str(body.get("id") or ""), str(body.get("path") or ""))
            self._json(200, {"ok": True, "run": snapshot})
            return

        if method == "GET" and path == "/api/tasks/backups":
            target = self._require_workspace()
            data = self._task_manager(target).backups()
            data["keep"] = int(self.ctx.config.get("backup_keep", 10))
            self._json(200, {"ok": True, **data})
            return

        if method == "POST" and path == "/api/tasks/backups/clean":
            target = self._require_workspace()
            body = self._body_json()
            try:
                keep = int(body.get("keep") or self.ctx.config.get("backup_keep", 10))
            except (TypeError, ValueError):
                keep = 10
            keep = max(1, min(100, keep))
            self.ctx.config["backup_keep"] = keep
            config.save(self.ctx.config)
            self._json(200, {"ok": True, **self._task_manager(target).clean_backups(keep)})
            return

        if method == "GET" and path == "/api/vss/presets":
            target = self._require_workspace()
            self._json(200, {"ok": True, "presets": self._task_manager(target).list_presets()})
            return

        if method == "POST" and path == "/api/vss/presets":
            target = self._require_workspace()
            body = self._body_json()
            preset = self._task_manager(target).save_preset(body, str(body.get("id") or ""))
            self._json(200, {"ok": True, "preset": preset})
            return

        if method == "POST" and path == "/api/vss/presets/delete":
            target = self._require_workspace()
            body = self._body_json()
            self._task_manager(target).delete_preset(str(body.get("id") or ""))
            self._json(200, {"ok": True})
            return

        if method == "GET" and path == "/api/vss/credentials":
            username, password = config.get_vss_credentials(self.ctx.config)
            self._json(200, {
                "ok": True,
                "username": username,
                "has_password": bool(password),
            })
            return

        if method == "GET" and path == "/api/vss/ss":
            self._json(200, {"ok": True, **tasks.find_ss_exe()})
            return

        if method == "POST" and path == "/api/vss/credentials":
            body = self._body_json()
            clear = bool(body.get("clear"))
            username = "" if clear else str(body.get("username") or "")
            password = None if body.get("password") is None else str(body.get("password") or "")
            if clear:
                password = ""
            config.set_vss_credentials(self.ctx.config, username, password)
            config.save(self.ctx.config)
            stored_user, stored_password = config.get_vss_credentials(self.ctx.config)
            self._json(200, {
                "ok": True,
                "username": stored_user,
                "has_password": bool(stored_password),
            })
            return

        if method == "GET" and path == "/api/asset":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            data, ctype = target.read_asset(rel)
            self._headers(200, ctype, len(data), extra={
                "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
            })
            try:
                self.wfile.write(data)
            except BrokenPipeError:
                pass
            return

        if method == "GET" and path == "/api/raw":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            abs_path, _ = target.resolve(rel)
            if not os.path.isfile(abs_path) or os.path.splitext(abs_path)[1].lower() != ".pdf":
                raise fsx.ApiError("只允许读取工作区内的 PDF", 415, "unsupported_type")
            try:
                size = os.path.getsize(abs_path)
                with open(abs_path, "rb") as fh:
                    data = fh.read()
            except OSError as exc:
                raise fsx.ApiError("读取 PDF 失败：%s" % exc, 500, "read_failed")
            range_header = self.headers.get("Range") or ""
            filename = urllib.parse.quote(os.path.basename(abs_path))
            extra = {
                "Accept-Ranges": "bytes",
                "Content-Disposition": "inline; filename*=UTF-8''%s" % filename,
            }
            if range_header.startswith("bytes=") and size:
                try:
                    spec = range_header[6:].split(",")[0].strip()
                    start_s, end_s = spec.split("-", 1)
                    start = int(start_s) if start_s else 0
                    end = int(end_s) if end_s else size - 1
                    start = max(0, min(start, size - 1))
                    end = max(start, min(end, size - 1))
                    chunk = data[start:end + 1]
                    extra["Content-Range"] = "bytes %d-%d/%d" % (start, end, size)
                    self._headers(206, "application/pdf", len(chunk), extra=extra)
                    self.wfile.write(chunk)
                    return
                except (ValueError, IndexError):
                    pass
            self._headers(200, "application/pdf", len(data), extra=extra)
            self.wfile.write(data)
            return

        if method == "GET" and path == "/api/preview":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            abs_path, _ = target.resolve(rel)
            if not os.path.isfile(abs_path):
                raise fsx.ApiError("文件不存在", 404, "not_found")
            try:
                preview = office.preview(abs_path)
            except office.OfficeError as exc:
                preview = {"kind": "unsupported", "message": str(exc)}
            self._json(200, {
                "ok": True,
                "path": rel,
                "name": os.path.basename(abs_path),
                "preview": preview,
            })
            return

        if method == "POST" and path == "/api/open-external":
            target = self._require_workspace()
            body = self._body_json()
            abs_path, _ = target.resolve(body.get("path"))
            if not os.path.exists(abs_path):
                raise fsx.ApiError("文件不存在", 404, "not_found")
            try:
                if os.name == "nt":
                    os.startfile(abs_path)  # type: ignore[attr-defined]
                else:
                    raise fsx.ApiError("当前平台不支持外部打开", 501, "unsupported")
            except OSError as exc:
                raise fsx.ApiError("无法打开：%s" % exc, 500, "open_failed")
            self._json(200, {"ok": True})
            return

        if method == "GET" and path == "/api/file":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            file = target.read_file(rel)
            self._event_store(target).record("open", file["path"], dedupe_seconds=600)
            self._json(200, {"ok": True, "file": file})
            return

        if method == "GET" and path == "/api/history":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            self._json(200, {"ok": True, "items": history_store.listing(target, rel)})
            return

        if method == "GET" and path == "/api/history/file":
            target = self._require_workspace()
            rel = (params.get("path") or [""])[0]
            ident = (params.get("id") or [""])[0]
            self._json(200, {"ok": True, "file": history_store.read(target, rel, ident)})
            return

        if method == "PUT" and path == "/api/file":
            target = self._require_workspace()
            body = self._body_json()
            rel = body.get("path")
            old_file = None
            old_text = None
            try:
                old_file = target.read_file(rel)
                old_text = old_file["text"]
            except fsx.ApiError:
                pass
            if old_file is not None:
                try:
                    history_store.snapshot(
                        target, old_file["path"], old_text,
                        old_file.get("encoding", "utf-8"), old_file.get("eol", "lf"),
                        old_file.get("mtime"),
                    )
                except Exception:  # noqa: BLE001 - history must never block a save
                    LOG.exception("local history snapshot failed")
            result = target.write_file(
                rel,
                body.get("text", ""),
                body.get("encoding"),
                body.get("eol"),
                body.get("expectedMtime"),
            )
            if old_text is not None:
                self._event_store(target).record_save(result["path"], old_text, body.get("text", ""))
            self._refresh_index([result["path"]])
            honor_payload = None
            if old_text is not None:
                try:
                    honor_payload = self.ctx.honors.record_save(
                        target.root, result["path"], old_text, body.get("text", "")
                    )
                except Exception:  # noqa: BLE001 - honors must never break a save
                    LOG.exception("honor save record failed")
            payload = {"ok": True, "file": result}
            if honor_payload:
                payload.update(honor_payload)
            self._json(200, payload)
            return

        if method == "POST" and path == "/api/file/inbox":
            target = self._require_workspace()
            body = self._body_json()
            file = target.save_to_inbox(
                str(body.get("path") or ""),
                body.get("text") if isinstance(body.get("text"), str) else None,
                body.get("encoding"),
                body.get("eol"),
            )
            self._event_store(target).record("import", file["path"], "另存只读文件")
            self._refresh_index([file["path"]])
            self._json(200, {"ok": True, "file": file})
            return

        if method == "POST" and path == "/api/sql/save":
            target = self._require_workspace()
            body = self._body_json()
            parent = body.get("parent") or ""
            name = str(body.get("name") or "").strip()
            if not name:
                raise fsx.ApiError("请填写文件名", 400, "bad_name")
            if not name.lower().endswith(".sql"):
                name += ".sql"
            text = body.get("text", "")
            entry = target.new_entry(parent, name, "file")
            try:
                result = target.write_file(
                    entry["path"],
                    text,
                    body.get("encoding") or "utf-8",
                    body.get("eol") or "lf",
                    None,
                )
            except Exception:
                try:
                    target.trash(entry["path"])
                except Exception:
                    pass
                raise
            self._event_store(target).record_save(result["path"], "", text if isinstance(text, str) else "")
            self._refresh_index([result["path"]])
            honor_payload = None
            try:
                honor_payload = self.ctx.honors.record_save(
                    target.root, result["path"], "", text if isinstance(text, str) else ""
                )
            except Exception:  # noqa: BLE001 - honors must never break a save
                LOG.exception("honor sql save record failed")
            payload = {"ok": True, "entry": entry, "file": result}
            if honor_payload:
                payload.update(honor_payload)
            self._json(200, payload)
            return

        if method == "POST" and path == "/api/entry":
            target = self._require_workspace()
            body = self._body_json()
            entry = target.new_entry(body.get("parent") or "", body.get("name") or "", body.get("kind") or "file")
            if not entry.get("dir"):
                self._refresh_index([entry["path"]])
            self._json(200, {"ok": True, "entry": entry})
            return

        if method == "POST" and path == "/api/entry/rename":
            target = self._require_workspace()
            body = self._body_json()
            result = target.rename(body.get("path"), body.get("name") or "")
            self._event_store(target).record("rename", result.get("new", ""), result.get("old", ""))
            self._refresh_index()
            self._json(200, {"ok": True, "result": result})
            return

        if method == "POST" and path == "/api/entry/import":
            target = self._require_workspace()
            body = self._body_json()
            sources = body.get("paths")
            if not isinstance(sources, list) or not sources:
                raise fsx.ApiError("没有要粘贴的路径", 400, "no_paths")
            result = target.import_paths(body.get("parent") or "", [str(p) for p in sources])
            entries = result["entries"]
            store = self._event_store(target)
            files = [entry for entry in entries if not entry.get("dir")]
            if len(files) <= 50:
                for entry in files:
                    store.record("import", entry.get("path", ""))
            elif files:
                store.record("import", body.get("parent") or "", "%d 个文件" % len(files))
            self._refresh_index()
            self._json(200, {"ok": True, "entries": entries, "errors": result["errors"]})
            return

        if method == "POST" and path == "/api/clipboard/paste":
            target = self._require_workspace()
            body = self._body_json()
            sources = clipboard.read_file_paths()
            if not sources:
                raise fsx.ApiError("剪贴板里没有文件（先在资源管理器里复制文件或文件夹）", 400, "empty_clipboard")
            result = target.import_paths(body.get("parent") or "", sources)
            entries = result["entries"]
            store = self._event_store(target)
            files = [entry for entry in entries if not entry.get("dir")]
            if len(files) <= 50:
                for entry in files:
                    store.record("import", entry.get("path", ""))
            elif files:
                store.record("import", body.get("parent") or "", "%d 个文件" % len(files))
            self._refresh_index()
            self._json(200, {"ok": True, "entries": entries, "errors": result["errors"]})
            return

        if method == "POST" and path == "/api/upload":
            target = self._require_workspace()
            dest_dir = (params.get("dir") or [""])[0]
            name = (params.get("name") or [""])[0]
            mkdirs = (params.get("mkdirs") or ["0"])[0] in ("1", "true")
            data = self._body_raw(80 * 1024 * 1024)
            entry = target.save_upload(dest_dir, name, data, mkdirs)
            if not entry.get("dir"):
                self._event_store(target).record("import", entry["path"])
                self._refresh_index([entry["path"]])
            self._json(200, {"ok": True, "entry": entry})
            return

        if method == "POST" and path == "/api/entry/archive":
            target = self._require_workspace()
            body = self._body_json()
            result = target.archive(body.get("path"), body.get("year") or "", body.get("project") or "")
            self._event_store(target).record("archive", result.get("new", ""), result.get("old", ""))
            self._refresh_index()
            honor_payload = None
            try:
                honor_payload = self.ctx.honors.record_archive(result.get("new", ""))
            except Exception:  # noqa: BLE001 - honors must never break archive
                LOG.exception("honor archive record failed")
            payload = {"ok": True, "result": result}
            if honor_payload:
                payload.update(honor_payload)
            self._json(200, payload)
            return

        if method == "POST" and path == "/api/entry/delete":
            target = self._require_workspace()
            body = self._body_json()
            result = target.trash(body.get("path"))
            self._event_store(target).record("delete", body.get("path") or "")
            self._refresh_index()
            self._json(200, {"ok": True, "result": result})
            return

        if method == "GET" and path == "/api/trash":
            target = self._require_workspace()
            self._json(200, {"ok": True, "items": target.trash_list()})
            return

        if method == "POST" and path == "/api/trash/restore":
            target = self._require_workspace()
            result = target.restore_trash(self._body_json().get("id"))
            self._refresh_index()
            self._json(200, {"ok": True, "result": result})
            return

        if method == "POST" and path == "/api/file/readonly":
            target = self._require_workspace()
            body = self._body_json()
            result = target.set_readonly(body.get("path"), bool(body.get("readonly")))
            self._json(200, {"ok": True, "result": result})
            return

        if method == "GET" and path == "/api/fs/list":
            target = (params.get("path") or [""])[0]
            self._json(200, {"ok": True, **fsx.list_dirs(target)})
            return

        if method == "GET" and path == "/api/bookmarks":
            target = self._require_workspace()
            self._json(200, {
                "ok": True,
                "bookmarks": config.bookmarks_for(self.ctx.config, target.root),
            })
            return

        if method == "POST" and path == "/api/bookmarks":
            target = self._require_workspace()
            body = self._body_json()
            file_path = str(body.get("path") or "").strip()
            if not file_path or len(file_path) > 500 or "\x00" in file_path:
                raise fsx.ApiError("标记的文件路径无效", 400, "bad_path")
            if not isinstance(body.get("lines"), list):
                raise fsx.ApiError("标记行号必须是数组", 400, "bad_lines")
            requested_ws = str(body.get("workspace") or "").strip()
            if requested_ws and os.path.normcase(os.path.abspath(requested_ws)) != os.path.normcase(os.path.abspath(target.root)):
                raise fsx.ApiError("工作区已切换，这条标记没有保存", 409, "workspace_changed")
            lines = config.set_bookmarks(self.ctx.config, target.root, file_path, body.get("lines"))
            config.save(self.ctx.config)
            self._json(200, {"ok": True, "path": file_path[:500], "lines": lines})
            return

        if method == "PUT" and path == "/api/state":
            body = self._body_json()
            if body.get("theme") in ("light", "dark", "system"):
                self.ctx.config["theme"] = body["theme"]
            if isinstance(body.get("font_size"), int) and 10 <= body["font_size"] <= 40:
                self.ctx.config["font_size"] = body["font_size"]
            if isinstance(body.get("minimap"), bool):
                self.ctx.config["minimap"] = body["minimap"]
            if isinstance(body.get("sync_scroll"), bool):
                self.ctx.config["sync_scroll"] = body["sync_scroll"]
            if isinstance(body.get("pin_top"), bool):
                self.ctx.config["pin_top"] = body["pin_top"]
            if isinstance(body.get("backup_keep"), int) and 1 <= body["backup_keep"] <= 100:
                self.ctx.config["backup_keep"] = body["backup_keep"]
            if isinstance(body.get("sidebar"), bool):
                self.ctx.config["sidebar"] = body["sidebar"]
            if isinstance(body.get("sidebar_width"), int) and 240 <= body["sidebar_width"] <= 560:
                self.ctx.config["sidebar_width"] = body["sidebar_width"]
            search = body.get("search")
            if isinstance(search, dict):
                history = search.get("history") if isinstance(search.get("history"), list) else []
                clean_history: list[str] = []
                for item in history:
                    text = str(item or "").strip()[:120]
                    if text and text.casefold() not in {value.casefold() for value in clean_history}:
                        clean_history.append(text)
                    if len(clean_history) >= 8:
                        break
                self.ctx.config["search"] = {
                    "include": str(search.get("include") or "")[:500],
                    "exclude": str(search.get("exclude") or "")[:500],
                    "sql": bool(search.get("sql")),
                    "office": bool(search.get("office", True)),
                    "history": clean_history,
                }
            tree_filter = body.get("tree_filter")
            if isinstance(tree_filter, dict):
                self.ctx.config["tree_filter"] = {
                    "include": str(tree_filter.get("include") or "")[:500],
                    "exclude": str(tree_filter.get("exclude") or "")[:500],
                }
            session = body.get("session")
            if isinstance(session, dict) and self.ctx.workspace is not None:
                tabs = session.get("tabs") or []
                active = session.get("active") or ""
                if isinstance(tabs, list):
                    config.set_session(self.ctx.config, self.ctx.workspace.root, tabs, active)
            config.save(self.ctx.config)
            self._json(200, {"ok": True})
            return

        if method == "POST" and path == "/api/raise":
            self._json(200, {"ok": True})
            return

        if method == "POST" and path == "/api/quit":
            self._json(200, {"ok": True})
            if self.ctx.index is not None:
                self.ctx.index.stop()
            if self.ctx.tasks is not None:
                self.ctx.tasks.stop_all()
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return

        self._error(404, "接口不存在", "not_found")


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 16


def create_server(host: str, port: int, ctx: AppContext) -> Server:
    handler = type("BoundHandler", (Handler,), {"ctx": ctx})
    server = Server((host, port), handler)
    ctx.port = server.server_address[1]
    return server
