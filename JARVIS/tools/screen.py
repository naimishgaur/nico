"""Screen capture via Qt (no extra deps). Explicit-call only; callers confirm first."""
from __future__ import annotations


class ScreenError(RuntimeError):
    pass


def capture_screen_png(max_width: int = 1280) -> bytes:
    """Grab the primary screen as PNG bytes (downscaled to max_width)."""
    try:
        from PySide6.QtCore import QBuffer, QIODevice
        from PySide6.QtWidgets import QApplication
    except ImportError as exc:
        raise ScreenError("PySide6 unavailable; screen capture needs the GUI app running.") from exc
    app = QApplication.instance()
    if app is None:
        raise ScreenError("No QApplication running; start JARVIS GUI first.")
    screen = app.primaryScreen()
    if screen is None:
        raise ScreenError("No primary screen available.")
    pixmap = screen.grabWindow(0)
    if pixmap.isNull():
        raise ScreenError("Screen capture returned an empty image (check Screen Recording permission).")
    if pixmap.width() > max_width:
        pixmap = pixmap.scaledToWidth(max_width)
    buf = QBuffer()
    buf.open(QIODevice.WriteOnly)
    if not pixmap.save(buf, "PNG"):
        raise ScreenError("Failed to encode screen capture as PNG.")
    return bytes(buf.data())
