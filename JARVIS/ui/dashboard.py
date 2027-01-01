"""Telemetry bars + right-panel status cards (psutil snapshot, polled by MainWindow)."""
from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QHBoxLayout, QLabel, QProgressBar, QVBoxLayout, QWidget


class StatRow(QWidget):
    """Compact telemetry row: title left, value right, thin bar below."""

    def __init__(self, title: str):
        super().__init__()
        self.value_label = QLabel("—")
        self.value_label.setObjectName("statValue")
        self.value_label.setAlignment(Qt.AlignRight)
        title_label = QLabel(title)
        title_label.setObjectName("statTitle")
        self.bar = QProgressBar()
        self.bar.setRange(0, 100)
        self.bar.setTextVisible(False)
        self.bar.setFixedHeight(3)
        head = QHBoxLayout()
        head.setContentsMargins(0, 0, 0, 0)
        head.addWidget(title_label)
        head.addStretch()
        head.addWidget(self.value_label)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 3, 0, 3)
        layout.setSpacing(3)
        layout.addLayout(head)
        layout.addWidget(self.bar)

    def set_percent(self, pct: float | None, text: str) -> None:
        self.bar.setValue(int(pct) if pct is not None else 0)
        self.value_label.setText(text)

    def set_text(self, text: str) -> None:
        self.bar.setValue(0)
        self.value_label.setText(text)


class DashboardPanel(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.cpu = StatRow("CPU")
        self.ram = StatRow("MEMORY")
        self.disk = StatRow("STORAGE")
        self.battery = StatRow("BATTERY")
        self.network = StatRow("NETWORK")
        self.uptime = StatRow("UPTIME")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(2)
        for w in (self.cpu, self.ram, self.disk, self.battery, self.network, self.uptime):
            layout.addWidget(w)

    def update_snapshot(self, s: dict) -> None:
        self.cpu.set_percent(s["cpu_percent"], f"{s['cpu_percent']:.0f}%")
        self.ram.set_percent(s["ram_percent"], f"{s['ram_used_gb']} GB")
        self.disk.set_percent(s["disk_percent"], f"{s['disk_percent']:.0f}%")
        if s["battery_percent"] is None:
            self.battery.set_text("—")
        else:
            suffix = "⚡" if s["battery_charging"] else ""
            self.battery.set_percent(s["battery_percent"], f"{s['battery_percent']:.0f}%{suffix}")
        self.network.set_text("STABLE" if s["network_ok"] else "DOWN")
        self.uptime.set_text(s["uptime"])


class StatusCard(QWidget):
    def __init__(self, icon: str, name: str):
        super().__init__()
        self.setObjectName("statusCard")
        self.setStyleSheet("background:#070c14;border:1px solid #2c4258;border-radius:8px;")
        self.icon_label = QLabel(icon)
        self.name_label = QLabel(name)
        self.name_label.setObjectName("statusName")
        self.value_label = QLabel("—")
        self.value_label.setObjectName("statusValueInfo")
        self.value_label.setAlignment(Qt.AlignRight)
        layout = QHBoxLayout(self)
        layout.setContentsMargins(12, 9, 12, 9)
        layout.addWidget(self.icon_label)
        layout.addWidget(self.name_label)
        layout.addStretch()
        layout.addWidget(self.value_label)

    def set_value(self, text: str, kind: str = "info") -> None:
        self.value_label.setText(text)
        self.value_label.setObjectName(
            {"ok": "statusValueOk", "warn": "statusValueWarn", "bad": "statusValueBad"}.get(kind, "statusValueInfo")
        )
        self.value_label.style().unpolish(self.value_label)
        self.value_label.style().polish(self.value_label)


class StatusCardsPanel(QWidget):
    """Right-panel cards mirroring the reference: core, neural link, security, network."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.core = StatusCard("◉", "CORE SYSTEM")
        self.neural = StatusCard("⬡", "NEURAL LINK")
        self.security = StatusCard("⬢", "SECURITY")
        self.network = StatusCard("≋", "NETWORK")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        for w in (self.core, self.neural, self.security, self.network):
            layout.addWidget(w)

    def update_status(self, core: tuple[str, str], neural: tuple[str, str], network_ok: bool) -> None:
        self.core.set_value(core[0], core[1])
        self.neural.set_value(neural[0], neural[1])
        self.security.set_value("ENCRYPTED" if neural[0] != "DEMO" else "LOCAL ✓", "warn" if neural[0] == "DEMO" else "ok")
        self.network.set_value("STABLE" if network_ok else "DOWN", "ok" if network_ok else "bad")
