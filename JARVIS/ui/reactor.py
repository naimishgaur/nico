"""Minimal arc-reactor widget matching the reference: thin ticked rings,
soft core glow, 'JARVIS' wordmark + state dot inside. States preserved:
idle/listening/thinking/speaking/error/offline (muted tints)."""
from __future__ import annotations

import math

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QColor, QFont, QPainter, QPen, QRadialGradient
from PySide6.QtWidgets import QWidget

from core.event_bus import AssistantState

STATE_COLORS = {
    AssistantState.IDLE: QColor(94, 200, 255),
    AssistantState.LISTENING: QColor(64, 230, 168),
    AssistantState.THINKING: QColor(255, 196, 81),
    AssistantState.SPEAKING: QColor(120, 178, 255),
    AssistantState.ERROR: QColor(255, 92, 92),
    AssistantState.OFFLINE: QColor(110, 124, 140),
}

STATE_LABELS = {
    AssistantState.IDLE: "ONLINE",
    AssistantState.LISTENING: "LISTENING",
    AssistantState.THINKING: "THINKING",
    AssistantState.SPEAKING: "SPEAKING",
    AssistantState.ERROR: "ERROR",
    AssistantState.OFFLINE: "OFFLINE",
}


class ReactorWidget(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.state = AssistantState.IDLE
        self.audio_level = 0.0
        self._t = 0.0
        self.setMinimumHeight(216)
        self._timer = QTimer(self)
        self._timer.timeout.connect(self._tick)
        self._timer.start(33)

    def set_state(self, state: AssistantState) -> None:
        self.state = state
        self.update()

    def set_audio_level(self, level: float) -> None:
        self.audio_level = max(0.0, min(1.0, level))

    def _tick(self) -> None:
        self._t += 0.033
        if self.state not in (AssistantState.SPEAKING, AssistantState.LISTENING):
            self.audio_level *= 0.94
        self.update()

    def paintEvent(self, event) -> None:  # noqa: N802 (Qt naming)
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        color = STATE_COLORS[self.state]
        cx, cy = self.width() / 2, self.height() / 2 - 4
        base = min(self.width(), self.height()) * 0.34
        t = self._t
        speed = 1.0
        if self.state is AssistantState.THINKING:
            speed = 3.0
        elif self.state is AssistantState.LISTENING:
            speed = 1.7
        elif self.state is AssistantState.ERROR:
            speed = 0.35

        faint = QColor(color.red(), color.green(), color.blue(), 90)
        mid = QColor(color.red(), color.green(), color.blue(), 170)

        # Outer tick ring (slow drift, like the reference's minute ticks)
        p.setPen(QPen(faint, 1))
        r_out = base * 1.32
        for i in range(60):
            a = math.radians(i * 6 + t * 2.5 * speed)
            long_tick = i % 5 == 0
            r1 = r_out - (9 if long_tick else 5)
            p.drawLine(
                int(cx + r1 * math.cos(a)), int(cy + r1 * math.sin(a)),
                int(cx + r_out * math.cos(a)), int(cy + r_out * math.sin(a)),
            )

        # Thin outer ring
        p.setPen(QPen(mid, 1))
        r = base * 1.18
        p.drawArc(int(cx - r), int(cy - r), int(2 * r), int(2 * r), 0, 360 * 16)

        # One subtle rotating arc accent (audio-reactive)
        grow = 1.0 + self.audio_level * 0.05
        p.setPen(QPen(color, 2))
        r = base * 1.06 * grow
        start = int((t * 24 * speed) % 360)
        p.drawArc(int(cx - r), int(cy - r), int(2 * r), int(2 * r), start * 16, int(52 * 16))
        p.drawArc(int(cx - r), int(cy - r), int(2 * r), int(2 * r), int(((start + 180) % 360) * 16), int(52 * 16))

        # Soft core glow
        pulse = 1.0 + 0.05 * math.sin(t * 2.4) + self.audio_level * 0.22
        core_r = base * 0.92 * pulse
        grad = QRadialGradient(cx, cy, core_r)
        grad.setColorAt(0.0, QColor(color.red(), color.green(), color.blue(), 46))
        grad.setColorAt(0.75, QColor(color.red(), color.green(), color.blue(), 16))
        grad.setColorAt(1.0, QColor(color.red(), color.green(), color.blue(), 0))
        p.setBrush(grad)
        p.setPen(QPen(mid, 1))
        p.drawEllipse(int(cx - core_r), int(cy - core_r), int(2 * core_r), int(2 * core_r))

        # Wordmark inside core
        p.setPen(QColor(222, 236, 248))
        font = QFont("SF Pro Display", 17)
        font.setBold(False)
        font.setLetterSpacing(QFont.AbsoluteSpacing, 7)
        p.setFont(font)
        p.drawText(int(cx - core_r), int(cy - 8), int(2 * core_r), 26, Qt.AlignCenter, "JARVIS")

        # State label under wordmark, with status dot to its left
        p.setPen(color)
        small = QFont("SF Pro Display", 8)
        small.setLetterSpacing(QFont.AbsoluteSpacing, 3)
        p.setFont(small)
        label = STATE_LABELS[self.state]
        label_y = int(cy + core_r * 0.34) - 3
        p.drawText(int(cx - core_r), label_y, int(2 * core_r), 16, Qt.AlignCenter, label)
        text_w = p.fontMetrics().horizontalAdvance(label)
        dot_x = int(cx - text_w / 2 - 12)
        p.setBrush(color)
        p.setPen(Qt.NoPen)
        p.drawEllipse(dot_x - 3, label_y + 5, 6, 6)
        p.end()
