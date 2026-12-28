"""Tool registry: the ONLY path by which the AI can act on this Mac.

Gemini never gets a shell. Every action goes through a registered handler,
arguments are validated, and `sensitive` tools require explicit user
confirmation via the `confirm` callback (deny-by-default when absent).
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field


@dataclass
class Tool:
    name: str
    description: str
    parameters: dict  # JSON-schema-ish: {"type":"object","properties":{...},"required":[...]}
    handler: Callable  # handler(args: dict, confirm: Callable|None) -> str
    sensitive: bool = False


@dataclass
class ToolContext:
    confirm: Callable[[str, dict], bool] | None = None


_TYPE_CHECKS = {
    "string": lambda v: isinstance(v, str),
    "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
    "boolean": lambda v: isinstance(v, bool),
    "array": lambda v: isinstance(v, list),
    "object": lambda v: isinstance(v, dict),
}


class ToolRegistry:
    def __init__(self):
        self._tools: dict[str, Tool] = {}

    def register(self, tool: Tool) -> None:
        self._tools[tool.name] = tool

    def get(self, name: str) -> Tool | None:
        return self._tools.get(name)

    def names(self) -> list[str]:
        return list(self._tools)

    def declarations(self) -> list[dict]:
        return [
            {"name": t.name, "description": t.description, "parameters": t.parameters}
            for t in self._tools.values()
        ]

    def validate(self, tool: Tool, args: dict) -> str | None:
        props = tool.parameters.get("properties", {})
        for req in tool.parameters.get("required", []):
            if req not in args or args[req] in (None, ""):
                return f"Missing required argument: {req}"
        for key, schema in props.items():
            if key in args and args[key] is not None:
                expected = schema.get("type", "string")
                check = _TYPE_CHECKS.get(expected)
                if check and not check(args[key]):
                    return f"Argument '{key}' must be of type {expected}"
                if key in ("name", "app", "title", "query", "key", "value") and isinstance(args[key], str):
                    if len(args[key]) > 500:
                        return f"Argument '{key}' is too long"
        return None

    def dispatch(self, name: str, args: dict | None, confirm: Callable[[str, dict], bool] | None = None) -> dict:
        """Execute a tool. Returns {ok, output|error}. Never raises."""
        tool = self._tools.get(name)
        if tool is None:
            return {"ok": False, "error": f"Unknown tool: {name}"}
        args = args or {}
        err = self.validate(tool, args)
        if err:
            return {"ok": False, "error": err}
        if tool.sensitive:
            if confirm is None or not confirm(name, args):
                return {"ok": False, "error": f"User denied permission for '{name}'."}
        try:
            output = tool.handler(args, confirm)
            return {"ok": True, "output": str(output)}
        except Exception as exc:  # tool failures are data for the model, not crashes
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
