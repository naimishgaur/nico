"""Microphone capture via sounddevice -> WAV bytes (stdlib wave + numpy)."""
from __future__ import annotations

import io
import wave
from collections.abc import Callable

import numpy as np


class MicrophoneError(RuntimeError):
    pass


def list_input_devices() -> list[str]:
    try:
        import sounddevice as sd

        names = []
        for i, dev in enumerate(sd.query_devices()):
            if dev.get("max_input_channels", 0) > 0:
                names.append(f"{i}: {dev['name']}")
        return names
    except Exception as exc:
        raise MicrophoneError(f"Cannot list audio devices: {exc}") from exc


class Recorder:
    """Collects mono int16 audio between start() and stop(). Level callback 0..1."""

    SAMPLE_RATE = 16000

    def __init__(self, on_level: Callable[[float], None] | None = None):
        self.on_level = on_level
        self._chunks: list[np.ndarray] = []
        self._stream = None
        self.recording = False

    def start(self) -> None:
        try:
            import sounddevice as sd
        except ImportError as exc:
            raise MicrophoneError("sounddevice is not installed; microphone unavailable.") from exc
        self._chunks = []

        def callback(indata, frames, time_info, status):
            if status:
                return
            chunk = indata[:, 0].copy()
            self._chunks.append(chunk)
            if self.on_level:
                level = float(np.sqrt(np.mean(chunk.astype(np.float64) ** 2))) if len(chunk) else 0.0
                self.on_level(min(1.0, level * 4))

        try:
            self._stream = sd.InputStream(samplerate=self.SAMPLE_RATE, channels=1, dtype="float32", callback=callback)
            self._stream.start()
        except Exception as exc:
            raise MicrophoneError(
                f"Cannot open microphone: {exc}. Grant microphone permission in "
                "System Settings > Privacy & Security > Microphone."
            ) from exc
        self.recording = True

    def stop(self) -> bytes:
        """Stop and return WAV bytes."""
        if self._stream is not None:
            try:
                self._stream.stop()
                self._stream.close()
            finally:
                self._stream = None
        self.recording = False
        if self._chunks:
            audio = np.concatenate(self._chunks)
        else:
            audio = np.zeros(0, dtype=np.float32)
        pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype(np.int16)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(self.SAMPLE_RATE)
            wf.writeframes(pcm.tobytes())
        return buf.getvalue()

    def record_once(self, seconds: float) -> bytes:
        """Blocking fixed-duration capture (used by wake-word polling)."""
        try:
            import sounddevice as sd
        except ImportError as exc:
            raise MicrophoneError("sounddevice is not installed.") from exc
        try:
            data = sd.rec(int(seconds * self.SAMPLE_RATE), samplerate=self.SAMPLE_RATE, channels=1, dtype="float32")
            sd.wait()
        except Exception as exc:
            raise MicrophoneError(f"Recording failed: {exc}") from exc
        pcm = (np.clip(data[:, 0], -1.0, 1.0) * 32767).astype(np.int16)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(self.SAMPLE_RATE)
            wf.writeframes(pcm.tobytes())
        return buf.getvalue()
