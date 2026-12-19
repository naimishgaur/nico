const WEBLLM_CDN = "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.min.js";
const LLM_SETTINGS_KEY = "browser_agent_llm_settings_v1";

export const WEBLLM_MODELS = [
  {
    id: "Qwen3-0.6B-q4f16_1-MLC",
    label: "Qwen3 0.6B (q4f16)",
    size: "~420 MB",
    badge: "Fast + Reasoning",
  },
  {
    id: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC",
    label: "Qwen2.5 Coder 1.5B (q4f16)",
    size: "~1.0 GB",
    badge: "Code & UI Builder",
  },
  {
    id: "Qwen3-1.7B-q4f16_1-MLC",
    label: "Qwen3 1.7B (q4f16)",
    size: "~1.1 GB",
    badge: "Strong Multi-Step",
  },
  {
    id: "Hermes-3-Llama-3.2-3B-q4f16_1-MLC",
    label: "Hermes 3 Llama 3.2 3B (q4f16)",
    size: "~1.9 GB",
    badge: "Tool Specialist",
  },
  {
    id: "SmolLM2-360M-Instruct-q4f16_1-MLC",
    label: "SmolLM2 360M (q4f16)",
    size: "~250 MB",
    badge: "Ultra-Light",
  },
  {
    id: "gemma3-1b-it-q4f16_1-MLC",
    label: "Gemma 3 1B (q4f16)",
    size: "~710 MB",
    badge: "Google · Efficient",
  },
  {
    id: "gemma-2-2b-it-q4f16_1-MLC",
    label: "Gemma 2 2B (q4f16)",
    size: "~1.2 GB",
    badge: "Google · Strong",
  },
  {
    id: "TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC",
    label: "TinyLlama 1.1B (q4f16)",
    size: "~750 MB",
    badge: "Featherweight Chat",
  },
  {
    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    label: "Llama 3.2 1B (q4f16)",
    size: "~780 MB",
    badge: "Meta · Tiny Llama",
  },
  {
    id: "SmolLM2-1.7B-Instruct-q4f16_1-MLC",
    label: "SmolLM2 1.7B (q4f16)",
    size: "~1.1 GB",
    badge: "Strong Small",
  },
  {
    id: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
    label: "Qwen2.5 3B (q4f16)",
    size: "~1.9 GB",
    badge: "Balanced All-Rounder",
  },
  {
    id: "Qwen3-4B-q4f16_1-MLC",
    label: "Qwen3 4B (q4f16)",
    size: "~2.5 GB",
    badge: "Frontier Small",
  },
  {
    id: "Phi-3.5-mini-instruct-q4f16_1-MLC",
    label: "Phi-3.5 Mini (q4f16)",
    size: "~2.4 GB",
    badge: "Microsoft · Reasoning",
  },
  {
    id: "Mistral-7B-Instruct-v0.3-q4f16_1-MLC",
    label: "Mistral 7B v0.3 (q4f16)",
    size: "~4.1 GB",
    badge: "Mistral · 7B Class",
  },
  {
    id: "Hermes-3-Llama-3.1-8B-q4f16_1-MLC",
    label: "Hermes 3 Llama 3.1 8B (q4f16)",
    size: "~4.9 GB",
    badge: "Tool Specialist · 8B",
  },
];

export const TRANSFORMERS_MODELS = [
  {
    id: "onnx-community/SmolLM2-135M-Instruct-ONNX",
    label: "SmolLM2 135M ONNX (q4)",
    size: "~95 MB",
    badge: "Instant CPU/WASM",
  },
  {
    id: "HuggingFaceTB/SmolLM2-360M-Instruct",
    label: "SmolLM2 360M ONNX (q4)",
    size: "~230 MB",
    badge: "Balanced CPU/WASM",
  },
  {
    id: "onnx-community/Qwen2.5-0.5B-Instruct",
    label: "Qwen2.5 0.5B ONNX (q4)",
    size: "~360 MB",
    badge: "Best WASM Tool Use",
  },
  {
    id: "onnx-community/Qwen2.5-1.5B-Instruct",
    label: "Qwen2.5 1.5B ONNX (q4)",
    size: "~1.0 GB",
    badge: "Bigger WASM · Offline",
  },
  {
    id: "HuggingFaceTB/SmolLM2-1.7B-Instruct",
    label: "SmolLM2 1.7B ONNX (q4)",
    size: "~1.1 GB",
    badge: "Strong CPU/WASM",
  },
  {
    id: "onnx-community/Qwen3-1.7B-ONNX",
    label: "Qwen3 1.7B ONNX (q4)",
    size: "~1.1 GB",
    badge: "Reasoning · CPU/WASM",
  },
];

