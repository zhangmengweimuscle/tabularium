"""Read-only preview and text extraction for office documents.

DOCX / XLSX are OOXML zip packages parsed with the standard library.  PDF is
previewed through Chrome's built-in viewer.  WPS / legacy Office formats are
converted to OOXML through locally installed WPS COM when available.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import tempfile
import zipfile
from typing import Any
from xml.etree import ElementTree as ET

from . import paths

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PR = "{http://schemas.openxmlformats.org/package/2006/relationships}"
MAX_PPTX_SLIDES = 300
MAX_PPTX_LINES = 3000

MAX_ZIP_ENTRY = 60 * 1024 * 1024
MAX_DOCX_BLOCKS = 4000
MAX_TABLE_ROWS = 1000
MAX_TABLE_COLS = 40
MAX_XLSX_SHEETS = 12
MAX_XLSX_ROWS = 3000
MAX_XLSX_COLS = 80
MAX_TEXT = 1_500_000
TEXT_CACHE_DIR = os.path.join(paths.DATA_DIR, "cache", "office-text")
_TEXT_MEMORY: dict[str, list[str]] = {}


def _text_key(path: str, ext: str) -> str:
    st = os.stat(path)
    raw = "%s|%s|%s|%s" % (
        os.path.normcase(os.path.abspath(path)),
        getattr(st, "st_mtime_ns", int(st.st_mtime * 1_000_000_000)),
        st.st_size,
        ext,
    )
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def _cached_text(key: str) -> list[str] | None:
    if key in _TEXT_MEMORY:
        return list(_TEXT_MEMORY[key])
    cache_path = os.path.join(TEXT_CACHE_DIR, key + ".json")
    try:
        with open(cache_path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, list):
            lines = [str(line) for line in data]
            _TEXT_MEMORY[key] = lines
            return list(lines)
    except (OSError, ValueError):
        pass
    return None


def _store_text(key: str, lines: list[str]) -> None:
    if len(_TEXT_MEMORY) > 64:
        _TEXT_MEMORY.pop(next(iter(_TEXT_MEMORY)))
    _TEXT_MEMORY[key] = list(lines)
    try:
        os.makedirs(TEXT_CACHE_DIR, exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix=".text-", suffix=".json", dir=TEXT_CACHE_DIR)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(lines, fh, ensure_ascii=False)
            os.replace(tmp, os.path.join(TEXT_CACHE_DIR, key + ".json"))
        finally:
            if os.path.exists(tmp):
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
    except OSError:
        pass


class OfficeError(Exception):
    pass


def _zip(path: str) -> zipfile.ZipFile:
    try:
        return zipfile.ZipFile(path)
    except (OSError, zipfile.BadZipFile) as exc:
        raise OfficeError("不是有效的 Office 压缩包：%s" % exc)


def _entry(zf: zipfile.ZipFile, name: str) -> bytes | None:
    try:
        info = zf.getinfo(name)
    except KeyError:
        return None
    if info.file_size > MAX_ZIP_ENTRY:
        raise OfficeError("文档内部文件过大，已拒绝预览")
    return zf.read(name)


def _text_of(node: ET.Element, tag: str) -> str:
    return "".join((child.text or "") for child in node.iter(tag))


def docx_blocks(path: str) -> list[dict[str, Any]]:
    with _zip(path) as zf:
        data = _entry(zf, "word/document.xml")
    if not data:
        raise OfficeError("DOCX 缺少 word/document.xml")
    try:
        root = ET.fromstring(data)
    except ET.ParseError as exc:
        raise OfficeError("DOCX XML 解析失败：%s" % exc)
    body = root.find(W + "body")
    if body is None:
        return []
    blocks: list[dict[str, Any]] = []
    total = 0

    def add(block: dict[str, Any]) -> bool:
        nonlocal total
        blocks.append(block)
        total += len(str(block.get("text", "")))
        return len(blocks) < MAX_DOCX_BLOCKS and total < MAX_TEXT

    def walk(node: ET.Element) -> bool:
        for child in node:
            tag = child.tag
            if tag == W + "p":
                text = _text_of(child, W + "t").strip()
                if not text:
                    continue
                ppr = child.find(W + "pPr")
                style = ""
                if ppr is not None:
                    ps = ppr.find(W + "pStyle")
                    if ps is not None:
                        style = ps.get(W + "val") or ""
                level = 0
                if style and ("heading" in style.lower() or "标题" in style):
                    m = re.search(r"(\d)", style)
                    if m:
                        level = min(6, max(1, int(m.group(1))))
                block = {"type": "h%d" % level if level else "p", "text": text}
                if not add(block):
                    return False
            elif tag == W + "tbl":
                rows: list[list[str]] = []
                for tr in child.findall(W + "tr")[:MAX_TABLE_ROWS]:
                    row = []
                    for tc in tr.findall(W + "tc")[:MAX_TABLE_COLS]:
                        row.append(_text_of(tc, W + "t").strip())
                    rows.append(row)
                if not add({"type": "table", "rows": rows}):
                    return False
            elif tag in (W + "sdt", W + "sdtContent", W + "customXml", W + "body"):
                if not walk(child):
                    return False
        return True

    walk(body)
    return blocks


def _col_index(ref: str) -> int:
    m = re.match(r"([A-Z]+)", ref or "")
    if not m:
        return 0
    index = 0
    for ch in m.group(1):
        index = index * 26 + (ord(ch) - 64)
    return max(0, index - 1)


def _sheet_rows(data: bytes, shared: list[str]) -> tuple[list[list[str]], bool]:
    try:
        root = ET.fromstring(data)
    except ET.ParseError as exc:
        raise OfficeError("XLSX 工作表 XML 解析失败：%s" % exc)
    sheet_data = root.find(S + "sheetData")
    rows: list[list[str]] = []
    truncated = False
    if sheet_data is None:
        return rows, truncated
    for row in sheet_data.findall(S + "row"):
        if len(rows) >= MAX_XLSX_ROWS:
            truncated = True
            break
        values: dict[int, str] = {}
        for cell in row.findall(S + "c")[:MAX_XLSX_COLS * 4]:
            col = _col_index(cell.get("r") or "")
            ctype = cell.get("t") or ""
            value = ""
            if ctype == "inlineStr":
                value = _text_of(cell, S + "t")
            else:
                v = cell.find(S + "v")
                raw = v.text if v is not None else ""
                if ctype == "s":
                    try:
                        value = shared[int(raw)]
                    except (ValueError, IndexError):
                        value = ""
                elif ctype == "b":
                    value = "TRUE" if raw == "1" else "FALSE"
                elif ctype == "e":
                    value = raw
                else:
                    value = raw
            if value and col < MAX_XLSX_COLS:
                values[col] = value
        if values:
            width = min(MAX_XLSX_COLS, max(values.keys()) + 1)
            rows.append([values.get(i, "") for i in range(width)])
        else:
            rows.append([])
    return rows, truncated


def xlsx_sheets(path: str) -> tuple[list[dict[str, Any]], bool]:
    with _zip(path) as zf:
        workbook = _entry(zf, "xl/workbook.xml")
        rels_data = _entry(zf, "xl/_rels/workbook.xml.rels")
        shared_data = _entry(zf, "xl/sharedStrings.xml")
        if not workbook:
            raise OfficeError("XLSX 缺少 xl/workbook.xml")
        shared: list[str] = []
        if shared_data:
            try:
                sroot = ET.fromstring(shared_data)
                for si in sroot.findall(S + "si"):
                    shared.append(_text_of(si, S + "t"))
            except ET.ParseError:
                shared = []
        try:
            wroot = ET.fromstring(workbook)
        except ET.ParseError as exc:
            raise OfficeError("XLSX workbook 解析失败：%s" % exc)
        rels: dict[str, str] = {}
        if rels_data:
            try:
                rroot = ET.fromstring(rels_data)
                for rel in rroot.findall(PR + "Relationship"):
                    rels[rel.get("Id") or ""] = rel.get("Target") or ""
            except ET.ParseError:
                rels = {}
        sheets: list[dict[str, Any]] = []
        truncated_any = False
        for index, sheet in enumerate(wroot.iter(S + "sheet")):
            if index >= MAX_XLSX_SHEETS:
                truncated_any = True
                break
            name = sheet.get("name") or ("Sheet%d" % (index + 1))
            rid = sheet.get(R + "id") or ""
            target = rels.get(rid) or ("worksheets/sheet%d.xml" % (index + 1))
            if target.startswith("/"):
                target = target.lstrip("/")
            elif not target.startswith("xl/"):
                target = "xl/" + target
            raw = _entry(zf, target)
            if not raw:
                sheets.append({"name": name, "rows": [], "truncated": False})
                continue
            rows, truncated = _sheet_rows(raw, shared)
            truncated_any = truncated_any or truncated
            sheets.append({"name": name, "rows": rows, "truncated": truncated})
        return sheets, truncated_any


def _conversion_kind(ext: str) -> str | None:
    if ext in (".wps", ".doc"):
        return "docx"
    if ext in (".et", ".xls"):
        return "xlsx"
    if ext in (".ppt", ".dps"):
        return "pptx"
    return None


def _ensure_ooxml(path: str, ext: str) -> tuple[str, str]:
    """Return (usable_path, kind).  WPS/legacy files are converted with WPS COM."""
    kind = _conversion_kind(ext)
    if not kind:
        raise OfficeError("不支持的文件类型：%s" % ext)
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as zf:
            names = set(zf.namelist())
        if kind == "docx" and "word/document.xml" in names:
            return path, "docx"
        if kind == "xlsx" and "xl/workbook.xml" in names:
            return path, "xlsx"
        if kind == "pptx" and "ppt/presentation.xml" in names:
            return path, "pptx"
    # Imported lazily so normal DOCX/XLSX previews do not touch COM.
    try:
        from . import officeconv
    except Exception as exc:  # pragma: no cover - defensive
        raise OfficeError("WPS 转换组件不可用：%s" % exc)
    try:
        return officeconv.convert(path, kind), kind
    except Exception as exc:
        raise OfficeError("WPS/旧版 Office 文件需要本机 WPS 或 Office 才能转换：%s" % exc)


def pptx_slides(path: str) -> list[dict[str, Any]]:
    """Return slide text groups from a PPTX package (no images/layout)."""
    with _zip(path) as zf:
        names = []
        for name in zf.namelist():
            match = re.match(r"^ppt/slides/slide(\d+)\.xml$", name)
            if match:
                names.append((int(match.group(1)), name))
        names.sort(key=lambda item: item[0])
        slides: list[dict[str, Any]] = []
        total_lines = 0
        for index, name in names[:MAX_PPTX_SLIDES]:
            data = _entry(zf, name)
            if not data:
                continue
            try:
                root = ET.fromstring(data)
            except ET.ParseError as exc:
                raise OfficeError("PPTX 幻灯片解析失败：%s" % exc)
            lines: list[str] = []
            for paragraph in root.iter(A + "p"):
                text = "".join((node.text or "") for node in paragraph.iter(A + "t")).strip()
                if text:
                    lines.append(text)
                    total_lines += 1
                    if total_lines >= MAX_PPTX_LINES:
                        return slides
            slides.append({
                "index": index,
                "title": lines[0] if lines else ("第 %d 页" % index),
                "lines": lines,
            })
        return slides


def preview(path: str) -> dict[str, Any]:
    ext = os.path.splitext(path)[1].lower()
    if ext == ".pdf":
        return {"kind": "pdf"}
    if ext == ".pptx":
        slides = pptx_slides(path)
        return {
            "kind": "pptx",
            "slides": slides,
            "truncated": len(slides) >= MAX_PPTX_SLIDES,
            "note": "仅提取幻灯片文字；图片、图表、母版与动画不显示。",
        }
    if ext in (".docx", ".xlsx"):
        usable, kind = path, ext[1:]
    elif ext in (".wps", ".doc", ".et", ".xls", ".ppt", ".dps"):
        usable, kind = _ensure_ooxml(path, ext)
    else:
        raise OfficeError("不支持预览的类型：%s" % ext)
    if kind == "docx":
        blocks = docx_blocks(usable)
        return {
            "kind": "docx",
            "blocks": blocks,
            "truncated": len(blocks) >= MAX_DOCX_BLOCKS,
            "note": "仅预览文字与表格；图片、嵌入对象、页眉页脚不显示。",
        }
    if kind == "pptx":
        slides = pptx_slides(usable)
        return {
            "kind": "pptx",
            "slides": slides,
            "truncated": len(slides) >= MAX_PPTX_SLIDES,
            "note": "仅提取幻灯片文字；图片、图表、母版与动画不显示。",
        }
    sheets, truncated = xlsx_sheets(usable)
    return {
        "kind": "xlsx",
        "sheets": sheets,
        "truncated": truncated,
        "note": "显示单元格原始值，不套用 Excel 日期/数字格式与颜色。",
    }


def extract_text(path: str) -> list[str]:
    """Return searchable lines.  PDF is intentionally not indexed."""
    ext = os.path.splitext(path)[1].lower()
    if ext == ".pdf":
        return []
    if ext not in (".docx", ".xlsx", ".pptx", ".wps", ".doc", ".et", ".xls", ".ppt", ".dps"):
        return []
    key = ""
    try:
        key = _text_key(path, ext)
        cached = _cached_text(key)
        if cached is not None:
            return cached
    except OSError:
        key = ""
    if ext in (".docx", ".xlsx", ".pptx"):
        usable, kind = path, ext[1:]
    else:
        usable, kind = _ensure_ooxml(path, ext)
    lines: list[str] = []
    if kind == "docx":
        for block in docx_blocks(usable):
            if block["type"] == "table":
                for row in block["rows"]:
                    text = " | ".join(cell for cell in row if cell)
                    if text:
                        lines.append(text)
            else:
                text = block.get("text") or ""
                if text:
                    lines.append(text)
    elif kind == "pptx":
        for slide in pptx_slides(usable):
            for text in slide["lines"]:
                lines.append("幻灯片 %d: %s" % (slide["index"], text))
    else:
        sheets, _ = xlsx_sheets(usable)
        for sheet in sheets:
            for index, row in enumerate(sheet["rows"], 1):
                text = " | ".join(cell for cell in row if cell)
                if text:
                    lines.append("%s!%d: %s" % (sheet["name"], index, text))
    if key:
        _store_text(key, lines)
    return lines
