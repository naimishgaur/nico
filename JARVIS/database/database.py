"""SQLite storage for JARVIS: memories, tasks, messages, settings."""
from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


SCHEMA = """
CREATE TABLE IF NOT EXISTS memories (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'fact',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    due_at TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


class Database:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.executescript(SCHEMA)
        self._conn.commit()
        self._lock = threading.RLock()

    # -- memories -------------------------------------------------------
    def save_memory(self, key: str, value: str, category: str = "fact") -> dict:
        now = _now()
        with self._lock:
            self._conn.execute(
                "INSERT INTO memories(key,value,category,created_at,updated_at) VALUES(?,?,?,?,?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value, category=excluded.category, updated_at=excluded.updated_at",
                (key, value, category, now, now),
            )
            self._conn.commit()
        return self.get_memory(key)

    def get_memory(self, key: str) -> dict | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM memories WHERE key=?", (key,)).fetchone()
        return dict(row) if row else None

    def search_memories(self, query: str) -> list[dict]:
        like = f"%{query}%"
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM memories WHERE key LIKE ? OR value LIKE ? ORDER BY updated_at DESC",
                (like, like),
            ).fetchall()
        return [dict(r) for r in rows]

    def list_memories(self) -> list[dict]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM memories ORDER BY updated_at DESC").fetchall()
        return [dict(r) for r in rows]

    def delete_memory(self, key: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM memories WHERE key=?", (key,))
            self._conn.commit()
            return cur.rowcount > 0

    def clear_memories(self) -> int:
        with self._lock:
            cur = self._conn.execute("DELETE FROM memories")
            self._conn.commit()
            return cur.rowcount

    def export_memories(self) -> str:
        return json.dumps(self.list_memories(), indent=2, ensure_ascii=False)

    # -- tasks ----------------------------------------------------------
    def add_task(self, title: str, due_at: str | None = None) -> dict:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO tasks(title,status,due_at,created_at) VALUES(?,?,?,?)",
                (title, "pending", due_at, _now()),
            )
            self._conn.commit()
            task_id = cur.lastrowid
        return self.get_task(task_id)

    def get_task(self, task_id: int) -> dict | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
        return dict(row) if row else None

    def list_tasks(self, include_done: bool = False) -> list[dict]:
        sql = "SELECT * FROM tasks" + ("" if include_done else " WHERE status='pending'") + " ORDER BY id"
        with self._lock:
            rows = self._conn.execute(sql).fetchall()
        return [dict(r) for r in rows]

    def complete_task(self, task_id: int) -> dict | None:
        with self._lock:
            self._conn.execute("UPDATE tasks SET status='done', completed_at=? WHERE id=?", (_now(), task_id))
            self._conn.commit()
        return self.get_task(task_id)

    def delete_task(self, task_id: int) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM tasks WHERE id=?", (task_id,))
            self._conn.commit()
            return cur.rowcount > 0

    def due_tasks(self, now_iso: str | None = None) -> list[dict]:
        now = now_iso or _now()
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM tasks WHERE status='pending' AND due_at IS NOT NULL AND due_at<=? ORDER BY due_at",
                (now,),
            ).fetchall()
        return [dict(r) for r in rows]

    # -- messages -------------------------------------------------------
    def add_message(self, role: str, content: str) -> None:
        with self._lock:
            self._conn.execute("INSERT INTO messages(role,content,created_at) VALUES(?,?,?)", (role, content, _now()))
            self._conn.commit()

    def recent_messages(self, limit: int = 40) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT role,content,created_at FROM messages ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in reversed(rows)]

    def clear_messages(self) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM messages")
            self._conn.commit()

    # -- settings -------------------------------------------------------
    def set_setting(self, key: str, value: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, value),
            )
            self._conn.commit()

    def get_setting(self, key: str, default: str | None = None) -> str | None:
        with self._lock:
            row = self._conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row["value"] if row else default

    def close(self) -> None:
        with self._lock:
            self._conn.close()
