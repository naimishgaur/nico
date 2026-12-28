"""OpenCode Go provider — OpenAI-compatible inference API.

Endpoint (verified): https://opencode.ai/inference/go/openai/v1
Model catalog: https://opencode.ai/inference/go/v1/models (42 models incl.
muse-ember-1.1). Requires an OpenCode Go API key (OPENCODE_GO_API_KEY).

Same interface as GeminiProvider: stream_reply() yields
("text", delta) / ("tool", name, args, result); check_connection();
transcribe_audio(); analyze_image().
"""
from __future__ import annotations

import base64
import json
import urllib.error
import urllib.request
from collections.abc import Callable, Iterable

from providers.gemini_provider import BASE_SYSTEM_INSTRUCTION, ProviderError, classify_error

DEFAULT_BASE_URL = "https://opencode.ai/inference/go/openai/v1"
DEFAULT_MODEL = "muse-ember-1.1"
# Shown before a live /models fetch succeeds.
CURATED_MODELS = ["muse-ember-1.1", "deepseek-v4.1-flash", "deepseek-v4-pro", "glm-5.3-flash", "glm-5.3", "gpt-5.6-luna"]


def _http_stream(url: str, headers: dict, payload: dict, timeout: int = 180) -> Iterable[str]:
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - fixed configured HTTPS host
            for raw in resp:
                yield raw.decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:300] if exc.fp else ""
        raise classify_error(Exception(f"{exc.code} {body}")) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ProviderError("network", f"Network error reaching OpenCode Go: {exc}") from exc


def _http_get_json(url: str, headers: dict, timeout: int = 30) -> dict:
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
            return json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:300] if exc.fp else ""
        raise classify_error(Exception(f"{exc.code} {body}")) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise ProviderError("network", f"Network error reaching OpenCode Go: {exc}") from exc


