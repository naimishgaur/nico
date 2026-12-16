# Vervox

**Live:** https://naimishgaur.github.io/nico/browser-agent/

Vervox runs AI agents and open models **100% in your browser** — no server, no uploads. Build your own agent (system prompt + tool allowlist), chat with it, and let it read/write files, run JavaScript in a sandbox worker, fetch live APIs, and preview HTML, all locally.

## Run locally

```bash
cd browser-agent && python3 -m http.server 8811
# open http://localhost:8811
```

Serve over HTTP, not `file://` — module workers don't run from `file://`.

## Models & plans

| Plan | Price | Models |
|---|---|---|
| Starter | free | SmolLM2 135M (CPU/WASM) |
| Basic | $10/mo | SmolLM2 360M (WebGPU) |
| Plus | $20/mo | Qwen3 0.6B (WebGPU) |
| Pro | $30/mo | Basic + Plus models |
| Max | $40/mo | All 7 WebGPU models, incl. Gemma 3 1B, Gemma 2 2B, Hermes 3 3B, Qwen2.5-Coder 1.5B |

Direct-API presets (OpenRouter/OpenAI/Gemini/Anthropic/localhost) work on every plan with your own key. Checkout is demo-only (plan stored in `localStorage`); real billing needs a backend + Stripe.

## Troubleshooting: "the clicks don't work"

If sending a message looks like nothing happens — the composer sits on **"Step 1/6"** forever — the buttons are not broken. The free **SmolLM2-135M** is too small to follow the tool-call protocol and falls into a degenerate loop, streaming repeating tags like `<tool_list><text><text>…`. It looks dead, but it's the model stalling.

Vervox now fails fast instead of hanging:

- A watchdog (`isDegenerateOutput` in `browser-agent/src/agent.js`) detects tag soup / repeated lines when no valid tool call was parsed, and aborts at step 1.
- The composer then shows **"Model too small for this task — upgrade below"**, with a toast pointing you to a bigger model.

What to do instead:

1. **Plus ($20)** or **Max ($40)** in the sidebar Subscription section — Qwen/Gemma WebGPU models handle tools reliably.
2. Or pick a **Direct API** preset and paste your own provider key — no Vervox plan needed.

The 135M Starter model is fine for plain chat; it just can't run tool-using agents.

## Custom domain: vervox.io (pending)

Planned home is **vervox.io** instead of the `github.io` URL. RDAP showed it unregistered on 2026-12-16, but only the owner can buy it (registrar account + payment). Once bought:

1. In the registrar's DNS, add four `A` records for `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, plus a `CNAME` for `www` → `naimishgaur.github.io`.
2. Add a `CNAME` file at the repo root containing `vervox.io`, enable **Enforce HTTPS** in Pages settings.
3. Update canonical/sitemap/IndexNow URLs from `naimishgaur.github.io/nico/browser-agent/` to `https://vervox.io/` in `browser-agent/index.html`, `robots.txt`, and `sitemap.xml`.

Until DNS points here, do not add the CNAME file — Pages would redirect the working `github.io` URL to a domain that resolves nowhere.

## Layout

- `browser-agent/index.html` — ChatGPT-style shell: slim sidebar, centered thread, slide-in canvas
- `browser-agent/src/app.js` — UI wiring, plan gating, pricing modal
- `browser-agent/src/agent.js` — ReAct loop, `<tool_call>` protocol, watchdog
- `browser-agent/src/llm.js` — WebLLM (WebGPU) + Transformers.js (WASM) + direct-API runtimes
- `browser-agent/src/plans.js` — subscription tiers → model access
- `browser-agent/src/tools.js` — VFS, sandbox worker, preview, memory, todos