export const CLOUD_PRESETS = {
  pollinations: {
    label: "Pollinations — free, no key (their server)",
    baseUrl: "https://text.pollinations.ai/openai",
    defaultModel: "openai-fast",
    protocol: "openai",
    needsKey: false,
  },
  openrouter: {
    label: "OpenRouter (Browser CORS)",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    protocol: "openai",
    needsKey: true,
  },
  openai: {
    label: "OpenAI API",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    protocol: "openai",
    needsKey: true,
  },
  gemini: {
    label: "Google Gemini (OpenAI-compat)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    protocol: "openai",
    needsKey: true,
  },
  anthropic: {
    label: "Anthropic Direct Browser",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-20250514",
    protocol: "anthropic",
    needsKey: true,
  },
  localhost: {
    label: "Local Server (LM Studio / Ollama / llama.cpp)",
    baseUrl: "http://localhost:1234/v1",
    defaultModel: "local-model",
    protocol: "openai",
    needsKey: false,
  },
};

export async function probeWebGPU() {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return { supported: false, reason: "navigator.gpu unavailable" };
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      return { supported: false, reason: "No WebGPU adapter available" };
    }
    const hasF16 = adapter.features.has("shader-f16");
    const info = adapter.info || {};
    const vendor = [info.vendor, info.architecture, info.description]
      .filter(Boolean)
      .join(" · ");
    return {
      supported: true,
      hasF16,
      vendor: vendor || "WebGPU Ready",
    };
  } catch (err) {
    return { supported: false, reason: err?.message || "WebGPU probe failed" };
  }
}

export class BrowserLLMRuntime {
  constructor({ onStatus, onProgress }) {
    this.onStatus = onStatus || (() => {});
    this.onProgress = onProgress || (() => {});

    this.webllmMod = null;
    this.webllmEngine = null;
    this.webllmWorker = null;
    this.loadedWebLLMModel = null;

    this.tfWorker = null;
    this.loadedTfModel = null;
    this.tfReqCounter = 0;
    this.tfPending = new Map();

    this.activeAbort = null;
    this.settings = this._loadSettings();
  }

  _loadSettings() {
    const defaults = {
      backend: "cloud", // server-side inference only (local backends no longer offered)
      webllmModel: WEBLLM_MODELS[0].id,
      transformersModel: TRANSFORMERS_MODELS[0].id,
      transformersDevice: "wasm",
      cloudPreset: "openrouter",
      cloudBaseUrl: CLOUD_PRESETS.openrouter.baseUrl,
      cloudModel: CLOUD_PRESETS.openrouter.defaultModel,
      cloudProtocol: "openai",
      cloudApiKey: "",
    };
    try {
      const raw = localStorage.getItem(LLM_SETTINGS_KEY);
      if (raw) {
        const merged = { ...defaults, ...JSON.parse(raw) };
        // Server-side inference only: migrate any saved local backend to cloud.
        if (merged.backend !== "cloud") {
          merged.backend = "cloud";
          if (!merged.cloudApiKey) {
            merged.cloudPreset = "openrouter";
            merged.cloudBaseUrl = CLOUD_PRESETS.openrouter.baseUrl;
            merged.cloudModel = CLOUD_PRESETS.openrouter.defaultModel;
            merged.cloudProtocol = "openai";
          }
        }
        return merged;
      }
    } catch {
      // Ignore
    }
    return defaults;
  }

  saveSettings(patch = {}) {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(LLM_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore
    }
    return this.settings;
  }

  async _ensureWebLLMModule() {
    if (!this.webllmMod) {
      this.webllmMod = await import(WEBLLM_CDN);
    }
    return this.webllmMod;
  }

