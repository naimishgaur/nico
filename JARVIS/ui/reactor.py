"""Animated arc-reactor widget. States: idle/listening/thinking/speaking/error/offline."""
from __future__ import annotations

import math
import random

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QColor, QFont, QPainter, QPen, QRadialGradient
from PySide6.QtWidgets import QWidget

from core.event_bus import AssistantState

STATE_COLORS = {
    AssistantState.IDLE: QColor(0, 200, 255),
    AssistantState.LISTENING: QColor(0, 255, 170),
    AssistantState.THINKING: QColor(255, 190, 60),
    AssistantState.SPEAKING: QColor(90, 160, 255),
    AssistantState.ERROR: QColor(255, 70, 70),
    AssistantState.OFFLINE: QColor(120, 130, 145),
}

STATE_LABELS = {
    AssistantState.IDLE: "SYSTEMS NOMINAL",
    AssistantState.LISTENING: "LISTENING",
    AssistantState.THINKING: "PROCESSING",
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
        self._particles = [
            (random.uniform(0.55, 0.95), random.uniform(0.1, 0.6), random.uniform(0, 6.28))
            for _ in range(26)
        ]
        self.setMinimumHeight(230)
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
        cx, cy = self.width() / 2, self.height() / 2 - 22
        base = min(self.width(), self.height()) * 0.29
        t = self._t

        speed = 1.0
        if self.state is AssistantState.THINKING:
            speed = 3.2
        elif self.state is AssistantState.LISTENING:
            speed = 1.6
        elif self.state is AssistantState.ERROR:
            speed = 0.4

        # Outer segmented ring (rotating)
        pen = QPen(color); pen.setWidth(3)
        p.setPen(pen)
        r = base * 1.45
        for i in range(12):
            start = (t * 18 * speed + i * 30) % 360
            p.drawArc(int(cx - r), int(cy - r), int(2 * r), int(2 * r), int(start * 16), int(14 * 16))

        # Dashed counter-rotating ring
        pen = QPen(color); pen.setWidth(1); pen.setStyle(Qt.DashLine)
        p.setPen(pen)
        r = base * 1.28
        p.drawArc(int(cx - r), int(cy - r), int(2 * r), int(2 * r), int((-t * 26 * speed) * 16), int(300 * 16))

        # Tick ring
        pen = QPen(QColor(color.red(), color.green(), color.blue(), 110)); pen.setWidth(1)
        p.setPen(pen)
        r1, r2 = base * 1.12, base * 1.18
        for i in range(72):
            a = math.radians(i * 5 + t * 4 * speed)
            inner = r1 if i % 6 else r2 * 0.92
            p.drawLine(
                int(cx + inner * math.cos(a)), int(cy + inner * math.sin(a)),
                int(cx + r2 * math.cos(a)), int(cy + r2 * math.sin(a)),
            )

        # Mid ring arcs (opposite pair, audio-reactive radius)
        grow = 1.0 + self.audio_level * 0.18
        pen = QPen(color); pen.setWidth(4)
        p.setPen(pen)
        r = base * 0.92 * grow
        for k in range(3):
            start = t * 55 * speed + k * 120
            p.drawArc(int(cx - r), int(cy - r), int(2 * r), int(2 * r), int(start * 16), int(46 * 16))

        # Particles
        p.setPen(Qt.NoPen)
        for rad_frac, spd, phase in self._particles:
            a = phase + t * (20 + spd * 70) * (1 if rad_frac > 0.75 else -1) * speed
            rr = base * rad_frac * grow
            x, y = cx + rr * math.cos(math.radians(a)), cy + rr * math.sin(math.radians(a))
            c = QColor(color.red(), color.green(), color.blue(), 170)
            p.setBrush(c)
            p.drawEllipse(int(x) - 2, int(y) - 2, 4, 4)

        # Core glow
        pulse = 1.0 + 0.10 * math.sin(t * 3.2) + self.audio_level * 0.35
        core_r = base * 0.62 * pulse
        grad = QRadialGradient(cx, cy, core_r)
        grad.setColorAt(0.0, QColor(255, 255, 255, 235))
        grad.setColorAt(0.35, QColor(color.red(), color.green(), color.blue(), 200))
        grad.setColorAt(1.0, QColor(color.red(), color.green(), color.blue(), 10))
        p.setBrush(grad)
        p.setPen(Qt.NoPen)
        p.drawEllipse(int(cx - core_r), int(cy - core_r), int(2 * core_r), int(2 * core_r))

        # Triangle core hint (arc-reactor style)
        s = core_r * 0.42
        p.setPen(QPen(QColor(255, 255, 255, 160), 2))
        p.drawLine(int(cx), int(cy - s), int(cx - s * 0.9), int(cy + s * 0.7))
        p.drawLine(int(cx), int(cy - s), int(cx + s * 0.9), int(cy + s * 0.7))
        p.drawLine(int(cx - s * 0.9), int(cy + s * 0.7), int(cx + s * 0.9), int(cy + s * 0.7))

        # State label
        p.setPen(color)
        font = QFont("SF Pro Display", 11)
        font.setBold(True)
        font.setLetterSpacing(QFont.AbsoluteSpacing, 4)
        p.setFont(font)
        p.drawText(int(cx - 200), int(cy + base * 1.45 + 14), 400, 22, Qt.AlignCenter, STATE_LABELS[self.state])
        p.end()
