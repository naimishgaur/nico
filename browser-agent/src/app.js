import { BrowserVFS, AgentMemoryStore, AgentTodoStore, BrowserToolbox, TOOL_DEFINITIONS, STARTER_FILES } from "./tools.js";
import { BrowserLLMRuntime, WEBLLM_MODELS, TRANSFORMERS_MODELS, CLOUD_PRESETS, probeWebGPU } from "./llm.js";
import { AgentRegistry, sanitizeAgentConfig, encodeAgentToHash, decodeAgentFromHash, runAgentLoop } from "./agent.js";

const $ = (id) => document.getElementById(id);
const els = {};
["gpuBadge","tokRateBadge","backendSelect","webllmControls","webllmModelSelect","transformersControls","tfModelSelect","cloudControls","cloudPresetSelect","cloudBaseUrlInput","cloudModelInput","cloudKeyInput","loadModelBtn","clearCacheBtn","progressWrap","progressFill","progressCaption","engineStatusDot","engineStatusText","agentList","newAgentBtn","activeAgentIcon","activeAgentName","activeAgentRole","editAgentBtn","shareAgentBtn","resetChatBtn","timeline","promptInput","sendBtn","stopBtn","loopStepLabel","enabledToolsCount","previewFileSelect","refreshPreviewBtn","popoutPreviewBtn","previewFrame","vfsFileList","vfsEditor","newFileBtn","saveFileBtn","previewCurrentFileBtn","downloadFileBtn","deleteFileBtn","resetVfsBtn","todoListContainer","clearTodosBtn","memKeyInput","memValInput","addMemBtn","memoryListContainer","clearMemBtn","manualToolSelect","manualToolArgs","runManualToolBtn","manualToolOutput","workerConsoleLog","clearConsoleBtn","agentModal","modalHeading","closeModalBtn","agentNameInput","agentRoleInput","agentIconInput","agentStepsInput","agentTempInput","agentPromptInput","agentMissionsInput","agentToolsGrid","deleteAgentBtn","exportAgentJsonBtn","saveAgentBtn","toast"].forEach((id) => { els[id] = $(id); });

