"""Voice Mode screen (reference style #2): glowing orb core with orbital
rings, corner HUD cards (neural matrix, AI analytics, global network globe,
sensor array, environment shortcuts) and its own command input row.

Shown automatically when recording starts; can be pinned via the Voice mode
toggle. All actions route back to MainWindow signals — no logic of its own
beyond painting/animation and real telemetry values passed in via set_stats.
"""
from __future__ import annotations

import math
import random

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtGui import QColor, QFont, QPainter, QPen, QRadialGradient
from PySide6.QtWidgets import QHBoxLayout, QLabel, QLineEdit, QPushButton, QVBoxLayout, QWidget

from core.event_bus import AssistantState

STATE_LABELS = {
    AssistantState.IDLE: "STANDBY",
    AssistantState.LISTENING: "LISTENING",
    AssistantState.THINKING: "THINKING",
    AssistantState.SPEAKING: "SPEAKING",
    AssistantState.ERROR: "ERROR",
    AssistantState.OFFLINE: "OFFLINE",
}

STATE_COLORS = {
    AssistantState.IDLE: QColor(96, 200, 255),
    AssistantState.LISTENING: QColor(64, 230, 168),
    AssistantState.THINKING: QColor(255, 196, 81),
    AssistantState.SPEAKING: QColor(120, 178, 255),
    AssistantState.ERROR: QColor(255, 92, 92),
    AssistantState.OFFLINE: QColor(110, 124, 140),
}


def _card(content: QWidget) -> QWidget:
    wrap = QWidget()
    wrap.setStyleSheet("background:#070e18;border:1px solid #1b3049;border-radius:8px;")
    inner = QVBoxLayout(wrap)
    inner.setContentsMargins(12, 10, 12, 10)
    inner.addWidget(content)
    return wrap


def _card_title(text: str) -> QLabel:
    lbl = QLabel(text)
    lbl.setObjectName("panelTitle")
    lbl.setStyleSheet("border:none;background:transparent;")
    return lbl


