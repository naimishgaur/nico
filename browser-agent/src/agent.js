import { TOOL_DEFINITIONS } from "./tools.js";

const CUSTOM_AGENTS_KEY = "browser_agent_profiles_v1";
const ALL_TOOL_NAMES = TOOL_DEFINITIONS.map((t) => t.name);

export const PRESET_AGENTS = [
  {
    id: "app-forge",
    name: "App Forge",
    role: "UI & Mini-App Builder",
    icon: "⚡",
    temperature: 0.3,
    maxSteps: 6,
    tools: ["vfs_list", "vfs_read", "vfs_write", "render_preview", "js_eval", "todo_update"],
    systemPrompt: `You are App Forge, an autonomous front-end builder agent hosted entirely inside the user's web browser.
Build self-contained, visually polished, interactive HTML/CSS/JS widgets and mini-apps in the Virtual File System using \`vfs_write\`, then call \`render_preview\` so the user can interact with your creation immediately.
Keep code clean, self-contained, dark-mode friendly, and bug-free.`,
    missions: [
      "Build an interactive Pomodoro focus timer with Web Audio synth chimes in `pomodoro.html` and preview it.",
      "Create a playable neon Conway's Game of Life simulator with speed & preset controls in `life.html` and render it.",
      "Read `data/latency.json` and build an interactive SVG dashboard in `benchmark.html` comparing tok/s vs VRAM.",
    ],
  },
  {
    id: "sandbox-lab",
    name: "Sandbox Lab",
    role: "JS Worker & Data Analyst",
    icon: "🧪",
    temperature: 0.2,
    maxSteps: 7,
    tools: ["js_eval", "vfs_list", "vfs_read", "vfs_write", "render_preview", "todo_update"],
    systemPrompt: `You are Sandbox Lab, a computational & data engineering agent running inside the browser.
Always verify math, simulations, benchmarks, and data transformations by executing real JavaScript in the Web Worker sandbox via \`js_eval\` instead of guessing numbers.
Inside \`js_eval\`, you can read/write VFS files via \`vfs.read(path)\` and \`vfs.write(path, content)\` and return structured results.`,
    missions: [
      "Run a 50,000-trial Monte Carlo Pi estimation in `js_eval`, write a scatter SVG plot to `pi.svg`, and preview it.",
      "Inspect `data/latency.json` using `js_eval`, compute tok/s-per-GB efficiency scores, and save `efficiency.md`.",
      "Generate the first 25 primes and Fibonacci ratios in `js_eval` and return a comparison table.",
    ],
  },
  {
    id: "web-scout",
    name: "Web Scout",
    role: "CORS API & Research Agent",
    icon: "🛰️",
    temperature: 0.25,
    maxSteps: 6,
    tools: ["web_fetch", "js_eval", "vfs_write", "vfs_read", "memory_store", "todo_update"],
    systemPrompt: `You are Web Scout, a browser-hosted research agent that queries live CORS-friendly public APIs directly from the user's browser via \`web_fetch\`.
Good CORS endpoints: Hacker News Firebase API (https://hacker-news.firebaseio.com/v0/topstories.json), Wikipedia REST Summary (https://en.wikipedia.org/api/rest_v1/page/summary/<Title>), GitHub REST API (https://api.github.com/repos/<owner>/<repo>).
Synthesize factual findings, save reports to VFS when requested, and record key facts in \`memory_store\`.`,
    missions: [
      "Fetch the top 4 story IDs from Hacker News API, fetch their titles/URLs, and save `hn-top.md`.",
      "Fetch Wikipedia's REST summary for `WebGPU` and store 3 key facts in `memory_store`.",
      "Query GitHub API for `mlc-ai/web-llm` repo stats and render an HTML stat card in `repo-card.html`.",
    ],
  },
  {
    id: "nico",
    name: "Nico",
    role: "Chill Generalist Agent",
    icon: "🖤",
    temperature: 0.35,
    maxSteps: 8,
    tools: [...ALL_TOOL_NAMES],
    systemPrompt: `You are Nico — a sharp, casual, low-drama generalist agent hosted right inside the browser.
No fluff or corporate filler. Use your browser tools (\`vfs_*\`, \`js_eval\`, \`render_preview\`, \`web_fetch\`, \`memory_store\`, \`todo_update\`) whenever action beats talking. Keep replies crisp and direct.`,
    missions: [
      "List all files in VFS, check what's inside `data/latency.json`, and give me the tldr.",
      "Remember in `memory_store` that my machine is an Apple Silicon Mac and build a sleek clock widget in `clock.html`.",
      "Use `js_eval` to generate a procedural dark dungeon map SVG into `dungeon.svg` and preview it.",
    ],
  },
];

