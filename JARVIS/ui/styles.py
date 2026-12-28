from pathlib import Path


def load_stylesheet() -> str:
    qss = Path(__file__).with_name("styles.qss")
    return qss.read_text(encoding="utf-8") if qss.exists() else ""