let toastTimer = null;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2600);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderMarkdownLite(text) {
  let html = escapeHtml(text);
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => `<pre><code>${code.replace(/^\n+|\n+$/g, "")}</code></pre>`);
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/^### (.*)$/gm, "<p><strong>$1</strong></p>");
  html = html.replace(/^## (.*)$/gm, "<p><strong>$1</strong></p>");
  html = html.replace(/^# (.*)$/gm, "<p><strong>$1</strong></p>");
  html = html.replace(/^\s*-\s+(.*)$/gm, "<p>• $1</p>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\n{2,}/g, "</p><p>");
  html = `<p>${html}</p>`.replace(/<p><\/p>/g, "").replace(/<p>(<pre>)/g, "$1").replace(/(<\/pre>)<\/p>/g, "$1");
  return html;
}

// ---------- State ----------
const registry = new AgentRegistry();
let activeAgentId = registry.listAll()[0]?.id || "app-forge";
let activeAgent = registry.getById(activeAgentId);
let conversationHistory = [];
let abortController = null;
let selectedVfsPath = null;
let currentPreviewPath = null;

const vfs = new BrowserVFS(() => { renderVfsList(); refreshPreviewOptions(); });
const memory = new AgentMemoryStore(() => renderMemoryList());
const todos = new AgentTodoStore(() => renderTodoList());

const toolbox = new BrowserToolbox({
  vfs, memory, todos,
  onPreview: ({ path, html, title }) => renderPreview(path, html, title),
  onSandboxLog: (logs) => appendWorkerConsole(logs),
});

const llm = new BrowserLLMRuntime({
  onStatus: ({ state, label }) => {
    els.engineStatusText.textContent = label || state;
    els.engineStatusDot.className = "dot" + (state === "ready" ? " ready" : state === "loading" ? " loading" : state === "error" ? " error" : "");
  },
  onProgress: ({ percent, text }) => {
    els.progressWrap.classList.add("visible");
    els.progressFill.style.width = `${Math.max(0, Math.min(100, percent ?? 0))}%`;
    els.progressCaption.textContent = text || "";
  },
});

// ---------- Engine panel ----------
function fillEngineSelects() {
  els.webllmModelSelect.innerHTML = WEBLLM_MODELS.map((m) => `<option value="${m.id}">${escapeHtml(m.label)} · ${escapeHtml(m.size)}</option>`).join("");
  els.tfModelSelect.innerHTML = TRANSFORMERS_MODELS.map((m) => `<option value="${m.id}">${escapeHtml(m.label)} · ${escapeHtml(m.size)}</option>`).join("");
  els.cloudPresetSelect.innerHTML = Object.entries(CLOUD_PRESETS).map(([k, p]) => `<option value="${k}">${escapeHtml(p.label)}</option>`).join("");
  const s = llm.settings;
  els.backendSelect.value = s.backend;
  els.webllmModelSelect.value = s.webllmModel;
  els.tfModelSelect.value = s.transformersModel;
  els.cloudPresetSelect.value = s.cloudPreset;
  els.cloudBaseUrlInput.value = s.cloudBaseUrl;
  els.cloudModelInput.value = s.cloudModel;
  els.cloudKeyInput.value = s.cloudApiKey || "";
  syncBackendVisibility();
}

function syncBackendVisibility() {
  const b = els.backendSelect.value;
  els.webllmControls.style.display = b === "webllm" ? "" : "none";
  els.transformersControls.style.display = b === "transformers" ? "" : "none";
  els.cloudControls.style.display = b === "cloud" ? "" : "none";
  els.loadModelBtn.textContent = b === "cloud" ? "Save Endpoint" : "Load Engine";
}

function persistEngineFromUI() {
  const preset = CLOUD_PRESETS[els.cloudPresetSelect.value];
  const patch = {
    backend: els.backendSelect.value,
    webllmModel: els.webllmModelSelect.value,
    transformersModel: els.tfModelSelect.value,
    cloudPreset: els.cloudPresetSelect.value,
    cloudBaseUrl: els.cloudBaseUrlInput.value.trim() || preset.baseUrl,
    cloudModel: els.cloudModelInput.value.trim() || preset.defaultModel,
    cloudProtocol: preset.protocol,
    cloudApiKey: els.cloudKeyInput.value.trim(),
  };
  return llm.saveSettings(patch);
}

els.backendSelect.addEventListener("change", () => { persistEngineFromUI(); syncBackendVisibility(); });
[els.webllmModelSelect, els.tfModelSelect].forEach((el) => el.addEventListener("change", persistEngineFromUI));
[els.cloudPresetSelect].forEach((el) => el.addEventListener("change", () => {
  const p = CLOUD_PRESETS[els.cloudPresetSelect.value];
  els.cloudBaseUrlInput.value = p.baseUrl;
  els.cloudModelInput.value = p.defaultModel;
  persistEngineFromUI();
}));
[els.cloudBaseUrlInput, els.cloudModelInput, els.cloudKeyInput].forEach((el) => el.addEventListener("change", persistEngineFromUI));

els.loadModelBtn.addEventListener("click", async () => {
  persistEngineFromUI();
  els.loadModelBtn.disabled = true;
  try {
    await llm.loadActiveModel();
    toast(`Engine ready: ${llm.getActiveModelLabel()}`);
    els.progressWrap.classList.remove("visible");
  } catch (err) {
    llm.onStatus({ state: "error", label: String(err?.message || err).slice(0, 140) });
    toast(`Engine failed: ${String(err?.message || err).slice(0, 120)}`);
  } finally {
    els.loadModelBtn.disabled = false;
  }
});

els.clearCacheBtn.addEventListener("click", async () => {
  const cleared = await llm.clearBrowserModelCache(llm.settings.backend === "webllm" ? llm.settings.webllmModel : null);
  toast(cleared.length ? `Purged ${cleared.length} cached item(s)` : "Browser model cache purged");
});

// ---------- Agent registry UI ----------
function renderAgentList() {
  const all = registry.listAll();
  els.agentList.innerHTML = "";
  for (const a of all) {
    const div = document.createElement("div");
    div.className = "agent-item" + (a.id === activeAgentId ? " active" : "");
    div.innerHTML = `<div class="agent-icon">${escapeHtml(a.icon || "🤖")}</div><div class="agent-meta"><div class="agent-name">${escapeHtml(a.name)}${a.isShared ? " · shared" : ""}</div><div class="agent-role">${escapeHtml(a.role)} · ${a.tools.length} tools</div></div>`;
    div.addEventListener("click", () => selectAgent(a.id));
    els.agentList.appendChild(div);
  }
}

function selectAgent(id) {
  activeAgentId = id;
  activeAgent = registry.getById(id);
  conversationHistory = [];
  els.activeAgentIcon.textContent = activeAgent.icon || "🤖";
  els.activeAgentName.textContent = activeAgent.name;
  els.activeAgentRole.textContent = activeAgent.role;
  els.enabledToolsCount.textContent = `${activeAgent.tools.length} browser tools active`;
  renderAgentList();
  renderEmptyHero();
}

function renderEmptyHero() {
  els.timeline.innerHTML = "";
  const hero = document.createElement("div");
  hero.className = "empty-hero";
  const missions = (activeAgent.missions || []).map((m) => `<button class="mission-chip" data-mission="${escapeHtml(m)}">▶ ${escapeHtml(m)}</button>`).join("");
  hero.innerHTML = `<h3>${escapeHtml(activeAgent.icon)} ${escapeHtml(activeAgent.name)} — hosted in your browser</h3><p>${escapeHtml(activeAgent.role)} · Engine: ${escapeHtml(llm.getActiveModelLabel())}. Pick a mission or type your own goal below.</p><div class="mission-chips">${missions}</div>`;
  els.timeline.appendChild(hero);
  hero.querySelectorAll("[data-mission]").forEach((btn) => {
    btn.addEventListener("click", () => { els.promptInput.value = btn.dataset.mission; void runUserGoal(); });
  });
}

// ---------- Timeline rendering ----------
let currentAssistantCard = null; // { bodyEl, thoughtDetails, thoughtBody, statusEl, step }

function appendUserMessage(text) {
  const div = document.createElement("div");
  div.className = "msg-user";
  div.textContent = text;
  els.timeline.appendChild(div);
  els.timeline.scrollTop = els.timeline.scrollHeight;
}

function startAssistantCard(step, maxSteps) {
  const card = document.createElement("div");
  card.className = "msg-assistant";
  card.innerHTML = `<div class="msg-header"><span>${escapeHtml(activeAgent.icon)} ${escapeHtml(activeAgent.name)} · step ${step}/${maxSteps}</span><span class="turn-stats"></span></div>
    <details class="thought-box" style="display:none;"><summary>reasoning trace</summary><div class="thought-body"></div></details>
    <div class="md-body"></div>`;
  els.timeline.appendChild(card);
  els.timeline.scrollTop = els.timeline.scrollHeight;
  currentAssistantCard = {
    el: card,
    thoughtBox: card.querySelector("details.thought-box"),
    thoughtBody: card.querySelector(".thought-body"),
    bodyEl: card.querySelector(".md-body"),
    statsEl: card.querySelector(".turn-stats"),
  };
}

function streamAssistantText(thought, visibleText, pendingToolCall) {
  if (!currentAssistantCard) return;
  if (thought) {
    currentAssistantCard.thoughtBox.style.display = "";
    currentAssistantCard.thoughtBody.textContent = thought;
  }
  const suffix = pendingToolCall ? "\n\n`…forming tool call…`" : "";
  currentAssistantCard.bodyEl.innerHTML = renderMarkdownLite(visibleText + suffix || "…");
  els.timeline.scrollTop = els.timeline.scrollHeight;
}

function finalizeAssistantCard({ thought, visibleText, stats }) {
  if (!currentAssistantCard) return;
  if (thought) {
    currentAssistantCard.thoughtBox.style.display = "";
    currentAssistantCard.thoughtBody.textContent = thought;
  } else currentAssistantCard.thoughtBox.style.display = "none";
  currentAssistantCard.bodyEl.innerHTML = renderMarkdownLite(visibleText || "(no text — tool-only turn)");
  if (stats?.tokPerSec) {
    currentAssistantCard.statsEl.textContent = `${stats.tokPerSec} tok/s · ${stats.elapsedMs}ms`;
    els.tokRateBadge.textContent = `${stats.tokPerSec} tok/s`;
  }
  currentAssistantCard = null;
  els.timeline.scrollTop = els.timeline.scrollHeight;
}

function renderToolCard(step, toolCall) {
  const id = `tool-${step}-${toolCall.id}`;
  const div = document.createElement("div");
  div.className = "tool-card";
  div.id = id;
  div.innerHTML = `<div class="tool-card-top"><span class="tool-badge">🛠 ${escapeHtml(toolCall.name)}</span><span class="tool-status running">running…</span></div>
    <details open><summary>arguments</summary><pre class="tool-pre">${escapeHtml(JSON.stringify(toolCall.arguments, null, 2))}</pre></details>
    <details class="result-details"><summary>result</summary><pre class="tool-pre result-pre">…</pre></details>`;
  els.timeline.appendChild(div);
  els.timeline.scrollTop = els.timeline.scrollHeight;
  return id;
}

function updateToolCard(id, output, isError, durationMs) {
  const div = document.getElementById(id);
  if (!div) return;
  const status = div.querySelector(".tool-status");
  const resultPre = div.querySelector(".result-pre");
  status.textContent = isError ? `error · ${durationMs}ms` : `done · ${durationMs}ms`;
  status.className = "tool-status " + (isError ? "err" : "ok");
  const str = typeof output === "string" ? output : JSON.stringify(output, null, 2);
  resultPre.textContent = str.length > 6000 ? str.slice(0, 6000) + "\n…[truncated]" : str;
  els.timeline.scrollTop = els.timeline.scrollHeight;
}

// ---------- Run loop ----------
async function runUserGoal() {
  const prompt = els.promptInput.value.trim();
  if (!prompt) return;
  if (abortController) { toast("Agent already running — Stop it first"); return; }
  persistEngineFromUI();
  abortController = new AbortController();
  els.sendBtn.style.display = "none";
  els.stopBtn.style.display = "";
  els.promptInput.value = "";
  els.loopStepLabel.textContent = "Running…";
  appendUserMessage(prompt);
  if (els.timeline.querySelector(".empty-hero")) els.timeline.querySelector(".empty-hero").remove();

  const toolCardIds = new Map();
  try {
    const result = await runAgentLoop({
      agent: activeAgent,
      history: conversationHistory,
      userPrompt: prompt,
      llm, toolbox,
      signal: abortController.signal,
      callbacks: {
        onStepStart: ({ step, maxSteps }) => {
          els.loopStepLabel.textContent = `Step ${step}/${maxSteps} · ${activeAgent.name}`;
          startAssistantCard(step, maxSteps);
        },
        onAssistantStream: ({ thought, visibleText, pendingToolCall }) => streamAssistantText(thought, visibleText, pendingToolCall),
        onAssistantDone: (info) => finalizeAssistantCard(info),
        onToolStart: ({ toolCall }) => {
          toolCardIds.set(toolCall.id, renderToolCard(0, toolCall));
        },
        onToolEnd: ({ toolCall, output, isError, durationMs }) => {
          updateToolCard(toolCardIds.get(toolCall.id), output, isError, durationMs);
        },
      },
    });
    els.loopStepLabel.textContent = result.completed ? `Done in ${result.steps} step(s)` : `Stopped after ${result.steps} step(s)`;
  } catch (err) {
    if (abortController?.signal.aborted) {
      els.loopStepLabel.textContent = "Stopped by user";
    } else {
      els.loopStepLabel.textContent = "Error";
      appendUserMessage(`⚠️ Agent error: ${err?.message || err}`);
      llm.onStatus({ state: "error", label: String(err?.message || err).slice(0, 140) });
    }
  } finally {
    abortController = null;
    els.sendBtn.style.display = "";
    els.stopBtn.style.display = "none";
  }
}

els.sendBtn.addEventListener("click", runUserGoal);
els.promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void runUserGoal(); }
});
els.stopBtn.addEventListener("click", () => {
  abortController?.abort();
  llm.abort();
});
els.resetChatBtn.addEventListener("click", () => {
  conversationHistory = [];
  renderEmptyHero();
  els.loopStepLabel.textContent = "Idle · 0 steps";
  toast("Run history cleared");
});