  async isWebLLMModelCached(modelId) {
    try {
      const mod = await this._ensureWebLLMModule();
      return await mod.hasModelInCache(modelId);
    } catch {
      return false;
    }
  }

  async clearBrowserModelCache(modelId = null) {
    // Clear WebLLM model cache + Transformers.js CacheStorage entries
    let cleared = [];
    try {
      if (modelId && this.webllmMod) {
        await this.webllmMod.deleteModelAllInfoInCache(modelId);
        cleared.push(modelId);
      }
    } catch {
      // Continue to CacheStorage sweep
    }
    if (typeof caches !== "undefined") {
      const keys = await caches.keys();
      for (const key of keys) {
        if (/webllm|transformers|onnx|mlc/i.test(key)) {
          await caches.delete(key);
          cleared.push(`cache:${key}`);
        }
      }
    }
    if (this.webllmWorker) {
      this.webllmWorker.terminate();
      this.webllmWorker = null;
      this.webllmEngine = null;
      this.loadedWebLLMModel = null;
    }
    if (this.tfWorker) {
      this.tfWorker.terminate();
      this.tfWorker = null;
      this.loadedTfModel = null;
    }
    this.onStatus({ state: "idle", label: "Model cache cleared" });
    return cleared;
  }

  isReady() {
    const b = this.settings.backend;
    if (b === "webllm") return this.loadedWebLLMModel === this.settings.webllmModel && !!this.webllmEngine;
    if (b === "transformers") return this.loadedTfModel === `${this.settings.transformersModel}::${this.settings.transformersDevice}`;
    if (b === "cloud") {
      const needsKey = this.settings.cloudPreset !== "localhost" && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(this.settings.cloudBaseUrl);
      return !needsKey || Boolean(this.settings.cloudApiKey?.trim());
    }
    return false;
  }

  getActiveModelLabel() {
    const s = this.settings;
    if (s.backend === "webllm") return `WebGPU · ${s.webllmModel.replace(/-q4f\d+_1-MLC$/, "")}`;
    if (s.backend === "transformers") return `WASM · ${s.transformersModel.split("/").pop()}`;
    return `API · ${s.cloudModel}`;
  }

  async loadActiveModel() {
    const s = this.settings;
    if (s.backend === "webllm") {
      return this._loadWebLLM(s.webllmModel);
    }
    if (s.backend === "transformers") {
      return this._loadTransformers(s.transformersModel, s.transformersDevice);
    }
    // Cloud requires no weight download
    this.onStatus({
      state: "ready",
      label: `Ready (${s.cloudModel})`,
    });
    return true;
  }

  async _loadWebLLM(modelId) {
    if (this.webllmEngine && this.loadedWebLLMModel === modelId) {
      this.onStatus({ state: "ready", label: `Loaded ${modelId}` });
      return true;
    }

    const gpu = await probeWebGPU();
    if (!gpu.supported) {
      throw new Error(
        `WebGPU is not available (${gpu.reason}). Switch Engine to "In-Browser CPU/WASM (Transformers.js)" or "Direct Cloud/Local API".`
      );
    }

    let actualModelId = modelId;
    if (!gpu.hasF16 && actualModelId.includes("q4f16_1")) {
      actualModelId = actualModelId.replace("q4f16_1", "q4f32_1");
    }

    this.onStatus({ state: "loading", label: `Initializing WebGPU for ${actualModelId}...` });
    const mod = await this._ensureWebLLMModule();

    if (this.webllmWorker) {
      this.webllmWorker.terminate();
      this.webllmWorker = null;
      this.webllmEngine = null;
    }

    this.webllmWorker = new Worker(new URL("./webllm-worker.js", import.meta.url), {
      type: "module",
    });

    this.webllmEngine = await mod.CreateWebWorkerMLCEngine(this.webllmWorker, actualModelId, {
      initProgressCallback: (report) => {
        const pct = Math.round((report.progress || 0) * 100);
        this.onProgress({
          percent: pct,
          text: report.text || `Loading ${actualModelId} (${pct}%)`,
        });
      },
    });

    this.loadedWebLLMModel = modelId;
    this.onProgress({ percent: 100, text: `${actualModelId} ready on WebGPU` });
    this.onStatus({ state: "ready", label: `WebGPU Ready · ${actualModelId.replace(/-q4f\d+_1-MLC$/, "")}` });
    return true;
  }