class OrbWidget(QWidget):
    """The glowing core: gradient orb, crosshair, tilted orbital rings, stars."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.state = AssistantState.IDLE
        self.audio_level = 0.0
        self._t = 0.0
        self._stars = [(random.random(), random.random(), random.uniform(0.4, 1.0)) for _ in range(90)]
        self.setMinimumSize(380, 380)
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
            self.audio_level *= 0.95
        self.update()

    def paintEvent(self, event) -> None:  # noqa: N802
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        w, h = self.width(), self.height()
        cx, cy = w / 2, h / 2 - 18
        base = min(w, h) * 0.30
        t = self._t
        speed = 1.0
        if self.state is AssistantState.THINKING:
            speed = 2.6
        elif self.state is AssistantState.LISTENING:
            speed = 1.6
        color = STATE_COLORS[self.state]

        # Stars
        p.setPen(Qt.NoPen)
        for i, (fx, fy, tw) in enumerate(self._stars):
            alpha = int(70 + 90 * abs(math.sin(t * tw + i)))
            p.setBrush(QColor(150, 200, 255, alpha))
            p.drawEllipse(int(fx * w), int(fy * h), 2, 2)

        # Outer glow
        glow_r = base * 2.1
        grad = QRadialGradient(cx, cy, glow_r)
        grad.setColorAt(0.0, QColor(30, 130, 255, 70))
        grad.setColorAt(0.55, QColor(20, 90, 220, 26))
        grad.setColorAt(1.0, QColor(10, 40, 120, 0))
        p.setBrush(grad)
        p.setPen(Qt.NoPen)
        p.drawEllipse(int(cx - glow_r), int(cy - glow_r), int(2 * glow_r), int(2 * glow_r))

        # Orbital rings (tilted ellipses with satellite dots)
        for tilt, spd, phase, squish in ((-16, 14, 0.0, 0.40), (10, -10, 2.1, 0.47), (26, 7, 4.0, 0.36)):
            p.save()
            p.translate(cx, cy)
            p.rotate(tilt)
            p.setPen(QPen(QColor(90, 170, 255, 110), 1))
            p.setBrush(Qt.NoBrush)
            rx, ry = base * 1.75, base * 1.75 * squish
            p.drawEllipse(int(-rx), int(-ry), int(2 * rx), int(2 * ry))
            a = math.radians((t * spd * speed + phase * 57) % 360)
            sx, sy = rx * math.cos(a), ry * math.sin(a)
            p.setBrush(QColor(140, 220, 255, 220))
            p.setPen(Qt.NoPen)
            p.drawEllipse(int(sx) - 3, int(sy) - 3, 6, 6)
            p.restore()

        # Orb body
        pulse = 1.0 + 0.04 * math.sin(t * 2.2) + self.audio_level * 0.16
        r = base * pulse
        orb_grad = QRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 1.15)
        orb_grad.setColorAt(0.0, QColor(210, 245, 255, 255))
        orb_grad.setColorAt(0.22, QColor(90, 190, 255, 240))
        orb_grad.setColorAt(0.55, QColor(20, 110, 240, 245))
        orb_grad.setColorAt(0.85, QColor(6, 50, 140, 250))
        orb_grad.setColorAt(1.0, QColor(3, 24, 70, 255))
        p.setBrush(orb_grad)
        p.setPen(QPen(QColor(120, 210, 255, 200), 1.5))
        p.drawEllipse(int(cx - r), int(cy - r), int(2 * r), int(2 * r))

        # Crosshair through the orb
        p.setPen(QPen(QColor(160, 220, 255, 70), 1))
        p.drawLine(int(cx - r * 1.5), int(cy), int(cx + r * 1.5), int(cy))
        p.drawLine(int(cx), int(cy - r * 1.5), int(cx), int(cy + r * 1.5))

        # HUD micro-labels around the orb
        p.setPen(QColor(110, 150, 185, 190))
        tiny = QFont("SF Pro Display", 7.5)
        tiny.setLetterSpacing(QFont.AbsoluteSpacing, 1.5)
        p.setFont(tiny)
        labels = [
            ("CORE VECTOR", cx - r * 2.05, cy - r * 1.55),
            ("AI TELEMETRY", cx + r * 1.15, cy - r * 1.5),
            ("DATA // LIVE", cx + r * 1.55, cy + r * 0.15),
            ("LINK // SECURE", cx - r * 2.1, cy + r * 0.55),
            ("AI NODE // ONLINE", cx - r * 1.75, cy + r * 1.45),
            ("VECTOR // 04", cx + r * 1.25, cy + r * 1.35),
        ]
        for text, x, y in labels:
            x = min(max(x, 4), max(4, w - 120))
            y = min(max(y, 12), max(12, h - 6))
            p.drawText(int(x), int(y), text)
        p.end()


class NeuralCanvas(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self._nodes = [(random.random(), random.random()) for _ in range(14)]
        self._t = 0.0
        self.setMinimumHeight(86)
        timer = QTimer(self)
        timer.timeout.connect(lambda: (setattr(self, "_t", self._t + 0.05), self.update()))
        timer.start(50)

    def paintEvent(self, event) -> None:  # noqa: N802
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        w, h = self.width(), self.height()
        pts = [(x * w, y * h) for x, y in self._nodes]
        p.setPen(QPen(QColor(90, 160, 220, 80), 1))
        for i in range(len(pts)):
            for j in range(i + 1, len(pts)):
                dx, dy = pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]
                if dx * dx + dy * dy < (w * 0.42) ** 2:
                    p.drawLine(int(pts[i][0]), int(pts[i][1]), int(pts[j][0]), int(pts[j][1]))
        p.setPen(Qt.NoPen)
        for i, (x, y) in enumerate(pts):
            alpha = int(140 + 110 * abs(math.sin(self._t * 2 + i * 1.7)))
            p.setBrush(QColor(120, 210, 255, alpha))
            p.drawEllipse(int(x) - 2, int(y) - 2, 4, 4)
        p.end()


class BarsWidget(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.values = [0.3, 0.42, 0.5, 0.46, 0.38, 0.34]
        self.setMinimumHeight(74)

    def set_values(self, values: list[float]) -> None:
        self.values = [max(0.03, min(1.0, v)) for v in values][:6]
        self.update()

    def paintEvent(self, event) -> None:  # noqa: N802
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        w, h = self.width(), self.height()
        n = len(self.values)
        gap = 8
        bw = max(10, (w - gap * (n + 1)) // n)
        for i, v in enumerate(self.values):
            x = gap + i * (bw + gap)
            bh = int((h - 8) * v)
            grad = QRadialGradient(x + bw / 2, h - bh, bw)
            grad.setColorAt(0, QColor(90, 200, 255, 255))
            grad.setColorAt(1, QColor(20, 100, 220, 255))
            p.setBrush(grad)
            p.setPen(Qt.NoPen)
            p.drawRoundedRect(x, h - bh, bw, bh, 3, 3)
        p.end()


class GlobeWidget(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self._t = 0.0
        self.setMinimumSize(150, 150)
        timer = QTimer(self)
        timer.timeout.connect(lambda: (setattr(self, "_t", self._t + 0.03), self.update()))
        timer.start(50)

    def paintEvent(self, event) -> None:  # noqa: N802
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        cx, cy = self.width() / 2, self.height() / 2
        r = min(self.width(), self.height()) * 0.42
        grad = QRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 1.4)
        grad.setColorAt(0.0, QColor(120, 210, 255, 235))
        grad.setColorAt(0.5, QColor(25, 110, 230, 240))
        grad.setColorAt(1.0, QColor(5, 35, 100, 255))
        p.setBrush(grad)
        p.setPen(QPen(QColor(120, 200, 255, 160), 1))
        p.drawEllipse(int(cx - r), int(cy - r), int(2 * r), int(2 * r))
        p.setBrush(Qt.NoBrush)
        p.setPen(QPen(QColor(170, 225, 255, 90), 1))
        p.save()
        from PySide6.QtGui import QPainterPath

        clip = QPainterPath()
        clip.addEllipse(int(cx - r), int(cy - r), int(2 * r), int(2 * r))
        p.setClipPath(clip)
        for k in range(-2, 3):
            p.drawEllipse(int(cx - r), int(cy + k * r * 0.4 - r * 0.18), int(2 * r), int(r * 0.36))
        for k in range(3):
            off = ((self._t * 12 + k * 40) % 120) - 60
            p.drawEllipse(int(cx - r * 0.55 + off * 0.4), int(cy - r), int(r * 1.1), int(2 * r))
        p.restore()
        p.setBrush(QColor(200, 240, 255, 220))
        p.setPen(Qt.NoPen)
        for fx, fy in ((0.3, 0.35), (0.62, 0.55), (0.45, 0.72), (0.72, 0.3)):
            p.drawEllipse(int(cx - r + fx * 2 * r) - 2, int(cy - r + fy * 2 * r) - 2, 4, 4)
        p.end()


class RadarWidget(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self._t = 0.0
        self.setMinimumHeight(110)
        timer = QTimer(self)
        timer.timeout.connect(lambda: (setattr(self, "_t", self._t + 0.04), self.update()))
        timer.start(40)

    def paintEvent(self, event) -> None:  # noqa: N802
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        cx, cy = self.width() / 2, self.height() / 2
        r = min(self.width(), self.height()) * 0.44
        p.setBrush(Qt.NoBrush)
        for frac in (0.33, 0.66, 1.0):
            p.setPen(QPen(QColor(100, 170, 230, 120), 1))
            p.drawEllipse(int(cx - r * frac), int(cy - r * frac), int(2 * r * frac), int(2 * r * frac))
        p.setPen(QPen(QColor(100, 170, 230, 70), 1))
        p.drawLine(int(cx - r), int(cy), int(cx + r), int(cy))
        p.drawLine(int(cx), int(cy - r), int(cx), int(cy + r))
        sweep = math.radians((self._t * 90) % 360)
        p.setPen(QPen(QColor(140, 225, 255, 220), 2))
        p.drawLine(int(cx), int(cy), int(cx + r * math.cos(sweep)), int(cy + r * math.sin(sweep)))
        p.setBrush(QColor(160, 230, 255, 230))
        p.setPen(Qt.NoPen)
        for ang, dist in ((0.7, 0.55), (2.4, 0.8), (4.2, 0.4)):
            p.drawEllipse(int(cx + r * dist * math.cos(ang)) - 3, int(cy + r * dist * math.sin(ang)) - 3, 6, 6)
        p.end()


class VoiceModeWidget(QWidget):
    submitted = Signal(str)
    mic_clicked = Signal()
    wake_clicked = Signal()
    shortcut_clicked = Signal(str)

    def __init__(self, parent=None):
        super().__init__(parent)
        self.state = AssistantState.IDLE
        self._build()

    def _build(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(18, 10, 18, 12)
        root.setSpacing(6)

        middle = QHBoxLayout()
        middle.setSpacing(16)

        # Left column: neural matrix + shortcuts
        left = QVBoxLayout()
        left.setSpacing(10)
        neural_body = QWidget()
        neural_layout = QVBoxLayout(neural_body)
        neural_layout.setContentsMargins(0, 0, 0, 0)
        neural_layout.setSpacing(4)
        neural_layout.addWidget(_card_title("NEURAL MATRIX"))
        self.neural_canvas = NeuralCanvas()
        neural_layout.addWidget(self.neural_canvas)
        self.neural_hint = QLabel("JARVIS ready. Type or speak a command.")
        self.neural_hint.setWordWrap(True)
        self.neural_hint.setObjectName("sessionLogText")
        neural_layout.addWidget(self.neural_hint)
        foot = QHBoxLayout()
        self.nodes_label = QLabel("NODES 0")
        self.nodes_label.setObjectName("statTitle")
        self.synapse_label = QLabel("SYNAPSE ACTIVE")
        self.synapse_label.setObjectName("statTitle")
        foot.addWidget(self.nodes_label)
        foot.addStretch()
        foot.addWidget(self.synapse_label)
        neural_layout.addLayout(foot)
        left.addWidget(_card(neural_body))

        shortcuts_body = QWidget()
        shortcuts_layout = QVBoxLayout(shortcuts_body)
        shortcuts_layout.setContentsMargins(0, 0, 0, 0)
        shortcuts_layout.setSpacing(5)
        shortcuts_layout.addWidget(_card_title("ENVIRONMENT SHORTCUTS"))
        hint = QLabel("SELECT AN ENVIRONMENT")
        hint.setObjectName("statTitle")
        shortcuts_layout.addWidget(hint)
        for label, prompt in (
            ("VISION INTELLIGENCE", "Look at my screen and tell me what I am doing."),
            ("SYSTEM DIAGNOSTICS", "Run a quick system diagnostic, Sir."),
            ("DAILY BRIEFING", "Recap my day for me, Sir."),
        ):
            btn = QPushButton(f"{label}  ›")
            btn.setStyleSheet("text-align:left;background:#0a1524;border:1px solid #1b3049;border-radius:6px;padding:8px 10px;")
            btn.clicked.connect(lambda _c=False, p=prompt: self.shortcut_clicked.emit(p))
            shortcuts_layout.addWidget(btn)
        left.addWidget(_card(shortcuts_body))
        left.addStretch()
        middle.addLayout(left, 1)

        # Center: orb + core label + caption + input row
        center = QVBoxLayout()
        center.setSpacing(2)
        self.orb = OrbWidget()
        center.addWidget(self.orb, 1)
        core_label = QLabel("JARVIS CORE")
        core_label.setAlignment(Qt.AlignCenter)
        core_label.setStyleSheet("color:#dcecf8;font-size:14px;letter-spacing:6px;")
        self.state_label = QLabel("STANDBY")
        self.state_label.setAlignment(Qt.AlignCenter)
        self.state_label.setStyleSheet("color:#5f86a3;font-size:9px;letter-spacing:4px;")
        self.caption_label = QLabel("")
        self.caption_label.setAlignment(Qt.AlignCenter)
        self.caption_label.setWordWrap(True)
        self.caption_label.setObjectName("sessionLogText")
        center.addWidget(core_label)
        center.addWidget(self.state_label)
        center.addWidget(self.caption_label)
        center.addSpacing(6)

        input_row = QHBoxLayout()
        input_row.setSpacing(8)
        self.input_edit = QLineEdit()
        self.input_edit.setPlaceholderText("Command JARVIS...")
        self.input_edit.setMinimumHeight(38)
        self.input_edit.returnPressed.connect(self._submit)
        self.voice_btn = QPushButton("VOICE")
        self.voice_btn.setMinimumHeight(38)
        self.voice_btn.setMinimumWidth(84)
        self.voice_btn.clicked.connect(lambda: self.mic_clicked.emit())
        send_btn = QPushButton("SEND")
        send_btn.setMinimumHeight(38)
        send_btn.setMinimumWidth(72)
        send_btn.clicked.connect(self._submit)
        input_row.addWidget(self.input_edit, 1)
        input_row.addWidget(self.voice_btn)
        input_row.addWidget(send_btn)
        center.addLayout(input_row)
        middle.addLayout(center, 3)

        # Right column: analytics + globe + sensor array
        right = QVBoxLayout()
        right.setSpacing(10)
        analytics_body = QWidget()
        analytics_layout = QVBoxLayout(analytics_body)
        analytics_layout.setContentsMargins(0, 0, 0, 0)
        analytics_layout.setSpacing(4)
        analytics_layout.addWidget(_card_title("AI ANALYTICS"))
        self.bars = BarsWidget()
        analytics_layout.addWidget(self.bars)
        load_row = QHBoxLayout()
        load_label = QLabel("CORE LOAD")
        load_label.setObjectName("statTitle")
        self.load_label = QLabel("—")
        self.load_label.setObjectName("statValue")
        load_row.addWidget(load_label)
        load_row.addStretch()
        load_row.addWidget(self.load_label)
        analytics_layout.addLayout(load_row)
        right.addWidget(_card(analytics_body))

        globe_title = QLabel("GLOBAL NETWORK // LIVE")
        globe_title.setObjectName("statTitle")
        globe_title.setAlignment(Qt.AlignCenter)
        right.addWidget(globe_title)
        right.addWidget(GlobeWidget())

        sensor_body = QWidget()
        sensor_layout = QVBoxLayout(sensor_body)
        sensor_layout.setContentsMargins(0, 0, 0, 0)
        sensor_layout.setSpacing(4)
        sensor_layout.addWidget(_card_title("SENSOR ARRAY"))
        self.link_label = QLabel("LINK SECURE")
        self.link_label.setObjectName("statTitle")
        sensor_layout.addWidget(self.link_label)
        sensor_layout.addWidget(RadarWidget())
        self.wake_btn = QPushButton("ENABLE WAKE WORD")
        self.wake_btn.clicked.connect(lambda: self.wake_clicked.emit())
        sensor_layout.addWidget(self.wake_btn)
        right.addWidget(_card(sensor_body))
        right.addStretch()
        middle.addLayout(right, 1)

        root.addLayout(middle, 1)

    def _submit(self) -> None:
        text = self.input_edit.text().strip()
        if text:
            self.input_edit.clear()
            self.submitted.emit(text)

    # -- external updates ---------------------------------------------------
    def set_state(self, state: AssistantState) -> None:
        self.state = state
        self.orb.set_state(state)
        self.state_label.setText(STATE_LABELS[state])
        color = STATE_COLORS[state]
        self.state_label.setStyleSheet(
            f"color:rgb({color.red()},{color.green()},{color.blue()});font-size:9px;letter-spacing:4px;"
        )
        self.voice_btn.setText("■ STOP" if state is AssistantState.LISTENING else "VOICE")

    def set_audio_level(self, level: float) -> None:
        self.orb.set_audio_level(level)

    def set_caption(self, text: str) -> None:
        self.caption_label.setText(text[:220])

    def set_neural_hint(self, text: str) -> None:
        self.neural_hint.setText(text[:240])

    def set_stats(self, cpu: float, ram: float, disk: float, battery: float | None, memories: int = 0, secure_link: bool = True) -> None:
        bat = (battery or 0) / 100.0
        self.bars.set_values([cpu / 100.0, ram / 100.0, disk / 100.0, bat, 0.35 + (cpu / 100.0) * 0.3, 0.42])
        self.load_label.setText(f"{cpu:.0f}%")
        self.nodes_label.setText(f"NODES {memories:03d}")
        self.link_label.setText("LINK SECURE" if secure_link else "LINK LOCAL ONLY")

    def set_wake_enabled(self, enabled: bool) -> None:
        self.wake_btn.setText("DISABLE WAKE WORD" if enabled else "ENABLE WAKE WORD")