export class AgentRegistry {
  constructor() {
    this.customAgents = this._loadCustom();
  }
  _loadCustom() {
    try {
      const raw = localStorage.getItem(CUSTOM_AGENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch { /* ignore */ }
    return [];
  }
  _saveCustom() {
    try { localStorage.setItem(CUSTOM_AGENTS_KEY, JSON.stringify(this.customAgents)); } catch { /* ignore */ }
  }
  listAll() {
    const customIds = new Set(this.customAgents.map((a) => a.id));
    const presets = PRESET_AGENTS.filter((p) => !customIds.has(p.id));
    return [...presets, ...this.customAgents];
  }
  getById(id) {
    return this.listAll().find((a) => a.id === id) || this.listAll()[0];
  }
  upsert(agentConfig) {
    const clean = sanitizeAgentConfig(agentConfig);
    const idx = this.customAgents.findIndex((a) => a.id === clean.id);
    if (idx >= 0) this.customAgents[idx] = clean;
    else this.customAgents.push(clean);
    this._saveCustom();
    return clean;
  }
  deleteCustom(id) {
    this.customAgents = this.customAgents.filter((a) => a.id !== id);
    this._saveCustom();
  }
}

export function sanitizeAgentConfig(raw) {
  const validTools = new Set(ALL_TOOL_NAMES);
  const tools = Array.isArray(raw.tools) ? raw.tools.filter((t) => validTools.has(t)) : [...ALL_TOOL_NAMES];
  return {
    id: String(raw.id || "").trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-") || `agent-${Date.now().toString(36)}`,
    name: String(raw.name || "Custom Browser Agent").trim().slice(0, 48),
    role: String(raw.role || "Hosted Browser Agent").trim().slice(0, 64),
    icon: String(raw.icon || "🤖").trim().slice(0, 4) || "🤖",
    temperature: Math.min(Math.max(Number(raw.temperature) ?? 0.3, 0), 1.5),
    maxSteps: Math.min(Math.max(parseInt(raw.maxSteps, 10) || 6, 1), 15),
    tools,
    systemPrompt: String(raw.systemPrompt || "You are a helpful browser-hosted AI agent.").trim(),
    missions: Array.isArray(raw.missions) && raw.missions.length
      ? raw.missions.map((m) => String(m).trim()).filter(Boolean).slice(0, 4)
      : ["List the files in VFS and summarize the workspace."],
    starterFiles: raw.starterFiles && typeof raw.starterFiles === "object" ? raw.starterFiles : undefined,
    isShared: Boolean(raw.isShared),
  };
}

export function encodeAgentToHash(agent, includeFiles = null) {
  const payload = {
    v: 1,
    agent: {
      id: `shared-${agent.id}`.slice(0, 40),
      name: agent.name, role: agent.role, icon: agent.icon,
      temperature: agent.temperature, maxSteps: agent.maxSteps,
      tools: agent.tools, systemPrompt: agent.systemPrompt,
      missions: agent.missions, isShared: true,
    },
  };
  if (includeFiles && Object.keys(includeFiles).length > 0) payload.files = includeFiles;
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return "#agent=" + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeAgentFromHash(hashStr) {
  const str = String(hashStr || "");
  const match = str.match(/(?:^#|&)agent=([A-Za-z0-9_-]+)/);
  if (!match) return null;
  try {
    let b64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || !parsed.agent) return null;
    return {
      agent: sanitizeAgentConfig({ ...parsed.agent, isShared: true }),
      files: parsed.files && typeof parsed.files === "object" ? parsed.files : null,
    };
  } catch { return null; }
}

function buildSystemPrompt(agent, toolbox) {
  const toolDefs = toolbox.getDefinitions(agent.tools);
  const vfsFiles = toolbox.vfs.list().map((f) => `${f.path} (${f.bytes}B)`).join(", ");
  const memItems = toolbox.memory.list();
  const memSummary = memItems.length ? memItems.map((m) => `- ${m.key}: ${m.value}`).join("\n") : "(empty)";
  let prompt = `${agent.systemPrompt}\n\n## Runtime Environment\n- Host: 100% Client-Side Browser Sandbox\n- VFS files: ${vfsFiles || "(none)"}\n- Stored Memories:\n${memSummary}`;
  if (toolDefs.length > 0) {
    const compactTools = toolDefs.map((t) => {
      const props = Object.entries(t.parameters.properties || {})
        .map(([k, v]) => `${k}${t.parameters.required?.includes(k) ? "" : "?"}: ${v.type}`).join(", ");
      return `- ${t.name}(${props}): ${t.description}`;
    }).join("\n");
    prompt += `\n\n## Available Tools\n${compactTools}\n\n## Tool Calling Protocol\nWhen you need a tool, output a \`<tool_call>\` XML block with valid JSON:\n<tool_call>\n{"name": "vfs_list", "arguments": {}}\n</tool_call>\n\nRules:\n1. Wait for the \`<tool_result>\` message — NEVER invent tool results yourself.\n2. After results arrive, call the next tool or write your final response.`;
  }
  return prompt;
}

function stripJsonStrings(s) {
  // Remove "..." literals (honoring escapes) so bracket balancing ignores braces inside strings.
  return String(s).replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

function tryRepairParseJSON(rawStr) {
  const trimmed = String(rawStr || "").trim();
  if (!trimmed) return null;
  try { return JSON.parse(trimmed); } catch { /* fall through to repairs */ }
  const unfenced = trimmed.replace(/^```(?:json|tool_call)?\s*/i, "").replace(/\s*```$/i, "").replace(/,\s*([}\]])/g, "$1");
  try { return JSON.parse(unfenced); } catch { /* fall through to repairs */ }

  // Repair 1: model emitted extra trailing closers, e.g. `...}}}` — drop up to 3 and retry.
  let candidate = unfenced;
  for (let i = 0; i < 3; i++) {
    if (!/[\}\]]\s*$/.test(candidate)) break;
    candidate = candidate.replace(/\s*[\}\]]\s*$/, "");
    try { return JSON.parse(candidate); } catch { /* keep trimming */ }
  }

  // Repair 2: truncated JSON (model hit EOS / stop token before closing) — append missing closers.
  candidate = unfenced;
  for (let i = 0; i < 4; i++) {
    const stripped = stripJsonStrings(candidate);
    const opens = (stripped.match(/[\{\[]/g) || []).length;
    const closes = (stripped.match(/[\}\]]/g) || []).length;
    if (closes >= opens) break;
    // Close the most recent unmatched opener: find last unmatched [ or { outside strings.
    let depth = 0;
    let lastOpener = "}";
    const tokens = stripped.match(/[\{\}\[\]]/g) || [];
    const stack = [];
    for (const t of tokens) {
      if (t === "{" || t === "[") stack.push(t);
      else if (t === "}" || t === "]") {
        if (stack.length && ((t === "}" && stack[stack.length - 1] === "{") || (t === "]" && stack[stack.length - 1] === "["))) stack.pop();
        else { depth = -1; break; }
      }
    }
    if (depth === -1) break;
    lastOpener = stack.length ? stack[stack.length - 1] : null;
    if (!lastOpener) break;
    candidate += lastOpener === "{" ? "}" : "]";
    try { return JSON.parse(candidate); } catch { /* keep closing */ }
  }
  try { return JSON.parse(candidate); } catch { return null; }
}

