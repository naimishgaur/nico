import { BrowserVFS, AgentMemoryStore, AgentTodoStore, BrowserToolbox, TOOL_DEFINITIONS, STARTER_FILES, loadCustomTools, saveCustomTools, validateCustomTool } from "./tools.js";
import { BrowserLLMRuntime, WEBLLM_MODELS, TRANSFORMERS_MODELS, CLOUD_PRESETS, probeWebGPU } from "./llm.js";
import { AgentRegistry, sanitizeAgentConfig, encodeAgentToHash, decodeAgentFromHash, runAgentLoop, parseAssistantOutput } from "./agent.js";
import { PLANS, getPlan, loadPlanId, isModelAllowed, minPlanForModel, PLAN_KEY, isTestUnlocked, setTestUnlocked } from "./plans.js";

const $ = (id) => document.getElementById(id);
const els = {};
["gpuBadge","tokRateBadge","backendSelect","webllmControls","webllmModelSelect","transformersControls","tfModelSelect","cloudControls","cloudPresetSelect","cloudBaseUrlInput","cloudModelInput","cloudKeyInput","loadModelBtn","clearCacheBtn","progressWrap","progressFill","progressCaption","engineStatusDot","engineStatusText","agentList","newAgentBtn","activeAgentIcon","activeAgentName","editAgentBtn","shareAgentBtn","resetChatBtn","timeline","promptInput","termToggleBtn","terminalView","termOutput","termInput","termPrompt","termCloseBtn","sendBtn","stopBtn","loopStepLabel","enabledToolsCount","previewFileSelect","refreshPreviewBtn","popoutPreviewBtn","previewFrame","vfsFileList","vfsEditor","newFileBtn","saveFileBtn","previewCurrentFileBtn","downloadFileBtn","deleteFileBtn","resetVfsBtn","todoListContainer","clearTodosBtn","memKeyInput","memValInput","addMemBtn","memoryListContainer","clearMemBtn","manualToolSelect","manualToolArgs","runManualToolBtn","manualToolOutput","workerConsoleLog","clearConsoleBtn","agentModal","modalHeading","closeModalBtn","agentNameInput","agentRoleInput","agentIconInput","agentStepsInput","agentTempInput","agentPromptInput","agentMissionsInput","agentToolsGrid","deleteAgentBtn","templateAgentBtn","exportAgentJsonBtn","saveAgentBtn","toast","sidebar","sideCollapseBtn","sideExpandBtn","newChatBtn","chatList","deleteChatBtn","plansBtn","planBadge","pricingModal","planCardsGrid","closePricingBtn","settingsBtn","accountBtn","accountBadge","settingsModal","accountModal","closeSettingsBtn","closeAccountBtn","setNameInput","setEmailInput","setStepsInput","setUnlockToggle","saveSettingsBtn","clearAllBtn","acctAvatar","acctName","acctEmail","acctPlan","acctUnlockToggle","acctManageBtn","acctEditBtn","themeSelect","setTempInput","customInstructionsInput","notifToggle","testNotifBtn","voiceInputToggle","voiceReplyToggle","exportDataBtn","resetSettingsBtn","googleClientIdInput","googleBtnWrap","googleSignInBtn","demoSignInBtn","signOutBtn","acctAuthStatus","micBtn","topModelSelect","canvasToggleBtn","canvasCloseBtn","customToolNameInput","customToolDescInput","customToolParamsInput","customToolCodeInput","addCustomToolBtn","customToolList","customToolStatus"].forEach((id) => { els[id] = $(id); });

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
let planId = loadPlanId();
let activeAgentId = registry.listAll()[0]?.id || null;
let activeAgent = activeAgentId ? registry.getById(activeAgentId) : undefined;
let conversationHistory = [];
let currentConvoId = null;
let abortController = null;
let selectedVfsPath = null;
let currentPreviewPath = null;

const CONVO_KEY = "browser_agent_conversations_v1";
function loadConvos() {
  try {
    const raw = localStorage.getItem(CONVO_KEY);
    if (raw) { const p = JSON.parse(raw); if (Array.isArray(p)) return p; }
  } catch { /* ignore */ }
  return [];
}
function saveConvos(convos) {
  try { localStorage.setItem(CONVO_KEY, JSON.stringify(convos.slice(0, 50))); } catch { /* ignore */ }
}
let conversations = loadConvos();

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

// ---------- Unified top model picker ----------
function topPickerOptions() {
  const opts = [];
  for (const m of WEBLLM_MODELS) opts.push(planGatedOption(`webllm::${m.id}`, `${m.label} · WebGPU`));
  for (const m of TRANSFORMERS_MODELS) opts.push(planGatedOption(`transformers::${m.id}`, `${m.label} · CPU`));
  for (const [k, p] of Object.entries(CLOUD_PRESETS)) opts.push({ value: `cloud::${k}`, label: `${p.label} · API`, locked: false });
  return opts;
}
function planGatedOption(value, label) {
  if (isModelAllowed(planId, value)) return { value, label, locked: false };
  const need = minPlanForModel(value);
  return { value, label: `🔒 ${label} · ${need ? need.name : ""}`, locked: true };
}
function currentPickerValue() {
  const s = llm.settings;
  return s.backend === "cloud" ? `cloud::${s.cloudPreset}` : `${s.backend}::${s.backend === "webllm" ? s.webllmModel : s.transformersModel}`;
}
function enforcePlanModel() {
  if (isModelAllowed(planId, currentPickerValue())) return false;
  const first = getPlan(planId).models[0];
  const sep = first.indexOf("::");
  const backend = first.slice(0, sep);
  const model = first.slice(sep + 2);
  if (backend === "webllm") {
    llm.saveSettings({ backend, webllmModel: model });
    els.webllmModelSelect.value = model;
  } else {
    llm.saveSettings({ backend, transformersModel: model });
    els.tfModelSelect.value = model;
  }
  els.backendSelect.value = backend;
  syncBackendVisibility();
  syncTopPicker();
  return true;
}
function setPlan(id) {
  planId = getPlan(id).id;
  try { localStorage.setItem(PLAN_KEY, planId); } catch {}
  fillEngineSelects();
  buildTopPicker();
  const switched = enforcePlanModel();
  renderPlanBadge();
  renderPlanCards();
  toast(switched ? `Plan: ${getPlan(planId).name} — model switched to your plan` : `Plan: ${getPlan(planId).name}`);
}
function renderPlanBadge() {
  const p = getPlan(planId);
  els.planBadge.textContent = p.price ? `${p.name} ($${p.price}/mo)` : `${p.name} (free)`;
}

