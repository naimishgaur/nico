"""Right-sidebar system dashboard (psutil snapshot, polled by MainWindow)."""
from __future__ import annotations

from PySide6.QtWidgets import QLabel, QProgressBar, QVBoxLayout, QWidget


class StatRow(QWidget):
    def __init__(self, title: str):
        super().__init__()
        self.value_label = QLabel("—")
        self.value_label.setObjectName("statValue")
        title_label = QLabel(title)
        title_label.setObjectName("statTitle")
        self.bar = QProgressBar()
        self.bar.setRange(0, 100)
        self.bar.setTextVisible(False)
        self.bar.setFixedHeight(5)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 2, 0, 2)
        layout.setSpacing(1)
        layout.addWidget(title_label)
        layout.addWidget(self.bar)
        layout.addWidget(self.value_label)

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
        self.ram = StatRow("RAM")
        self.disk = StatRow("STORAGE")
        self.battery = StatRow("BATTERY")
        self.network = StatRow("NETWORK")
        self.uptime = StatRow("UPTIME")
        layout = QVBoxLayout(self)
        for w in (self.cpu, self.ram, self.disk, self.battery, self.network, self.uptime):
            layout.addWidget(w)
        layout.addStretch()

    def update_snapshot(self, s: dict) -> None:
        self.cpu.set_percent(s["cpu_percent"], f"{s['cpu_percent']:.0f}%")
        self.ram.set_percent(s["ram_percent"], f"{s['ram_percent']:.0f}% · {s['ram_used_gb']} / {s['ram_total_gb']} GB")
        self.disk.set_percent(s["disk_percent"], f"{s['disk_percent']:.0f}% used · {s['disk_free_gb']} GB free")
        if s["battery_percent"] is None:
            self.battery.set_text("not reported")
        else:
            state = "charging" if s["battery_charging"] else "on battery"
            self.battery.set_percent(s["battery_percent"], f"{s['battery_percent']:.0f}% · {state}")
        self.network.set_text("connected" if s["network_ok"] else "unavailable")
        self.uptime.set_text(f"{s['uptime']} · since {s['boot_time']}")