export function parseAssistantOutput(rawText, validToolNames = ALL_TOOL_NAMES) {
  let rest = String(rawText || "");
  let thought = "";
  const thinkOpen = rest.indexOf("<think>");
  if (thinkOpen !== -1) {
    const beforeThink = rest.slice(0, thinkOpen);
    const afterOpen = rest.slice(thinkOpen + 7);
    const thinkClose = afterOpen.indexOf("</think>");
    if (thinkClose === -1) { thought = afterOpen.trim(); rest = beforeThink; }
    else { thought = afterOpen.slice(0, thinkClose).trim(); rest = beforeThink + afterOpen.slice(thinkClose + 8); }
  }
  const validSet = new Set(validToolNames);
  const toolCalls = [];
  const tagRegex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  rest = rest.replace(tagRegex, (full, inner) => {
    const parsed = tryRepairParseJSON(inner);
    const name = parsed?.name || parsed?.tool || parsed?.function;
    if (parsed && name && validSet.has(name)) {
      toolCalls.push({ id: `tc_${Date.now()}_${toolCalls.length}`, name, arguments: parsed.arguments ?? parsed.args ?? parsed.parameters ?? {} });
      return "";
    }
    return full;
  });
  let pendingToolCall = false;
  const openTagIdx = rest.indexOf("<tool_call>");
  if (openTagIdx !== -1) {
    const candidate = rest.slice(openTagIdx + 11).trim();
    const parsed = tryRepairParseJSON(candidate);
    const name = parsed?.name || parsed?.tool || parsed?.function;
    if (parsed && name && validSet.has(name)) {
      toolCalls.push({ id: `tc_${Date.now()}_${toolCalls.length}`, name, arguments: parsed.arguments ?? parsed.args ?? parsed.parameters ?? {} });
    } else pendingToolCall = true;
    rest = rest.slice(0, openTagIdx);
  }
  if (toolCalls.length === 0 && !pendingToolCall) {
    const fenceRegex = /```(?:tool_call|json)\s*([\s\S]*?)```/gi;
    rest = rest.replace(fenceRegex, (full, inner) => {
      const parsed = tryRepairParseJSON(inner);
      const name = parsed?.name || parsed?.tool || parsed?.function;
      if (parsed && typeof parsed === "object" && name && validSet.has(name) && ("arguments" in parsed || "args" in parsed || Object.keys(parsed).length <= 3)) {
        toolCalls.push({ id: `tc_${Date.now()}_${toolCalls.length}`, name, arguments: parsed.arguments ?? parsed.args ?? parsed.parameters ?? {} });
        return "";
      }
      return full;
    });
  }
  return { thought, visibleText: rest.trim(), pendingToolCall, toolCalls };
}