// ---------- Account + settings (local only) ----------
const ACCOUNT_KEY = "vervox_account_v1";
function loadAccount() {
  let a = {};
  try { a = JSON.parse(localStorage.getItem(ACCOUNT_KEY)) || {}; } catch {}
  return { theme: "system", defaultSteps: 6, defaultTemperature: 0.3, customInstructions: "", notifications: false, voiceInput: false, voiceReply: false, googleClientId: "", signedInWith: null, avatarUrl: "", ...a };
}
function applyTheme() {
  const t = loadAccount().theme || "system";
  const resolved = t === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : t;
  document.documentElement.dataset.theme = resolved;
}
function saveAccount(a) { try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a)); } catch {} }
function renderAccount() {
  const a = loadAccount();
  const display = a.name || "Guest";
  if (els.accountBadge) els.accountBadge.textContent = display;
  if (els.acctAvatar) els.acctAvatar.textContent = display.charAt(0).toUpperCase();
  if (els.acctName) els.acctName.textContent = display;
  if (els.acctEmail) els.acctEmail.textContent = a.email || "No email saved — local only";
  if (els.acctPlan) {
    const p = getPlan(planId);
    els.acctPlan.textContent = isTestUnlocked()
      ? `Plan: ${p.name} ($${p.price}/mo) · Test unlock active — all plans free`
      : `Plan: ${p.name} (${p.price ? `$${p.price}/mo` : "free"})`;
  }
  const on = isTestUnlocked();
  if (els.acctUnlockToggle) els.acctUnlockToggle.checked = on;
  if (els.setUnlockToggle) els.setUnlockToggle.checked = on;
  const signedIn = !!a.signedInWith;
  if (els.acctAuthStatus) els.acctAuthStatus.textContent = signedIn ? `Signed in${a.signedInWith === "demo" ? " (demo)" : ""} as ${a.email || display}` : "Not signed in — local guest session";
  if (els.signOutBtn) els.signOutBtn.style.display = signedIn ? "" : "none";
  if (els.acctAvatar) els.acctAvatar.innerHTML = a.avatarUrl ? `<img src="${escapeHtml(a.avatarUrl)}" alt="" referrerpolicy="no-referrer">` : display.charAt(0).toUpperCase();
  renderGoogleButton();
}
function applyTestUnlock(on) {
  setTestUnlocked(on);
  if (on) {
    // Stash the user's real selected plan first: setPlan("max") would
    // otherwise overwrite PLAN_KEY and toggling off could never restore it.
    try {
      if (!localStorage.getItem("vervox_plan_before_unlock_v1")) {
        localStorage.setItem("vervox_plan_before_unlock_v1", localStorage.getItem(PLAN_KEY) || "free");
      }
    } catch {}
    setPlan("max");
  } else {
    let restore = "free";
    try { restore = localStorage.getItem("vervox_plan_before_unlock_v1") || restore; } catch {}
    if (!PLANS.some((p) => p.id === restore)) restore = "free";
    setPlan(restore);
    try { localStorage.removeItem("vervox_plan_before_unlock_v1"); } catch {}
  }
  renderAccount();
}
function openSettings(pane = "general") {
  const a = loadAccount();
  els.setNameInput.value = a.name || "";
  els.setEmailInput.value = a.email || "";
  els.setStepsInput.value = a.defaultSteps ?? 6;
  els.themeSelect.value = a.theme || "system";
  els.setTempInput.value = a.defaultTemperature ?? 0.3;
  els.customInstructionsInput.value = a.customInstructions || "";
  els.notifToggle.checked = !!a.notifications;
  els.voiceInputToggle.checked = !!a.voiceInput;
  els.voiceReplyToggle.checked = !!a.voiceReply;
  els.googleClientIdInput.value = a.googleClientId || "";
  els.setUnlockToggle.checked = isTestUnlocked();
  showSettingsPane(pane);
  els.settingsModal.classList.add("open");
}
function showSettingsPane(name) {
  document.querySelectorAll(".settings-nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.pane === name));
  document.querySelectorAll(".settings-pane").forEach((p) => p.classList.toggle("active", p.dataset.pane === name));
}
let pendingPlanConfirm = null;
function renderPlanCards() {
  els.planCardsGrid.innerHTML = "";
  for (const p of PLANS) {
    const card = document.createElement("div");
    card.className = "plan-card" + (p.id === planId ? " current" : "") + (pendingPlanConfirm === p.id ? " confirming" : "");
    const feats = p.features.map((f) => `<li>${escapeHtml(f)}</li>`).join("");
    card.innerHTML = `<div class="plan-name">${escapeHtml(p.name)}</div>
      <div class="plan-price">$${p.price}<small>/mo</small></div>
      <div class="plan-tag">${escapeHtml(p.tagline)}</div>
      <ul class="plan-feats">${feats}</ul>`;
    const btn = document.createElement("button");
    btn.className = "btn" + (p.id === planId ? "" : " btn-primary");
    if (p.id === planId) { btn.textContent = "Current plan"; btn.disabled = true; }
    else if (pendingPlanConfirm === p.id) { btn.textContent = `Confirm $${p.price}/mo (demo)`; btn.classList.add("btn-primary"); }
    else btn.textContent = p.price ? `Subscribe $${p.price}` : "Downgrade";
    // Whole card is clickable (button clicks bubble here): first click arms
    // the confirm state, second click applies the plan.
    card.addEventListener("click", () => {
      if (p.id === planId) return;
      if (pendingPlanConfirm !== p.id) { pendingPlanConfirm = p.id; renderPlanCards(); return; }
      pendingPlanConfirm = null;
      setPlan(p.id);
    });
    card.appendChild(btn);
    els.planCardsGrid.appendChild(card);
  }
}
els.plansBtn.addEventListener("click", () => { pendingPlanConfirm = null; renderPlanCards(); els.pricingModal.classList.add("open"); });
els.closePricingBtn.addEventListener("click", () => els.pricingModal.classList.remove("open"));
els.pricingModal.addEventListener("click", (e) => { if (e.target === els.pricingModal) els.pricingModal.classList.remove("open"); });
els.settingsBtn?.addEventListener("click", () => openSettings());
els.closeSettingsBtn?.addEventListener("click", () => els.settingsModal.classList.remove("open"));
els.settingsModal?.addEventListener("click", (e) => { if (e.target === els.settingsModal) els.settingsModal.classList.remove("open"); });
els.accountBtn?.addEventListener("click", () => { renderAccount(); els.accountModal.classList.add("open"); });
els.closeAccountBtn?.addEventListener("click", () => els.accountModal.classList.remove("open"));
els.accountModal?.addEventListener("click", (e) => { if (e.target === els.accountModal) els.accountModal.classList.remove("open"); });
els.saveSettingsBtn?.addEventListener("click", () => {
  const a = loadAccount();
  a.name = els.setNameInput.value.trim();
  a.email = els.setEmailInput.value.trim();
  a.defaultSteps = Math.min(15, Math.max(1, Number(els.setStepsInput.value) || 6));
  a.theme = els.themeSelect.value;
  a.defaultTemperature = Math.min(1.5, Math.max(0, Number(els.setTempInput.value) || 0));
  a.customInstructions = els.customInstructionsInput.value.trim();
  a.notifications = els.notifToggle.checked;
  a.voiceInput = els.voiceInputToggle.checked;
  a.voiceReply = els.voiceReplyToggle.checked;
  a.googleClientId = els.googleClientIdInput.value.trim();
  saveAccount(a);
  applyTestUnlock(els.setUnlockToggle.checked);
  applyTheme();
  updateMicVisibility();
  if (a.notifications) { try { Notification.requestPermission(); } catch {} }
  els.settingsModal.classList.remove("open");
  toast("Settings saved");
});
els.acctUnlockToggle?.addEventListener("change", () => applyTestUnlock(els.acctUnlockToggle.checked));
els.acctManageBtn?.addEventListener("click", () => { els.accountModal.classList.remove("open"); pendingPlanConfirm = null; renderPlanCards(); els.pricingModal.classList.add("open"); });
els.acctEditBtn?.addEventListener("click", () => { els.accountModal.classList.remove("open"); openSettings(); });
els.clearAllBtn?.addEventListener("click", () => {
  if (!confirm("Clear ALL Vervox local data (agents, chats, settings, plan)? This cannot be undone.")) return;
  Object.keys(localStorage).filter((k) => /vervox|browser_agent/i.test(k)).forEach((k) => localStorage.removeItem(k));
  location.reload();
});
document.querySelectorAll(".settings-nav-btn").forEach((b) => b.addEventListener("click", () => showSettingsPane(b.dataset.pane)));
els.testNotifBtn?.addEventListener("click", async () => {
  const perm = await Notification.requestPermission().catch(() => "denied");
  if (perm === "granted") new Notification("Vervox", { body: "Notifications work ✓" });
  else toast("Notifications not granted");
});
els.exportDataBtn?.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), account: loadAccount(), planId, conversations }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "vervox-export.json"; a.click();
  URL.revokeObjectURL(url);
  toast("Exported vervox-export.json");
});
els.resetSettingsBtn?.addEventListener("click", () => {
  if (!confirm("Reset settings and account to defaults? Chats and agents are kept.")) return;
  try { localStorage.removeItem(ACCOUNT_KEY); } catch {}
  location.reload();
});
// --- Voice input ---
function updateMicVisibility() {
  if (els.micBtn) els.micBtn.style.display = loadAccount().voiceInput ? "" : "none";
}
let recognition = null;
els.micBtn?.addEventListener("click", () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast("Voice input not supported in this browser"); return; }
  if (recognition) { recognition.stop(); recognition = null; els.micBtn.classList.remove("recording"); return; }
  recognition = new SR();
  recognition.interimResults = true;
  recognition.onresult = (ev) => {
    let text = "";
    for (const r of ev.results) text += r[0].transcript;
    const inTerm = document.querySelector("main.main")?.classList.contains("term-mode");
    const el = inTerm ? els.termInput : els.promptInput;
    if (el) { el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); }
  };
  recognition.onend = () => { recognition = null; els.micBtn?.classList.remove("recording"); };
  recognition.onerror = () => { recognition = null; els.micBtn?.classList.remove("recording"); };
  try { recognition.start(); els.micBtn.classList.add("recording"); } catch { recognition = null; }
});
// --- Google sign-in (GIS; needs Client ID in Settings) ---
let gisLoaded = false, gisRenderedFor = "";
function loadGIS() {
  return new Promise((resolve) => {
    if (window.google?.accounts?.id) return resolve(true);
    if (gisLoaded) return resolve(false);
    gisLoaded = true;
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}
async function renderGoogleButton() {
  const wrap = els.googleBtnWrap;
  if (!wrap) return;
  const cid = loadAccount().googleClientId;
  if (!cid) { wrap.innerHTML = ""; gisRenderedFor = ""; return; }
  if (gisRenderedFor === cid) return;
  if (!(await loadGIS())) return;
  gisRenderedFor = cid;
  wrap.innerHTML = "";
  google.accounts.id.initialize({
    client_id: cid,
    callback: (resp) => {
      try {
        const payload = JSON.parse(atob(resp.credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        const a = loadAccount();
        a.name = payload.name || a.name || "";
        a.email = payload.email || a.email || "";
        a.avatarUrl = payload.picture || "";
        a.signedInWith = "google";
        saveAccount(a);
        renderAccount();
        toast(`Signed in as ${a.email}`);
      } catch { toast("Google sign-in failed to parse"); }
    },
  });
  google.accounts.id.renderButton(wrap, { theme: "outline", size: "large", text: "signin_with" });
}
els.googleSignInBtn?.addEventListener("click", async () => {
  if (!loadAccount().googleClientId) { toast("Add your Google Client ID in Settings → Account & security first"); openSettings("account"); return; }
  gisRenderedFor = "";
  await renderGoogleButton();
  toast("Use the Google button above to finish signing in");
});
els.demoSignInBtn?.addEventListener("click", () => {
  const a = loadAccount();
  const email = a.email || prompt("Demo Gmail sign-in — enter an email (stored locally only):");
  if (!email) return;
  a.email = email;
  if (!a.name) a.name = email.split("@")[0];
  a.signedInWith = "demo";
  a.avatarUrl = "";
  saveAccount(a);
  renderAccount();
  toast(`Demo signed in as ${email}`);
});
els.signOutBtn?.addEventListener("click", () => {
  const a = loadAccount();
  a.signedInWith = null;
  a.avatarUrl = "";
  saveAccount(a);
  renderAccount();
  toast("Signed out");
});
renderAccount();
applyTheme();
updateMicVisibility();
function buildTopPicker() {
  els.topModelSelect.innerHTML = topPickerOptions().map((o) => `<option value="${escapeHtml(o.value)}"${o.locked ? " disabled" : ""}>${escapeHtml(o.label)}</option>`).join("");
  syncTopPicker();
}
function syncTopPicker() {
  const s = llm.settings;
  const val = s.backend === "cloud" ? `cloud::${s.cloudPreset}` : `${s.backend}::${s.backend === "webllm" ? s.webllmModel : s.transformersModel}`;
  if ([...els.topModelSelect.options].some((o) => o.value === val)) els.topModelSelect.value = val;
}
els.topModelSelect.addEventListener("change", () => {
  const [backend, rest] = String(els.topModelSelect.value).split("::");
  if (backend === "cloud") {
    const preset = CLOUD_PRESETS[rest] ? rest : "openrouter";
    const p = CLOUD_PRESETS[preset];
    llm.saveSettings({ backend: "cloud", cloudPreset: preset, cloudBaseUrl: p.baseUrl, cloudModel: p.defaultModel, cloudProtocol: p.protocol });
    els.cloudPresetSelect.value = preset;
    els.cloudBaseUrlInput.value = p.baseUrl;
    els.cloudModelInput.value = p.defaultModel;
  } else if (backend === "webllm") {
    llm.saveSettings({ backend, webllmModel: rest });
    els.webllmModelSelect.value = rest;
  } else {
    llm.saveSettings({ backend, transformersModel: rest });
    els.tfModelSelect.value = rest;
  }
  els.backendSelect.value = backend;
  syncBackendVisibility();
});

// ---------- Engine panel ----------
function fillEngineSelects() {
  els.webllmModelSelect.innerHTML = WEBLLM_MODELS.map((m) => {
    const o = planGatedOption(`webllm::${m.id}`, `${m.label} · ${m.size}`);
    return `<option value="${m.id}"${o.locked ? " disabled" : ""}>${escapeHtml(o.label)}</option>`;
  }).join("");
  els.tfModelSelect.innerHTML = TRANSFORMERS_MODELS.map((m) => {
    const o = planGatedOption(`transformers::${m.id}`, `${m.label} · ${m.size}`);
    return `<option value="${m.id}"${o.locked ? " disabled" : ""}>${escapeHtml(o.label)}</option>`;
  }).join("");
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
  syncTopPicker();
}
function syncBackendVisibility() {
  const b = els.backendSelect.value;
  els.webllmControls.style.display = b === "webllm" ? "" : "none";
  els.transformersControls.style.display = b === "transformers" ? "" : "none";
  els.cloudControls.style.display = b === "cloud" ? "" : "none";
  els.loadModelBtn.textContent = b === "cloud" ? "Save" : "Load";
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
  const out = llm.saveSettings(patch);
  syncTopPicker();
  return out;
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
    toast(`Ready: ${llm.getActiveModelLabel()}`);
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

// ---------- Sidebar: agents + chats ----------
function renderAgentList() {
  const all = registry.listAll();
  els.agentList.innerHTML = all.length ? "" : `<div style="padding: 4px 8px; font-size: 12.5px; color: var(--muted);">No agents yet — build one below.</div>`;
  for (const a of all) {
    const div = document.createElement("div");
    div.className = "agent-item" + (a.id === activeAgentId ? " active" : "");
    div.innerHTML = `<div class="agent-icon">${escapeHtml(a.icon || "🤖")}</div><div class="agent-meta"><div class="agent-name">${escapeHtml(a.name)}</div><div class="agent-role">${escapeHtml(a.role)}</div></div>`;
    div.addEventListener("click", () => selectAgent(a.id));
    els.agentList.appendChild(div);
  }
}
function selectAgent(id) {
  activeAgentId = id || null;
  activeAgent = id ? registry.getById(id) : undefined;
  if (!activeAgent) {
    renderAgentList();
    renderChatList();
    renderFirstRun();
    syncComposerEnabled();
    return;
  }
  startNewChat();
  els.activeAgentIcon.textContent = activeAgent.icon || "🤖";
  els.activeAgentName.textContent = activeAgent.name;
  els.enabledToolsCount.textContent = `${activeAgent.tools.length} tools`;
  renderAgentList();
  syncComposerEnabled();
}
function syncComposerEnabled() {
  const ok = !!activeAgent;
  els.promptInput.disabled = !ok;
  if (els.termInput) els.termInput.disabled = !ok;
  els.sendBtn.disabled = !ok;
  if (ok) els.promptInput.placeholder = "Message Vervox… (Enter to run, Shift+Enter for newline)";
  else els.promptInput.placeholder = "Create an agent first…";
}
function renderFirstRun() {
  currentConvoId = null;
  conversationHistory = [];
  els.loopStepLabel.textContent = "Idle";
  els.timeline.innerHTML = "";
  const hero = document.createElement("div");
  hero.className = "greeting";
  hero.innerHTML = `<h1>Build your first agent</h1><p>Agents live entirely in Vervox — name yours, give it a system prompt, and pick the tools it may use.</p><div class="suggestion-grid"><button class="suggestion-card" id="firstAgentBtn">＋ Create an agent<small>Starter template included — ready in seconds</small></button></div>`;
  els.timeline.appendChild(hero);
  hero.querySelector("#firstAgentBtn").addEventListener("click", () => openAgentModal(null));
  els.activeAgentIcon.textContent = "🤖";
  els.activeAgentName.textContent = "No agent yet";
  els.enabledToolsCount.textContent = "";
}
function renderChatList() {
  els.chatList.innerHTML = conversations.length ? "" : `<div style="padding: 4px 8px; font-size: 12.5px; color: var(--muted);">No chats yet</div>`;
  for (const c of conversations) {
    const div = document.createElement("div");
    div.className = "chat-item" + (c.id === currentConvoId ? " active" : "");
    div.innerHTML = `<span class="title">${escapeHtml(c.title)}</span><button class="del" title="Delete chat">✕</button>`;
    div.querySelector("span.title").addEventListener("click", () => loadConversation(c.id));
    div.querySelector(".del").addEventListener("click", (e) => {
      e.stopPropagation();
      conversations = conversations.filter((x) => x.id !== c.id);
      saveConvos(conversations);
      if (currentConvoId === c.id) startNewChat();
      else renderChatList();
    });
    els.chatList.appendChild(div);
  }
}
function persistConversation() {
  if (!conversationHistory.length) return;
  const firstUser = conversationHistory.find((m) => m.role === "user");
  const title = (firstUser?.content || "Untitled chat").split("\n")[0].slice(0, 42);
  if (currentConvoId) {
    const existing = conversations.find((c) => c.id === currentConvoId);
    if (existing) {
      existing.history = conversationHistory;
      existing.title = title;
      existing.updatedAt = Date.now();
    }
  } else {
    currentConvoId = `chat-${Date.now().toString(36)}`;
    conversations.unshift({ id: currentConvoId, title, agentId: activeAgentId, history: conversationHistory, updatedAt: Date.now() });
  }
  saveConvos(conversations);
  renderChatList();
}
function loadConversation(id) {
  const c = conversations.find((x) => x.id === id);
  if (!c) return;
  const agent = registry.getById(c.agentId);
  if (!agent) { toast("That chat's agent was deleted"); return; }
  activeAgentId = agent.id;
  activeAgent = agent;
  currentConvoId = c.id;
  conversationHistory = c.history || [];
  els.activeAgentIcon.textContent = activeAgent.icon || "🤖";
  els.activeAgentName.textContent = activeAgent.name;
  els.enabledToolsCount.textContent = `${activeAgent.tools.length} tools`;
  renderAgentList();
  renderChatList();
  replayHistory();
}
function replayHistory() {
  els.timeline.innerHTML = "";
  for (const m of conversationHistory) {
    if (m.role === "user" && !m.content.startsWith("<tool_result")) {
      appendUserMessage(m.content);
    } else if (m.role === "assistant") {
      const parsed = parseAssistantOutput(m.content, activeAgent.tools);
      if (parsed.visibleText || parsed.thought) {
        startAssistantCard(0, 0, true);
        finalizeAssistantCard({ thought: parsed.thought, visibleText: parsed.visibleText, stats: null });
      }
    }
  }
  if (!conversationHistory.length) renderGreeting();
}
function startNewChat() {
  currentConvoId = null;
  conversationHistory = [];
  if (els.termOutput) els.termOutput.innerHTML = "";
  els.loopStepLabel.textContent = "Idle";
  renderChatList();
  renderGreeting();
}
els.newChatBtn.addEventListener("click", startNewChat);

// ---------- Thread rendering ----------
function getThread() {
  let thread = els.timeline.querySelector(".thread");
  if (!thread) {
    els.timeline.innerHTML = "";
    thread = document.createElement("div");
    thread.className = "thread";
    els.timeline.appendChild(thread);
  }
  return thread;
}
function renderGreeting() {
  if (!activeAgent) return renderFirstRun();
  els.timeline.innerHTML = "";
  const hero = document.createElement("div");
  hero.className = "greeting";
  const missions = (activeAgent.missions || []).map((m) => {
    const [head, ...rest] = m.split(/[`\n]/);
    return `<button class="suggestion-card" data-mission="${escapeHtml(m)}">${escapeHtml(head)}<small>${escapeHtml(rest.join(" ").replace(/`/g, "").slice(0, 80))}</small></button>`;
  }).join("");
  hero.innerHTML = `<h1>What can ${escapeHtml(activeAgent.name)} do for you?</h1><p>${escapeHtml(activeAgent.role)} · running 100% in Vervox · ${escapeHtml(llm.getActiveModelLabel())}</p><div class="suggestion-grid">${missions}</div>`;
  els.timeline.appendChild(hero);
  hero.querySelectorAll("[data-mission]").forEach((btn) => {
    btn.addEventListener("click", () => { els.promptInput.value = btn.dataset.mission; void runUserGoal(); });
  });
}
function appendUserMessage(text) {
  const thread = getThread();
  const empty = els.timeline.querySelector(".greeting");
  if (empty) empty.remove();
  const div = document.createElement("div");
  div.className = "msg-user";
  div.textContent = text;
  thread.appendChild(div);
  els.timeline.scrollTop = els.timeline.scrollHeight;
}

let currentAssistantCard = null;
function startAssistantCard(step, maxSteps, isReplay = false) {
  const thread = getThread();
  const card = document.createElement("div");
  card.className = "msg-assistant";
  card.innerHTML = `<div class="msg-header"><span>${escapeHtml(activeAgent.icon)} ${escapeHtml(activeAgent.name)}${step ? ` · step ${step}/${maxSteps}` : ""}</span><span class="turn-stats"></span></div>
    <details class="thought-box" style="display:none;"><summary>Reasoning</summary><div class="thought-body"></div></details>
    <div class="md-body"></div>`;
  thread.appendChild(card);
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
    currentAssistantCard.statsEl.textContent = `${stats.tokPerSec} tok/s`;
    els.tokRateBadge.textContent = `${stats.tokPerSec} tok/s`;
  }
  currentAssistantCard = null;
  els.timeline.scrollTop = els.timeline.scrollHeight;
}
function renderToolCard(step, toolCall) {
  const thread = getThread();
  const id = `tool-${step}-${toolCall.id}`;
  const div = document.createElement("div");
  div.className = "tool-card";
  div.id = id;
  div.innerHTML = `<div class="tool-card-top"><span class="tool-badge">🛠 ${escapeHtml(toolCall.name)}</span><span class="tool-status running">running…</span></div>
    <details><summary>arguments</summary><pre class="tool-pre">${escapeHtml(JSON.stringify(toolCall.arguments, null, 2))}</pre></details>
    <details class="result-details"><summary>result</summary><pre class="tool-pre result-pre">…</pre></details>`;
  thread.appendChild(div);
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

// ---------- Terminal view ----------
let termStreamEl = null;
let termBooted = false;
function scrollTerm() { if (els.termOutput) els.termOutput.scrollTop = els.termOutput.scrollHeight; }
function termPrint(text, cls = "") {
  if (!els.termOutput) return document.createElement("div");
  const d = document.createElement("div");
  if (cls) d.className = cls;
  d.textContent = text;
  els.termOutput.appendChild(d);
  scrollTerm();
  return d;
}
function termBoot() {
  if (termBooted) return;
  termBooted = true;
  termPrint("Vervox agent terminal — type a goal and press Enter. `clear` resets.", "term-dim");
}
function syncTermPrompt() {
  const n = (activeAgent?.name || "agent").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (els.termPrompt) els.termPrompt.textContent = `${n || "agent"}@vervox:~$`;
}
function termEcho(prompt) { syncTermPrompt(); termPrint(`${els.termPrompt?.textContent || "agent@vervox:~$"} ${prompt}`, "term-user"); }
function termStream(text) {
  if (!termStreamEl || !termStreamEl.isConnected) termStreamEl = termPrint("", "term-stream");
  termStreamEl.textContent = text;
  scrollTerm();
}
function setTerminalMode(on) {
  document.querySelector("main.main")?.classList.toggle("term-mode", on);
  els.termToggleBtn?.classList.toggle("active", on);
  if (els.termToggleBtn) els.termToggleBtn.title = on ? "Chat view" : "Terminal agent view";
  if (on) { termBoot(); syncTermPrompt(); els.termInput?.focus(); }
}
els.termToggleBtn?.addEventListener("click", () => setTerminalMode(!document.querySelector("main.main")?.classList.contains("term-mode")));
els.termOutput?.addEventListener("click", () => els.termInput?.focus());
els.termCloseBtn?.addEventListener("click", () => setTerminalMode(false));
els.termInput?.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const v = els.termInput.value.trim();
  if (!v) return;
  els.termInput.value = "";
  if (v === "clear") { els.termOutput.innerHTML = ""; termStreamEl = null; termBooted = false; termBoot(); return; }
  void runUserGoal(v);
});

// ---------- Run loop ----------
async function runUserGoal(promptText) {
  if (!activeAgent) { toast("Create an agent first"); openAgentModal(null); return; }
  const prompt = (promptText ?? els.promptInput.value).trim();
  if (!prompt) return;
  if (abortController) { toast("Agent already running — stop it first"); return; }
  persistEngineFromUI();
  abortController = new AbortController();
  els.sendBtn.style.display = "none";
  els.stopBtn.style.display = "";
  els.promptInput.value = "";
  autosizeComposer();
  els.loopStepLabel.textContent = "Working…";
  appendUserMessage(prompt);
  persistConversation();
  termEcho(prompt);
  if (els.termInput) els.termInput.disabled = true;

  const toolCardIds = new Map();
  try {
    const result = await runAgentLoop({
      agent: (() => { const ci = loadAccount().customInstructions; return ci ? { ...activeAgent, systemPrompt: `${activeAgent.systemPrompt || ""}\n\nUser custom instructions:\n${ci}` } : activeAgent; })(),
      history: conversationHistory,
      userPrompt: prompt,
      llm, toolbox,
      signal: abortController.signal,
      callbacks: {
        onStepStart: ({ step, maxSteps }) => {
          els.loopStepLabel.textContent = `Step ${step}/${maxSteps}`;
          termPrint(`── step ${step}/${maxSteps} ──`, "term-step");
          startAssistantCard(step, maxSteps);
        },
        onAssistantStream: ({ thought, visibleText, pendingToolCall }) => {
          streamAssistantText(thought, visibleText, pendingToolCall);
          termStream(visibleText || thought || "");
        },
        onAssistantDone: (info) => {
          finalizeAssistantCard(info); persistConversation();
          const acct = loadAccount();
          if (acct.notifications && document.hidden && "Notification" in window && Notification.permission === "granted") {
            new Notification(`${activeAgent.icon} ${activeAgent.name} finished`, { body: (info?.visibleText || "Done").slice(0, 120) });
          }
          if (acct.voiceReply && info?.visibleText) {
            try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(info.visibleText.slice(0, 400))); } catch {}
          }
          if (termStreamEl?.isConnected && !termStreamEl.textContent.trim()) termStreamEl.remove();
          termStreamEl = null;
          const tps = info?.stats?.tokPerSec || info?.tokPerSec;
          termPrint(tps ? `✓ ${tps} tok/s` : "✓ done", "term-dim");
        },
        onToolStart: ({ toolCall }) => {
          toolCardIds.set(toolCall.id, renderToolCard(0, toolCall));
          termPrint(`→ ${toolCall.name}(${JSON.stringify(toolCall.arguments ?? {}).slice(0, 180)})`, "term-tool");
        },
        onToolEnd: ({ toolCall, output, isError, durationMs }) => {
          updateToolCard(toolCardIds.get(toolCall.id), output, isError, durationMs);
          persistConversation();
          const str = typeof output === "string" ? output : JSON.stringify(output);
          termPrint(`${isError ? "✗" : "✓"} ${toolCall.name} · ${durationMs}ms${str ? "\n" + str.slice(0, 800) : ""}`, isError ? "term-err" : "term-dim");
        },
      },
    });
    els.loopStepLabel.textContent = result.degenerate
      ? "Model too small for this task — upgrade below"
      : result.completed ? `Done in ${result.steps} step(s)` : `Stopped after ${result.steps} step(s)`;
    termPrint(result.degenerate ? "✗ Model too small for this task — upgrade the plan or use an API key model" : result.completed ? `✓ Done in ${result.steps} step(s)` : `■ Stopped after ${result.steps} step(s)`, result.completed ? "term-ok" : "term-err");
    if (result.degenerate) toast("Small model looped on tool syntax — try Plus/Max or an API key model");
    persistConversation();
  } catch (err) {
    if (abortController?.signal.aborted) {
      els.loopStepLabel.textContent = "Stopped";
    } else {
      els.loopStepLabel.textContent = "Error";
      termPrint(`✗ ${err?.message || err}`, "term-err");
      appendUserMessage(`⚠️ Agent error: ${err?.message || err}`);
      llm.onStatus({ state: "error", label: String(err?.message || err).slice(0, 140) });
    }
  } finally {
    abortController = null;
    els.sendBtn.style.display = "";
    els.stopBtn.style.display = "none";
    if (els.termInput) els.termInput.disabled = !activeAgent;
    if (document.querySelector("main.main")?.classList.contains("term-mode")) els.termInput?.focus();
  }
}
els.sendBtn.addEventListener("click", () => runUserGoal());
els.promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void runUserGoal(); }
});
els.stopBtn.addEventListener("click", () => {
  abortController?.abort();
  llm.abort();
});
const STARTER_TEMPLATE = {
  name: "Assistant",
  role: "Generalist browser agent",
  icon: "🤖",
  temperature: 0.3,
  maxSteps: 6,
  tools: ["vfs_list", "vfs_read", "vfs_write", "render_preview", "js_eval", "web_fetch", "memory_store", "todo_update"],
  systemPrompt: `You are a helpful generalist agent running entirely in the user's browser. Use your tools (file system, JS sandbox, live preview, web fetch, memory, todos) whenever action beats talking. Keep replies crisp and direct.`,
  missions: [
    "List the files in the workspace and summarize what's there.",
    "Build a small interactive widget as an HTML file and preview it.",
  ],
};
els.templateAgentBtn.addEventListener("click", () => {
  document.getElementById("agentNameInput").value = STARTER_TEMPLATE.name;
  document.getElementById("agentRoleInput").value = STARTER_TEMPLATE.role;
  document.getElementById("agentIconInput").value = STARTER_TEMPLATE.icon;
  document.getElementById("agentTempInput").value = STARTER_TEMPLATE.temperature;
  document.getElementById("agentStepsInput").value = STARTER_TEMPLATE.maxSteps;
  document.getElementById("agentPromptInput").value = STARTER_TEMPLATE.systemPrompt;
  document.getElementById("agentMissionsInput").value = STARTER_TEMPLATE.missions.join("\n");
  const allowed = new Set(STARTER_TEMPLATE.tools);
  document.querySelectorAll("#agentToolsGrid input[data-tool]").forEach((c) => { c.checked = allowed.has(c.dataset.tool); });
  toast("Starter template loaded");
});
els.deleteChatBtn.addEventListener("click", () => {
  conversationHistory = [];
  currentConvoId = null;
  renderChatList();
  renderGreeting();
  els.loopStepLabel.textContent = "Idle";
  toast("Chat cleared");
});
function autosizeComposer() {
  els.promptInput.style.height = "auto";
  els.promptInput.style.height = Math.min(els.promptInput.scrollHeight, 180) + "px";
}
els.promptInput.addEventListener("input", autosizeComposer);

// ---------- Sidebar / canvas toggles ----------
els.sideCollapseBtn.addEventListener("click", () => {
  els.sidebar.classList.add("hidden");
  els.sideExpandBtn.style.display = "";
});
els.sideExpandBtn.addEventListener("click", () => {
  els.sidebar.classList.remove("hidden");
  els.sideExpandBtn.style.display = "none";
});
if (matchMedia("(max-width: 900px)").matches) {
  els.sidebar.classList.add("hidden");
  els.sideExpandBtn.style.display = "";
}
function openCanvas() { document.body.classList.add("canvas-open"); }
function closeCanvas() { document.body.classList.remove("canvas-open"); }
els.canvasToggleBtn.addEventListener("click", () => document.body.classList.toggle("canvas-open"));
els.canvasCloseBtn.addEventListener("click", closeCanvas);

// ---------- Preview pane ----------
function renderPreview(path, html, title) {
  currentPreviewPath = path;
  els.previewFrame.srcdoc = html;
  refreshPreviewOptions();
  if (title) toast(`Preview: ${title}`);
  openCanvas();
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
  if (!selectedVfsPath || !vfs.exists(selectedVfsPath)) selectedVfsPath = files[0]?.path || null;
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

// ---------- Activity: tasks, memory, console ----------
function renderTodoList() {
  const items = todos.items;
  els.todoListContainer.innerHTML = items.length ? "" : `<p style="color: var(--muted); font-size: 12.5px;">No tasks yet.</p>`;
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
  els.memoryListContainer.innerHTML = entries.length ? "" : `<p style="color: var(--muted); font-size: 12.5px;">No memories stored.</p>`;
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
function appendWorkerConsole(logs) {
  if (els.workerConsoleLog.textContent.startsWith("(Worker console idle)")) els.workerConsoleLog.textContent = "";
  for (const l of logs) els.workerConsoleLog.textContent += `[${l.level}] ${l.text}\n`;
  els.workerConsoleLog.scrollTop = els.workerConsoleLog.scrollHeight;
}
els.clearConsoleBtn.addEventListener("click", () => { els.workerConsoleLog.textContent = "(Worker console idle)"; });

// ---------- Tabs ----------
function switchTab(name) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${name}`));
}
document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => { switchTab(b.dataset.tab); openCanvas(); }));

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
    if (!activeAgent) { els.manualToolOutput.textContent = "Create an agent first — the tester runs inside the active agent's tool allowlist."; return; }
    const out = await toolbox.execute(els.manualToolSelect.value, args, activeAgent.tools.includes(els.manualToolSelect.value) ? activeAgent.tools : null);
    els.manualToolOutput.textContent = JSON.stringify(out, null, 2).slice(0, 8000);
  } catch (err) {
    els.manualToolOutput.textContent = `Error: ${err?.message || err}`;
  }
});

// ---------- Agent modal ----------
let editingAgentId = null;
function openAgentModal(agent = null) {
  editingAgentId = agent?.id || null;
  els.modalHeading.textContent = agent ? `Configure — ${agent.name}` : "Build an agent";
  els.agentNameInput.value = agent?.name || "";
  els.agentRoleInput.value = agent?.role || "";
  els.agentIconInput.value = agent?.icon || "🤖";
  els.agentStepsInput.value = agent?.maxSteps ?? loadAccount().defaultSteps ?? 6;
  els.agentTempInput.value = agent?.temperature ?? loadAccount().defaultTemperature ?? 0.3;
  els.agentPromptInput.value = agent?.systemPrompt || "";
  els.agentMissionsInput.value = (agent?.missions || []).join("\n");
  els.agentToolsGrid.innerHTML = "";
  for (const t of toolbox.getDefinitions()) {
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
  const remaining = registry.listAll();
  selectAgent(remaining[0]?.id || null);
  toast("Custom agent deleted");
});
function renderCustomToolList() {
  const list = loadCustomTools();
  els.customToolList.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("div");
    empty.textContent = "No custom tools yet.";
    els.customToolList.appendChild(empty);
    return;
  }
  for (const t of list) {
    const row = document.createElement("div");
    row.className = "custom-tool-row";
    const label = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = t.name;
    label.appendChild(strong);
    label.appendChild(document.createTextNode(` — ${t.description || ""}`));
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "Delete";
    del.dataset.del = t.name;
    row.append(label, del);
    els.customToolList.appendChild(row);
  }
}

renderCustomToolList();

els.addCustomToolBtn.addEventListener("click", () => {
  let parameters = {};
  try {
    parameters = JSON.parse(els.customToolParamsInput.value.trim() || "{}");
  } catch {
    els.customToolStatus.textContent = "Parameters must be valid JSON.";
    return;
  }
  const tool = {
    name: els.customToolNameInput.value.trim(),
    description: els.customToolDescInput.value.trim(),
    parameters,
    code: els.customToolCodeInput.value,
  };
  const err = validateCustomTool(tool);
  if (err) {
    els.customToolStatus.textContent = err;
    return;
  }
  const list = loadCustomTools();
  list.push(tool);
  saveCustomTools(list);
  const label = document.createElement("label");
  label.className = "tool-check";
  label.innerHTML = `<input type="checkbox" data-tool="${tool.name}" checked /> ${tool.name}`;
  label.title = tool.description;
  els.agentToolsGrid.appendChild(label);
  renderCustomToolList();
  els.customToolStatus.textContent = `Added "${tool.name}" — ticked above; save the agent to use it.`;
  els.customToolNameInput.value = "";
  els.customToolDescInput.value = "";
  els.customToolParamsInput.value = "";
  els.customToolCodeInput.value = "";
});

els.customToolList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-del]");
  if (!btn) return;
  const name = btn.dataset.del;
  saveCustomTools(loadCustomTools().filter((t) => t.name !== name));
  renderCustomToolList();
  els.agentToolsGrid.querySelector(`input[data-tool="${name}"]`)?.closest("label")?.remove();
  els.customToolStatus.textContent = `Removed "${name}".`;
});

els.saveAgentBtn.addEventListener("click", () => {
  const checkedTools = [...els.agentToolsGrid.querySelectorAll("input[data-tool]:checked")].map((i) => i.dataset.tool);
  const saved = registry.upsert(sanitizeAgentConfig({
    id: editingAgentId || `agent-${Date.now().toString(36)}`,
    name: els.agentNameInput.value || "Custom Agent",
    role: els.agentRoleInput.value || "Hosted browser agent",
    icon: els.agentIconInput.value || "🤖",
    temperature: parseFloat(els.agentTempInput.value) || 0.3,
    maxSteps: parseInt(els.agentStepsInput.value, 10) || 6,
    tools: checkedTools,
    systemPrompt: els.agentPromptInput.value,
    missions: els.agentMissionsInput.value.split("\n"),
  }));
  els.agentModal.classList.remove("open");
  selectAgent(saved.id);
  toast(`Saved ${saved.name}`);
});
els.exportAgentJsonBtn.addEventListener("click", async () => {
  if (!activeAgent) return toast("Create an agent first");
  const blob = new Blob([JSON.stringify(activeAgent, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${activeAgent.id}.agent.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

// ---------- Share ----------
els.shareAgentBtn.addEventListener("click", async () => {
  if (!activeAgent) return toast("Create an agent first");
  const include = confirm("Include current VFS files in the shared URL? (OK = yes, Cancel = agent only)");
  const files = include ? vfs.snapshotPlain() : null;
  const hash = encodeAgentToHash(activeAgent, files);
  const url = `${location.origin}${location.pathname}${hash}`;
  try { await navigator.clipboard.writeText(url); toast("Shareable agent URL copied"); }
  catch { prompt("Copy your agent URL:", url); }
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
  buildTopPicker();
  enforcePlanModel();
  renderPlanBadge();
  fillManualTools();
  renderAgentList();
  renderChatList();
  if (!activeAgent) {
    renderFirstRun();
    syncComposerEnabled();
  } else {
    els.activeAgentIcon.textContent = activeAgent.icon || "🤖";
    els.activeAgentName.textContent = activeAgent.name;
    els.enabledToolsCount.textContent = `${activeAgent.tools.length} tools`;
    renderGreeting();
    syncComposerEnabled();
  }
  renderVfsList();
  refreshPreviewOptions();
  renderTodoList();
  renderMemoryList();
  autosizeComposer();
  try {
    const gpu = await probeWebGPU();
    els.gpuBadge.textContent = gpu.supported ? `WebGPU ✓ ${gpu.hasF16 ? "f16" : "f32"}` : "No WebGPU";
    els.gpuBadge.classList.toggle("ok", gpu.supported);
    if (!gpu.supported && llm.settings.backend === "webllm") {
      llm.saveSettings({ backend: "transformers" });
      els.backendSelect.value = "transformers";
      syncBackendVisibility();
      syncTopPicker();
    }
  } catch {
    els.gpuBadge.textContent = "GPU probe failed";
  }
  if (vfs.exists("welcome.html")) {
    currentPreviewPath = "welcome.html";
    els.previewFrame.srcdoc = vfs.read("welcome.html");
    refreshPreviewOptions();
  }
}

void init();
