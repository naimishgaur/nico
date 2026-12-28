"""Tiny synchronous pub/sub for assistant state changes."""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable
from enum import Enum


class AssistantState(Enum):
    IDLE = "idle"
    LISTENING = "listening"
    THINKING = "thinking"
    SPEAKING = "speaking"
    ERROR = "error"
    OFFLINE = "offline"


class EventBus:
    def __init__(self):
        self._subs: dict[str, list[Callable]] = defaultdict(list)
        self.state = AssistantState.IDLE

    def subscribe(self, event: str, fn: Callable) -> None:
        self._subs[event].append(fn)

    def publish(self, event: str, *args) -> None:
        for fn in list(self._subs.get(event, [])):
            try:
                fn(*args)
            except Exception:
                pass  # a broken listener must never break the assistant loop

    def set_state(self, state: AssistantState) -> None:
        if state is not self.state:
            self.state = state
            self.publish("state_changed", state)
