import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from app.application import create_app
from app.config import Settings
from core.daily import DailyLog


class DailyLogTest(unittest.TestCase):
    def test_append_read_briefing(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = DailyLog(Path(tmp))
            log.append("finished report", kind="note")
            log.log_turn("hello JARVIS", "Good day, Sir.")
            text = log.read_day(__import__("datetime").date.today())
            self.assertIn("finished report", text)
            self.assertIn("hello JARVIS", text)
            self.assertIn("finished report", log.briefing())
            self.assertEqual(log.days_recorded(), 1)

    def test_empty_briefing(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = DailyLog(Path(tmp))
            self.assertIn("No daily entries", log.briefing())


class ScreenAndToolsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = create_app(Settings(root=Path(self.tmp.name), gemini_api_key=""))

    def tearDown(self):
        self.app.close()
        self.tmp.cleanup()

    def test_screen_tool_registered_and_sensitive(self):
        tool = self.app.registry.get("look_at_screen")
        self.assertIsNotNone(tool)
        self.assertTrue(tool.sensitive)
        self.assertIsNotNone(self.app.registry.get("daily_briefing"))
        self.assertIsNotNone(self.app.registry.get("add_daily_note"))
        # Denied without confirmation (no capture happens).
        result = self.app.registry.dispatch("look_at_screen", {"question": "what am I doing?"})
        self.assertFalse(result["ok"])

    def test_daily_tools_roundtrip(self):
        result = self.app.registry.dispatch("add_daily_note", {"text": "test entry xyz"})
        self.assertTrue(result["ok"])
        briefing = self.app.registry.dispatch("daily_briefing", {})
        self.assertTrue(briefing["ok"])
        self.assertIn("test entry xyz", briefing["output"])

    def test_assistant_logs_turn_to_daily(self):
        self.app.assistant.speak_replies = False
        self.app.assistant.handle_user_text("hello JARVIS")
        self.assertIn("hello JARVIS", self.app.daily.recent(days=1))

    def test_capture_screen_png_offscreen(self):
        from PySide6.QtWidgets import QApplication

        _qt = QApplication.instance() or QApplication([])
        from tools.screen import capture_screen_png

        data = capture_screen_png(max_width=640)
        self.assertTrue(data.startswith(b"\x89PNG"), "expected PNG bytes")


class QuickBarTest(unittest.TestCase):
    def test_quick_bar_constructs_top_right(self):
        from PySide6.QtCore import Qt
        from PySide6.QtGui import QGuiApplication
        from PySide6.QtWidgets import QApplication

        from ui.main_window import MainWindow
        from ui.quick_bar import QuickBar

        qt = QApplication.instance() or QApplication([])
        bar = QuickBar()
        self.assertTrue(bar.windowFlags() & Qt.WindowStaysOnTopHint)
        seen = []
        bar.submitted.connect(seen.append)
        bar.input_edit.setText("open Safari")
        bar._submit()
        self.assertEqual(seen, ["open Safari"])

        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(Settings(root=Path(tmp), gemini_api_key=""))
            app.assistant.speak_replies = False
            window = MainWindow(app)
            self.assertIsNotNone(window.quick_bar)
            window.quick_bar.show_top_right()
            screen = QGuiApplication.primaryScreen()
            geo = screen.availableGeometry()
            self.assertGreaterEqual(window.quick_bar.x(), geo.left())
            self.assertLessEqual(window.quick_bar.x() + window.quick_bar.width(), geo.right() + 24)
            self.assertEqual(window.quick_bar.y(), geo.top() + 12)
            window.quick_bar.show_reply("At your service, Sir.")
            self.assertIn("At your service", window.quick_bar.reply_label.text())
            window.close()
            app.close()


class CloseToTrayTest(unittest.TestCase):
    def test_close_hides_to_tray_unless_force_quit(self):
        from types import SimpleNamespace

        from PySide6.QtGui import QCloseEvent
        from PySide6.QtWidgets import QApplication

        from ui.main_window import MainWindow

        _qt = QApplication.instance() or QApplication([])
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(Settings(root=Path(tmp), gemini_api_key=""))
            app.assistant.speak_replies = False
            window = MainWindow(app)
            window.tray = SimpleNamespace()  # fake tray presence
            window.show()
            ev = QCloseEvent()
            window.closeEvent(ev)
            self.assertFalse(ev.isAccepted())
            self.assertFalse(window.isVisible())
            window._quit_app()  # force-quit path cleans up and closes
            app.close()


if __name__ == "__main__":
    unittest.main()
