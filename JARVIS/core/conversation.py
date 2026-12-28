"""Conversation history: in-memory window + SQLite persistence."""
from __future__ import annotations

from database.database import Database


class Conversation:
    def __init__(self, db: Database | None = None, max_turns: int = 40):
        self.db = db
        self.max_turns = max_turns
        self._turns: list[dict] = []
        if db is not None:
            for row in db.recent_messages(limit=max_turns * 2):
                self._turns.append({"role": row["role"], "content": row["content"]})

    def add(self, role: str, content: str) -> None:
        content = content.strip()
        if not content:
            return
        self._turns.append({"role": role, "content": content})
        self._turns = self._turns[-self.max_turns * 2:]
        if self.db is not None:
            self.db.add_message(role, content)

    def turns(self) -> list[dict]:
        return list(self._turns)

    def to_gemini_contents(self) -> list[dict]:
        """Gemini roles: user -> 'user', assistant -> 'model'."""
        out = []
        for t in self._turns:
            role = "model" if t["role"] == "assistant" else "user"
            out.append({"role": role, "parts": [{"text": t["content"]}]})
        return out

    def clear(self) -> None:
        self._turns.clear()
        if self.db is not None:
            self.db.clear_messages()
