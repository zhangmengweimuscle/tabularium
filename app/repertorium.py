"""Optional Repertorium reading integration.

The page never talks to Repertorium directly and never sees its token.  Every
request re-reads the selected runtime.json so rotated tokens/ports work without
restarting Tabularium.  Nothing here runs until the user explicitly tests and
enables the integration.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from . import paths
from .fsx import ApiError

_LOCK = threading.RLock()
_LOOPBACK = {"127.0.0.1", "localhost"}
_ID = re.compile(r"^[A-Za-z0-9_.:-]{1,160}$")


def _defaults() -> dict[str, Any]:
    return {
        "schema_version": 1,
        "enabled": False,
        "runtime_path": "",
        "exe_path": "",
        "auto_start": True,
        "last_status": {},
        "reader": {
            "view": "doc",
            "active": False,
            "document_id": "",
            "version_id": "",
            "anchor": "",
            "scroll_ratio": 0.0,
            "sidebar_open": True,
            "sidebar_tab": "library",
            "focus": False,
            "fullscreen": False,
            "font_size": 16,
            "search": {
                "query": "",
                "format": "",
                "status": "",
                "per_document": 5,
                "expanded": {},
                "current_document_id": "",
                "current_version_id": "",
                "current_label": "",
                "scroll_ratio": 0.0,
            },
        },
    }


def _clean_reader(raw: Any) -> dict[str, Any]:
    base = _defaults()["reader"]
    if not isinstance(raw, dict):
        return base

    def text(value: Any, limit: int = 240) -> str:
        return str(value or "").strip()[:limit]

    def ratio(value: Any) -> float:
        try:
            return max(0.0, min(1.0, float(value)))
        except (TypeError, ValueError):
            return 0.0

    base.update({
        "view": "search" if raw.get("view") == "search" else "doc",
        "active": bool(raw.get("active", False)),
        "document_id": text(raw.get("document_id")),
        "version_id": text(raw.get("version_id")),
        "anchor": text(raw.get("anchor")),
        "scroll_ratio": ratio(raw.get("scroll_ratio")),
        "sidebar_open": bool(raw.get("sidebar_open", True)),
        "sidebar_tab": "outline" if raw.get("sidebar_tab") == "outline" else "library",
        "focus": bool(raw.get("focus", False)),
        "fullscreen": bool(raw.get("fullscreen", False)),
    })
    try:
        fs = int(raw.get("font_size") or 16)
    except (TypeError, ValueError):
        fs = 16
    base["font_size"] = max(13, min(24, fs))
    search_raw = raw.get("search") if isinstance(raw.get("search"), dict) else {}
    expanded_raw = search_raw.get("expanded") if isinstance(search_raw.get("expanded"), dict) else {}
    expanded: dict[str, bool] = {}
    for key, value in list(expanded_raw.items())[:300]:
        ident = text(key)
        if ident:
            expanded[ident] = bool(value)
    try:
        per = int(search_raw.get("per_document") or 5)
    except (TypeError, ValueError):
        per = 5
    base["search"] = {
        "query": text(search_raw.get("query"), 240),
        "format": text(search_raw.get("format"), 30),
        "status": text(search_raw.get("status"), 20) if search_raw.get("status") in ("", "ready", "partial") else "",
        "per_document": max(1, min(20, per)),
        "expanded": expanded,
        "current_document_id": text(search_raw.get("current_document_id")),
        "current_version_id": text(search_raw.get("current_version_id")),
        "current_label": text(search_raw.get("current_label")),
        "scroll_ratio": ratio(search_raw.get("scroll_ratio")),
    }
    return base


def load_state() -> dict[str, Any]:
    data: dict[str, Any] = {}
    try:
        with open(paths.REPERTORIUM_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    state = _defaults()
    state["runtime_path"] = str(data.get("runtime_path") or "").strip()[:1000]
    state["exe_path"] = str(data.get("exe_path") or "").strip()[:1000]
    state["auto_start"] = bool(data.get("auto_start", True))
    # Invalid/corrupt state never blocks startup or enables the integration.
    state["enabled"] = bool(data.get("enabled")) and bool(state["runtime_path"])
    status = data.get("last_status") if isinstance(data.get("last_status"), dict) else {}
    state["last_status"] = _clean_status(status)
    state["reader"] = _clean_reader(data.get("reader"))
    return state


def _clean_status(raw: dict[str, Any]) -> dict[str, Any]:
    if not raw.get("connected"):
        return {}
    return {
        "connected": True,
        "app_id": str(raw.get("app_id") or "")[:80],
        "version": str(raw.get("version") or "")[:80],
        "api_version": str(raw.get("api_version") or "")[:40],
        "reading_spec": str(raw.get("reading_spec") or "")[:40],
        "documents_total": int(raw.get("documents_total") or 0),
        "checked_at": str(raw.get("checked_at") or "")[:40],
    }


def _save(state: dict[str, Any]) -> None:
    os.makedirs(paths.DATA_DIR, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".repertorium-", suffix=".tmp", dir=paths.DATA_DIR)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            json.dump(state, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, paths.REPERTORIUM_FILE)
    except OSError as exc:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise ApiError("资料阅读配置保存失败：%s" % exc, 500, "repertorium_save_failed") from exc


def public_config() -> dict[str, Any]:
    state = load_state()
    return {
        "ok": True,
        "enabled": state["enabled"],
        "runtime_path": state["runtime_path"],
        "exe_path": state["exe_path"],
        "auto_start": state["auto_start"],
        "status": state["last_status"],
        "reader": state["reader"],
    }


def save_reader(reader: Any) -> dict[str, Any]:
    with _LOCK:
        state = load_state()
        state["reader"] = _clean_reader(reader)
        _save(state)
        return state["reader"]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, "redirect refused", headers, fp)


_OPENER = urllib.request.build_opener(_NoRedirect())


def _runtime(path: str) -> dict[str, Any]:
    raw_path = str(path or "").strip()
    if not raw_path or "\x00" in raw_path:
        raise ApiError("请先选择 Repertorium 的 runtime.json 发现文件", 400, "repertorium_path_missing")
    try:
        raw_path = os.path.abspath(os.path.expandvars(os.path.expanduser(raw_path)))
        with open(raw_path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        raise ApiError("无法读取 runtime.json，请检查路径和文件内容", 400, "repertorium_runtime_invalid") from exc
    if not isinstance(data, dict) or data.get("app_id") != "Repertorium":
        raise ApiError("这个文件不是 Repertorium 的 runtime.json", 400, "repertorium_bad_app")
    if str(data.get("api_version") or "") != "v1":
        raise ApiError("Repertorium API 版本不兼容（需要 v1）", 400, "repertorium_bad_version")
    token = data.get("token")
    if not isinstance(token, str) or len(token) < 16:
        raise ApiError("runtime.json 中缺少有效的访问令牌", 400, "repertorium_bad_token")
    parsed = urllib.parse.urlsplit(str(data.get("api_base") or ""))
    origin = urllib.parse.urlsplit(str(data.get("origin") or ""))
    if parsed.scheme != "http" or origin.scheme != "http" or parsed.hostname not in _LOOPBACK or origin.hostname != parsed.hostname or not parsed.port:
        raise ApiError("Repertorium 地址必须是本机 127.0.0.1/localhost 的 HTTP 服务", 400, "repertorium_bad_origin")
    if parsed.port != origin.port or parsed.path.rstrip("/") != "/api/v1":
        raise ApiError("runtime.json 的 api_base/origin 不一致", 400, "repertorium_bad_origin")
    return {"base": "http://%s:%s/api/v1" % (parsed.hostname, parsed.port), "token": token, "raw": data, "path": raw_path}


def _request(runtime: dict[str, Any], endpoint: str, query: list[tuple[str, str]] | dict[str, Any] | None = None,
             timeout: float = 4.0, auth: bool = True) -> tuple[int, str, dict[str, str], bytes]:
    if not endpoint.startswith("/") or ".." in endpoint or "//" in endpoint:
        raise ApiError("资料请求地址无效", 400, "repertorium_bad_path")
    url = runtime["base"] + endpoint
    if query:
        if isinstance(query, dict):
            pairs = [(k, v) for k, values in query.items() for v in (values if isinstance(values, list) else [values])]
        else:
            pairs = query
        encoded = urllib.parse.urlencode(pairs, doseq=True)
        if encoded:
            url += "?" + encoded
    req = urllib.request.Request(url, headers={"Accept": "application/json, text/markdown;q=0.9, */*;q=0.5"})
    if auth:
        req.add_header("X-Token", runtime["token"])
    try:
        with _OPENER.open(req, timeout=timeout) as resp:
            return resp.status, resp.headers.get("Content-Type", ""), dict(resp.headers.items()), resp.read(32 * 1024 * 1024)
    except urllib.error.HTTPError as exc:
        try:
            payload = json.loads(exc.read(200000).decode("utf-8"))
            info = payload.get("error") if isinstance(payload, dict) else {}
        except Exception:
            info = {}
        code = str((info or {}).get("code") or "repertorium_http_%s" % exc.code)
        message = str((info or {}).get("message") or ("Repertorium 返回 HTTP %s" % exc.code))
        if exc.code == 401:
            raise ApiError("Repertorium 令牌已轮换或失效，请重新测试连接", 503, "repertorium_unauthorized") from exc
        if exc.code in (404, 410):
            raise ApiError(message or ("资料不存在或已移除" if exc.code == 404 else "该版本已移除"), exc.code, code) from exc
        if exc.code == 403:
            raise ApiError("Repertorium 拒绝了本机来源或访问（%s）" % code, 503, "repertorium_forbidden") from exc
        raise ApiError("Repertorium 请求失败：%s" % message[:300], 502, code) from exc
    except (urllib.error.URLError, OSError, TimeoutError) as exc:
        raise ApiError("资料服务未连接或已退出，请启动 Repertorium 后重试", 503, "repertorium_unreachable") from exc


def _json_request(runtime: dict[str, Any], endpoint: str, query: Any = None, timeout: float = 4.0) -> Any:
    status, ctype, headers, body = _request(runtime, endpoint, query, timeout=timeout)
    if status < 200 or status >= 300:
        raise ApiError("Repertorium 返回 HTTP %s" % status, 502, "repertorium_bad_response")
    try:
        return json.loads(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise ApiError("Repertorium 返回了无法解析的数据", 502, "repertorium_bad_response") from exc


def probe(runtime_path: str, include_documents: bool = True) -> dict[str, Any]:
    rt = _runtime(runtime_path)
    health = _json_request(rt, "/health", timeout=3.0)
    if not isinstance(health, dict) or not health.get("ok") or health.get("app_id") != "Repertorium":
        raise ApiError("健康检查返回的不是可用的 Repertorium", 502, "repertorium_not_ready")
    if health.get("api_version") != "v1":
        raise ApiError("Repertorium API 版本不兼容（需要 v1）", 502, "repertorium_bad_version")
    total = 0
    if include_documents:
        docs = _json_request(rt, "/documents", {"limit": 1}, timeout=4.0)
        if not isinstance(docs, dict) or not isinstance(docs.get("items"), list):
            raise ApiError("Repertorium 资料目录响应无效", 502, "repertorium_bad_response")
        total = int(docs.get("total") or 0)
    return {
        "ok": True,
        "connected": True,
        "app_id": "Repertorium",
        "version": str(health.get("app_version") or rt["raw"].get("version") or ""),
        "api_version": "v1",
        "reading_spec": str(health.get("reading_spec") or rt["raw"].get("reading_spec") or ""),
        "documents_total": total,
        "runtime_path": rt["path"],
        "checked_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }


def test_connection(runtime_path: str) -> dict[str, Any]:
    result = probe(runtime_path, True)
    return {"ok": True, "result": {k: v for k, v in result.items() if k != "ok"}}


def _find_repertorium_exe(runtime_path: str) -> str:
    # Only a path explicitly chosen by the user is allowed; never search unknown exes.
    state = load_state()
    item = str(state.get("exe_path") or "").strip()
    if item and "\x00" not in item and os.path.isfile(item):
        return os.path.abspath(item)
    return ""


def ensure_started(force: bool = False) -> dict[str, Any]:
    """Start the sibling Repertorium.exe when the optional auto-link is on.

    The process is detached and only started after the user enabled reading
    mode.  Tabularium never installs Repertorium and never modifies its data.
    """
    with _LOCK:
        state = load_state()
        if not state["enabled"]:
            raise ApiError("资料阅读尚未启用，请先保存并启用", 403, "repertorium_disabled")
        if not force and not state.get("auto_start", True):
            raise ApiError("自动联动已关闭，请手动启动 Repertorium 后重试", 409, "repertorium_autostart_off")
        path = state["runtime_path"]
        try:
            rt = _runtime(path)
            health = _json_request(rt, "/health", timeout=1.5)
            if health.get("ok"):
                return {"ok": True, "started": False, "already": True, "result": probe(path, False)}
        except ApiError as exc:
            last_error = exc
        exe = _find_repertorium_exe(path)
        if not exe:
            detail = "未配置可用的 Repertorium.exe 程序路径；请在接入设置手工选择程序，或手动启动后点重连"
            raise ApiError(detail, 409, "repertorium_exe_not_found")
        flags = 0
        if os.name == "nt":
            flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        try:
            proc = subprocess.Popen(
                [exe, "--data-dir", os.path.dirname(os.path.abspath(path)), "--no-browser"], cwd=os.path.dirname(exe),
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                close_fds=True, creationflags=flags,
            )
        except OSError as exc:
            raise ApiError("无法启动 Repertorium.exe：%s" % exc, 503, "repertorium_start_failed") from exc
        deadline = time.time() + 20.0
        while time.time() < deadline:
            if proc.poll() is not None:
                break
            time.sleep(0.4)
            try:
                rt = _runtime(path)
                health = _json_request(rt, "/health", timeout=1.2)
                if health.get("ok"):
                    return {"ok": True, "started": True, "already": False, "result": probe(path, False)}
            except ApiError:
                continue
        if proc.poll() is not None:
            raise ApiError("Repertorium.exe 已启动但立即退出，请检查它的运行日志或手动启动", 503, "repertorium_start_exited")
        raise ApiError("已尝试启动 Repertorium.exe，但等待时间内没有连上；请检查它是否被安全软件拦截", 503, "repertorium_start_timeout")


def configure(enabled: bool, runtime_path: str, auto_start: bool | None = None, exe_path: str | None = None) -> dict[str, Any]:
    with _LOCK:
        state = load_state()
        path = str(runtime_path or "").strip()[:1000]
        if auto_start is not None:
            state["auto_start"] = bool(auto_start)
        if exe_path is not None:
            state["exe_path"] = str(exe_path or "").strip()[:1000]
        if enabled:
            result = probe(path, True)
            state["enabled"] = True
            state["runtime_path"] = result.get("runtime_path") or path
            state["last_status"] = _clean_status(result)
        else:
            state["enabled"] = False
            if path:
                try:
                    state["runtime_path"] = os.path.abspath(os.path.expandvars(os.path.expanduser(path)))
                except OSError:
                    state["runtime_path"] = path
            state["last_status"] = {}
        _save(state)
        return public_config()


def _allowed_proxy(endpoint: str) -> bool:
    if endpoint in ("/health", "/documents", "/search"):
        return True
    if re.fullmatch(r"/documents/[A-Za-z0-9_.:-]+", endpoint):
        return True
    if re.fullmatch(r"/documents/[A-Za-z0-9_.:-]+/(content|markdown|outline|tables)", endpoint):
        return True
    if re.fullmatch(r"/tables/[A-Za-z0-9_.:-]+(/rows)?", endpoint):
        return True
    return False


def _current_runtime() -> dict[str, Any]:
    state = load_state()
    if not state["enabled"] or not state["runtime_path"]:
        raise ApiError("资料阅读尚未启用，请先到接入设置中启用", 403, "repertorium_disabled")
    rt = _runtime(state["runtime_path"])
    return rt


def _autostart_allowed() -> bool:
    state = load_state()
    return bool(state["enabled"] and state.get("auto_start", True))


def _query_value(query: Any, key: str) -> str:
    if isinstance(query, dict):
        value = query.get(key)
    elif isinstance(query, list):
        values = [v for k, v in query if k == key]
        value = values[-1] if values else ""
    else:
        value = ""
    if isinstance(value, (list, tuple)):
        value = value[-1] if value else ""
    return str(value or "")


def _normalize_search_text(text: Any) -> str:
    import unicodedata
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", str(text or "")).casefold())


def _split_search_terms(query: str) -> list[str]:
    # Same AND + quoted-phrase semantics as Repertorium's reader search.
    terms: list[str] = []
    i = 0
    text = str(query or "").strip()
    while i < len(text):
        if text[i].isspace():
            i += 1
            continue
        if text[i] in ('"', "“", "”"):
            quote = '"' if text[i] in ('"', "”") else "“"
            j = i + 1
            buf: list[str] = []
            while j < len(text):
                if text[j] in ('"', "”"):
                    break
                buf.append(text[j])
                j += 1
            value = "".join(buf).strip()
            if value:
                terms.append(value)
            i = j + 1 if j < len(text) else j
        else:
            j = i
            while j < len(text) and not text[j].isspace():
                j += 1
            terms.append(text[i:j])
            i = j
    seen: set[str] = set()
    result: list[str] = []
    for term in terms:
        norm = _normalize_search_text(term)
        if norm and norm not in seen:
            seen.add(norm)
            result.append(norm)
    return result


_DOCUMENT_CACHE: dict[tuple[str, str, str], tuple[float, list[dict[str, Any]]]] = {}


def _list_all_documents(rt: dict[str, Any], fmt: str, status: str) -> list[dict[str, Any]]:
    cache_key = (rt["base"], fmt, status)
    now = time.time()
    with _LOCK:
        cached = _DOCUMENT_CACHE.get(cache_key)
        if cached and now - cached[0] < 5.0:
            return cached[1]
    items: list[dict[str, Any]] = []
    cursor = ""
    for _ in range(30):
        q: dict[str, Any] = {"limit": 100}
        if fmt:
            q["format"] = fmt
        if status:
            q["status"] = status
        if cursor:
            q["cursor"] = cursor
        data = _json_request(rt, "/documents", q, timeout=8.0)
        page = data.get("items") if isinstance(data, dict) else None
        if not isinstance(page, list):
            raise ApiError("Repertorium 资料目录响应无效", 502, "repertorium_bad_response")
        items.extend(page)
        if not data.get("has_more"):
            break
        cursor = str(data.get("next_cursor") or "")
        if not cursor:
            break
    with _LOCK:
        _DOCUMENT_CACHE[cache_key] = (time.time(), items)
    return items


def _augment_filename_search(result: Any, query: Any, rt: dict[str, Any]) -> Any:
    """Repertorium indexes content only; add filename/title matches in Tabularium."""
    if not isinstance(result, dict) or result.get("group_by") != "document":
        return result
    if _query_value(query, "cursor"):
        return result
    terms = _split_search_terms(_query_value(query, "q"))
    if not terms:
        return result
    fmt = _query_value(query, "format")
    status = _query_value(query, "status")
    try:
        docs = _list_all_documents(rt, fmt, status)
    except ApiError:
        return result
    groups = result.get("groups")
    if not isinstance(groups, list):
        groups = []
        result["groups"] = groups
    existing = {str(g.get("document_id") or "") for g in groups if isinstance(g, dict)}
    filename_groups: list[dict[str, Any]] = []
    for doc in docs:
        if not isinstance(doc, dict):
            continue
        doc_id = str(doc.get("document_id") or "")
        if not doc_id or doc_id in existing:
            continue
        if fmt and str(doc.get("format") or "") != fmt:
            continue
        if status and str(doc.get("status") or "") != status:
            continue
        matches: list[dict[str, Any]] = []
        for field, label in (("source_name", "文件名"), ("title", "标题")):
            raw = str(doc.get(field) or "")
            norm = _normalize_search_text(raw)
            if raw and all(t in norm for t in terms):
                matches.append({
                    "kind": "filename" if field == "source_name" else "title",
                    "label": label,
                    "locator": {"kind": "document", "anchor": "", "block_id": ""},
                    "snippet": raw,
                    "matched_terms": [t for t in terms if t in norm],
                })
        if not matches:
            continue
        filename_groups.append({
            "document_id": doc_id,
            "version_id": str(doc.get("version_id") or ""),
            "title": str(doc.get("title") or ""),
            "filename": str(doc.get("source_name") or ""),
            "format": str(doc.get("format") or ""),
            "status": str(doc.get("status") or "ready"),
            "warnings_count": int(doc.get("warnings_count") or 0),
            "updated_at": doc.get("updated_at") or "",
            "match_count": len(matches),
            "shown_match_count": len(matches),
            "has_more_matches": False,
            "matches": matches,
        })
    if filename_groups:
        # Filename matches are a useful entry point, especially when the name
        # is not repeated in the document text. Keep content groups behind them.
        result["groups"] = filename_groups + groups
        try:
            result["total"] = int(result.get("total") or 0) + len(filename_groups)
        except (TypeError, ValueError):
            result["total"] = len(result["groups"])
    return result


def proxy_json(endpoint: str, query: Any = None) -> Any:
    if not _allowed_proxy(endpoint):
        raise ApiError("不支持的资料接口", 404, "repertorium_endpoint")
    try:
        rt = _current_runtime()
        result = _json_request(rt, endpoint, query, timeout=8.0)
    except ApiError as exc:
        if exc.code == "repertorium_unauthorized":
            # Token may have rotated since the previous request; retry once.
            rt = _runtime(load_state()["runtime_path"])
            result = _json_request(rt, endpoint, query, timeout=8.0)
        elif exc.code in ("repertorium_unreachable", "repertorium_runtime_invalid") and _autostart_allowed():
            ensure_started()
            rt = _current_runtime()
            result = _json_request(rt, endpoint, query, timeout=8.0)
        else:
            raise
    if endpoint == "/search":
        result = _augment_filename_search(result, query, rt)
    return result


def proxy_markdown(doc_id: str, query: Any) -> dict[str, Any]:
    endpoint = "/documents/%s/markdown" % doc_id
    if not _allowed_proxy(endpoint) or not _ID.match(doc_id):
        raise ApiError("资料编号无效", 400, "repertorium_bad_path")
    try:
        rt = _current_runtime()
        status, ctype, headers, body = _request(rt, endpoint, query, timeout=12.0)
    except ApiError as exc:
        if exc.code == "repertorium_unauthorized":
            rt = _runtime(load_state()["runtime_path"])
            status, ctype, headers, body = _request(rt, endpoint, query, timeout=12.0)
        elif exc.code in ("repertorium_unreachable", "repertorium_runtime_invalid") and _autostart_allowed():
            ensure_started()
            rt = _current_runtime()
            status, ctype, headers, body = _request(rt, endpoint, query, timeout=12.0)
        else:
            raise
    if status != 200:
        raise ApiError("Repertorium 返回 HTTP %s" % status, 502, "repertorium_bad_response")
    return {
        "ok": True,
        "markdown": body.decode("utf-8", errors="replace"),
        "version_id": headers.get("X-Repertorium-Version") or headers.get("x-repertorium-version") or "",
        "content_hash": headers.get("X-Content-Hash") or headers.get("x-content-hash") or "",
    }


def proxy_asset(asset_id: str) -> tuple[str, bytes]:
    if not re.fullmatch(r"ast_[0-9a-f]{24}", asset_id):
        raise ApiError("图片编号无效", 400, "repertorium_bad_asset")
    endpoint = "/assets/%s" % asset_id
    try:
        rt = _current_runtime()
        status, ctype, headers, body = _request(rt, endpoint, timeout=10.0)
    except ApiError as exc:
        if exc.code == "repertorium_unauthorized":
            rt = _runtime(load_state()["runtime_path"])
            status, ctype, headers, body = _request(rt, endpoint, timeout=10.0)
        elif exc.code in ("repertorium_unreachable", "repertorium_runtime_invalid") and _autostart_allowed():
            ensure_started()
            rt = _current_runtime()
            status, ctype, headers, body = _request(rt, endpoint, timeout=10.0)
        else:
            raise
    if status != 200:
        raise ApiError("图片不可用", 502, "repertorium_asset_failed")
    mime = (ctype or "application/octet-stream").split(";")[0].strip().lower()
    if not mime.startswith("image/"):
        raise ApiError("资料资源不是图片", 502, "repertorium_bad_asset_type")
    return mime, body


def browse(path: str) -> dict[str, Any]:
    """List directories and runtime.json candidates for the manual picker."""
    raw = str(path or "").strip()
    if not raw:
        raw = os.path.dirname(paths.BASE_DIR)
    candidate = os.path.abspath(os.path.expandvars(os.path.expanduser(raw)))
    if os.path.isfile(candidate):
        candidate = os.path.dirname(candidate)
    if not os.path.isdir(candidate):
        candidate = os.path.dirname(paths.BASE_DIR)
    dirs: list[dict[str, str]] = []
    runtimes: list[dict[str, str]] = []
    exes: list[dict[str, str]] = []
    try:
        with os.scandir(candidate) as it:
            for entry in it:
                try:
                    if entry.is_dir() and not entry.name.startswith("."):
                        dirs.append({"name": entry.name, "path": entry.path})
                    elif entry.is_file() and entry.name.lower() == "runtime.json":
                        runtimes.append({"name": entry.name, "path": entry.path})
                    elif entry.is_file() and entry.name.lower().endswith(".exe"):
                        exes.append({"name": entry.name, "path": entry.path})
                except OSError:
                    continue
    except OSError:
        pass
    dirs.sort(key=lambda x: x["name"].lower())
    exes.sort(key=lambda x: x["name"].lower())
    parent = os.path.dirname(candidate)
    return {"ok": True, "path": candidate, "parent": parent if parent != candidate else "", "dirs": dirs[:300], "runtimes": runtimes[:20], "exes": exes[:100]}
