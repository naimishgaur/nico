"""JARVIS configuration. API key comes from .env / environment only — never hardcoded."""
from __future__ import annotations

import os
import sys
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import dotenv_values, load_dotenv, set_key


def _default_root() -> Path:
    # Frozen (.app): bundle dir is a temp extraction — use Application Support
    # so .env, database and daily logs persist across launches.
    if getattr(sys, "frozen", False):
        return Path.home() / "Library" / "Application Support" / "JARVIS"
    return Path(__file__).resolve().parent.parent


ROOT = _default_root()

_PLACEHOLDERS = {"", "paste_my_gemini_api_key_here", "your-api-key", "your_api_key_here"}


def _clean_key(raw: str | None) -> str:
    key = (raw or "").strip()
    return "" if key.lower() in _PLACEHOLDERS else key


@dataclass
class Settings:
    root: Path = ROOT
    ai_provider: str = "gemini"  # "gemini" | "opencode-go"
    opencode_api_key: str = ""
    opencode_model: str = "muse-ember-1.1"
    opencode_base_url: str = "https://opencode.ai/inference/go/openai/v1"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.6-flash"
    jarvis_name: str = "JARVIS"
    tts_voice: str = ""
    tts_rate: int = 175
    tts_enabled: bool = True
    wake_word_enabled: bool = False
    # Tried in order when the configured model is unavailable (e.g. deprecated).
    fallback_models: tuple[str, ...] = ("gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash")

    @property
    def is_configured(self) -> bool:
        if self.ai_provider == "opencode-go":
            return bool(self.opencode_api_key)
        return bool(self.gemini_api_key)

    @property
    def active_model(self) -> str:
        return self.opencode_model if self.ai_provider == "opencode-go" else self.gemini_model

    def opencode_model_chain(self) -> list[str]:
        chain = []
        for m in (self.opencode_model, "muse-ember-1.1"):
            if m and m not in chain:
                chain.append(m)
        return chain

    @property
    def data_dir(self) -> Path:
        return self.root / "data"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "jarvis.db"

    @property
    def env_path(self) -> Path:
        return self.root / ".env"

    def model_chain(self) -> list[str]:
        chain: list[str] = []
        for m in (self.gemini_model, *self.fallback_models):
            if m and m not in chain:
                chain.append(m)
        return chain

    def save_api_key(self, key: str) -> None:
        """Persist Gemini key to .env (gitignored). Preserves other entries."""
        self.gemini_api_key = _clean_key(key)
        env = self.env_path
        env.touch(exist_ok=True)
        set_key(str(env), "GEMINI_API_KEY", self.gemini_api_key)
        set_key(str(env), "AI_PROVIDER", self.ai_provider)

    def save_opencode_key(self, key: str) -> None:
        self.opencode_api_key = _clean_key(key)
        env = self.env_path
        env.touch(exist_ok=True)
        set_key(str(env), "OPENCODE_GO_API_KEY", self.opencode_api_key)
        set_key(str(env), "AI_PROVIDER", self.ai_provider)


def load_settings(env_path: Path | None = None) -> Settings:
    env_path = env_path or (ROOT / ".env")
    if env_path.exists():
        load_dotenv(env_path, override=False)
    file_vals = dotenv_values(env_path) if env_path.exists() else {}
    vals = {**file_vals, **os.environ}

    def get(name: str, default: str = "") -> str:
        v = vals.get(name)
        return default if v is None else str(v)

    def get_bool(name: str, default: bool) -> bool:
        raw = get(name, "").strip().lower()
        if raw in ("1", "true", "yes", "on"):
            return True
        if raw in ("0", "false", "no", "off"):
            return False
        return default

    try:
        rate = int(float(get("TTS_RATE", "175") or 175))
    except ValueError:
        rate = 175
    provider = get("AI_PROVIDER", "gemini").strip().lower()
    if provider not in ("gemini", "opencode-go"):
        provider = "gemini"
    return Settings(
        ai_provider=provider,
        opencode_api_key=_clean_key(get("OPENCODE_GO_API_KEY") or get("OPENCODE_API_KEY")),
        opencode_model=get("OPENCODE_MODEL", "muse-ember-1.1").strip() or "muse-ember-1.1",
        opencode_base_url=get("OPENCODE_BASE_URL", "https://opencode.ai/inference/go/openai/v1").strip() or "https://opencode.ai/inference/go/openai/v1",
        gemini_api_key=_clean_key(get("GEMINI_API_KEY")),
        gemini_model=get("GEMINI_MODEL", "gemini-3.6-flash").strip() or "gemini-3.6-flash",
        jarvis_name=get("JARVIS_NAME", "JARVIS").strip() or "JARVIS",
        tts_voice=get("TTS_VOICE").strip(),
        tts_rate=min(max(rate, 80), 400),
        tts_enabled=get_bool("TTS_ENABLED", True),
        wake_word_enabled=get_bool("WAKE_WORD_ENABLED", False),
    )