  _ensureTfWorker() {
    if (!this.tfWorker) {
      this.tfWorker = new Worker(new URL("./transformers-worker.js", import.meta.url), {
        type: "module",
      });
      this.tfWorker.onmessage = (event) => {
        const msg = event.data;
        if (!msg || !msg.id) return;
        const pending = this.tfPending.get(msg.id);
        if (!pending) return;

        if (msg.type === "progress") {
          const pct = msg.progress !== null ? Math.round(msg.progress) : null;
          this.onProgress({
            percent: pct ?? 35,
            text: `${msg.status}: ${msg.file || "ONNX weights"}${pct !== null ? ` (${pct}%)` : ""}`,
          });
        } else if (msg.type === "loaded") {
          this.tfPending.delete(msg.id);
          pending.resolve(msg);
        } else if (msg.type === "token") {
          pending.onToken?.(msg.delta);
        } else if (msg.type === "replace") {
          pending.onReplace?.(msg.text);
        } else if (msg.type === "done") {
          this.tfPending.delete(msg.id);
          pending.resolve(msg);
        } else if (msg.type === "error") {
          this.tfPending.delete(msg.id);
          pending.reject(new Error(msg.error));
        }
      };
    }
    return this.tfWorker;
  }

  async _loadTransformers(modelId, device = "wasm") {
    const key = `${modelId}::${device}`;
    if (this.loadedTfModel === key && this.tfWorker) {
      this.onStatus({ state: "ready", label: `WASM Ready · ${modelId.split("/").pop()}` });
      return true;
    }

    this.onStatus({ state: "loading", label: `Loading ${modelId.split("/").pop()} (${device.toUpperCase()})...` });
    const worker = this._ensureTfWorker();
    const id = `tf_load_${++this.tfReqCounter}`;

    await new Promise((resolve, reject) => {
      this.tfPending.set(id, { resolve, reject });
      worker.postMessage({
        type: "load",
        id,
        modelId,
        device,
        dtype: "q4",
      });
    });

    this.loadedTfModel = key;
    this.onProgress({ percent: 100, text: `${modelId.split("/").pop()} ready (${device.toUpperCase()})` });
    this.onStatus({ state: "ready", label: `${device.toUpperCase()} Ready · ${modelId.split("/").pop()}` });
    return true;
  }

  abort() {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
    if (this.webllmEngine) {
      try {
        this.webllmEngine.interruptGenerate();
      } catch {
        // Ignore
      }
    }
    if (this.tfWorker) {
      this.tfWorker.postMessage({ type: "abort" });
    }
  }

  /**
   * Unified streaming chat completion across WebLLM, Transformers.js, OpenAI-compatible, and Anthropic.
   * Returns { content, toolCalls, stats }
   */
  async streamChat({
    messages,
    tools = null,
    temperature = 0.3,
    maxTokens = 1024,
    signal = null,
    onDelta = () => {},
  }) {
    const backend = this.settings.backend;

    if (backend === "webllm") {
      await this._loadWebLLM(this.settings.webllmModel);
      return this._streamWebLLM({ messages, temperature, maxTokens, signal, onDelta });
    }

    if (backend === "transformers") {
      await this._loadTransformers(this.settings.transformersModel, this.settings.transformersDevice);
      return this._streamTransformers({ messages, temperature, maxTokens, signal, onDelta });
    }

    return this._streamCloud({ messages, tools, temperature, maxTokens, signal, onDelta });
  }

  async _streamWebLLM({ messages, temperature, maxTokens, signal, onDelta }) {
    let fullText = "";
    let tokenCount = 0;
    const t0 = performance.now();

    const chunks = await this.webllmEngine.chat.completions.create({
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
      stop: ["<tool_result>"],
    });

    for await (const chunk of chunks) {
      if (signal?.aborted) {
        await this.webllmEngine.interruptGenerate();
        break;
      }
      const delta = chunk.choices?.[0]?.delta?.content || "";
      if (!delta) continue;
      tokenCount += 1;
      fullText += delta;

      const closeIdx = fullText.indexOf("</tool_call>");
      if (closeIdx !== -1) {
        fullText = fullText.slice(0, closeIdx + "</tool_call>".length);
        onDelta({ fullText, delta });
        await this.webllmEngine.interruptGenerate();
        break;
      }

      onDelta({ fullText, delta });
    }

    const elapsedSec = Math.max((performance.now() - t0) / 1000, 0.001);
    return {
      content: fullText,
      toolCalls: [],
      stats: {
        tokens: tokenCount,
        tokPerSec: +(tokenCount / elapsedSec).toFixed(1),
        elapsedMs: Math.round(elapsedSec * 1000),
      },
    };
  }