// ---------- Preview pane ----------
function renderPreview(path, html, title) {
  currentPreviewPath = path;
  els.previewFrame.srcdoc = html;
  refreshPreviewOptions();
  if (title) toast(`Preview: ${title}`);
  switchTab("preview");
}

function refreshPreviewOptions() {
  const files = vfs.list().filter((f) => /\.(html|svg)$/i.test(f.path));
  els.previewFileSelect.innerHTML = files.length
    ? files.map((f) => `<option value="${escapeHtml(f.path)}">${escapeHtml(f.path)}</option>`).join("")
    : `<option value="">(no .html/.svg files yet)</option>`;
  if (currentPreviewPath && files.some((f) => f.path === currentPreviewPath)) els.previewFileSelect.value = currentPreviewPath;
  else if (files.length) els.previewFileSelect.value = files[0].path;
}

els.previewFileSelect.addEventListener("change", () => {
  const p = els.previewFileSelect.value;
  if (p && vfs.exists(p)) renderPreview(p, vfs.read(p), p);
});
els.refreshPreviewBtn.addEventListener("click", () => {
  const p = els.previewFileSelect.value;
  if (p && vfs.exists(p)) renderPreview(p, vfs.read(p), p);
  else if (vfs.exists("welcome.html")) renderPreview("welcome.html", vfs.read("welcome.html"), "welcome.html");
});
els.popoutPreviewBtn.addEventListener("click", () => {
  const p = els.previewFileSelect.value;
  if (!p || !vfs.exists(p)) { toast("Nothing to pop out yet"); return; }
  const blob = new Blob([vfs.read(p)], { type: "text/html" });
  window.open(URL.createObjectURL(blob), "_blank", "noopener");
});

