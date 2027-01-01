import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from app.config import Settings
from app.application import create_app
from core.conversation import Conversation
from database.database import Database
from core.memory import MemoryService
from voice.text_to_speech import MacSayTTS, clean_for_speech
from voice.wake_word import contains_wake_phrase


def make_app(tmp: Path) -> object:
    settings = Settings(root=tmp, gemini_api_key="")
    return create_app(settings)


class AssistantTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = make_app(Path(self.tmp.name))
        self.app.assistant.speak_replies = False

    def tearDown(self):
        self.app.close()
        self.tmp.cleanup()

    def test_greeting_turn_and_history(self):
        deltas = []
        self.app.assistant.on_delta = deltas.append
        reply = self.app.assistant.handle_user_text("hello JARVIS")
        self.assertTrue(reply)
        self.assertTrue(deltas)
        turns = self.app.conversation.turns()
        self.assertEqual(turns[-1]["content"], reply)

    def test_remember_intent_persists(self):
        self.app.assistant.speak_replies = False
        self.app.assistant.handle_user_text("remember that my favorite editor is VS Code")
        row = self.app.memory.recall("favorite_editor")
        self.assertIsNotNone(row)
        self.assertEqual(row["value"], "VS Code")

    def test_sensitive_save_denied_without_confirm(self):
        self.app.assistant.confirm = None
        result = self.app.assistant._dispatch(
            "save_memory",
            {"key": "password", "value": "hunter2", "sensitive": True},
        )
        self.assertFalse(result["ok"])
        self.assertIsNone(self.app.memory.recall("password"))


class VoiceHelpersTest(unittest.TestCase):
    def test_clean_for_speech(self):
        self.assertEqual(clean_for_speech("**Hello** `Sir`"), "Hello Sir")
        self.assertNotIn("code", clean_for_speech("```code```Done"))

    def test_tts_uses_say_argv(self):
        tts = MacSayTTS(voice="Daniel", rate=180, enabled=True)
        with mock.patch("voice.text_to_speech.subprocess.Popen") as popen:
            popen.return_value.poll.return_value = None
            self.assertTrue(tts.speak("Hello Sir"))
            argv = popen.call_args[0][0]
            self.assertEqual(argv[0], "say")
            self.assertIn("Daniel", argv)
        tts.enabled = False
        with mock.patch("voice.text_to_speech.subprocess.Popen") as popen:
            self.assertFalse(tts.speak("Hello"))
            popen.assert_not_called()

    def test_wake_phrase(self):
        self.assertTrue(contains_wake_phrase("hey jarvis, open safari"))
        self.assertFalse(contains_wake_phrase("hello there"))


class UiSmokeTest(unittest.TestCase):
    def test_main_window_constructs_and_sends(self):
        from PySide6.QtWidgets import QApplication

        from ui.main_window import MainWindow
        from ui.styles import load_stylesheet

        qt = QApplication.instance() or QApplication([])
        qt.setStyleSheet(load_stylesheet())
        with tempfile.TemporaryDirectory() as tmp:
            app = make_app(Path(tmp))
            app.assistant.speak_replies = False
            window = MainWindow(app)
            self.assertIsNotNone(window.reactor)
            self.assertIsNotNone(window.input_edit)
            self.assertIsNotNone(window.dashboard)
            self.assertEqual(window.headline_label.text(), "How can I help you today?")
            self.assertEqual([c.text() for c in window.chips], ["Analyze my day", "Run diagnostics", "Open workspace"])
            self.assertIsNotNone(window.status_cards)
            self.assertIsNotNone(window.session_log_label)
            self.assertTrue(window.session_log_label.text())
            self.assertIsNotNone(window.footer_time)
            self.assertIsNotNone(window.voice_widget)
            window._enter_voice_mode(pinned=True)
            self.assertEqual(window.stack.currentIndex(), 5)
            window._toggle_voice_mode()  # pinned -> exits to previous page
            self.assertEqual(window.stack.currentIndex(), 0)
            window._show_page(5)
            self.assertEqual(window.stack.currentIndex(), 5)
            self.assertTrue(window._voice_mode_pinned)
            window._show_page(0)
            self.assertEqual(window.stack.currentIndex(), 0)
            self.assertFalse(window._voice_mode_pinned)
            window.voice_widget.set_stats(42, 50, 60, 90, memories=3)
            window.voice_widget.set_caption("You: hello")
            window.voice_widget.set_wake_enabled(True)
            self.assertEqual(window.voice_widget.wake_btn.text(), "DISABLE WAKE WORD")
            window.input_edit.setText("hello JARVIS")
            window._send_from_input()
            # Worker thread runs the turn; pump the event loop briefly.
            import time
            deadline = time.time() + 10
            while time.time() < deadline and window._busy:
                qt.processEvents()
                time.sleep(0.05)
            self.assertFalse(window._busy)
            texts = [t["content"] for t in app.conversation.turns()]
            self.assertTrue(any("Good day" in t or "Sir" in t for t in texts))
            window.close()
            app.close()


if __name__ == "__main__":
    unittest.main()
