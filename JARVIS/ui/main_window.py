"""JARVIS main window: header, reactor, chat, sidebars, memory/tasks/settings pages."""
from __future__ import annotations

import threading
from datetime import datetime
from pathlib import Path

from PySide6.QtCore import QObject, Qt, QTimer, Signal
from PySide6.QtGui import QIcon, QPainter, QPixmap, QTextCursor
from PySide6.QtWidgets import (
    QApplication,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QMenu,
    QMessageBox,
    QPushButton,
    QSystemTrayIcon,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)

from app.application import JarvisApp
from core.event_bus import AssistantState
from providers.gemini_provider import create_provider
from tools.system_info import snapshot as system_snapshot
from ui.chat_panel import ChatPanel
from ui.dashboard import DashboardPanel
from ui.quick_bar import QuickBar
from ui.reactor import ReactorWidget
from ui.settings_panel import SettingsPanel
from voice.microphone import MicrophoneError, Recorder
from voice.wake_word import WakeWordListener


class _Signals(QObject):
    delta = Signal(str)
    done = Signal(str)
    state = Signal(object)
    level = Signal(float)
    confirm_req = Signal(object)
    wake = Signal()


class _ConfirmRequest:
    def __init__(self, name: str, args: dict):
        self.name = name
        self.args = args
        self.event = threading.Event()
        self.result = False