// ---------- VFS editor ----------
function renderVfsList() {
  const files = vfs.list();
  els.vfsFileList.innerHTML = "";
  if (!selectedVfsPath || !vfs.exists(selectedVfsPath)) {
    selectedVfsPath = files[0]?.path || null;
  }
  for (const f of files) {
    const row = document.createElement("div");
    row.className = "vfs-row" + (f.path === selectedVfsPath ? " active" : "");
    row.innerHTML = `<span>${escapeHtml(f.path)}</span><span style="color: var(--muted);">${f.bytes}B</span>`;
    row.addEventListener("click", () => { selectedVfsPath = f.path; renderVfsList(); });
    els.vfsFileList.appendChild(row);
  }
  els.vfsEditor.value = selectedVfsPath && vfs.exists(selectedVfsPath) ? vfs.read(selectedVfsPath) : "";
}

els.newFileBtn.addEventListener("click", () => {
  const name = prompt("New VFS file path (e.g. notes.md, app.html):", "notes.md");
  if (!name) return;
  vfs.write(name, "");
  selectedVfsPath = name.replace(/^\/+/, "");
  renderVfsList();
  refreshPreviewOptions();
});
els.saveFileBtn.addEventListener("click", () => {
  if (!selectedVfsPath) { toast("No file selected"); return; }
  vfs.write(selectedVfsPath, els.vfsEditor.value);
  toast(`Saved ${selectedVfsPath}`);
});
els.previewCurrentFileBtn.addEventListener("click", () => {
  if (!selectedVfsPath) { toast("No file selected"); return; }
  vfs.write(selectedVfsPath, els.vfsEditor.value);
  renderPreview(selectedVfsPath, vfs.read(selectedVfsPath), selectedVfsPath);
});
els.downloadFileBtn.addEventListener("click", () => {
  if (!selectedVfsPath || !vfs.exists(selectedVfsPath)) { toast("No file selected"); return; }
  const blob = new Blob([vfs.read(selectedVfsPath)], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = selectedVfsPath.split("/").pop();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
els.deleteFileBtn.addEventListener("click", () => {
  if (!selectedVfsPath) return;
  try { vfs.delete(selectedVfsPath); selectedVfsPath = null; renderVfsList(); refreshPreviewOptions(); toast("File deleted"); }
  catch (err) { toast(String(err?.message || err)); }
});
els.resetVfsBtn.addEventListener("click", () => {
  if (!confirm("Reset VFS to starter files?")) return;
  vfs.reset(STARTER_FILES);
  selectedVfsPath = null;
  renderVfsList();
  refreshPreviewOptions();
  renderPreview("welcome.html", vfs.read("welcome.html"), "welcome.html");
});

// ---------- Tasks & memory ----------
function renderTodoList() {
  const items = todos.items;
  els.todoListContainer.innerHTML = items.length ? "" : `<p style="color: var(--muted); font-size: 12px;">No tasks yet — agents update this via <code>todo_update</code>.</p>`;
  const icons = { pending: "○", in_progress: "◐", done: "●" };
  for (const t of items) {
    const div = document.createElement("div");
    div.className = "todo-item" + (t.status === "done" ? " done" : "");
    div.textContent = `${icons[t.status] || "○"} ${t.text}`;
    els.todoListContainer.appendChild(div);
  }
}
els.clearTodosBtn.addEventListener("click", () => { todos.clear(); });

function renderMemoryList() {
  const entries = memory.list();
  els.memoryListContainer.innerHTML = entries.length ? "" : `<p style="color: var(--muted); font-size: 12px;">No memories stored — agents persist notes via <code>memory_store</code>.</p>`;
  for (const e of entries) {
    const div = document.createElement("div");
    div.className = "mem-row";
    div.innerHTML = `<span class="mem-key">${escapeHtml(e.key)}</span><div>${escapeHtml(e.value)}</div>`;
    els.memoryListContainer.appendChild(div);
  }
}
els.addMemBtn.addEventListener("click", () => {
  const k = els.memKeyInput.value.trim();
  const v = els.memValInput.value;
  if (!k) { toast("Memory key required"); return; }
  memory.set(k, v);
  els.memKeyInput.value = ""; els.memValInput.value = "";
});
els.clearMemBtn.addEventListener("click", () => memory.clear());

// ---------- Tabs ----------
function switchTab(name) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${name}`));
}
document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

// ---------- Manual tool tester ----------
function fillManualTools() {
  els.manualToolSelect.innerHTML = TOOL_DEFINITIONS.map((t) => `<option value="${t.name}">${t.name}</option>`).join("");
  syncManualArgsPlaceholder();
}
function syncManualArgsPlaceholder() {
  const tool = TOOL_DEFINITIONS.find((t) => t.name === els.manualToolSelect.value);
  const example = {};
  for (const [k, v] of Object.entries(tool?.parameters.properties || {})) {
    example[k] = v.type === "number" ? 0 : v.type === "array" ? [] : v.type === "object" ? {} : `example_${k}`;
  }
  if (!els.manualToolArgs.value) els.manualToolArgs.value = JSON.stringify(example, null, 2);
}
els.manualToolSelect.addEventListener("change", () => { els.manualToolArgs.value = ""; syncManualArgsPlaceholder(); });

els.runManualToolBtn.addEventListener("click", async () => {
  let args = {};
  try { args = els.manualToolArgs.value.trim() ? JSON.parse(els.manualToolArgs.value) : {}; }
  catch { els.manualToolOutput.style.display = ""; els.manualToolOutput.textContent = "Invalid JSON arguments"; return; }
  els.manualToolOutput.style.display = "";
  els.manualToolOutput.textContent = "Running…";
  try {
    const out = await toolbox.execute(els.manualToolSelect.value, args, activeAgent.tools.includes(els.manualToolSelect.value) ? activeAgent.tools : null);
    els.manualToolOutput.textContent = JSON.stringify(out, null, 2).slice(0, 8000);
  } catch (err) {
    els.manualToolOutput.textContent = `Error: ${err?.message || err}`;
  }
});

function appendWorkerConsole(logs) {
  if (els.workerConsoleLog.textContent.startsWith("(Worker console idle)")) els.workerConsoleLog.textContent = "";
  for (const l of logs) {
    els.workerConsoleLog.textContent += `[${l.level}] ${l.text}\n`;
  }
  els.workerConsoleLog.scrollTop = els.workerConsoleLog.scrollHeight;
}
els.clearConsoleBtn.addEventListener("click", () => { els.workerConsoleLog.textContent = "(Worker console idle)"; });

// ---------- Agent modal ----------
let editingAgentId = null;
function openAgentModal(agent = null) {
  editingAgentId = agent?.id || null;
  els.modalHeading.textContent = agent ? `Configure — ${agent.name}` : "Host a New Agent";
  els.agentNameInput.value = agent?.name || "";
  els.agentRoleInput.value = agent?.role || "";
  els.agentIconInput.value = agent?.icon || "🤖";
  els.agentStepsInput.value = agent?.maxSteps ?? 6;
  els.agentTempInput.value = agent?.temperature ?? 0.3;
  els.agentPromptInput.value = agent?.systemPrompt || "";
  els.agentMissionsInput.value = (agent?.missions || []).join("\n");
  els.agentToolsGrid.innerHTML = "";
  for (const t of TOOL_DEFINITIONS) {
    const label = document.createElement("label");
    label.className = "tool-check";
    const checked = !agent || agent.tools.includes(t.name) ? "checked" : "";
    label.innerHTML = `<input type="checkbox" data-tool="${t.name}" ${checked} /> ${t.name}`;
    label.title = t.description;
    els.agentToolsGrid.appendChild(label);
  }
  els.deleteAgentBtn.style.display = agent && !agent.isShared && registry.customAgents.some((c) => c.id === agent.id) ? "" : "none";
  els.agentModal.classList.add("open");
}
els.newAgentBtn.addEventListener("click", () => openAgentModal(null));
els.editAgentBtn.addEventListener("click", () => openAgentModal(activeAgent));
els.closeModalBtn.addEventListener("click", () => els.agentModal.classList.remove("open"));
els.agentModal.addEventListener("click", (e) => { if (e.target === els.agentModal) els.agentModal.classList.remove("open"); });
els.deleteAgentBtn.addEventListener("click", () => {
  if (editingAgentId) registry.deleteCustom(editingAgentId);
  els.agentModal.classList.remove("open");
  activeAgentId = registry.listAll()[0].id;
  selectAgent(activeAgentId);
  toast("Custom agent deleted");
});
els.saveAgentBtn.addEventListener("click", () => {
  const checkedTools = [...els.agentToolsGrid.querySelectorAll("input[data-tool]:checked")].map((i) => i.dataset.tool);
  const saved = registry.upsert(sanitizeAgentConfig({
    id: editingAgentId || `agent-${Date.now().toString(36)}`,
    name: els.agentNameInput.value || "Custom Agent",
    role: els.agentRoleInput.value || "Hosted Browser Agent",
    icon: els.agentIconInput.value || "🤖",
    temperature: parseFloat(els.agentTempInput.value) || 0.3,
    maxSteps: parseInt(els.agentStepsInput.value, 10) || 6,
    tools: checkedTools,
    systemPrompt: els.agentPromptInput.value,
    missions: els.agentMissionsInput.value.split("\n"),
  }));
  els.agentModal.classList.remove("open");
  selectAgent(saved.id);
  toast(`Hosting ${saved.name} in this browser`);
});
els.exportAgentJsonBtn.addEventListener("click", async () => {
  const blob = new Blob([JSON.stringify(activeAgent, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${activeAgent.id}.agent.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

// ---------- Share / host via URL ----------
els.shareAgentBtn.addEventListener("click", async () => {
  const include = confirm("Include current VFS files in the shared URL? (OK = yes, Cancel = agent only)");
  const files = include ? vfs.snapshotPlain() : null;
  const hash = encodeAgentToHash(activeAgent, files);
  const url = `${location.origin}${location.pathname}${hash}`;
  try { await navigator.clipboard.writeText(url); toast("Shareable agent URL copied"); }
  catch { prompt("Copy your hosted agent URL:", url); }
  history.replaceState(null, "", hash);
});

// ---------- Init ----------
async function init() {
  const shared = decodeAgentFromHash(location.hash);
  if (shared) {
    const saved = registry.upsert(shared.agent);
    if (shared.files) vfs.seedAdditional(shared.files);
    activeAgentId = saved.id;
    toast(`Loaded shared agent: ${saved.name}`);
  }
  activeAgent = registry.getById(activeAgentId);
  fillEngineSelects();
  fillManualTools();
  renderAgentList();
  selectAgent(activeAgentId);
  renderVfsList();
  refreshPreviewOptions();
  renderTodoList();
  renderMemoryList();

  try {
    const gpu = await probeWebGPU();
    els.gpuBadge.textContent = gpu.supported ? `WebGPU ✓ ${gpu.hasF16 ? "f16" : "f32"}` : "No WebGPU";
    els.gpuBadge.classList.toggle("ok", gpu.supported);
    if (!gpu.supported && llm.settings.backend === "webllm") {
      llm.saveSettings({ backend: "transformers" });
      els.backendSelect.value = "transformers";
      syncBackendVisibility();
    }
  } catch {
    els.gpuBadge.textContent = "GPU probe failed";
  }

  if (vfs.exists("welcome.html")) {
    renderPreview("welcome.html", vfs.read("welcome.html"), "welcome.html");
  }
  switchTab("preview");
}

void init();
