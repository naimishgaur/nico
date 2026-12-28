#!/usr/bin/env python3
"""JARVIS entry point.

Usage:
  python main.py            Launch the HUD (needs a display + PySide6).
  python main.py --check    Verify config/DB/Gemini/demo and exit (CI-friendly).
  python main.py --demo     Force demo mode even if a key is configured.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.application import create_app  # noqa: E402
from app.config import load_settings  # noqa: E402


def run_check(force_demo: bool = False) -> int:
    settings = load_settings()
    if force_demo:
        settings.gemini_api_key = ""
    app = create_app(settings)
    failures = 0
    print(f"JARVIS config: model={settings.gemini_model} chain={settings.model_chain()}")
    print(f"API key configured: {settings.is_configured} (value never printed)")
    print(f"Provider: {type(app.provider).__name__} demo={app.provider.is_demo}")
    print(f"Tools registered ({len(app.registry.names())}): {', '.join(app.registry.names())}")
    ok, detail = app.check_connection()
    print(f"Gemini connection: {'OK' if ok else 'not connected'} — {detail}")
    if settings.is_configured and not ok:
        failures += 1
    # DB sanity
    probe = app.memory.remember("__healthcheck__", "ok", "system")
    recalled = app.memory.recall("__healthcheck__")
    app.memory.forget("__healthcheck__")
    print(f"Database/memory: {'OK' if recalled and recalled['value'] == 'ok' else 'FAIL'}")
    if not recalled:
        failures += 1
    # One demo-style turn through the full assistant stack (no speech side effects beyond tts mock-less: disabled here)
    app.assistant.speak_replies = False
    reply = app.assistant.handle_user_text("hello JARVIS, check battery")
    print(f"Assistant turn: {'OK' if reply else 'FAIL'} — {reply[:120]}")
    if not reply:
        failures += 1
    app.close()
    return 1 if failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="JARVIS personal AI assistant")
    parser.add_argument("--check", action="store_true", help="Run connectivity/health checks and exit")
    parser.add_argument("--demo", action="store_true", help="Force offline demo mode (ignore API key)")
    args = parser.parse_args()

    if args.check:
        return run_check(force_demo=args.demo)

    settings = load_settings()
    if args.demo:
        settings.gemini_api_key = ""
    try:
        import PySide6  # noqa: F401
    except ImportError:
        print("PySide6 is not installed. Run ./setup.sh first.", file=sys.stderr)
        return 2
    app = create_app(settings)
    if app.provider.is_demo:
        print("JARVIS starting in DEMO mode (no GEMINI_API_KEY). Add a key in Settings or JARVIS/.env.")
    else:
        print(f"JARVIS starting with Gemini model {app.provider.model}.")
    from ui.main_window import launch

    try:
        return launch(app)
    finally:
        app.close()


if __name__ == "__main__":
    raise SystemExit(main())
