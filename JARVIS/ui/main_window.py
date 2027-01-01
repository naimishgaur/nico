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
from ui.dashboard import DashboardPanel, StatusCardsPanel
from ui.quick_bar import QuickBar
from ui.reactor import ReactorWidget
from ui.settings_panel import SettingsPanel
from ui.voice_mode import VoiceModeWidget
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
        self._voice_mode_pinned = False
        self._voice_prev_page = 0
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
        self.signals.state.connect(self.voice_widget.set_state)
        self.signals.level.connect(self.voice_widget.set_audio_level)
        self.quick_bar = QuickBar(self)
        self.quick_bar.submitted.connect(self._quick_submit)
        self.quick_bar.mic_clicked.connect(self._toggle_recording)
        self.quick_bar.screen_clicked.connect(lambda: self._send_text("Look at my screen and tell me in one or two sentences what I am doing, Sir."))
        self.quick_bar.open_clicked.connect(lambda: (self.show(), self.raise_(), self.activateWindow()))
        self._setup_tray()
        self._wire_timers()
        self._refresh_provider_pill()
        self.chat_panel.add_system("JARVIS core online. Type below, or press the microphone and speak.")
        _hour = datetime.now().hour
        _part = "Good morning" if _hour < 12 else ("Good afternoon" if _hour < 18 else "Good evening")
        self.session_time_label.setText(datetime.now().strftime("%H:%M:%S"))
        self.session_log_label.setText(f"{_part}, Sir. All systems are nominal. How may I assist?")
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
        self.voice_widget = VoiceModeWidget()
        self.voice_widget.submitted.connect(self._send_text)
        self.voice_widget.mic_clicked.connect(self._toggle_recording)
        self.voice_widget.wake_clicked.connect(self._toggle_wake_word)
        self.voice_widget.shortcut_clicked.connect(self._send_text)
        self.stack.addWidget(self.voice_widget)            # 5 voice mode
        body.addWidget(self.stack, 1)
        body.addWidget(self._build_right_panel())
        root.addLayout(body, 1)
        root.addWidget(self._build_footer())

    def _build_footer(self) -> QWidget:
        bar = QWidget()
        bar.setObjectName("footerBar")
        bar.setFixedHeight(30)
        layout = QHBoxLayout(bar)
        layout.setContentsMargins(16, 0, 16, 0)
        left = QLabel("V 1.0 · SECURE CHANNEL")
        left.setObjectName("footerLabel")
        center = QLabel("POWERED BY YOUR INTELLIGENCE")
        center.setObjectName("footerLabel")
        center.setAlignment(Qt.AlignCenter)
        self.footer_time = QLabel("--:--:--")
        self.footer_time.setObjectName("footerTime")
        layout.addWidget(left)
        layout.addWidget(center, 1)
        layout.addWidget(self.footer_time)
        return bar

    def _robot_pixmap(self, size: int = 38) -> QPixmap:
        from PySide6.QtGui import QBrush, QColor, QPen

        pix = QPixmap(size * 2, size * 2)
        pix.fill(Qt.transparent)
        p = QPainter(pix)
        p.setRenderHint(QPainter.Antialiasing)
        line = QColor(140, 180, 210)
        p.setPen(QPen(line, 1.6))
        p.setBrush(Qt.NoBrush)
        p.drawEllipse(2, 2, size * 2 - 4, size * 2 - 4)
        # robot head
        p.drawRoundedRect(size * 0.55, size * 0.62, size * 0.9, size * 0.72, 6, 6)
        p.drawLine(size, size * 0.62, size, size * 0.38)  # antenna
        p.setBrush(QBrush(line))
        p.setPen(Qt.NoPen)
        p.drawEllipse(int(size * 0.78), int(size * 0.92), 6, 6)
        p.drawEllipse(int(size * 1.12), int(size * 0.92), 6, 6)
        p.end()
        return pix

    def _build_header(self) -> QWidget:
        bar = QWidget()
        bar.setObjectName("headerBar")
        bar.setFixedHeight(60)
        layout = QHBoxLayout(bar)
        layout.setContentsMargins(18, 0, 18, 0)
        layout.setSpacing(10)
        badge = QLabel()
        badge.setPixmap(self._robot_pixmap(36).scaled(36, 36, Qt.KeepAspectRatio, Qt.SmoothTransformation))
        badge.setFixedSize(38, 38)
        badge.setAlignment(Qt.AlignCenter)
        name = self.settings.jarvis_name.upper()
        title_text = "J.A.R.V.I.S." if name == "JARVIS" else name
        title = QLabel(title_text)
        title.setObjectName("jarvisTitle")
        subtitle = QLabel("JUST A RATHER VERY INTELLIGENT SYSTEM")
        subtitle.setObjectName("jarvisSubtitle")
        title_box = QVBoxLayout()
        title_box.setContentsMargins(0, 0, 0, 0)
        title_box.setSpacing(1)
        title_box.addWidget(title)
        title_box.addWidget(subtitle)
        self.clock_label = QLabel()
        self.clock_label.setObjectName("clockLabel")
        self.provider_pill = QLabel("—")
        self.provider_pill.setObjectName("pill")
        self.mic_pill = QLabel("MIC OFF")
        self.mic_pill.setObjectName("pill")
        self.wake_pill = QLabel("● LISTENING FOR “HEY JARVIS”")
        self.wake_pill.setObjectName("pillDanger")
        self.wake_pill.setVisible(False)
        connect_btn = QPushButton("⌁ CONNECT API")
        connect_btn.setObjectName("connectApiBtn")
        connect_btn.setToolTip("Open Settings — API keys & model selection")
        connect_btn.clicked.connect(lambda: self._show_page(4))
        layout.addWidget(badge)
        layout.addLayout(title_box)
        layout.addStretch()
        layout.addWidget(self.clock_label)
        layout.addWidget(self.provider_pill)
        layout.addWidget(self.mic_pill)
        layout.addWidget(self.wake_pill)
        layout.addWidget(connect_btn)
        return bar

    def _card_container(self, content: QWidget) -> QWidget:
        wrap = QWidget()
        wrap.setStyleSheet("background:#070c14;border:1px solid #16222f;border-radius:8px;")
        inner = QVBoxLayout(wrap)
        inner.setContentsMargins(12, 10, 12, 10)
        inner.addWidget(content)
        return wrap

    def _build_sidebar(self) -> QWidget:
        side = QWidget()
        side.setObjectName("sidebar")
        side.setFixedWidth(212)
        layout = QVBoxLayout(side)
        layout.setContentsMargins(14, 14, 14, 12)
        layout.setSpacing(4)
        nav_title = QLabel("NAVIGATION")
        nav_title.setObjectName("navSection")
        layout.addWidget(nav_title)
        self.nav_buttons: dict[str, QPushButton] = {}
        self._nav_pages: dict[str, int] = {}

        def nav(label: str, page: int):
            btn = QPushButton(label)
            btn.setCheckable(True)
            btn.clicked.connect(lambda _checked=False, p=page: self._show_page(p))
            self.nav_buttons[label] = btn
            self._nav_pages[label] = page
            layout.addWidget(btn)
            return btn

        nav("Command", 0)
        nav("Activity Log", 1)
        nav("Memory", 2)
        nav("Tasks", 3)
        nav("Integrations", 4)  # Settings page (AI providers/APIs)
        new_chat = QPushButton("New chat")
        new_chat.clicked.connect(self._new_chat)
        layout.addWidget(new_chat)
        layout.addStretch()
        telemetry_title = QLabel("⌁ LIVE TELEMETRY")
        telemetry_title.setObjectName("panelTitle")
        self.dashboard = DashboardPanel()
        telemetry_body = QWidget()
        telemetry_layout = QVBoxLayout(telemetry_body)
        telemetry_layout.setContentsMargins(0, 0, 0, 0)
        telemetry_layout.setSpacing(2)
        telemetry_layout.addWidget(telemetry_title)
        telemetry_layout.addWidget(self.dashboard)
        layout.addWidget(self._card_container(telemetry_body))
        first = self.nav_buttons["Command"]
        first.setChecked(True)
        first.setProperty("active", True)
        return side

    def _sync_nav(self, index: int) -> None:
        for label, btn in self.nav_buttons.items():
            active = self._nav_pages.get(label) == index
            btn.setChecked(active)
            btn.setProperty("active", active)
            btn.style().unpolish(btn)
            btn.style().polish(btn)

    def _sync_voice_button(self) -> None:
        btn = getattr(self, "voice_mode_btn", None)
        if btn is None:
            return
        if self.stack.currentIndex() == 5:
            btn.setText("🎙 Voice mode: pinned" if self._voice_mode_pinned else "🎙 Voice mode: on")
        else:
            btn.setText("🎙 Voice mode")

    def _enter_voice_mode(self, pinned: bool) -> None:
        if self.stack.currentIndex() != 5:
            self._voice_prev_page = self.stack.currentIndex()
        self._voice_mode_pinned = pinned
        self.stack.setCurrentIndex(5)
        self._sync_nav(-1)
        self._sync_voice_button()
        self.voice_widget.input_edit.setFocus()

    def _exit_voice_mode(self) -> None:
        if self.stack.currentIndex() != 5:
            return
        self._voice_mode_pinned = False
        self._show_page(getattr(self, "_voice_prev_page", 0))

    def _toggle_voice_mode(self) -> None:
        if self.stack.currentIndex() == 5:
            if self._voice_mode_pinned:
                self._exit_voice_mode()
            else:
                self._voice_mode_pinned = True
                self._sync_voice_button()
        else:
            self._enter_voice_mode(pinned=True)

    def _show_page(self, index: int) -> None:
        if index == 5:
            self._enter_voice_mode(pinned=True)
            return
        self._voice_mode_pinned = False
        self.stack.setCurrentIndex(index)
        self._sync_voice_button()
        for label, btn in self.nav_buttons.items():
            active = self._nav_pages.get(label) == index
            btn.setChecked(active)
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
        layout.setContentsMargins(24, 6, 24, 12)
        layout.setSpacing(2)
        self.reactor = ReactorWidget()
        layout.addWidget(self.reactor)

        kicker = QLabel("CENTRAL INTELLIGENCE CORE")
        kicker.setObjectName("coreKicker")
        kicker.setAlignment(Qt.AlignCenter)
        self.headline_label = QLabel("How can I help you today?")
        self.headline_label.setObjectName("headline")
        self.headline_label.setAlignment(Qt.AlignCenter)
        layout.addWidget(kicker)
        layout.addWidget(self.headline_label)
        layout.addSpacing(8)

        chips_row = QHBoxLayout()
        chips_row.setAlignment(Qt.AlignCenter)
        chips_row.setSpacing(8)
        self.chips: list[QPushButton] = []
        for label, prompt in (
            ("Analyze my day", "Recap my day for me, Sir: what have I done today, and what tasks are pending?"),
            ("Run diagnostics", "Run a quick system diagnostic, Sir."),
            ("Open workspace", "Open Finder"),
        ):
            chip = QPushButton(label)
            chip.setObjectName("chipBtn")
            chip.clicked.connect(lambda _c=False, p=prompt: self._send_text(p))
            chips_row.addWidget(chip)
            self.chips.append(chip)
        layout.addLayout(chips_row)
        layout.addSpacing(10)

        self.chat_panel = ChatPanel()
        self.chat_panel.setMinimumHeight(72)
        layout.addWidget(self.chat_panel, 1)

        bar = QWidget()
        bar.setObjectName("inputBar")
        row = QHBoxLayout(bar)
        row.setContentsMargins(8, 4, 8, 4)
        row.setSpacing(2)
        attach_btn = QPushButton("📎")
        attach_btn.setObjectName("iconBtn")
        attach_btn.setToolTip("Attach an image for JARVIS to analyze")
        attach_btn.clicked.connect(self._attach_image)
        self.input_edit = QLineEdit()
        self.input_edit.setPlaceholderText("Speak to JARVIS...")
        self.input_edit.returnPressed.connect(self._send_from_input)
        self.mic_button = QPushButton("🎙")
        self.mic_button.setObjectName("micButton")
        self.mic_button.setToolTip("Voice command (push to talk)")
        self.mic_button.clicked.connect(self._toggle_recording)
        stop_btn = QPushButton("⏹")
        stop_btn.setObjectName("iconBtn")
        stop_btn.setToolTip("Stop speaking")
        stop_btn.clicked.connect(self._stop_speaking)
        send_btn = QPushButton("Send")
        send_btn.setObjectName("sendBtn")
        send_btn.clicked.connect(self._send_from_input)
        row.addWidget(attach_btn)
        row.addWidget(self.input_edit, 1)
        row.addWidget(self.mic_button)
        row.addWidget(stop_btn)
        row.addWidget(send_btn)
        layout.addWidget(bar)
        return page

    def _attach_image(self) -> None:
        if self._busy:
            return
        path, _ = QFileDialog.getOpenFileName(
            self, "Attach image", "", "Images (*.png *.jpg *.jpeg *.webp *.gif);;All files (*)")
        if not path:
            return
        import mimetypes
        import threading as _t

        from pathlib import Path as _P

        data = _P(path).read_bytes()
        mime = mimetypes.guess_type(path)[0] or "image/png"
        self._busy = True
        self.chat_panel.add_user(f"📎 Attached image: {_P(path).name}")
        self.chat_panel.start_assistant()

        def worker():
            try:
                reply = self.assistant.provider.analyze_image(
                    data, mime, "Describe this image concisely for Sir, as JARVIS.")
            except Exception as exc:
                reply = f"Sir, I could not analyze that image: {exc}"
            self.assistant.conversation.add("user", f"[attached image: {_P(path).name}]")
            self.assistant.conversation.add("assistant", reply)
            if self.assistant.daily is not None:
                self.assistant.daily.log_turn(f"[image {_P(path).name}]", reply)
            self.signals.done.emit(reply)

        _t.Thread(target=worker, daemon=True).start()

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
        panel.setFixedWidth(264)
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(14, 12, 14, 12)
        layout.setSpacing(8)

        status_head = QHBoxLayout()
        status_head.addWidget(QLabel("SYSTEM STATUS", objectName="panelTitle"))
        status_head.addStretch()
        sliders_btn = QPushButton("⚙")
        sliders_btn.setObjectName("iconBtn")
        sliders_btn.setToolTip("Settings — providers & API keys")
        sliders_btn.clicked.connect(lambda: self._show_page(4))
        status_head.addWidget(sliders_btn)
        layout.addLayout(status_head)

        self.status_cards = StatusCardsPanel()
        layout.addWidget(self.status_cards)

        # Session log card (latest JARVIS reply)
        log_body = QWidget()
        log_layout = QVBoxLayout(log_body)
        log_layout.setContentsMargins(0, 0, 0, 0)
        log_layout.setSpacing(3)
        log_head = QLabel(">  SESSION LOG")
        log_head.setObjectName("panelTitle")
        log_head.setStyleSheet("border:none;background:transparent;")
        self.session_time_label = QLabel("--:--:--")
        self.session_time_label.setObjectName("sessionLogTime")
        self.session_log_label = QLabel("All systems are nominal. How may I assist?")
        self.session_log_label.setObjectName("sessionLogText")
        self.session_log_label.setWordWrap(True)
        log_layout.addWidget(log_head)
        log_layout.addWidget(self.session_time_label)
        log_layout.addWidget(self.session_log_label)
        layout.addWidget(self._card_container(log_body))

        # Voice output row
        voice_body = QWidget()
        voice_layout = QHBoxLayout(voice_body)
        voice_layout.setContentsMargins(0, 0, 0, 0)
        voice_name = QLabel("🔊 VOICE OUTPUT")
        voice_name.setObjectName("statusName")
        self.voice_play_btn = QPushButton("▶")
        self.voice_play_btn.setObjectName("iconBtn")
        self.voice_play_btn.setToolTip("Play last reply aloud / stop")
        self.voice_play_btn.clicked.connect(self._toggle_voice_output)
        voice_layout.addWidget(voice_name)
        voice_layout.addStretch()
        voice_layout.addWidget(self.voice_play_btn)
        layout.addWidget(self._card_container(voice_body))

        layout.addWidget(QLabel("QUICK ACTIONS", objectName="panelTitle"))
        self.camera_pill = QLabel("○ CAMERA STANDBY")
        self.camera_pill.setObjectName("pill")
        layout.addWidget(self.camera_pill)
        for label, fn in (
            ("What do you see?", lambda: self._send_text("What do you see?")),
            ("Look at my screen", lambda: self._send_text("Look at my screen and tell me what I am doing.")),
        ):
            btn = QPushButton(label)
            btn.clicked.connect(fn)
            layout.addWidget(btn)
        self.wake_btn = QPushButton("Wake word: OFF")
        self.wake_btn.clicked.connect(self._toggle_wake_word)
        layout.addWidget(self.wake_btn)
        quick_btn = QPushButton("Quick command (top-right)")
        quick_btn.clicked.connect(lambda: self.quick_bar.show_top_right())
        layout.addWidget(quick_btn)
        self.voice_mode_btn = QPushButton("🎙 Voice mode")
        self.voice_mode_btn.setToolTip("Toggle the full-screen voice UI (auto-shows while recording)")
        self.voice_mode_btn.clicked.connect(self._toggle_voice_mode)
        layout.addWidget(self.voice_mode_btn)
        layout.addStretch()
        return panel

    def _toggle_voice_output(self) -> None:
        if self.assistant.tts.is_speaking():
            self._stop_speaking()
            self.voice_play_btn.setText("▶")
            return
        text = getattr(self, "session_log_label", None)
        phrase = text.text() if text is not None else "All systems nominal, Sir."
        if self.assistant.tts.speak(phrase):
            self.voice_play_btn.setText("⏹")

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
        now = datetime.now()
        self.clock_label.setText(now.strftime("%a %d %b %Y").upper())
        if hasattr(self, "footer_time"):
            self.footer_time.setText(now.strftime("%H:%M:%S"))

    def _tick_dashboard(self) -> None:
        try:
            snap = system_snapshot()
            self.dashboard.update_snapshot(snap)
            if hasattr(self, "voice_widget"):
                self.voice_widget.set_stats(
                    snap["cpu_percent"], snap["ram_percent"], snap["disk_percent"],
                    snap["battery_percent"], memories=len(self.app.memory.all()),
                    secure_link=not self.assistant.provider.is_demo,
                )
            if hasattr(self, "status_cards"):
                state = self.assistant.bus.state
                if state is AssistantState.ERROR:
                    core = ("ERROR", "bad")
                elif state is AssistantState.OFFLINE:
                    core = ("OFFLINE", "warn")
                else:
                    core = ("ONLINE", "ok")
                neural = ("DEMO", "warn") if self.assistant.provider.is_demo else ("READY", "ok")
                self.status_cards.update_status(core, neural, snap["network_ok"])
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
        if hasattr(self, "voice_widget"):
            turns = self.assistant.conversation.turns()
            last_user = next((t["content"] for t in reversed(turns) if t["role"] == "user"), "")
            if last_user:
                self.voice_widget.set_caption(f"You: {last_user}")
            self.voice_widget.set_neural_hint(_reply or "Ready.")
            if self.stack.currentIndex() == 5 and not self._voice_mode_pinned and not self._recording:
                self._exit_voice_mode()
        if hasattr(self, "session_log_label"):
            self.session_time_label.setText(datetime.now().strftime("%H:%M:%S"))
            self.session_log_label.setText((_reply or "")[:190])
        if hasattr(self, "voice_play_btn") and not self.assistant.tts.is_speaking():
            self.voice_play_btn.setText("▶")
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
        self.mic_button.setText("■")
        self.mic_button.setProperty("recording", True)
        self.mic_button.style().unpolish(self.mic_button)
        self.mic_button.style().polish(self.mic_button)
        self.mic_pill.setText("● MIC LIVE")
        self.mic_pill.setObjectName("pillDanger")
        self.mic_pill.style().unpolish(self.mic_pill)
        self.mic_pill.style().polish(self.mic_pill)
        self.assistant.bus.set_state(AssistantState.LISTENING)
        if self.stack.currentIndex() != 5:
            self._enter_voice_mode(pinned=False)
        self.voice_widget.set_caption("Listening… speak now, Sir.")
        self.chat_panel.add_system("Listening… press ■ STOP when finished.")

    def _stop_recording(self) -> None:
        if not self._recording or self._recorder is None:
            return
        self._recording = False
        wav = self._recorder.stop()
        self._recorder = None
        self.mic_button.setText("🎙")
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
            self.voice_widget.set_wake_enabled(False)
            self.chat_panel.add_system("Wake-word listening stopped.")
            return
        self._wake = WakeWordListener(self.assistant.provider, on_wake=lambda _t: self.signals.wake.emit())
        self._wake.start()
        self.wake_pill.setVisible(True)
        self.wake_btn.setText("Wake word: ON")
        self.voice_widget.set_wake_enabled(True)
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
    # Center on the primary screen so the input bar never lands under the Dock.
    screen = qt_app.primaryScreen()
    if screen is not None:
        geo = screen.availableGeometry()
        window.resize(min(window.width(), geo.width() - 24), min(window.height(), geo.height() - 24))
        window.move(geo.center() - window.rect().center())
    window.show()
    window.raise_()
    window.activateWindow()
    return qt_app.exec()
