"""Tasks and reminders backed by SQLite (database.py)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from database.database import Database


class TaskManager:
    def __init__(self, db: Database):
        self.db = db

    def create(self, title: str, due_in_minutes: int | None = None) -> dict:
        due_at = None
        if due_in_minutes is not None:
            due_at = (datetime.now(timezone.utc) + timedelta(minutes=int(due_in_minutes))).isoformat(timespec="seconds")
        return self.db.add_task(title.strip(), due_at)

    def list(self, include_done: bool = False) -> list[dict]:
        return self.db.list_tasks(include_done=include_done)

    def complete(self, task_id: int) -> dict | None:
        return self.db.complete_task(int(task_id))

    def delete(self, task_id: int) -> bool:
        return self.db.delete_task(int(task_id))

    def due(self) -> list[dict]:
        return self.db.due_tasks()

    def mark_reminded(self, task_id: int) -> None:
        # Prevent repeat firing: clear due_at after notifying once.
        task = self.db.get_task(task_id)
        if task and task.get("due_at"):
            with self.db._lock:  # noqa: SLF001 - same project, intentional
                self.db._conn.execute("UPDATE tasks SET due_at=NULL WHERE id=?", (task_id,))
                self.db._conn.commit()

    @staticmethod
    def format_tasks(tasks: list[dict]) -> str:
        if not tasks:
            return "No pending tasks, Sir."
        lines = ["Pending tasks:"]
        for t in tasks:
            due = f" (due {t['due_at']})" if t.get("due_at") else ""
            lines.append(f"- #{t['id']}: {t['title']}{due}")
        return "\n".join(lines)
