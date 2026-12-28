"""Speech-to-text via Gemini audio input (provider.transcribe_audio)."""
from __future__ import annotations


def transcribe(wav_bytes: bytes, provider) -> str:
    if not wav_bytes:
        return ""
    return provider.transcribe_audio(wav_bytes, "audio/wav").strip()
