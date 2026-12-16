# Browser Agent Site

Updated: 2026-12-16

- **Project:** `browser-agent/` — static, zero-backend website hosting autonomous LLM agents fully in the browser.
- **Run:** serve over HTTP (`python3 -m http.server` in `browser-agent/`), open `index.html`. `file://` won't work (module workers).
- **Engines:** WebLLM 0.2.89 (WebGPU; default Qwen3-0.6B-q4f16), Transformers.js 3.8.1 (WASM; SmolLM2/Qwen2.5 ONNX), direct cloud/local OpenAI-compatible + Anthropic endpoints (keys in `localStorage` only).
- **Agents:** 4 presets + custom (persisted in `localStorage`); shareable via `#agent=` URL hash with optional VFS snapshot.
- **State keys:** `browser_agent_vfs_v1`, `browser_agent_memory_v1`, `browser_agent_todos_v1`, `browser_agent_llm_settings_v1`, `browser_agent_profiles_v1`.
- **Verified 2026-12-16:** headless-browser smoke (0 console errors, tools + mock loop + parser repairs). Model weights not pre-fetched.
