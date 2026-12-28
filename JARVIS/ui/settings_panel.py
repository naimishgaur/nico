"""Settings page: AI provider + model selection, API keys, voice, wake word.

Keys are saved only to the gitignored .env (GEMINI_API_KEY for Gemini,
OPENCODE_GO_API_KEY for OpenCode Go) and never displayed back.
"""
from __future__ import annotations

import threading
from collections.abc import Callable

from PySide6.QtCore import Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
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
from providers.opencode_provider import CURATED_MODELS, fetch_model_ids

PROVIDERS = [
    ("Google Gemini", "gemini"),
    ("OpenCode Go", "opencode-go"),
]


class SettingsPanel(QWidget):
    models_fetched = Signal(list)

    def __init__(self, settings: Settings, on_changed: Callable[[], None] | None = None, parent=None):
        super().__init__(parent)
        self.settings = settings
        self.on_changed = on_changed
        self.models_fetched.connect(self._on_models_fetched)

        self.provider_combo = QComboBox()
        for label, value in PROVIDERS:
            self.provider_combo.addItem(label, value)
        idx = self.provider_combo.findData(settings.ai_provider)
        self.provider_combo.setCurrentIndex(max(0, idx))
        self.provider_combo.currentIndexChanged.connect(lambda _: self._refresh_model_combo())

        self.key_edit = QLineEdit()
        self.key_edit.setEchoMode(QLineEdit.Password)

        self.model_combo = QComboBox()
        self.model_combo.setEditable(True)
        self._refresh_model_combo()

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
            "Wake-word polling transcribes short clips with Gemini each cycle and consumes API quota; "
            "it needs the Gemini provider. It is off by default. A red indicator shows whenever it is listening.\n"
            "OpenCode Go models are text models: no audio transcription (wake word / mic typing need Gemini), "
            "image analysis depends on the model."
        )
        hint.setWordWrap(True)
        hint.setObjectName("systemNote")

        refresh_btn = QPushButton("Refresh OpenCode Go models")
        refresh_btn.clicked.connect(self._fetch_opencode_models)
        save_btn = QPushButton("Save settings")
        save_btn.clicked.connect(self._save)

        form = QFormLayout()
        form.addRow("AI provider", self.provider_combo)
        form.addRow("Model", self.model_combo)
        form.addRow("API key", self.key_edit)
        form.addRow("macOS voice", self.voice_edit)
        form.addRow("Speech rate", self.rate_spin)

        layout = QVBoxLayout(self)
        layout.addWidget(QLabel("CONFIGURATION", objectName="panelTitle"))
        layout.addLayout(form)
        layout.addWidget(self.tts_check)
        layout.addWidget(self.wake_check)
        layout.addWidget(hint)
        row = QHBoxLayout()
        row.addWidget(refresh_btn)
        row.addStretch()
        row.addWidget(save_btn)
        layout.addLayout(row)
        layout.addStretch()
        self.status_label = QLabel("")
        layout.addWidget(self.status_label)

    # ------------------------------------------------------------------
    @property
    def provider_value(self) -> str:
        return str(self.provider_combo.currentData() or "gemini")

    def _gemini_models(self) -> list[str]:
        out = []
        for m in (self.settings.gemini_model, *self.settings.fallback_models):
            if m not in out:
                out.append(m)
        return out

    def _refresh_model_combo(self) -> None:
        current = self.model_combo.currentText().strip()
        self.model_combo.clear()
        if self.provider_value == "opencode-go":
            models = list(CURATED_MODELS)
            if self.settings.opencode_model not in models:
                models.insert(0, self.settings.opencode_model)
            self.model_combo.addItems(models)
            chosen = current if current in models else self.settings.opencode_model
            self.model_combo.setCurrentText(chosen)
            self.key_edit.setPlaceholderText("OpenCode Go key (stored only in JARVIS/.env)")
        else:
            models = self._gemini_models()
            self.model_combo.addItems(models)
            chosen = current if current in models else self.settings.gemini_model
            self.model_combo.setCurrentText(chosen)
            self.key_edit.setPlaceholderText("AIza… Gemini key (stored only in JARVIS/.env)")

    def _refresh_key_placeholder(self) -> None:
        self._refresh_model_combo()

    def _fetch_opencode_models(self) -> None:
        self.status_label.setText("Fetching OpenCode Go model list…")

        def worker():
            try:
                ids = fetch_model_ids(self.settings.opencode_base_url, self.settings.opencode_api_key)
            except Exception:
                ids = []
            self.models_fetched.emit(ids)

        threading.Thread(target=worker, daemon=True).start()

    def _on_models_fetched(self, ids: list) -> None:
        if not ids:
            self.status_label.setText("Could not fetch models (key/network?) — showing built-in list.")
            return
        if self.provider_value == "opencode-go":
            current = self.model_combo.currentText().strip()
            self.model_combo.clear()
            self.model_combo.addItems(ids)
            self.model_combo.setCurrentText(current or self.settings.opencode_model)
        self.status_label.setText(f"Loaded {len(ids)} OpenCode Go models.")

    def _save(self) -> None:
        self.settings.ai_provider = self.provider_value
        model = self.model_combo.currentText().strip()
        key = self.key_edit.text().strip()
        if self.provider_value == "opencode-go":
            if model:
                self.settings.opencode_model = model
            if key:
                self.settings.save_opencode_key(key)
                self.key_edit.clear()
            else:
                # persist provider/model choice even without a new key
                self.settings.save_opencode_key(self.settings.opencode_api_key)
        else:
            if model:
                self.settings.gemini_model = model
            if key:
                self.settings.save_api_key(key)
                self.key_edit.clear()
            else:
                self.settings.save_api_key(self.settings.gemini_api_key)
        self.settings.tts_voice = self.voice_edit.text().strip()
        self.settings.tts_rate = self.rate_spin.value()
        self.settings.tts_enabled = self.tts_check.isChecked()
        self.settings.wake_word_enabled = self.wake_check.isChecked()
        self.status_label.setText(
            f"Saved. Provider: {self.provider_value}, model: {self.settings.active_model}. "
            f"{'Key configured.' if self.settings.is_configured else 'No key for this provider yet — demo mode.'}"
        )
        if self.on_changed:
            self.on_changed()
