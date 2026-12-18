"""Filesystem locations for Tabularium.

The app is portable: program and data live next to the launcher.  When frozen
by PyInstaller the web assets live in the temporary _MEIPASS directory while
the data directory must stay next to the exe.
"""
from __future__ import annotations

import os
import sys

APP_NAME = "Tabularium"
APP_SUBTITLE = "提数归档台"
VERSION = "0.8.10"
RELEASE = "2026.12.18.63"


def _base_dir() -> str:
    if getattr(sys, "frozen", False):
        return os.path.dirname(os.path.abspath(sys.executable))
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


BASE_DIR = _base_dir()
DATA_DIR = os.path.join(BASE_DIR, "data")
CONFIG_FILE = os.path.join(DATA_DIR, "config.json")
RUNTIME_FILE = os.path.join(DATA_DIR, "runtime.json")
LOG_DIR = os.path.join(DATA_DIR, "logs")
TRASH_DIR = os.path.join(DATA_DIR, "trash")
BACKUP_DIR = os.path.join(DATA_DIR, "backups")
HISTORY_DIR = os.path.join(DATA_DIR, "history")
INDEX_DIR = os.path.join(DATA_DIR, "index")
EVENTS_DIR = os.path.join(DATA_DIR, "events")
REPORT_DIR = os.path.join(DATA_DIR, "reports")
VSS_PRESETS_FILE = os.path.join(DATA_DIR, "vss-presets.json")
FAVORITES_FILE = os.path.join(DATA_DIR, "favorites.json")
DBLINK_FILE = os.path.join(DATA_DIR, "dblink.md")
SQL_SNIPPETS_FILE = os.path.join(DATA_DIR, "sql-snippets.json")
REPERTORIUM_FILE = os.path.join(DATA_DIR, "repertorium.json")


def web_dir() -> str:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return os.path.join(getattr(sys, "_MEIPASS"), "web")
    return os.path.join(BASE_DIR, "web")


def ensure_dirs() -> None:
    for path in (DATA_DIR, LOG_DIR, TRASH_DIR, BACKUP_DIR, HISTORY_DIR, INDEX_DIR, EVENTS_DIR, REPORT_DIR):
        os.makedirs(path, exist_ok=True)
