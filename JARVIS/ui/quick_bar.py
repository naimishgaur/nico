"""Compact top-right quick command bar.

Appears on wake word ("Hey JARVIS"), tray double-click, or the Quick button.
Type or speak a command; JARVIS replies here (and aloud) without opening the
full HUD. Frameless, always-on-top, anchored to the top-right of the screen.
"""
from __future__ import annotations

from PySide6.QtCore import Qt, Signal
from PySide6.QtGui import QGuiApplication
from PySide6.QtWidgets import QHBoxLayout, QLabel, QLineEdit, QPushButton, QVBoxLayout, QWidget


class QuickBar(QWidget):
    submitted = Signal(str)
    mic_clicked = Signal()
    screen_clicked = Signal()
    open_clicked = Signal()

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowFlags(
            Qt.Window | Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool
        )
        self.setObjectName("quickBar")
        self.setFixedWidth(380)
        self.setAttribute(Qt.WA_TranslucentBackground, False)

        self.state_label = QLabel("● JARVIS READY")
        self.state_label.setObjectName("quickState")
        close_btn = QPushButton("X")
        close_btn.setFixedWidth(28)
        close_btn.clicked.connect(self.hide)

        self.reply_label = QLabel("At your service, Sir. Type or speak a command.")
        self.reply_label.setWordWrap(True)
        self.reply_label.setObjectName("quickReply")

        self.input_edit = QLineEdit()
        self.input_edit.setPlaceholderText("Tell JARVIS what to do…")
        self.input_edit.returnPressed.connect(self._submit)

        send_btn = QPushButton("SEND")
        send_btn.clicked.connect(self._submit)
        mic_btn = QPushButton("🎙")
        mic_btn.setToolTip("Speak command")
        mic_btn.clicked.connect(lambda: self.mic_clicked.emit())
        screen_btn = QPushButton("👁 Screen")
        screen_btn.setToolTip("Ask JARVIS what you are doing (screenshot, with confirmation)")
        screen_btn.clicked.connect(lambda: self.screen_clicked.emit())
        open_btn = QPushButton("⤢ Full HUD")
        open_btn.clicked.connect(lambda: self.open_clicked.emit())

        header = QHBoxLayout()
        header.addWidget(self.state_label)
        header.addStretch()
        header.addWidget(close_btn)

        input_row = QHBoxLayout()
        input_row.addWidget(self.input_edit, 1)
        input_row.addWidget(send_btn)
        input_row.addWidget(mic_btn)

        btn_row = QHBoxLayout()
        btn_row.addWidget(screen_btn)
        btn_row.addWidget(open_btn)
        btn_row.addStretch()

        layout = QVBoxLayout(self)
        layout.setContentsMargins(12, 10, 12, 10)
        layout.setSpacing(6)
        layout.addLayout(header)
        layout.addWidget(self.reply_label)
        layout.addLayout(input_row)
        layout.addLayout(btn_row)

    def _submit(self) -> None:
        text = self.input_edit.text().strip()
        if text:
            self.input_edit.clear()
            self.submitted.emit(text)

    def show_reply(self, text: str) -> None:
        self.reply_label.setText(text[:600])

    def set_state_text(self, text: str) -> None:
        self.state_label.setText(text)

    def show_top_right(self) -> None:
        screen = QGuiApplication.primaryScreen()
        if screen is not None:
            geo = screen.availableGeometry()
            margin = 12
            x = geo.right() - self.width() - margin
            y = geo.top() + margin
            self.move(max(geo.left(), x), y)
        self.show()
        self.raise_()
        self.activateWindow()
        self.input_edit.setFocus()
