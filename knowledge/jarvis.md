# JARVIS

Updated: 2027-01-01

Personal AI assistant for macOS in this repo under `JARVIS/`. Iron Man-style HUD.

## Install / runtime state
- App bundle: `~/Applications/JARVIS.app` (built via PyInstaller `JARVIS/jarvis.spec`; `/Applications` needs admin). Rebuild: `.venv/bin/pyinstaller jarvis.spec --noconfirm`, copy `dist/JARVIS.app` over.
- Persistent data (frozen app): `~/Library/Application Support/JARVIS/` — `.env` (keys, gitignored), `data/jarvis.db` (SQLite memory/tasks/chat), `data/daily/*.md`.
- Dev run: `cd JARVIS && ./run.sh` (venv `.venv`, Python 3.12). Health: `./run.sh --check`.
- Auto-open at login: LaunchAgent `com.jarvis.assistant` (`~/Library/LaunchAgents/`), installed by `JARVIS/scripts/install_login_item.sh` (launches via `/usr/bin/open`, RunAtLoad). Remove: `launchctl bootout gui/$(id -u)/com.jarvis.assistant`.
- Supervised in omp sessions via o2ctl service `jarvis` (adopt running pid; notices on deliberate restart-quits are expected, not crashes).
- Close window = hide to tray (resident); real quit via tray menu or Cmd-Q.

## AI providers (Settings-selectable, hot-swap)
- Google Gemini: `google-genai` SDK, default model `gemini-3.6-flash` + fallback chain (`providers/gemini_provider.py`). Speech-to-text + vision best here. Key: `GEMINI_API_KEY`.
- OpenCode Go: OpenAI-compatible `https://opencode.ai/inference/go/openai/v1`, default `muse-ember-1.1` (`providers/opencode_provider.py`). Text models; no audio transcription. Key: `OPENCODE_GO_API_KEY`.
- No key for selected provider → offline DemoProvider (tools/memory still work). Selection: `AI_PROVIDER` in `.env`.
- Factory: `app/application.py:build_provider`. Check script: `scripts/check_gemini.py` (provider-aware).

## Features / safety invariants
- Tools only via `tools/registry.py` (validated args, sensitive = confirm dialog: camera, screen look, deletes, sensitive memory saves). No shell for the model; Mac apps via allowlist (`tools/mac_control.py`).
- Wake word "Hey JARVIS": Gemini transcription polling, off unless enabled (quota), red pill indicator; on wake → HUD raises + top-right quick bar + listening.
- Voice Mode screen (`ui/voice_mode.py`, stack page 5): glowing orb + orbital rings, neural matrix/analytics/globe/sensor/shortcuts cards, own input row. Auto-enters when recording starts, exits after reply unless pinned via right-panel "Voice mode" toggle. Close-to-tray keeps him resident meanwhile.
- Daily log `core/daily.py`: turns/actions/notes/vision appended to `data/daily/YYYY-MM-DD.md`; `daily_briefing` tool.
- Tests: `QT_QPA_PLATFORM=offscreen .venv/bin/python -m unittest discover -s tests` (33+, no network/keys needed).
