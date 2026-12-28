import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import Settings
from core.memory import MemoryService
from database.database import Database
from providers.gemini_provider import DemoProvider, GeminiProvider, ProviderError, classify_error
from tools.mac_control import ALLOWED_APPS, open_app
from tools.registry import Tool, ToolRegistry
from tools.task_manager import TaskManager


def echo_tool(registry, sensitive=False):
    registry.register(Tool(
        "echo", "Echo text",
        {"type": "object", "properties": {"text": {"type": "string"}}, "required": ["text"]},
        lambda a, c: a["text"], sensitive=sensitive,
    ))


class RegistryTest(unittest.TestCase):
    def setUp(self):
        self.reg = ToolRegistry()
        echo_tool(self.reg)

    def test_dispatch_ok_and_validation(self):
        self.assertEqual(self.reg.dispatch("echo", {"text": "hi"}), {"ok": True, "output": "hi"})
        self.assertFalse(self.reg.dispatch("echo", {})["ok"])            # missing required
        self.assertFalse(self.reg.dispatch("echo", {"text": 5})["ok"])   # wrong type
        self.assertFalse(self.reg.dispatch("nope", {})["ok"])            # unknown tool

    def test_sensitive_requires_confirmation(self):
        reg = ToolRegistry()
        echo_tool(reg, sensitive=True)
        self.assertFalse(reg.dispatch("echo", {"text": "x"})["ok"])  # no confirm -> deny
        self.assertFalse(reg.dispatch("echo", {"text": "x"}, confirm=lambda n, a: False)["ok"])
        self.assertTrue(reg.dispatch("echo", {"text": "x"}, confirm=lambda n, a: True)["ok"])


class MacControlTest(unittest.TestCase):
    def test_allowlist_and_no_shell(self):
        self.assertIn("safari", ALLOWED_APPS)
        with mock.patch("tools.mac_control.subprocess.run") as run:
            self.assertEqual(open_app("Safari"), "Opened Safari.")
            run.assert_called_once_with(["open", "-a", "Safari"], check=True, timeout=10)
        with self.assertRaises(ValueError):
            open_app("Terminal; rm -rf /")
        with self.assertRaises(ValueError):
            open_app("SomeRandomApp")


class ErrorClassificationTest(unittest.TestCase):
    def test_kinds(self):
        self.assertEqual(classify_error(Exception("403 API key not valid")).kind, "invalid_key")
        self.assertEqual(classify_error(Exception("429 RESOURCE_EXHAUSTED quota")).kind, "rate_limit")
        self.assertEqual(classify_error(Exception("404 model not found")).kind, "model_not_found")
        self.assertEqual(classify_error(Exception("Connection timeout")).kind, "network")


def _part(text=None, fc=None):
    return SimpleNamespace(text=text, function_call=fc)


class FakeModels:
    """Minimal fake google-genai models client: first reply = function call, second = text."""

    def __init__(self):
        self.calls = 0

    def _chunk(self, parts):
        return SimpleNamespace(candidates=[SimpleNamespace(content=SimpleNamespace(parts=parts))])

    def generate_content_stream(self, model, contents, config):
        self.calls += 1
        if self.calls == 1:
            fc = SimpleNamespace(name="get_system_info", args={})
            yield self._chunk([_part(fc=fc)])
        else:
            yield self._chunk([_part(text="All systems nominal, Sir.")])

    def list(self):
        return [SimpleNamespace(name="models/gemini-3.6-flash"), SimpleNamespace(name="models/gemini-2.5-flash")]


class GeminiProviderTest(unittest.TestCase):
    def test_tool_loop_and_streaming(self):
        decls = [{"name": "get_system_info", "description": "sysinfo", "parameters": {"type": "object", "properties": {}, "required": []}}]
        # _tools_config/_content need the real SDK types; create_provider path uses them.
        # Inject a fake client but still exercise conversion with real google-genai installed.
        provider = GeminiProvider("fake-key", ["gemini-3.6-flash"], decls, client_factory=lambda k: SimpleNamespace(models=FakeModels()))
        seen = []

        def dispatch(name, args):
            seen.append((name, args))
            return {"ok": True, "output": "CPU 10%"}

        events = list(provider.stream_reply(
            [{"role": "user", "parts": [{"text": "system info please"}]}],
            dispatch,
        ))
        texts = "".join(e[1] for e in events if e[0] == "text")
        tools = [e for e in events if e[0] == "tool"]
        self.assertEqual(seen, [("get_system_info", {})])
        self.assertEqual(len(tools), 1)
        self.assertIn("nominal", texts)

    def test_check_connection_lists_models(self):
        provider = GeminiProvider("k", ["gemini-3.6-flash"], [], client_factory=lambda k: SimpleNamespace(models=FakeModels()))
        ok, detail = provider.check_connection()
        self.assertTrue(ok)
        self.assertIn("gemini-3.6-flash", detail)


class DemoProviderTest(unittest.TestCase):
    def test_intents_dispatch_tools(self):
        provider = DemoProvider()
        calls = []

        def dispatch(name, args):
            calls.append((name, args))
            return {"ok": True, "output": f"did {name}"}

        reply = "".join(e[1] for e in provider.stream_reply(
            [{"role": "user", "parts": [{"text": "open Safari"}]}], dispatch) if e[0] == "text")
        self.assertEqual(calls, [("open_app", {"name": "safari"})])
        self.assertIn("did open_app", reply)

    def test_demo_status(self):
        ok, detail = DemoProvider().check_connection()
        self.assertFalse(ok)
        self.assertIn("Demo", detail)

    def test_settings_model_chain_dedupes(self):
        s = Settings(gemini_model="gemini-2.5-flash")
        chain = s.model_chain()
        self.assertEqual(chain[0], "gemini-2.5-flash")
        self.assertEqual(len(chain), len(set(chain)))


if __name__ == "__main__":
    unittest.main()
