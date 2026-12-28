# JARVIS — Iron Man-inspired AI assistant for macOS

Personal AI assistant with a futuristic HUD: animated arc reactor, live system
dashboard, voice + text chat, long-term SQLite memory, tasks/reminders,
approved-app Mac control, web search, and camera vision. **Selectable AI provider
in Settings**: Google Gemini (official `google-genai` SDK) or **OpenCode Go**
(OpenAI-compatible inference API, e.g. `muse-ember-1.1` — use “Refresh OpenCode Go
models” for the live list). Each provider uses its own key in `.env`.

## Quick start

```sh
cd JARVIS
./setup.sh        # creates .venv, installs deps, prepares .env + database
# add your key: either edit .env  (GEMINI_API_KEY=...)  or use Settings in the app
./run.sh
```

Get a key at https://aistudio.google.com/apikey — it is stored only in the
gitignored `.env` file, never hardcoded or logged.

**No key yet? No problem.** Without a key JARVIS runs in clearly-labelled
*Demo mode*: the full HUD, tools, memory and tasks work offline with canned
responses (try `open Safari`, `check battery`, `remember that my city is
London`, `add task call the bank`). Add a key for real Gemini conversation,
speech-to-text and vision.

## Model configuration

`gemini-2.5-flash` is deprecated (Google now routes it to `gemini-3.5-flash-lite`).
JARVIS defaults to `gemini-3.6-flash` with an automatic fallback chain
(`gemini-3.6-flash → gemini-3.5-flash-lite → gemini-2.5-flash`) and lists live
models at connection-check time. Override with `GEMINI_MODEL=` in `.env`.

## Features

| Area | Implementation |
|---|---|
| Chat | Streaming + tool-calling loop (Gemini or OpenCode Go), conversation history in SQLite |
| Voice out | macOS `say`, configurable voice/rate, interruptible (Stop Voice) |
| Voice in | sounddevice recording → Gemini audio transcription (push-to-talk) |
| Wake word | Optional “Hey JARVIS”: polls 3 s clips via Gemini transcription. **Off by default** — costs API quota per poll; red indicator while active |
| Memory | SQLite key/value facts, search, delete (confirm), clear, JSON export. Sensitive saves always prompt |
| Mac control | Allowlist only (`open -a …`, no shell): Safari, Notes, Calculator, Finder, Mail, Calendar, Photos, Music, Preview, System Settings… + approved folders |
| Web search | DuckDuckGo HTML by default (no key); optional Tavily/Brave via env keys. Results treated as untrusted, links cited |
| Vision | OpenCV capture → Gemini image analysis. Explicit confirm + camera indicator, never silent |
| System | psutil CPU/RAM/disk/battery/network/uptime, 2 s HUD polling |
| Tasks | SQLite tasks + reminders with spoken alerts |
| Quick bar | Frameless top-right command bar (`ui/quick_bar.py`): type or speak commands, see replies without opening the HUD. Shows on wake word, tray double-click, or right-panel button; tray icon in menu bar |
| Screen awareness | `look_at_screen` tool: screenshot → Gemini vision ("what am I doing?"). **Confirmation-gated**, never automatic/silent |
| Daily data | `data/daily/YYYY-MM-DD.md`: conversations, actions, notes, screen observations accumulate daily; `daily_briefing` recaps, `add_daily_note` journals; recent days lightly injected as context |

Wake flow: say “Hey JARVIS” (enable in Settings/right panel) → main window raises, quick bar pops top-right, JARVIS listens and acts — including looking at your screen when asked.

Security: the model can only act through the tool registry
(`tools/registry.py`). Arguments are validated; deleting, camera use and
sensitive saves require your confirmation; there is no arbitrary shell access.

## Commands

```sh
./run.sh                  # launch HUD
./run.sh --check          # config + Gemini + DB + assistant health check
python scripts/check_gemini.py
QT_QPA_PLATFORM=offscreen .venv/bin/python -m unittest discover -s tests
```

Example prompts (Gemini mode): “What’s the weather in London this week?”
(searches + cites), “Remember that my dentist is Dr. Patel”, “Open Notes”,
“What do you see?”, “Add a task to call the bank in 30 minutes”.

## Auto-start at login

```sh
./scripts/install_login_item.sh   # installs LaunchAgent (RunAtLoad) for ~/Applications/JARVIS.app
```
Opens JARVIS at every login/boot (via `open`, so no duplicate windows). Remove with
`launchctl bootout gui/$(id -u)/com.jarvis.assistant && rm ~/Library/LaunchAgents/com.jarvis.assistant.plist`.

## Packaging (optional)

```sh
.venv/bin/pip install pyinstaller
.venv/bin/pyinstaller jarvis.spec   # -> dist/JARVIS.app
```

## Permissions (macOS)

Grant **Microphone** and **Camera** under System Settings → Privacy &
Security when first used. Speech uses the built-in `say` command.

## Project layout

```
main.py                  entry point (--check / --demo)
app/        config.py (env/settings), application.py (wiring)
core/       assistant, conversation, memory, event_bus, daily
providers/  gemini_provider.py (+ offline DemoProvider)
voice/      microphone, speech_to_text, text_to_speech, wake_word
ui/         main_window, reactor, chat_panel, dashboard, settings_panel, quick_bar, styles.qss
tools/      registry, mac_control, system_info, web_search, vision, task_manager, screen
database/   database.py (SQLite)
tests/      unittest suite (no network, no API key needed)
```
