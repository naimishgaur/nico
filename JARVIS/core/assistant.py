"""Assistant orchestration: user input -> Gemini (streaming, tools) -> speech.

UI-agnostic: the PySide6 layer runs handle_user_text() on a worker thread and
marshals callbacks through Qt signals. `confirm` (sensitive-action approval)
is injected by the UI; without it, sensitive tools are denied.
"""
from __future__ import annotations

from collections.abc import Callable

from core.conversation import Conversation
from core.event_bus import AssistantState, EventBus
from core.memory import MemoryService, looks_sensitive
from providers.gemini_provider import ProviderError
from voice.text_to_speech import MacSayTTS


class Assistant:
    def __init__(
        self,
        provider,
        registry,
        memory: MemoryService,
        conversation: Conversation,
        tts: MacSayTTS,
        bus: EventBus | None = None,
        daily=None,
    ):
        self.provider = provider
        self.registry = registry
        self.memory = memory
        self.conversation = conversation
        self.tts = tts
        self.daily = daily
        self.bus = bus or EventBus()
        # callbacks (set by UI): on_delta(text_so_far), on_tool(name,args,result)
        self.on_delta: Callable[[str], None] | None = None
        self.on_tool: Callable[[str, dict, dict], None] | None = None
        self.confirm: Callable[[str, dict], bool] | None = None
        self.speak_replies = True

    # -- tool dispatch with sensitive-memory guard -------------------------
    def _dispatch(self, name: str, args: dict) -> dict:
        args = dict(args or {})
        # Second line of defense: sensitive saves always need confirmation,
        # even if the model forgot to set sensitive=true.
        if name == "save_memory":
            blob = f"{args.get('key','')} {args.get('value','')}"
            if args.get("sensitive") or looks_sensitive(blob):
                if self.confirm is None or not self.confirm(name, args):
                    return {"ok": False, "error": "Saving sensitive information was not confirmed by the user."}
        confirm = self.confirm
        return self.registry.dispatch(name, args, confirm=confirm)

    # -- main turn ------------------------------------------------------------
    def handle_user_text(self, text: str) -> str:
        """Run one conversational turn. Returns the full reply text."""
        text = (text or "").strip()
        if not text:
            return ""
        self.conversation.add("user", text)
        self.bus.set_state(AssistantState.THINKING)
        reply_parts: list[str] = []
        try:
            contents = self.conversation.to_gemini_contents()
            # Last user message is in contents; provider streams from history.
            extra = self.memory.context_block()
            if self.daily is not None:
                recent_daily = self.daily.recent(days=2, max_chars=1200)
                if recent_daily.strip():
                    extra += f"\nRecent daily notes (background context):\n{recent_daily}"
            for event in self.provider.stream_reply(contents, self._dispatch, extra_system=extra):
                if event[0] == "text":
                    reply_parts.append(event[1])
                    if self.on_delta:
                        self.on_delta("".join(reply_parts))
                elif event[0] == "tool":
                    _, name, args, result = event
                    if self.on_tool:
                        self.on_tool(name, args, result)
                    self.bus.publish("tool_executed", name, args, result)
                    if self.daily is not None:
                        self.daily.append(f"ran {name} -> {'ok' if result.get('ok') else 'failed'}", kind="action")
            reply = "".join(reply_parts).strip()
        except ProviderError as err:
            self.bus.set_state(AssistantState.OFFLINE if err.kind == "network" else AssistantState.ERROR)
            reply = f"Sir, I lost contact with Gemini ({err.kind}). {err}"
            if self.on_delta:
                self.on_delta(reply)
            self.conversation.add("assistant", reply)
            if self.speak_replies:
                self._speak(reply)
            return reply
        except Exception as exc:  # never crash the UI thread
            self.bus.set_state(AssistantState.ERROR)
            reply = f"Sir, something went wrong: {exc}"
            if self.on_delta:
                self.on_delta(reply)
            self.conversation.add("assistant", reply)
            return reply

        if not reply:
            reply = "I am here, Sir. How may I assist?"
        if self.daily is not None:
            self.daily.log_turn(text, reply)
        self.conversation.add("assistant", reply)
        if self.speak_replies:
            self._speak(reply)
        else:
            self.bus.set_state(AssistantState.IDLE)
        return reply

    def _speak(self, reply: str) -> None:
        self.bus.set_state(AssistantState.SPEAKING)
        started = self.tts.speak(reply)
        if not started:
            self.bus.set_state(AssistantState.IDLE)

    def stop_speaking(self) -> None:
        self.tts.stop()
        if self.bus.state is AssistantState.SPEAKING:
            self.bus.set_state(AssistantState.IDLE)

    # -- voice turn -------------------------------------------------------------
    def handle_audio(self, wav_bytes: bytes) -> str:
        """Transcribe (Gemini) then run a normal text turn."""
        from voice.speech_to_text import transcribe

        self.bus.set_state(AssistantState.LISTENING)
        try:
            text = transcribe(wav_bytes, self.provider)
        except ProviderError as err:
            self.bus.set_state(AssistantState.ERROR)
            return self._error_reply(f"Sir, I couldn't hear that clearly. {err}")
        except Exception as exc:
            self.bus.set_state(AssistantState.ERROR)
            return self._error_reply(f"Sir, transcription failed: {exc}")
        if not text:
            self.bus.set_state(AssistantState.IDLE)
            return self._error_reply("Sir, I didn't catch anything. Please try again.")
        return self.handle_user_text(text)

    def _error_reply(self, reply: str) -> str:
        if self.on_delta:
            self.on_delta(reply)
        self.conversation.add("assistant", reply)
        if self.speak_replies:
            self._speak(reply)
        return reply

    def listen_and_reply(self, wav_bytes: bytes) -> str:
        return self.handle_audio(wav_bytes)

    def new_chat(self) -> None:
        self.conversation.clear()
        self.bus.set_state(AssistantState.IDLE)
