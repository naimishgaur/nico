#!/usr/bin/env python3
"""Verify the configured AI provider (Gemini or OpenCode Go) without printing keys."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.application import build_provider
from app.config import load_settings


def main() -> int:
    settings = load_settings()
    print(f"AI provider: {settings.ai_provider}")
    print(f"Active model: {settings.active_model}")
    print(f"Key configured: {settings.is_configured}")
    provider = build_provider(settings, [])
    ok, detail = provider.check_connection()
    print(f"Provider class: {type(provider).__name__} (demo={provider.is_demo})")
    print(f"Connected: {ok}")
    print(detail)
    return 0 if ok or provider.is_demo else 1


if __name__ == "__main__":
    raise SystemExit(main())
