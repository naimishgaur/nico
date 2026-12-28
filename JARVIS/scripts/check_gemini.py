#!/usr/bin/env python3
"""Verify Gemini configuration/connectivity without printing the key."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import load_settings
from providers.gemini_provider import create_provider


def main() -> int:
    settings = load_settings()
    print(f"Model chain: {settings.model_chain()}")
    print(f"API key present: {bool(settings.gemini_api_key)}")
    provider = create_provider(settings, [])
    ok, detail = provider.check_connection()
    print(f"Provider: {type(provider).__name__}")
    print(f"Connected: {ok}")
    print(detail)
    return 0 if ok or provider.is_demo else 1


if __name__ == "__main__":
    raise SystemExit(main())
