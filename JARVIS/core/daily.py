"""Daily data log: one markdown file per day under data/daily/.

JARVIS gains context over time: conversations, tool actions, system snapshots
and explicit user notes accumulate here and can be briefed back ("recap my
day") or lightly injected into the system prompt.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from pathlib import Path


class DailyLog:
    def __init__(self, root: Path):
        self.dir = Path(root) / "daily"
        self.dir.mkdir(parents=True, exist_ok=True)

    def _path(self, day: date | None = None) -> Path:
        return self.dir / f"{(day or date.today()).isoformat()}.md"

    def append(self, text: str, kind: str = "note") -> Path:
        path = self._path()
        stamp = datetime.now().strftime("%H:%M")
        line = f"- [{stamp}] ({kind}) {text.strip()}\n"
        if not path.exists():
            path.write_text(f"# {path.stem}\n\n", encoding="utf-8")
        with path.open("a", encoding="utf-8") as fh:
            fh.write(line)
        return path

    def log_turn(self, user_text: str, assistant_text: str) -> None:
        self.append(user_text[:300], kind="you")
        self.append(assistant_text[:300], kind="jarvis")

    def read_day(self, day: date) -> str:
        path = self._path(day)
        return path.read_text(encoding="utf-8") if path.exists() else ""

    def recent(self, days: int = 3, max_chars: int = 4000) -> str:
        chunks = []
        for offset in range(days - 1, -1, -1):
            day = date.today() - timedelta(days=offset)
            content = self.read_day(day).strip()
            if content:
                chunks.append(content)
        text = "\n\n".join(chunks)
        return text[-max_chars:] if len(text) > max_chars else text

    def briefing(self) -> str:
        today = self.read_day(date.today()).strip()
        if today and "-\u00a0" not in today and len(today.splitlines()) > 1:
            return today
        recent = self.recent(days=3)
        return recent if recent.strip() else "No daily entries recorded yet. JARVIS logs conversations, actions and notes automatically from now on."

    def days_recorded(self) -> int:
        return len(list(self.dir.glob("*.md")))
