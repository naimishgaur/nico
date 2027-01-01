"""Application wiring: settings -> database -> tools -> provider -> assistant."""
from __future__ import annotations

from app.config import Settings, load_settings
from core.assistant import Assistant
from core.conversation import Conversation
from core.memory import MemoryService
from database.database import Database
from providers.gemini_provider import DemoProvider, GeminiProvider
from providers.opencode_provider import OpenCodeGoProvider
from core.daily import DailyLog
from tools.mac_control import open_app, open_folder
from tools.registry import Tool, ToolRegistry
from tools.screen import capture_screen_png
from tools.system_info import describe_system
from tools.task_manager import TaskManager
from tools.vision import capture_photo
from tools.web_search import search_web
from voice.text_to_speech import MacSayTTS


def _str_prop(desc: str) -> dict:
    return {"type": "string", "description": desc}


def build_registry(db: Database, memory: MemoryService, tasks: TaskManager, provider_holder: dict, daily: DailyLog | None = None) -> ToolRegistry:
    reg = ToolRegistry()

    def _open_app(args, confirm):
        return open_app(args["name"])

    def _open_folder(args, confirm):
        return open_folder(args["name"])

    def _save_memory(args, confirm):
        # Sensitive confirmation handled in Assistant._dispatch (second guard).
        saved = memory.remember(args["key"], args["value"], args.get("category", "fact"))
        return f"Saved memory '{saved['key']}': {saved['value']}"

    def _recall_memory(args, confirm):
        row = memory.recall(args["key"])
        return f"{row['key']}: {row['value']}" if row else f"No memory saved under '{args['key']}'."

    def _search_memory(args, confirm):
        rows = memory.search(args["query"])
        if not rows:
            return f"No memories matching '{args['query']}'."
        return "\n".join(f"- {r['key']}: {r['value']}" for r in rows)

    def _forget_memory(args, confirm):
        return f"Forgot '{args['key']}'." if memory.forget(args["key"]) else f"No memory under '{args['key']}'."

    def _look(args, confirm):
        question = args.get("question", "What do you see?")
        image = capture_photo()
        provider = provider_holder.get("provider")
        if provider is None:
            return "Vision provider not ready."
        return provider.analyze_image(image, "image/jpeg", question)

    def _look_screen(args, confirm):
        question = args.get("question", "What is the user doing on screen?")
        image = capture_screen_png()
        provider = provider_holder.get("provider")
        if provider is None:
            return "Vision provider not ready."
        desc = provider.analyze_image(
            image, "image/png",
            question + " Answer concisely, as JARVIS briefing Sir on what he is doing.",
        )
        if daily is not None:
            daily.append(f"screen look: {desc[:200]}", kind="vision")
        return desc

    def _daily_note(args, confirm):
        path = daily.append(args["text"], kind="note") if daily is not None else None
        return f"Added to daily log ({path.name if path else 'unavailable'}): {args['text']}"

    def _daily_briefing(args, confirm):
        return daily.briefing() if daily is not None else "Daily log unavailable."

    def _create_task(args, confirm):
        due = args.get("due_in_minutes")
        task = tasks.create(args["title"], int(due) if due is not None else None)
        return f"Task #{task['id']} created: {task['title']}" + (f", due {task['due_at']}" if task.get("due_at") else "")

    def _list_tasks(args, confirm):
        return TaskManager.format_tasks(tasks.list(include_done=bool(args.get("include_done", False))))

    def _complete_task(args, confirm):
        done = tasks.complete(int(args["task_id"]))
        return f"Completed task #{done['id']}: {done['title']}" if done else "Task not found."

    def _delete_task(args, confirm):
        return f"Deleted task #{args['task_id']}." if tasks.delete(int(args["task_id"])) else "Task not found."

    reg.register(Tool("open_app", "Open an approved macOS application by name (e.g. Safari, Notes, Calculator, Finder).",
                      {"type": "object", "properties": {"name": _str_prop("Application name")}, "required": ["name"]}, _open_app))
    reg.register(Tool("open_folder", "Open an approved folder (Downloads, Documents, Desktop, Pictures, Music, Home).",
                      {"type": "object", "properties": {"name": _str_prop("Folder name")}, "required": ["name"]}, _open_folder))
    reg.register(Tool("get_system_info", "Get live CPU, RAM, disk, battery, network and uptime information.",
                      {"type": "object", "properties": {}}, lambda a, c: describe_system()))
    reg.register(Tool("save_memory", "Save a fact/preference to long-term memory. Set sensitive=true for personal secrets so the user can confirm.",
                      {"type": "object", "properties": {
                          "key": _str_prop("Short snake_case key, e.g. favorite_editor"),
                          "value": _str_prop("The fact to remember"),
                          "category": _str_prop("fact, preference, or person"),
                          "sensitive": {"type": "boolean", "description": "True if sensitive; requires user confirmation"},
                      }, "required": ["key", "value"]}, _save_memory))
    reg.register(Tool("recall_memory", "Recall a saved memory by key.",
                      {"type": "object", "properties": {"key": _str_prop("Memory key")}, "required": ["key"]}, _recall_memory))
    reg.register(Tool("search_memory", "Search saved memories by keyword.",
                      {"type": "object", "properties": {"query": _str_prop("Search text")}, "required": ["query"]}, _search_memory))
    reg.register(Tool("forget_memory", "Delete a saved memory. Requires user confirmation.",
                      {"type": "object", "properties": {"key": _str_prop("Memory key")}, "required": ["key"]}, _forget_memory, sensitive=True))
    reg.register(Tool("web_search", "Search the web for current information. Returns titles, snippets and source links.",
                      {"type": "object", "properties": {"query": _str_prop("Search query")}, "required": ["query"]}, lambda a, c: search_web(a["query"])))
    reg.register(Tool("look_at_camera", "Capture a photo with the camera and answer a visual question about it. Requires user confirmation; camera indicator lights while active.",
                      {"type": "object", "properties": {"question": _str_prop("Question about the image")}, "required": ["question"]}, _look, sensitive=True))
    reg.register(Tool("look_at_screen", "Capture a screenshot of the current screen and answer a question about what is happening on it (e.g. what the user is doing). Requires user confirmation. Use when Sir asks what he is doing or what is on screen.",
                      {"type": "object", "properties": {"question": _str_prop("Question about the screen")}, "required": ["question"]}, _look_screen, sensitive=True))
    reg.register(Tool("add_daily_note", "Append a dated note to today's daily log (data/daily). Use when Sir asks to note/journal/list something for today.",
                      {"type": "object", "properties": {"text": _str_prop("Note text")}, "required": ["text"]}, _daily_note))
    reg.register(Tool("daily_briefing", "Return today's daily log (falling back to recent days): conversations, actions, notes and any screen observations. Use for 'recap my day' / 'what did I do today' / briefing requests.",
                      {"type": "object", "properties": {}}, _daily_briefing))
    reg.register(Tool("create_task", "Create a task, optionally with a reminder due_in_minutes from now.",
                      {"type": "object", "properties": {
                          "title": _str_prop("Task title"),
                          "due_in_minutes": {"type": "integer", "description": "Minutes until due/reminder (optional)"},
                      }, "required": ["title"]}, _create_task))
    reg.register(Tool("list_tasks", "List pending tasks (include_done=true for all).",
                      {"type": "object", "properties": {"include_done": {"type": "boolean", "description": "Include completed tasks"}}, "required": []}, _list_tasks))
    reg.register(Tool("complete_task", "Mark a task complete by id.",
                      {"type": "object", "properties": {"task_id": {"type": "integer", "description": "Task id"}}, "required": ["task_id"]}, _complete_task))
    reg.register(Tool("delete_task", "Delete a task by id. Requires user confirmation.",
                      {"type": "object", "properties": {"task_id": {"type": "integer", "description": "Task id"}}, "required": ["task_id"]}, _delete_task, sensitive=True))
    return reg