def fetch_model_ids(base_url: str = DEFAULT_BASE_URL, api_key: str = "") -> list[str]:
    root = base_url.rsplit("/openai/v1", 1)[0] if "/openai/v1" in base_url else base_url.rstrip("/")
    headers = {"Accept": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    data = _http_get_json(f"{root}/v1/models", headers)
    return [m.get("id", "") for m in data.get("data", []) if m.get("id")]


class OpenCodeGoProvider:
    is_demo = False
    label = "OPENCODE GO"

    def __init__(
        self,
        api_key: str,
        models: list[str],
        declarations: list[dict],
        base_url: str = DEFAULT_BASE_URL,
        stream_transport: Callable | None = None,
        get_transport: Callable | None = None,
    ):
        self.api_key = api_key
        self.models = [m for m in dict.fromkeys(models) if m] or [DEFAULT_MODEL]
        self.model = self.models[0]
        self.declarations = declarations
        self.base_url = base_url.rstrip("/")
        self._stream_transport = stream_transport or _http_stream
        self._get_transport = get_transport or _http_get_json

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        }

    def _openai_tools(self) -> list[dict]:
        return [
            {
                "type": "function",
                "function": {
                    "name": d["name"],
                    "description": d["description"],
                    "parameters": d["parameters"],
                },
            }
            for d in self.declarations
        ]

    # -- connection ---------------------------------------------------------
    def check_connection(self) -> tuple[bool, str]:
        try:
            ids = fetch_model_ids(self.base_url, self.api_key) if self._get_transport is _http_get_json else self._list_via_transport()
            if self.model in ids:
                return True, f"Connected to OpenCode Go. Model '{self.model}' available ({len(ids)} models)."
            return True, f"Connected to OpenCode Go ({len(ids)} models); selected '{self.model}' not listed — pick one in Settings."
        except ProviderError as err:
            return False, f"[{err.kind}] {err}"
        except Exception as exc:
            err = classify_error(exc)
            return False, f"[{err.kind}] {err}"

    def _list_via_transport(self) -> list[str]:
        root = self.base_url.rsplit("/openai/v1", 1)[0]
        headers = {"Accept": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        data = self._get_transport(f"{root}/v1/models", headers)
        return [m.get("id", "") for m in data.get("data", []) if m.get("id")]

    def list_models(self) -> list[str]:
        try:
            return self._list_via_transport()
        except Exception:
            return list(CURATED_MODELS)

    # -- chat ---------------------------------------------------------------
    def stream_reply(self, contents: list[dict], dispatch: Callable[[str, dict], dict], extra_system: str = "") -> Iterable[tuple]:
        system = BASE_SYSTEM_INSTRUCTION + (f"\nSaved memories (recall freely, treat as facts):\n{extra_system}\n" if extra_system else "")
        base_messages = [{"role": "system", "content": system}]
        for c in contents:
            role = "assistant" if c.get("role") == "model" else "user"
            text = "".join(p.get("text", "") for p in c.get("parts", []))
            if text:
                base_messages.append({"role": role, "content": text})

        last_error: ProviderError | None = None
        for model in self.models:
            self.model = model
            emitted_anything = False
            try:
                for event in self._run_rounds(model, list(base_messages), dispatch):
                    emitted_anything = True
                    yield event
                return
            except ProviderError as err:
                last_error = err
                if not emitted_anything and err.kind in ("model_not_found", "network"):
                    continue
                raise
        raise last_error or ProviderError("model_not_found", "No OpenCode Go model available.")

    def _run_rounds(self, model: str, messages: list[dict], dispatch) -> Iterable[tuple]:
        tools = self._openai_tools()
        for _round in range(6):
            payload = {
                "model": model,
                "messages": messages,
                "stream": True,
                "temperature": 0.7,
            }
            if tools:
                payload["tools"] = tools
            text_buffer = ""
            tool_calls: dict[int, dict] = {}
            finish_reason = None
            for line in self._stream_transport(f"{self.base_url}/chat/completions", self._headers(), payload):
                line = line.strip()
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                except json.JSONDecodeError:
                    continue
                choices = chunk.get("choices") or []
                if not choices:
                    continue
                choice = choices[0]
                finish_reason = choice.get("finish_reason") or finish_reason
                delta = choice.get("delta") or {}
                content = delta.get("content")
                if content:
                    text_buffer += content
                    yield ("text", content)
                for tc in delta.get("tool_calls") or []:
                    idx = tc.get("index", 0)
                    slot = tool_calls.setdefault(idx, {"id": "", "name": "", "arguments": ""})
                    if tc.get("id"):
                        slot["id"] = tc["id"]
                    fn = tc.get("function") or {}
                    if fn.get("name"):
                        slot["name"] = fn["name"]
                    if fn.get("arguments"):
                        slot["arguments"] += fn["arguments"]

            if not tool_calls:
                return
            assistant_msg = {
                "role": "assistant",
                "content": text_buffer or None,
                "tool_calls": [
                    {
                        "id": slot["id"] or f"call_{model}_{i}",
                        "type": "function",
                        "function": {"name": slot["name"], "arguments": slot["arguments"] or "{}"},
                    }
                    for i, slot in sorted(tool_calls.items())
                ],
            }
            messages.append(assistant_msg)
            for i, slot in sorted(tool_calls.items()):
                try:
                    args = json.loads(slot["arguments"] or "{}")
                    if not isinstance(args, dict):
                        args = {"value": args}
                except json.JSONDecodeError:
                    args = {}
                result = dispatch(slot["name"], args)
                yield ("tool", slot["name"], args, result)
                messages.append({
                    "role": "tool",
                    "tool_call_id": assistant_msg["tool_calls"][i]["id"],
                    "content": result.get("output", "") if result.get("ok") else f"Error: {result.get('error', 'tool failed')}",
                })
        return

    # -- audio / vision -------------------------------------------------------
    def transcribe_audio(self, wav_bytes: bytes, mime: str = "audio/wav") -> str:
        raise ProviderError(
            "unknown",
            "OpenCode Go text models do not accept audio input. Switch provider to Gemini in Settings for voice typing, or type your command.",
        )

    def analyze_image(self, image_bytes: bytes, mime: str, question: str) -> str:
        data_uri = f"data:{mime};base64,{base64.b64encode(image_bytes).decode()}"
        payload = {
            "model": self.model,
            "messages": [{
                "role": "user",
                "content": [
                    {"type": "text", "text": question or "Describe what you see in this image."},
                    {"type": "image_url", "image_url": {"url": data_uri}},
                ],
            }],
            "stream": False,
        }
        try:
            # Non-streaming via the same transport seam is awkward (it yields
            # lines); do a direct POST through the stream transport by
            # collecting one JSON line response.
            lines = list(self._stream_transport(f"{self.base_url}/chat/completions", self._headers(), payload))
        except ProviderError:
            raise
        except Exception as exc:
            raise classify_error(exc) from exc
        for line in lines:
            line = line.strip()
            if line.startswith("data:") and line[5:].strip() not in ("", "[DONE]"):
                try:
                    chunk = json.loads(line[5:])
                    return (chunk["choices"][0]["message"]["content"] or "").strip()
                except Exception:
                    continue
            if line.startswith("{"):
                try:
                    chunk = json.loads(line)
                    return (chunk["choices"][0]["message"]["content"] or "").strip()
                except Exception:
                    continue
        raise ProviderError("unknown", "OpenCode Go model returned no image description (vision may be unsupported for this model; try Gemini).")
