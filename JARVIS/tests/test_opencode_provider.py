import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from app.config import Settings
from providers.gemini_provider import ProviderError
from providers.opencode_provider import OpenCodeGoProvider


def sse_chunk(delta=None, finish=None):
    return "data: " + json.dumps({"choices": [{"delta": delta or {}, "finish_reason": finish}]}) + "\n"


class FakeTransport:
    """First call: tool_calls stream. Second call: final text."""

    def __init__(self):
        self.calls = 0
        self.payloads = []

    def __call__(self, url, headers, payload):
        self.calls += 1
        self.payloads.append(payload)
        assert url.endswith("/chat/completions")
        assert headers["Authorization"] == "Bearer test-key"
        if self.calls == 1:
            yield sse_chunk({"tool_calls": [{"index": 0, "id": "call_1", "function": {"name": "get_system_info", "arguments": "{}"}}]})
            yield sse_chunk({}, finish="tool_calls")
            yield "data: [DONE]\n"
        else:
            yield sse_chunk({"content": "All systems nominal, Sir."})
            yield sse_chunk({}, finish="stop")
            yield "data: [DONE]\n"


DECLS = [{"name": "get_system_info", "description": "sysinfo", "parameters": {"type": "object", "properties": {}, "required": []}}]


class OpenCodeProviderTest(unittest.TestCase):
    def test_tool_loop_streaming(self):
        transport = FakeTransport()
        provider = OpenCodeGoProvider("test-key", ["muse-ember-1.1"], DECLS, stream_transport=transport)
        seen = []

        def dispatch(name, args):
            seen.append((name, args))
            return {"ok": True, "output": "CPU 10%"}

        events = list(provider.stream_reply(
            [{"role": "user", "parts": [{"text": "system info please"}]}], dispatch))
        texts = "".join(e[1] for e in events if e[0] == "text")
        tools = [e for e in events if e[0] == "tool"]
        self.assertEqual(seen, [("get_system_info", {})])
        self.assertEqual(len(tools), 1)
        self.assertIn("nominal", texts)
        # Second request must carry the tool result back.
        second = transport.payloads[1]
        tool_msgs = [m for m in second["messages"] if m["role"] == "tool"]
        self.assertEqual(tool_msgs[0]["content"], "CPU 10%")
        self.assertEqual(second["tools"][0]["function"]["name"], "get_system_info")

    def test_check_connection_lists_models(self):
        def fake_get(url, headers):
            assert url.endswith("/v1/models")
            return {"data": [{"id": "muse-ember-1.1"}, {"id": "glm-5.3"}]}

        provider = OpenCodeGoProvider("k", ["muse-ember-1.1"], [], get_transport=fake_get)
        ok, detail = provider.check_connection()
        self.assertTrue(ok)
        self.assertIn("muse-ember-1.1", detail)

    def test_transcribe_unsupported_clear_error(self):
        provider = OpenCodeGoProvider("k", ["muse-ember-1.1"], [])
        with self.assertRaises(ProviderError) as ctx:
            provider.transcribe_audio(b"fakewav")
        self.assertIn("Gemini", str(ctx.exception))

    def test_settings_provider_selection(self):
        s = Settings(ai_provider="opencode-go", opencode_api_key="oc-key", gemini_api_key="g-key")
        self.assertTrue(s.is_configured)
        self.assertEqual(s.active_model, "muse-ember-1.1")
        self.assertEqual(s.opencode_model_chain(), ["muse-ember-1.1"])
        s2 = Settings(ai_provider="opencode-go", gemini_api_key="g-key")
        self.assertFalse(s2.is_configured)  # gemini key does not count for opencode-go


class BuildProviderTest(unittest.TestCase):
    def test_factory_selects_by_settings(self):
        from app.application import build_provider
        from providers.gemini_provider import DemoProvider, GeminiProvider

        p1 = build_provider(Settings(ai_provider="opencode-go", opencode_api_key="k"), [])
        self.assertIsInstance(p1, OpenCodeGoProvider)
        self.assertEqual(p1.model, "muse-ember-1.1")
        p2 = build_provider(Settings(ai_provider="gemini", gemini_api_key="k"), [])
        self.assertIsInstance(p2, GeminiProvider)
        p3 = build_provider(Settings(ai_provider="opencode-go"), [])
        self.assertIsInstance(p3, DemoProvider)


class SettingsPanelSelectorTest(unittest.TestCase):
    def test_panel_provider_switch(self):
        from PySide6.QtWidgets import QApplication

        from ui.settings_panel import SettingsPanel

        _qt = QApplication.instance() or QApplication([])
        with tempfile.TemporaryDirectory() as tmp:
            settings = Settings(root=Path(tmp), ai_provider="gemini", gemini_model="gemini-3.6-flash")
            panel = SettingsPanel(settings)
            self.assertEqual(panel.provider_value, "gemini")
            self.assertEqual(panel.model_combo.currentText(), "gemini-3.6-flash")
            idx = panel.provider_combo.findData("opencode-go")
            panel.provider_combo.setCurrentIndex(idx)
            self.assertEqual(panel.provider_value, "opencode-go")
            self.assertEqual(panel.model_combo.currentText(), "muse-ember-1.1")
            self.assertIn("muse-ember-1.1", [panel.model_combo.itemText(i) for i in range(panel.model_combo.count())])


if __name__ == "__main__":
    unittest.main()
