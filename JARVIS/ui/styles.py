import sys
from pathlib import Path


def load_stylesheet() -> str:
    candidates = []
    meipass = getattr(sys, "_MEIPASS", None)  # PyInstaller bundle extraction dir
    if meipass:
        candidates.append(Path(meipass) / "ui" / "styles.qss")
    candidates.append(Path(__file__).with_name("styles.qss"))
    for qss in candidates:
        if qss.exists():
            return qss.read_text(encoding="utf-8")
    return ""
