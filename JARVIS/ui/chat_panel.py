"""Chat transcript bubbles with streaming assistant updates."""
from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QHBoxLayout, QLabel, QScrollArea, QVBoxLayout, QWidget


class Bubble(QWidget):
    def __init__(self, text: str, mine: bool):
        super().__init__()
        self.label = QLabel(text)
        self.label.setWordWrap(True)
        self.label.setTextInteractionFlags(Qt.TextSelectableByMouse)
        self.label.setObjectName("bubbleMine" if mine else "bubbleJarvis")
        layout = QHBoxLayout(self)
        layout.setContentsMargins(6, 3, 6, 3)
        if mine:
            layout.addStretch()
            layout.addWidget(self.label)
        else:
            layout.addWidget(self.label)
            layout.addStretch()

    def set_text(self, text: str) -> None:
        self.label.setText(text)


class ChatPanel(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self._scroll = QScrollArea()
        self._scroll.setWidgetResizable(True)
        self._scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self._inner = QWidget()
        self._layout = QVBoxLayout(self._inner)
        self._layout.setAlignment(Qt.AlignTop)
        self._layout.setSpacing(2)
        self._scroll.setWidget(self._inner)
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.addWidget(self._scroll)
        self._current: Bubble | None = None

    def _scroll_down(self) -> None:
        bar = self._scroll.verticalScrollBar()
        bar.setValue(bar.maximum())

    def add_user(self, text: str) -> None:
        self._layout.addWidget(Bubble(text, mine=True))
        self._scroll_down()

    def add_system(self, text: str) -> None:
        lbl = QLabel(text)
        lbl.setObjectName("systemNote")
        lbl.setAlignment(Qt.AlignCenter)
        self._layout.addWidget(lbl)
        self._scroll_down()

    def start_assistant(self) -> None:
        self._current = Bubble("", mine=False)
        self._layout.addWidget(self._current)
        self._scroll_down()

    def update_assistant(self, text: str) -> None:
        if self._current is None:
            self.start_assistant()
        self._current.set_text(text)
        self._scroll_down()

    def finish_assistant(self) -> None:
        self._current = None

    def clear(self) -> None:
        while self._layout.count():
            item = self._layout.takeAt(0)
            w = item.widget()
            if w:
                w.deleteLater()
        self._current = None