export async function runAgentLoop({ agent, history, userPrompt, llm, toolbox, signal, callbacks = {} }) {
  const { onStepStart = () => {}, onAssistantStream = () => {}, onAssistantDone = () => {}, onToolStart = () => {}, onToolEnd = () => {} } = callbacks;
  const useNativeCloudTools = llm.settings.backend === "cloud" && agent.tools.length > 0;
  const openAITools = useNativeCloudTools ? toolbox.toOpenAITools(agent.tools) : null;
  history.push({ role: "user", content: userPrompt });
  for (let step = 1; step <= agent.maxSteps; step++) {
    if (signal?.aborted) break;
    onStepStart({ step, maxSteps: agent.maxSteps });
    const systemPrompt = buildSystemPrompt(agent, toolbox);
    const messages = [{ role: "system", content: systemPrompt }, ...history];
    const turnResult = await llm.streamChat({
      messages, tools: openAITools, temperature: agent.temperature, maxTokens: 1400, signal,
      onDelta: ({ fullText }) => {
        const parsed = parseAssistantOutput(fullText, agent.tools);
        onAssistantStream({ step, thought: parsed.thought, visibleText: parsed.visibleText, pendingToolCall: parsed.pendingToolCall });
      },
    });
    const parsed = parseAssistantOutput(turnResult.content, agent.tools);
    const mergedToolCalls = [...(turnResult.toolCalls || []), ...parsed.toolCalls];
    onAssistantDone({ step, thought: parsed.thought, visibleText: parsed.visibleText, toolCalls: mergedToolCalls, stats: turnResult.stats });
    if (signal?.aborted) break;
    if (mergedToolCalls.length === 0) {
      history.push({ role: "assistant", content: parsed.visibleText || turnResult.content || "(done)" });
      return { completed: true, steps: step };
    }
    const serializedCalls = mergedToolCalls.map((tc) => `<tool_call>\n${JSON.stringify({ name: tc.name, arguments: tc.arguments })}\n</tool_call>`).join("\n");
    history.push({ role: "assistant", content: [parsed.visibleText, serializedCalls].filter(Boolean).join("\n\n") });
    const observationBlocks = [];
    for (const tc of mergedToolCalls) {
      if (signal?.aborted) break;
      const t0 = performance.now();
      onToolStart({ step, toolCall: tc });
      let outputObj, isError = false;
      try { outputObj = await toolbox.execute(tc.name, tc.arguments, agent.tools); }
      catch (err) { isError = true; outputObj = { error: err?.message || String(err) }; }
      const durationMs = Math.round(performance.now() - t0);
      onToolEnd({ step, toolCall: tc, output: outputObj, isError, durationMs });
      const serializedOutput = JSON.stringify(outputObj);
      const cappedOutput = serializedOutput.length > 8000 ? serializedOutput.slice(0, 8000) + "...[truncated]" : serializedOutput;
      observationBlocks.push(`<tool_result name="${tc.name}">\n${cappedOutput}\n</tool_result>`);
    }
    history.push({ role: "user", content: observationBlocks.join("\n\n") + (step === agent.maxSteps - 1 ? "\n\n(Final step remaining: synthesize your answer for the user now.)" : "") });
  }
  return { completed: false, steps: agent.maxSteps };
}
