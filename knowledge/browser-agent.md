# Vervox (browser-agent/)

Updated: 2026-12-16

- **Project:** `browser-agent/` — static, zero-backend website hosting autonomous LLM agents fully in the browser.
- **Live:** https://naimishgaur.github.io/nico/browser-agent/ (GitHub Pages, main branch; repo made public 2026-12-16).
- **Run:** serve over HTTP (`python3 -m http.server` in `browser-agent/`), open `index.html`. `file://` won't work (module workers).
- **Engines:** WebLLM 0.2.89 (WebGPU; default Qwen3-0.6B-q4f16), Transformers.js 3.8.1 (WASM; SmolLM2/Qwen2.5 ONNX), direct cloud/local OpenAI-compatible + Anthropic endpoints (keys in `localStorage` only).
- **Agents:** user-created only, no presets (first run = "Build your first agent" onboarding + Starter template); persisted in `localStorage`; shareable via `#agent=` URL hash with optional VFS snapshot.
- **State keys:** `browser_agent_vfs_v1`, `browser_agent_memory_v1`, `browser_agent_todos_v1`, `browser_agent_llm_settings_v1`, `browser_agent_profiles_v1`, `browser_agent_conversations_v1`.
- **UI (2026-12-16 restyle):** ChatGPT-like — slim sidebar (new chat, agents, chat history, engine `<details>`), centered thread + greeting + pill composer, header model picker, slide-in canvas for preview/files/activity.
- **Plans (demo billing):** `src/plans.js` — Starter free (135M CPU), Basic $10 (SmolLM2-360M WebGPU), Plus $20 (Qwen3-0.6B), Pro $30 (both), Max $40 (7 WebGPU incl. Gemma 3 1B + Gemma 2 2B); cloud presets never gated. Plan in `vervox_plan_v1`; two-click demo checkout, no real charges. Stripe = replace `savePlan` + add backend.
- **Gemma:** WebLLM 0.2.89 prebuilt IDs verified at runtime (`gemma3-1b-it-q4f16_1-MLC`, `gemma-2-2b-it-q4f16_1-MLC`, ungated mlc-ai mirrors). In `llm.js` catalog, Max plan only.
- **Watchdog:** tiny models loop on tool syntax — `isDegenerateOutput` in `agent.js` aborts step 1 with `degenerate: true`; app.js toasts "try Plus/Max or an API key model". Free 135M is chat-only in practice.
- **Verified 2026-12-16:** headless-browser smoke (0 console errors, tools + mock loop + parser repairs + watchdog cases). Model weights not pre-fetched.
- **Terminal view (2026-12-17, `015409c`):** header `❯_` toggle (`#termToggleBtn`) swaps chat timeline/composer for a shell-like panel (`#terminalView`, `main.term-mode`). Same `runAgentLoop` callbacks also print terminal lines: prompt echo (`name@vervox:~$`), step banners, streamed text, `→ tool(args)`, `✓/✗ tool · ms` + truncated output, final done/stopped line. Input line runs goals via `runUserGoal(promptText)`; `clear` resets output. Chat remains source of truth (terminal is a live mirror, not persisted). Close via header toggle or in-terminal `✕ Chat` (`#termCloseBtn`); header title/picker shrink at narrow widths.
- **Account/Settings + test unlock (2026-12-17, `0342559`):** sidebar Account group (`#accountBtn`/`#settingsBtn`) opens local-only panels. Account stored at `vervox_account_v1` `{name,email,defaultSteps}` (no server/password); Settings edits those + clear-all-local-data. **Test unlock ON by default** (`vervox_test_unlock_v1` in `plans.js`): `loadPlanId()`→`max`, `isModelAllowed`→true, no 🔒 labels. Toggling off restores the pre-unlock plan stashed at `vervox_plan_before_unlock_v1`. Verified in browser: Max badge, 0/15 options disabled, save→sidebar badge, off→Basic restored (9 disabled), on→Max.
