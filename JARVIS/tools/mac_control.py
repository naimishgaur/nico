"""Safe macOS automation via an explicit app allowlist. No shell, ever."""
from __future__ import annotations

import subprocess
from pathlib import Path

# Friendly name -> macOS application name. Anything not listed is refused.
ALLOWED_APPS = {
    "safari": "Safari",
    "calculator": "Calculator",
    "notes": "Notes",
    "finder": "Finder",
    "mail": "Mail",
    "calendar": "Calendar",
    "photos": "Photos",
    "music": "Music",
    "preview": "Preview",
    "system settings": "System Settings",
    "activity monitor": "Activity Monitor",
    "textedit": "TextEdit",
    "stickies": "Stickies",
    "maps": "Maps",
    "reminders": "Reminders",
    "app store": "App Store",
}

ALLOWED_FOLDERS = {
    "downloads": Path.home() / "Downloads",
    "documents": Path.home() / "Documents",
    "desktop": Path.home() / "Desktop",
    "home": Path.home(),
    "pictures": Path.home() / "Pictures",
    "music folder": Path.home() / "Music",
}


def open_app(name: str) -> str:
    """Open an allowlisted app. Argument-list form only: no shell interpretation."""
    key = name.strip().lower()
    app = ALLOWED_APPS.get(key)
    if app is None:
        allowed = ", ".join(sorted(ALLOWED_APPS))
        raise ValueError(f"'{name}' is not in the approved app list. Approved: {allowed}")
    subprocess.run(["open", "-a", app], check=True, timeout=10)
    return f"Opened {app}."


def open_folder(name: str) -> str:
    key = name.strip().lower()
    path = ALLOWED_FOLDERS.get(key)
    if path is None:
        allowed = ", ".join(sorted(ALLOWED_FOLDERS))
        raise ValueError(f"Unknown folder '{name}'. Allowed: {allowed}")
    path.mkdir(parents=True, exist_ok=True)
    subprocess.run(["open", str(path)], check=True, timeout=10)
    return f"Opened {path}."