class MainWindow(QWidget):
    def __init__(self, app: JarvisApp):
        super().__init__()
        self.app = app
        self.assistant = app.assistant
        self.settings = app.settings
        self._busy = False
        self._force_quit = False
        self._recorder: Recorder | None = None
        self._recording = False
        self._wake: WakeWordListener | None = None

        self.signals = _Signals()
        self.signals.delta.connect(self._on_delta)
        self.signals.done.connect(self._on_done)
        self.signals.confirm_req.connect(self._show_confirm)
        self.signals.wake.connect(self._on_wake_word)

        self.assistant.on_delta = lambda text: self.signals.delta.emit(text)
        self.assistant.on_tool = lambda name, args, result: None
        self.assistant.confirm = self._request_confirm
        self.assistant.bus.subscribe("state_changed", lambda s: self.signals.state.emit(s))

        self.setWindowTitle("JARVIS")
        self.resize(1320, 820)
        self.setMinimumSize(1040, 640)
        self._build_ui()
        self.signals.state.connect(self.reactor.set_state)
        self.signals.level.connect(self.reactor.set_audio_level)
        self.quick_bar = QuickBar(self)
        self.quick_bar.submitted.connect(self._quick_submit)
        self.quick_bar.mic_clicked.connect(self._toggle_recording)
        self.quick_bar.screen_clicked.connect(lambda: self._send_text("Look at my screen and tell me in one or two sentences what I am doing, Sir."))
        self.quick_bar.open_clicked.connect(lambda: (self.show(), self.raise_(), self.activateWindow()))
        self._setup_tray()
        self._wire_timers()
        self._refresh_provider_pill()
        self.chat_panel.add_system("JARVIS core online. Type below, or press the microphone and speak.")
        if self.assistant.provider.is_demo:
            self.chat_panel.add_system("Demo mode: no Gemini API key configured — add one in Settings for full intelligence.")

    # ------------------------------------------------------------------ UI
    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)
        root.addWidget(self._build_header())
        body = QHBoxLayout()
        body.setContentsMargins(0, 0, 0, 0)
        body.setSpacing(0)
        body.addWidget(self._build_sidebar())
        self.stack = QStackedWidget()
        self.stack.addWidget(self._build_chat_page())       # 0
        self.stack.addWidget(self._build_history_page())   # 1
        self.stack.addWidget(self._build_memory_page())    # 2
        self.stack.addWidget(self._build_tasks_page())     # 3
        self.settings_panel = SettingsPanel(self.settings, on_changed=self._on_settings_changed)
        self.stack.addWidget(self.settings_panel)          # 4
        body.addWidget(self.stack, 1)
        body.addWidget(self._build_right_panel())
        root.addLayout(body, 1)

    def _build_header(self) -> QWidget:
        bar = QWidget()
        bar.setObjectName("headerBar")
        bar.setFixedHeight(56)
        layout = QHBoxLayout(bar)
        layout.setContentsMargins(16, 0, 16, 0)
        title = QLabel(self.settings.jarvis_name.upper())
        title.setObjectName("jarvisTitle")
        self.clock_label = QLabel()
        self.clock_label.setObjectName("clockLabel")
        self.provider_pill = QLabel("—")
        self.provider_pill.setObjectName("pill")
        self.mic_pill = QLabel("MIC OFF")
        self.mic_pill.setObjectName("pill")
        self.wake_pill = QLabel("● LISTENING FOR “HEY JARVIS”")
        self.wake_pill.setObjectName("pillDanger")
        self.wake_pill.setVisible(False)
        layout.addWidget(title)
        layout.addStretch()
        layout.addWidget(self.clock_label)
        layout.addWidget(self.provider_pill)
        layout.addWidget(self.mic_pill)
        layout.addWidget(self.wake_pill)
        return bar

    def _build_sidebar(self) -> QWidget:
        side = QWidget()
        side.setObjectName("sidebar")
        side.setFixedWidth(176)
        layout = QVBoxLayout(side)
        layout.setContentsMargins(0, 10, 0, 10)
        self.nav_buttons: dict[str, QPushButton] = {}

        def nav(label: str, page: int):
            btn = QPushButton(label)
            btn.setCheckable(True)
            btn.clicked.connect(lambda: self._show_page(page))
            self.nav_buttons[label] = btn
            layout.addWidget(btn)
            return btn

        nav("COMMAND", 0)
        nav("HISTORY", 1)
        nav("MEMORY", 2)
        nav("TASKS", 3)
        nav("SETTINGS", 4)
        layout.addStretch()
        new_chat = QPushButton("＋ NEW CHAT")
        new_chat.clicked.connect(self._new_chat)
        layout.addWidget(new_chat)
        self.nav_buttons["COMMAND"].setChecked(True)
        self.nav_buttons["COMMAND"].setProperty("active", True)
        return side

    def _show_page(self, index: int) -> None:
        self.stack.setCurrentIndex(index)
        for label, btn in self.nav_buttons.items():
            active = self.stack.currentWidget() is self.settings_panel and label == "SETTINGS" or (
                index == 0 and label == "COMMAND"
            ) or (index == 1 and label == "HISTORY") or (index == 2 and label == "MEMORY") or (
                index == 3 and label == "TASKS"
            ) or (index == 4 and label == "SETTINGS")
            btn.setChecked(active)
            btn.setStyleSheet("")  # force property re-evaluation
            btn.setProperty("active", active)
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        if index == 1:
            self._refresh_history()
        elif index == 2:
            self._refresh_memory()
        elif index == 3:
            self._refresh_tasks()

    def _build_chat_page(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(12, 4, 12, 10)
        self.reactor = ReactorWidget()
        layout.addWidget(self.reactor)
        self.chat_panel = ChatPanel()
        layout.addWidget(self.chat_panel, 1)

        row = QHBoxLayout()
        self.input_edit = QLineEdit()
        self.input_edit.setPlaceholderText("Message JARVIS…  (try: “open Safari”, “check battery”, “remember that my city is London”)")
        self.input_edit.returnPressed.connect(self._send_from_input)
        send_btn = QPushButton("SEND")
        send_btn.clicked.connect(self._send_from_input)
        self.mic_button = QPushButton("🎙 MIC")
        self.mic_button.setObjectName("micButton")
        self.mic_button.clicked.connect(self._toggle_recording)
        stop_btn = QPushButton("STOP VOICE")
        stop_btn.clicked.connect(self._stop_speaking)
        row.addWidget(self.input_edit, 1)
        row.addWidget(send_btn)
        row.addWidget(self.mic_button)
        row.addWidget(stop_btn)
        layout.addLayout(row)
        return page

    def _build_history_page(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(16, 12, 16, 12)
        layout.addWidget(QLabel("CHAT HISTORY", objectName="panelTitle"))
        self.history_list = QListWidget()
        layout.addWidget(self.history_list, 1)
        refresh = QPushButton("Refresh")
        refresh.clicked.connect(self._refresh_history)
        layout.addWidget(refresh)
        return page

    def _build_memory_page(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(16, 12, 16, 12)
        layout.addWidget(QLabel("LONG-TERM MEMORY", objectName="panelTitle"))
        self.memory_list = QListWidget()
        layout.addWidget(self.memory_list, 1)
        row = QHBoxLayout()
        del_btn = QPushButton("Delete selected")
        del_btn.clicked.connect(self._delete_memory_selected)
        clear_btn = QPushButton("Clear all")
        clear_btn.setObjectName("danger")
        clear_btn.clicked.connect(self._clear_memory)
        export_btn = QPushButton("Export JSON")
        export_btn.clicked.connect(self._export_memory)
        row.addWidget(del_btn); row.addWidget(clear_btn); row.addWidget(export_btn)
        layout.addLayout(row)
        return page

    def _build_tasks_page(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(16, 12, 16, 12)
        layout.addWidget(QLabel("TASKS & REMINDERS", objectName="panelTitle"))
        self.task_list = QListWidget()
        layout.addWidget(self.task_list, 1)
        row = QHBoxLayout()
        self.task_edit = QLineEdit()
        self.task_edit.setPlaceholderText("New task title… (Enter adds)")
        self.task_edit.returnPressed.connect(self._add_task_from_ui)
        add_btn = QPushButton("Add")
        add_btn.clicked.connect(self._add_task_from_ui)
        done_btn = QPushButton("Complete selected")
        done_btn.clicked.connect(self._complete_task_selected)
        del_btn = QPushButton("Delete selected")
        del_btn.clicked.connect(self._delete_task_selected)
        row.addWidget(self.task_edit, 1); row.addWidget(add_btn); row.addWidget(done_btn); row.addWidget(del_btn)
        layout.addLayout(row)
        return page

    def _build_right_panel(self) -> QWidget:
        panel = QWidget()
        panel.setObjectName("rightPanel")
        panel.setFixedWidth(248)
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(14, 10, 14, 10)
        layout.addWidget(QLabel("SYSTEM STATUS", objectName="panelTitle"))
        self.dashboard = DashboardPanel()
        layout.addWidget(self.dashboard)
        layout.addWidget(QLabel("QUICK ACTIONS", objectName="panelTitle"))
        self.camera_pill = QLabel("○ CAMERA STANDBY")
        self.camera_pill.setObjectName("pill")
        layout.addWidget(self.camera_pill)
        for label, fn in (
            ("Open Safari", lambda: self._send_text("Open Safari")),
            ("Check battery", lambda: self._send_text("Check battery")),
            ("What do you see?", lambda: self._send_text("What do you see?")),
        ):
            btn = QPushButton(label)
            btn.clicked.connect(fn)
            layout.addWidget(btn)
        self.wake_btn = QPushButton("Wake word: OFF")
        self.wake_btn.clicked.connect(self._toggle_wake_word)
        layout.addWidget(self.wake_btn)
        quick_btn = QPushButton("⌗ Quick command (top-right)")
        quick_btn.clicked.connect(lambda: self.quick_bar.show_top_right())
        layout.addWidget(quick_btn)
        layout.addStretch()
        return panel

    # ------------------------------------------------------------------ timers
    def _wire_timers(self) -> None:
        self._clock_timer = QTimer(self)
        self._clock_timer.timeout.connect(self._tick_clock)
        self._clock_timer.start(1000)
        self._tick_clock()
        self._dash_timer = QTimer(self)
        self._dash_timer.timeout.connect(self._tick_dashboard)
        self._dash_timer.start(2000)
        self._tick_dashboard()
        self._reminder_timer = QTimer(self)
        self._reminder_timer.timeout.connect(self._check_reminders)
        self._reminder_timer.start(5000)

    def _tick_clock(self) -> None:
        self.clock_label.setText(datetime.now().strftime("%a %d %b · %H:%M:%S"))

    def _tick_dashboard(self) -> None:
        try:
            self.dashboard.update_snapshot(system_snapshot())
        except Exception:
            pass

    def _check_reminders(self) -> None:
        for task in self.app.tasks.due():
            self.app.tasks.mark_reminded(task["id"])
            msg = f"Reminder, Sir: {task['title']}"
            self.chat_panel.add_system(msg)
            self.assistant.tts.speak(msg)

    # ------------------------------------------------------------------ chat flow
    def _send_from_input(self) -> None:
        self._send_text(self.input_edit.text())
        self.input_edit.clear()

    def send_text(self, text: str) -> None:
        """Public entry used by tests/quick actions."""
        self._send_text(text)

    def _send_text(self, text: str) -> None:
        text = (text or "").strip()
        if not text or self._busy:
            return
        self._busy = True
        self.chat_panel.add_user(text)
        self.chat_panel.start_assistant()
        threading.Thread(target=self._run_text_turn, args=(text,), daemon=True).start()

    def _run_text_turn(self, text: str) -> None:
        try:
            reply = self.assistant.handle_user_text(text)
        except Exception as exc:  # assistant already guards; belt-and-braces
            reply = f"Sir, something went wrong: {exc}"
        self.signals.done.emit(reply)

    def _run_audio_turn(self, wav: bytes) -> None:
        self.chat_panel.start_assistant()
        try:
            reply = self.assistant.handle_audio(wav)
        except Exception as exc:
            reply = f"Sir, voice handling failed: {exc}"
        self.signals.done.emit(reply)

    def _on_delta(self, text_so_far: str) -> None:
        self.chat_panel.update_assistant(text_so_far)

    def _quick_submit(self, text: str) -> None:
        self.chat_panel.add_system(f"Quick command: {text}")
        self._send_text(text)

    def _setup_tray(self) -> None:
        self.tray = None
        if not QSystemTrayIcon.isSystemTrayAvailable():
            return
        pix = QPixmap(64, 64)
        pix.fill(Qt.transparent)
        painter = QPainter(pix)
        painter.setRenderHint(QPainter.Antialiasing)
        from PySide6.QtGui import QColor, QPen

        painter.setPen(QPen(QColor(0, 200, 255), 5))
        painter.drawEllipse(6, 6, 52, 52)
        painter.setBrush(QColor(0, 200, 255))
        painter.setPen(Qt.NoPen)
        painter.drawEllipse(24, 24, 16, 16)
        painter.end()
        self.tray = QSystemTrayIcon(QIcon(pix), self)
        self.tray.setToolTip("JARVIS — double-click for quick command")
        menu = QMenu()
        menu.addAction("Quick command", lambda: self.quick_bar.show_top_right())
        menu.addAction("Show JARVIS HUD", lambda: (self.show(), self.raise_()))
        menu.addSeparator()
        menu.addAction("Quit JARVIS", self._quit_app)
        self.tray.setContextMenu(menu)
        self.tray.activated.connect(
            lambda reason: reason == QSystemTrayIcon.DoubleClick and self.quick_bar.show_top_right()
        )
        self.tray.show()

    def _on_done(self, _reply: str) -> None:
        if hasattr(self, "quick_bar"):
            self.quick_bar.show_reply(_reply)
            self.quick_bar.set_state_text("● JARVIS READY")
        self.chat_panel.finish_assistant()
        self._busy = False
        if self.assistant.tts.is_speaking():
            self.reactor.set_state(AssistantState.SPEAKING)
        elif self.assistant.bus.state not in (AssistantState.ERROR, AssistantState.OFFLINE):
            self.reactor.set_state(AssistantState.IDLE)
        self._refresh_memory()
        self._refresh_tasks()

    def _stop_speaking(self) -> None:
        self.assistant.stop_speaking()

    def _new_chat(self) -> None:
        if self._busy:
            return
        self.assistant.new_chat()
        self.chat_panel.clear()
        self.chat_panel.add_system("New conversation started, Sir.")

    # ------------------------------------------------------------------ voice
    def _toggle_recording(self) -> None:
        if self._recording:
            self._stop_recording()
        else:
            self._start_recording()

    def _start_recording(self) -> None:
        if self._busy:
            return
        self._recorder = Recorder(on_level=lambda lv: self.signals.level.emit(lv))
        try:
            self._recorder.start()
        except MicrophoneError as exc:
            QMessageBox.warning(self, "Microphone", str(exc))
            self._recorder = None
            return
        self._recording = True
        self.mic_button.setText("■ STOP")
        self.mic_button.setProperty("recording", True)
        self.mic_button.style().unpolish(self.mic_button)
        self.mic_button.style().polish(self.mic_button)
        self.mic_pill.setText("● MIC LIVE")
        self.mic_pill.setObjectName("pillDanger")
        self.mic_pill.style().unpolish(self.mic_pill)
        self.mic_pill.style().polish(self.mic_pill)
        self.assistant.bus.set_state(AssistantState.LISTENING)
        self.chat_panel.add_system("Listening… press ■ STOP when finished.")

    def _stop_recording(self) -> None:
        if not self._recording or self._recorder is None:
            return
        self._recording = False
        wav = self._recorder.stop()
        self._recorder = None
        self.mic_button.setText("🎙 MIC")
        self.mic_button.setProperty("recording", False)
        self.mic_button.style().unpolish(self.mic_button)
        self.mic_button.style().polish(self.mic_button)
        self.mic_pill.setText("MIC OFF")
        self.mic_pill.setObjectName("pill")
        self.mic_pill.style().unpolish(self.mic_pill)
        self.mic_pill.style().polish(self.mic_pill)
        self._busy = True
        threading.Thread(target=self._run_audio_turn, args=(wav,), daemon=True).start()

    def _toggle_wake_word(self) -> None:
        if self._wake is not None and self._wake.active:
            self._wake.stop()
            self._wake = None
            self.wake_pill.setVisible(False)
            self.wake_btn.setText("Wake word: OFF")
            self.chat_panel.add_system("Wake-word listening stopped.")
            return
        self._wake = WakeWordListener(self.assistant.provider, on_wake=lambda _t: self.signals.wake.emit())
        self._wake.start()
        self.wake_pill.setVisible(True)
        self.wake_btn.setText("Wake word: ON")
        self.chat_panel.add_system("Wake-word active: say “Hey JARVIS”, then your command. Polling uses Gemini quota.")

    def _on_wake_word(self) -> None:
        self.chat_panel.add_system("Wake word heard, Sir. Listening…")
        self.show()
        self.raise_()
        self.activateWindow()
        self.quick_bar.show_top_right()
        self.quick_bar.set_state_text("● LISTENING…")
        self._start_recording()
        # Auto-stop after 8s so hands-free turn completes without a click.
        QTimer.singleShot(8000, lambda: self._recording and self._stop_recording())

    # ------------------------------------------------------------------ confirmation
    def _request_confirm(self, name: str, args: dict) -> bool:
        if threading.current_thread() is threading.main_thread():
            return self._confirm_dialog(name, args)
        req = _ConfirmRequest(name, args)
        self.signals.confirm_req.emit(req)
        req.event.wait(timeout=120)
        return bool(req.result)

    def _show_confirm(self, req: _ConfirmRequest) -> None:
        req.result = self._confirm_dialog(req.name, req.args)
        req.event.set()

    def _confirm_dialog(self, name: str, args: dict) -> bool:
        self.show()
        self.raise_()
        self.activateWindow()
        pretty = {
            "look_at_camera": "JARVIS wants to use your camera",
            "look_at_screen": "JARVIS wants to look at your screen",
            "forget_memory": "JARVIS wants to delete a saved memory",
            "delete_task": "JARVIS wants to delete a task",
            "save_memory": "JARVIS wants to save sensitive information",
        }.get(name, f"JARVIS wants to run '{name}'")
        detail = "\n".join(f"{k}: {v}" for k, v in args.items())
        answer = QMessageBox.question(
            self, "Confirm action", f"{pretty}\n\n{detail}\n\nAllow?",
            QMessageBox.Yes | QMessageBox.No, QMessageBox.No,
        )
        return answer == QMessageBox.Yes

    # ------------------------------------------------------------------ pages
    def _refresh_history(self) -> None:
        self.history_list.clear()
        for row in self.app.db.recent_messages(limit=120):
            who = "YOU" if row["role"] == "user" else "JARVIS"
            self.history_list.addItem(f"[{row['created_at'][:16]}] {who}: {row['content'][:300]}")

    def _refresh_memory(self) -> None:
        if not hasattr(self, "memory_list"):
            return
        self.memory_list.clear()
        for m in self.app.memory.all():
            self.memory_list.addItem(f"{m['key']} — {m['value']}  ({m['category']})")

    def _selected_memory_key(self) -> str | None:
        item = self.memory_list.currentItem()
        if item is None:
            return None
        return item.text().split(" — ")[0].strip()

    def _delete_memory_selected(self) -> None:
        key = self._selected_memory_key()
        if key and QMessageBox.question(self, "Delete memory", f"Delete memory '{key}'?") == QMessageBox.Yes:
            self.app.memory.forget(key)
            self._refresh_memory()

    def _clear_memory(self) -> None:
        if QMessageBox.question(self, "Clear memory", "Delete ALL saved memories?") == QMessageBox.Yes:
            self.app.memory.clear()
            self._refresh_memory()

    def _export_memory(self) -> None:
        path, _ = QFileDialog.getSaveFileName(self, "Export memories", "jarvis-memory.json", "JSON (*.json)")
        if path:
            Path(path).write_text(self.app.memory.export(), encoding="utf-8")

    def _refresh_tasks(self) -> None:
        if not hasattr(self, "task_list"):
            return
        self.task_list.clear()
        for t in self.app.tasks.list(include_done=True):
            mark = "✓" if t["status"] == "done" else "○"
            due = f" · due {t['due_at']}" if t.get("due_at") else ""
            self.task_list.addItem(f"{mark} #{t['id']} {t['title']}{due}")

    def _selected_task_id(self) -> int | None:
        item = self.task_list.currentItem()
        if item is None:
            return None
        try:
            return int(item.text().split("#")[1].split()[0])
        except (IndexError, ValueError):
            return None

    def _add_task_from_ui(self) -> None:
        title = self.task_edit.text().strip()
        if title:
            self.app.tasks.create(title)
            self.task_edit.clear()
            self._refresh_tasks()

    def _complete_task_selected(self) -> None:
        tid = self._selected_task_id()
        if tid is not None:
            self.app.tasks.complete(tid)
            self._refresh_tasks()

    def _delete_task_selected(self) -> None:
        tid = self._selected_task_id()
        if tid is not None and QMessageBox.question(self, "Delete task", f"Delete task #{tid}?") == QMessageBox.Yes:
            self.app.tasks.delete(tid)
            self._refresh_tasks()

    # ------------------------------------------------------------------ settings/provider
    def _on_settings_changed(self) -> None:
        # Hot-swap voice settings and provider without restart.
        self.assistant.tts.configure(
            voice=self.settings.tts_voice,
            rate=self.settings.tts_rate,
            enabled=self.settings.tts_enabled,
        )
        self.assistant.speak_replies = self.settings.tts_enabled
        provider = self.app.rebuild_provider()
        if self._wake is not None:
            self._wake.provider = provider
        self._refresh_provider_pill()
        threading.Thread(target=self._check_provider_async, daemon=True).start()
        if self.settings.wake_word_enabled and (self._wake is None or not self._wake.active):
            self._toggle_wake_word()
        elif not self.settings.wake_word_enabled and self._wake is not None and self._wake.active:
            self._toggle_wake_word()

    def _check_provider_async(self) -> None:
        ok, detail = self.assistant.provider.check_connection()
        label = getattr(self.assistant.provider, "label", "AI")
        self.provider_pill.setText((f"{label} " + self.assistant.provider.model)[:30] if ok else "DEMO MODE")
        self.provider_pill.setObjectName("pillOk" if ok else "pillWarn")
        self.provider_pill.style().unpolish(self.provider_pill)
        self.provider_pill.style().polish(self.provider_pill)
        self.chat_panel.add_system(f"Gemini status: {detail}")

    def _refresh_provider_pill(self) -> None:
        if self.assistant.provider.is_demo:
            self.provider_pill.setText("DEMO MODE")
            self.provider_pill.setObjectName("pillWarn")
        else:
            label = getattr(self.assistant.provider, "label", "AI")
            self.provider_pill.setText(f"{label} {self.assistant.provider.model}"[:30])
            self.provider_pill.setObjectName("pillOk")

    def _quit_app(self) -> None:
        self._force_quit = True
        self.close()

    def closeEvent(self, event) -> None:  # noqa: N802
        # Close-to-tray: an assistant should stay resident (wake word, tray, quick
        # bar) after its window closes. Real quit only via tray menu / Cmd-Q.
        if not self._force_quit and getattr(self, "tray", None) is not None:
            if hasattr(self, "quick_bar"):
                self.quick_bar.hide()
            self.hide()
            event.ignore()
            return
        if hasattr(self, "quick_bar"):
            self.quick_bar.close()
        if self._wake is not None:
            self._wake.stop()
        if self._recording and self._recorder is not None:
            self._recorder.stop()
        self.assistant.stop_speaking()
        super().closeEvent(event)


def launch(app: JarvisApp) -> int:
    from ui.styles import load_stylesheet  # local to avoid cycle at import in tests

    qt_app = QApplication.instance() or QApplication([])
    qt_app.setStyleSheet(load_stylesheet())
    window = MainWindow(app)
    window.show()
    return qt_app.exec()
