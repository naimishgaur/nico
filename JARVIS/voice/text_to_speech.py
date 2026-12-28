"""macOS native speech via `say`. No cloud TTS, no extra dependency."""
from __future__ import annotations

import re
import subprocess
import threading


def clean_for_speech(text: str, max_chars: int = 1200) -> str:
    text = re.sub(r"```.*?```", " ", text, flags=re.S)  # drop code blocks
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)  # links -> link text
    text = re.sub(r"[*_#>]+", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:max_chars]


class MacSayTTS:
    def __init__(self, voice: str = "", rate: int = 175, enabled: bool = True):
        self.voice = voice
        self.rate = rate
        self.enabled = enabled
        self._proc: subprocess.Popen | None = None
        self._lock = threading.Lock()

    def configure(self, voice: str | None = None, rate: int | None = None, enabled: bool | None = None) -> None:
        if voice is not None:
            self.voice = voice
        if rate is not None:
            self.rate = rate
        if enabled is not None:
            self.enabled = enabled

    def is_speaking(self) -> bool:
        return self._proc is not None and self._proc.poll() is None

    def speak(self, text: str) -> bool:
        """Start speaking (non-blocking). Returns False if disabled/empty/unavailable."""
        if not self.enabled:
            return False
        cleaned = clean_for_speech(text)
        if not cleaned:
            return False
        self.stop()
        cmd = ["say"]
        if self.voice:
            cmd += ["-v", self.voice]
        cmd += ["-r", str(self.rate), cleaned]
        try:
            with self._lock:
                self._proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        except (OSError, ValueError):
            return False

    def stop(self) -> None:
        with self._lock:
            proc, self._proc = self._proc, None
        if proc is not None and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proc.kill()
