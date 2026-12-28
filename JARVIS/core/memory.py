"""Long-term memory service on top of SQLite."""
from __future__ import annotations

from database.database import Database

_SENSITIVE_HINTS = ("password", "secret", "api key", "apikey", "credit card", "ssn", "bank", "token")


def looks_sensitive(text: str) -> bool:
    low = text.lower()
    return any(h in low for h in _SENSITIVE_HINTS)


class MemoryService:
    def __init__(self, db: Database):
        self.db = db

    def remember(self, key: str, value: str, category: str = "fact") -> dict:
        return self.db.save_memory(key.strip(), value.strip(), category or "fact")

    def recall(self, key: str) -> dict | None:
        return self.db.get_memory(key.strip())

    def search(self, query: str) -> list[dict]:
        return self.db.search_memories(query.strip())

    def forget(self, key: str) -> bool:
        return self.db.delete_memory(key.strip())

    def all(self) -> list[dict]:
        return self.db.list_memories()

    def clear(self) -> int:
        return self.db.clear_memories()

    def export(self) -> str:
        return self.db.export_memories()

    def context_block(self, limit: int = 20) -> str:
        """Compact memory text injected into the system prompt."""
        rows = self.all()[:limit]
        if not rows:
            return "(no saved memories yet)"
        return "\n".join(f"- {r['key']}: {r['value']}" for r in rows)