def build_provider(settings: Settings, declarations: list[dict]):
    """Create the configured AI provider (Gemini / OpenCode Go / demo fallback)."""
    if settings.ai_provider == "opencode-go" and settings.opencode_api_key:
        return OpenCodeGoProvider(
            settings.opencode_api_key,
            settings.opencode_model_chain(),
            declarations,
            base_url=settings.opencode_base_url,
        )
    if settings.ai_provider != "opencode-go" and settings.gemini_api_key:
        return GeminiProvider(settings.gemini_api_key, settings.model_chain(), declarations)
    return DemoProvider(declarations)


class JarvisApp:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.db = Database(settings.db_path)
        self.memory = MemoryService(self.db)
        self.tasks = TaskManager(self.db)
        self.conversation = Conversation(self.db)
        self.tts = MacSayTTS(voice=settings.tts_voice, rate=settings.tts_rate, enabled=settings.tts_enabled)
        self.daily = DailyLog(settings.data_dir)
        self.provider_holder: dict = {}
        self.registry = build_registry(self.db, self.memory, self.tasks, self.provider_holder, daily=self.daily)
        self.provider = self.rebuild_provider()
        self.assistant = Assistant(self.provider, self.registry, self.memory, self.conversation, self.tts, daily=self.daily)

    def rebuild_provider(self):
        """(Re)create the AI provider from current settings. Used on Settings save."""
        provider = build_provider(self.settings, self.registry.declarations())
        self.provider = provider
        self.provider_holder["provider"] = provider
        if hasattr(self, "assistant"):
            self.assistant.provider = provider
        return provider

    def check_connection(self) -> tuple[bool, str]:
        return self.provider.check_connection()

    def close(self) -> None:
        self.tts.stop()
        self.db.close()


def create_app(settings: Settings | None = None) -> JarvisApp:
    return JarvisApp(settings or load_settings())
