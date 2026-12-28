"""Settings page: API key, model, voice, wake word. Key saved to .env only."""
from __future__ import annotations

from collections.abc import Callable

from PySide6.QtWidgets import (
    QCheckBox,
    QFormLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QSpinBox,
    QVBoxLayout,
    QWidget,
)

from app.config import Settings


class SettingsPanel(QWidget):
    def __init__(self, settings: Settings, on_changed: Callable[[], None] | None = None, parent=None):
        super().__init__(parent)
        self.settings = settings
        self.on_changed = on_changed

        self.key_edit = QLineEdit()
        self.key_edit.setEchoMode(QLineEdit.Password)
        self.key_edit.setPlaceholderText("AIza… (stored only in JARVIS/.env, never displayed)")
        self.model_edit = QLineEdit(settings.gemini_model)
        self.voice_edit = QLineEdit(settings.tts_voice)
        self.voice_edit.setPlaceholderText("(system default)")
        self.rate_spin = QSpinBox()
        self.rate_spin.setRange(80, 400)
        self.rate_spin.setValue(settings.tts_rate)
        self.rate_spin.setSuffix(" wpm")
        self.tts_check = QCheckBox("Speak replies aloud (macOS `say`)")
        self.tts_check.setChecked(settings.tts_enabled)
        self.wake_check = QCheckBox("Enable 'Hey JARVIS' wake word")
        self.wake_check.setChecked(settings.wake_word_enabled)

        hint = QLabel(
            "Wake-word polling transcribes short clips with Gemini each cycle and consumes API quota. "
            "It is off by default. A red indicator shows whenever it is listening."
        )
        hint.setWordWrap(True)
        hint.setObjectName("systemNote")

        save_btn = QPushButton("Save settings")
        save_btn.clicked.connect(self._save)

        form = QFormLayout()
        form.addRow("Gemini API key", self.key_edit)
        form.addRow("Model", self.model_edit)
        form.addRow("macOS voice", self.voice_edit)
        form.addRow("Speech rate", self.rate_spin)

        layout = QVBoxLayout(self)
        layout.addWidget(QLabel("CONFIGURATION", objectName="panelTitle"))
        layout.addLayout(form)
        layout.addWidget(self.tts_check)
        layout.addWidget(self.wake_check)
        layout.addWidget(hint)
        row = QHBoxLayout()
        row.addStretch()
        row.addWidget(save_btn)
        layout.addLayout(row)
        layout.addStretch()
        self.status_label = QLabel("")
        layout.addWidget(self.status_label)

    def _save(self) -> None:
        key = self.key_edit.text().strip()
        if key:
            self.settings.save_api_key(key)
            self.key_edit.clear()
        self.settings.gemini_model = self.model_edit.text().strip() or self.settings.gemini_model
        self.settings.tts_voice = self.voice_edit.text().strip()
        self.settings.tts_rate = self.rate_spin.value()
        self.settings.tts_enabled = self.tts_check.isChecked()
        self.settings.wake_word_enabled = self.wake_check.isChecked()
        self.status_label.setText("Saved. Provider and voice settings updated.")
        if self.on_changed:
            self.on_changed()
