"""Optional 'Hey JARVIS' wake word.

Honest implementation: periodically captures a short clip and transcribes it
with Gemini, checking for the wake phrase. This consumes API quota on every
poll, so it is DISABLED by default and only runs when the user explicitly
enables it. The UI shows a persistent indicator while active. Push-to-talk
(microphone button) is the quota-free path.
"""
from __future__ import annotations

import re
import threading
from collections.abc import Callable

from voice.microphone import MicrophoneError, Recorder

WAKE_PATTERN = re.compile(r"\bhey\s+jarvis\b", re.I)


def contains_wake_phrase(text: str) -> bool:
    return bool(WAKE_PATTERN.search(text or ""))


class WakeWordListener:
    def __init__(
        self,
        provider,
        on_wake: Callable[[str], None],
        segment_seconds: float = 3.0,
        poll_gap: float = 0.5,
    ):
        self.provider = provider
        self.on_wake = on_wake
        self.segment_seconds = segment_seconds
        self.poll_gap = poll_gap
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self.active = False

    def start(self) -> None:
        if self.active:
            return
        self._stop.clear()
        self.active = True
        self._thread = threading.Thread(target=self._loop, daemon=True, name="jarvis-wake-word")
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self.active = False
        if self._thread is not None:
            self._thread.join(timeout=2)
            self._thread = None

    def _loop(self) -> None:
        recorder = Recorder()
        while not self._stop.is_set():
            try:
                wav = recorder.record_once(self.segment_seconds)
            except MicrophoneError:
                break
            try:
                from voice.speech_to_text import transcribe

                text = transcribe(wav, self.provider)
            except Exception:
                text = ""
            if contains_wake_phrase(text):
                self.on_wake(text)  # UI/main thread promotes this to a listening turn
                # Brief pause so the following command starts a fresh segment.
                self._stop.wait(0.5)
            self._stop.wait(self.poll_gap)