  async _streamTransformers({ messages, temperature, maxTokens, signal, onDelta }) {
    const worker = this._ensureTfWorker();
    const id = `tf_gen_${++this.tfReqCounter}`;
    let fullText = "";

    const abortHandler = () => worker.postMessage({ type: "abort" });
    signal?.addEventListener("abort", abortHandler, { once: true });

    try {
      const doneMsg = await new Promise((resolve, reject) => {
        this.tfPending.set(id, {
          resolve,
          reject,
          onToken: (delta) => {
            fullText += delta;
            onDelta({ fullText, delta });
          },
          onReplace: (replaced) => {
            fullText = replaced;
            onDelta({ fullText, delta: "" });
          },
        });
        worker.postMessage({
          type: "generate",
          id,
          messages,
          maxNewTokens: Math.min(maxTokens, 768),
          temperature,
        });
      });

      return {
        content: doneMsg.text ?? fullText,
        toolCalls: [],
        stats: doneMsg.stats || null,
      };
    } finally {
      signal?.removeEventListener("abort", abortHandler);
    }
  }

  async _streamCloud({ messages, tools, temperature, maxTokens, signal, onDelta }) {
    const s = this.settings;
    const baseUrl = String(s.cloudBaseUrl || "").replace(/\/+$/, "");
    const apiKey = String(s.cloudApiKey || "").trim();
    const protocol = s.cloudProtocol === "anthropic" || baseUrl.includes("api.anthropic.com")
      ? "anthropic"
      : "openai";

    const controller = new AbortController();
    this.activeAbort = controller;
    const forwardAbort = () => controller.abort();
    signal?.addEventListener("abort", forwardAbort, { once: true });

    const t0 = performance.now();
    let tokenCount = 0;

    try {
      if (protocol === "anthropic") {
        return await this._streamAnthropic({
          baseUrl,
          apiKey,
          model: s.cloudModel,
          messages,
          tools,
          temperature,
          maxTokens,
          signal: controller.signal,
          onDelta,
          t0,
        });
      }

      const headers = { "Content-Type": "application/json" };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      if (baseUrl.includes("openrouter.ai")) {
        headers["HTTP-Referer"] = window.location.origin || "http://localhost";
        headers["X-Title"] = "Browser Agent Host";
      }

      const body = {
        model: s.cloudModel,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: true,
      };
      if (tools && tools.length > 0) {
        body.tools = tools;
      }
      // Route to the fastest available provider replica (OpenRouter only;
      // other providers ignore/reject unknown fields, so gate on baseUrl).
      if ((s.cloudBaseUrl || "").includes("openrouter.ai")) {
        body.provider = { sort: "throughput" };
      }

      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errBody = await resp.text();
        throw new Error(`HTTP ${resp.status}: ${errBody.slice(0, 400)}`);
      }

      let fullText = "";
      const toolCallsByIdx = new Map();

      await readSSE(resp.body, (dataStr) => {
        if (dataStr === "[DONE]") return;
        let parsed;
        try {
          parsed = JSON.parse(dataStr);
        } catch {
          return;
        }
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) return;

        if (delta.reasoning_content || delta.reasoning) {
          const rChunk = delta.reasoning_content || delta.reasoning;
          if (!fullText.startsWith("<think>")) fullText = "<think>" + fullText;
          fullText += rChunk;
          tokenCount += 1;
          onDelta({ fullText, delta: rChunk });
        }

        if (delta.content) {
          if (fullText.startsWith("<think>") && !fullText.includes("</think>")) {
            fullText += "</think>\n";
          }
          fullText += delta.content;
          tokenCount += 1;
          onDelta({ fullText, delta: delta.content });
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const prev = toolCallsByIdx.get(idx) || {
              id: tc.id || `call_${idx}_${Date.now()}`,
              name: "",
              argumentsRaw: "",
            };
            if (tc.id) prev.id = tc.id;
            if (tc.function?.name) prev.name += tc.function.name;
            if (tc.function?.arguments) prev.argumentsRaw += tc.function.arguments;
            toolCallsByIdx.set(idx, prev);
          }
        }
      });

      const nativeToolCalls = [];
      for (const tc of toolCallsByIdx.values()) {
        let parsedArgs = {};
        try {
          parsedArgs = tc.argumentsRaw ? JSON.parse(tc.argumentsRaw) : {};
        } catch {
          parsedArgs = {};
        }
        if (tc.name) {
          nativeToolCalls.push({
            id: tc.id,
            name: tc.name,
            arguments: parsedArgs,
          });
        }
      }

      const elapsedSec = Math.max((performance.now() - t0) / 1000, 0.001);
      return {
        content: fullText,
        toolCalls: nativeToolCalls,
        stats: {
          tokens: tokenCount,
          tokPerSec: +(tokenCount / elapsedSec).toFixed(1),
          elapsedMs: Math.round(elapsedSec * 1000),
        },
      };
    } finally {
      signal?.removeEventListener("abort", forwardAbort);
      this.activeAbort = null;
    }
  }

  async _streamAnthropic({
    baseUrl,
    apiKey,
    model,
    messages,
    tools,
    temperature,
    maxTokens,
    signal,
    onDelta,
    t0,
  }) {
    if (!apiKey) throw new Error("Anthropic API key is required.");

    const systemMsg = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");

    const chatMessages = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "tool" ? "user" : m.role,
        content: m.role === "tool" ? `<tool_result>\n${m.content}\n</tool_result>` : String(m.content || ""),
      }));

    const anthropicTools = (tools || []).map((t) => ({
      name: t.function.name,
      description: t.function.description,
      input_schema: t.function.parameters,
    }));

    const resp = await fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        system: systemMsg || undefined,
        messages: chatMessages,
        tools: anthropicTools.length ? anthropicTools : undefined,
        max_tokens: maxTokens,
        temperature,
        stream: true,
      }),
      signal,
    });

    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Anthropic HTTP ${resp.status}: ${errBody.slice(0, 400)}`);
    }

    let fullText = "";
    let tokenCount = 0;
    const blocks = new Map();

    await readSSE(resp.body, (dataStr) => {
      let ev;
      try {
        ev = JSON.parse(dataStr);
      } catch {
        return;
      }
      if (ev.type === "content_block_start" && ev.content_block?.type === "tool_use") {
        blocks.set(ev.index, {
          id: ev.content_block.id,
          name: ev.content_block.name,
          jsonRaw: "",
        });
      } else if (ev.type === "content_block_delta") {
        if (ev.delta?.type === "text_delta" && ev.delta.text) {
          fullText += ev.delta.text;
          tokenCount += 1;
          onDelta({ fullText, delta: ev.delta.text });
        } else if (ev.delta?.type === "input_json_delta" && blocks.has(ev.index)) {
          blocks.get(ev.index).jsonRaw += ev.delta.partial_json || "";
        }
      }
    });

    const toolCalls = [];
    for (const b of blocks.values()) {
      let args = {};
      try {
        args = b.jsonRaw ? JSON.parse(b.jsonRaw) : {};
      } catch {
        args = {};
      }
      toolCalls.push({ id: b.id, name: b.name, arguments: args });
    }

    const elapsedSec = Math.max((performance.now() - t0) / 1000, 0.001);
    return {
      content: fullText,
      toolCalls,
      stats: {
        tokens: tokenCount,
        tokPerSec: +(tokenCount / elapsedSec).toFixed(1),
        elapsedMs: Math.round(elapsedSec * 1000),
      },
    };
  }
}

async function readSSE(readableStream, onData) {
  const reader = readableStream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload) onData(payload);
    }
  }
  if (buffer.trim().startsWith("data:")) {
    const payload = buffer.trim().slice(5).trim();
    if (payload) onData(payload);
  }
}
