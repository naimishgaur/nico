const VFS_STORAGE_KEY = "browser_agent_vfs_v1";
const MEM_STORAGE_KEY = "browser_agent_memory_v1";
const TODO_STORAGE_KEY = "browser_agent_todos_v1";

export const STARTER_FILES = {
  "README.md": `# Vervox Workspace

This Virtual File System (VFS) lives entirely inside your browser's \`localStorage\`.
Agents hosted on this site can read, write, execute JavaScript against these files in a Web Worker sandbox, and render interactive HTML/SVG previews.

## Try asking the agent
- "Build an interactive synth pad or Pomodoro timer in \`app.html\` and preview it."
- "Analyze \`data/latency.json\` with \`js_eval\`, generate an SVG bar chart in \`chart.svg\`, and render it."
- "Fetch the top 5 stories from Hacker News API and write a summary to \`hn-digest.md\`."
`,
  "data/latency.json": JSON.stringify(
    {
      benchmark: "Browser Inference Engines (Apple Silicon M-Series)",
      samples: [
        { engine: "WebLLM Qwen3-0.6B (WebGPU)", tokPerSec: 78.4, vramMB: 430 },
        { engine: "WebLLM Qwen2.5-Coder-1.5B (WebGPU)", tokPerSec: 46.2, vramMB: 1040 },
        { engine: "WebLLM Hermes-3-3B (WebGPU)", tokPerSec: 27.9, vramMB: 1920 },
        { engine: "Transformers.js SmolLM2-135M (WASM)", tokPerSec: 31.5, vramMB: 110 },
        { engine: "Transformers.js Qwen2.5-0.5B (WASM)", tokPerSec: 14.8, vramMB: 380 },
      ],
    },
    null,
    2
  ),
  "welcome.html": `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  :root { color-scheme: dark; }
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 30% 20%, #132034, #090c12 70%);
    color: #e2e8f0;
    font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  }
  .card {
    max-width: 420px;
    padding: 24px;
    border-radius: 14px;
    background: rgba(18, 24, 38, 0.85);
    border: 1px solid rgba(94, 234, 212, 0.28);
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #5eead4;
    background: rgba(94, 234, 212, 0.1);
    padding: 4px 10px;
    border-radius: 999px;
    margin-bottom: 12px;
  }
  h2 { margin: 0 0 8px; font-size: 20px; }
  p { margin: 0 0 16px; font-size: 13.5px; line-height: 1.55; color: #94a3b8; }
  canvas {
    width: 100%;
    height: 110px;
    border-radius: 8px;
    background: #080b10;
    border: 1px solid #1e293b;
    display: block;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="pill">Live Sandbox Preview</div>
    <h2>100% Browser-Hosted Agent Runtime</h2>
    <p>Artifacts written by the agent via <code>vfs_write</code> or <code>render_preview</code> execute inside this isolated iframe sandbox.</p>
    <canvas id="wave" width="380" height="110"></canvas>
  </div>
  <script>
    const c = document.getElementById("wave");
    const ctx = c.getContext("2d");
    let t = 0;
    function frame() {
      ctx.clearRect(0, 0, c.width, c.height);
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.strokeStyle = k === 0 ? "#5eead4" : k === 1 ? "#38bdf8" : "#818cf8";
        ctx.lineWidth = 2 - k * 0.4;
        for (let x = 0; x <= c.width; x += 4) {
          const y = 55 + Math.sin(x * 0.022 + t + k * 1.1) * (24 - k * 5) * Math.cos(x * 0.006 - t * 0.4);
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      t += 0.045;
      requestAnimationFrame(frame);
    }
    frame();
  </script>
</body>
</html>`,
};

function normalizePath(rawPath) {
  return String(rawPath || "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/");
}

export class BrowserVFS {
  constructor(onChange) {
    this.onChange = onChange;
    this.files = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(VFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fallback to starter files
    }
    const now = Date.now();
    const seeded = {};
    for (const [path, content] of Object.entries(STARTER_FILES)) {
      seeded[path] = { content, updatedAt: now };
    }
    this._persist(seeded);
    return seeded;
  }

  _persist(files = this.files) {
    try {
      localStorage.setItem(VFS_STORAGE_KEY, JSON.stringify(files));
    } catch {
      // Ignore quota errors on huge blobs
    }
  }

  _notify(changedPath = null, action = "update") {
    this._persist();
    if (this.onChange) this.onChange({ changedPath, action, files: this.list() });
  }

  reset(seedFiles = STARTER_FILES) {
    const now = Date.now();
    this.files = {};
    for (const [p, content] of Object.entries(seedFiles)) {
      this.files[normalizePath(p)] = { content: String(content), updatedAt: now };
    }
    this._notify(null, "reset");
  }

  seedAdditional(extraFiles = {}) {
    let touched = false;
    const now = Date.now();
    for (const [p, content] of Object.entries(extraFiles)) {
      const clean = normalizePath(p);
      if (clean) {
        this.files[clean] = { content: String(content), updatedAt: now };
        touched = true;
      }
    }
    if (touched) this._notify(null, "seed");
  }

  list() {
    return Object.entries(this.files)
      .map(([path, entry]) => ({
        path,
        bytes: new TextEncoder().encode(entry.content || "").length,
        lines: (entry.content || "").split("\n").length,
        updatedAt: entry.updatedAt || Date.now(),
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  exists(path) {
    const clean = normalizePath(path);
    return Object.prototype.hasOwnProperty.call(this.files, clean);
  }

  read(path) {
    const clean = normalizePath(path);
    if (!this.exists(clean)) {
      throw new Error(`File not found in VFS: "${clean}"`);
    }
    return this.files[clean].content;
  }

  write(path, content) {
    const clean = normalizePath(path);
    if (!clean) throw new Error("File path cannot be empty.");
    const str = String(content ?? "");
    this.files[clean] = { content: str, updatedAt: Date.now() };
    this._notify(clean, "write");
    return {
      path: clean,
      bytes: new TextEncoder().encode(str).length,
      lines: str.split("\n").length,
    };
  }

  delete(path) {
    const clean = normalizePath(path);
    if (!this.exists(clean)) {
      throw new Error(`Cannot delete non-existent file: "${clean}"`);
    }
    delete this.files[clean];
    this._notify(clean, "delete");
    return { deleted: clean };
  }

  snapshotPlain() {
    const out = {};
    for (const [k, v] of Object.entries(this.files)) {
      out[k] = v.content;
    }
    return out;
  }
}

export class AgentMemoryStore {
  constructor(onChange) {
    this.onChange = onChange;
    this.entries = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(MEM_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // Ignore parse failures
    }
    return {};
  }

  _save() {
    try {
      localStorage.setItem(MEM_STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      // Ignore storage failures
    }
    if (this.onChange) this.onChange(this.list());
  }

  set(key, value) {
    const k = String(key || "").trim();
    if (!k) throw new Error("Memory key is required.");
    this.entries[k] = {
      value: String(value ?? ""),
      updatedAt: Date.now(),
    };
    this._save();
    return { key: k, value: this.entries[k].value };
  }

  get(key) {
    const k = String(key || "").trim();
    return this.entries[k]?.value ?? null;
  }

  delete(key) {
    const k = String(key || "").trim();
    const existed = Object.prototype.hasOwnProperty.call(this.entries, k);
    delete this.entries[k];
    this._save();
    return { deleted: k, existed };
  }

  clear() {
    this.entries = {};
    this._save();
  }

  list() {
    return Object.entries(this.entries)
      .map(([key, item]) => ({
        key,
        value: item.value,
        updatedAt: item.updatedAt,
      }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }
}

export class AgentTodoStore {
  constructor(onChange) {
    this.onChange = onChange;
    this.items = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(TODO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  }

  update(items) {
    if (!Array.isArray(items)) {
      throw new Error("items must be an array of { text, status } objects.");
    }
    const validStatuses = new Set(["pending", "in_progress", "done"]);
    this.items = items
      .filter((x) => x && String(x.text || "").trim())
      .map((x) => ({
        text: String(x.text).trim(),
        status: validStatuses.has(x.status) ? x.status : "pending",
      }));
    try {
      localStorage.setItem(TODO_STORAGE_KEY, JSON.stringify(this.items));
    } catch {
      // Ignore
    }
    if (this.onChange) this.onChange(this.items);
    return { count: this.items.length, items: this.items };
  }

  clear() {
    this.update([]);
  }
}

/**
 * Runs untrusted/agent JS inside an isolated ephemeral Web Worker with hard timeout
 * protection and synchronized VFS read/write access.
 */
export function runSandboxedJS(code, vfsSnapshot, timeoutMs = 5000) {
  const clampedTimeout = Math.min(Math.max(Number(timeoutMs) || 5000, 250), 15000);

  const workerSource = `
    self.onmessage = async (e) => {
      const { code, files } = e.data;
      const logs = [];
      const writes = {};
      const deletions = new Set();

      const formatVal = (v) => {
        if (typeof v === "string") return v;
        try { return JSON.stringify(v, null, 2); }
        catch { return String(v); }
      };

      const capture = (level) => (...args) => {
        logs.push({ level, text: args.map(formatVal).join(" ") });
      };

      const customConsole = {
        log: capture("log"),
        info: capture("info"),
        warn: capture("warn"),
        error: capture("error"),
        table: (data) => capture("log")(data),
      };

      const norm = (p) => String(p || "").trim().replace(/^\\/+/, "");
      const vfs = {
        list: () => Object.keys(files).sort(),
        exists: (p) => Object.prototype.hasOwnProperty.call(files, norm(p)),
        read: (p) => {
          const clean = norm(p);
          if (!Object.prototype.hasOwnProperty.call(files, clean)) {
            throw new Error("File not found in VFS: " + clean);
          }
          return files[clean];
        },
        write: (p, content) => {
          const clean = norm(p);
          const str = String(content ?? "");
          files[clean] = str;
          writes[clean] = str;
          deletions.delete(clean);
          return clean;
        },
        delete: (p) => {
          const clean = norm(p);
          delete files[clean];
          delete writes[clean];
          deletions.add(clean);
          return clean;
        }
      };

      try {
        const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
        const fn = new AsyncFunction("console", "vfs", code);
        const result = await fn(customConsole, vfs);
        let serializedResult = undefined;
        if (result !== undefined) {
          serializedResult = formatVal(result);
        }
        self.postMessage({
          ok: true,
          result: serializedResult,
          logs,
          writes,
          deletions: Array.from(deletions),
        });
      } catch (err) {
        self.postMessage({
          ok: false,
          error: err && err.stack ? err.stack : String(err),
          logs,
          writes,
          deletions: Array.from(deletions),
        });
      }
    };
  `;

  const blob = new Blob([workerSource], { type: "application/javascript" });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({
        ok: false,
        error: `Execution timed out after ${clampedTimeout}ms (terminated Web Worker).`,
        logs: [],
        writes: {},
        deletions: [],
      });
    }, clampedTimeout);

    worker.onmessage = (event) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(event.data);
    };

    worker.onerror = (err) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({
        ok: false,
        error: err?.message || "Worker runtime error",
        logs: [],
        writes: {},
        deletions: [],
      });
    };

    worker.postMessage({ code: String(code || ""), files: vfsSnapshot });
  });
}

export const TOOL_DEFINITIONS = [
  {
    name: "vfs_list",
    description: "List all files in the in-browser Virtual File System (VFS) with byte sizes and line counts.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "vfs_read",
    description: "Read the text contents of a file from the in-browser Virtual File System.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Relative file path in VFS, e.g. 'data/latency.json' or 'welcome.html'",
        },
      },
      required: ["path"],
    },
  },
  {
    name: "vfs_write",
    description: "Create or overwrite a file in the in-browser Virtual File System. Use for HTML apps, SVG charts, Markdown notes, JSON, or JS modules.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Destination file path in VFS, e.g. 'app.html', 'chart.svg', or 'report.md'",
        },
        content: {
          type: "string",
          description: "Complete file content to write",
        },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "vfs_delete",
    description: "Delete a file from the Virtual File System.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "File path in VFS to delete" },
      },
      required: ["path"],
    },
  },
  {
    name: "js_eval",
    description:
      "Execute JavaScript inside an isolated browser Web Worker sandbox. Top-level `await` and `return` work. Has `console.log(...)` and `vfs.read(path)` / `vfs.write(path, content)` / `vfs.list()`.",
    parameters: {
      type: "object",
      properties: {
        code: {
          type: "string",
          description: "JavaScript body to execute inside async worker function. Use `return ...` or `console.log(...)` to output results.",
        },
        timeoutMs: {
          type: "number",
          description: "Optional execution timeout in milliseconds (default 5000, max 15000)",
        },
      },
      required: ["code"],
    },
  },
  {
    name: "render_preview",
    description:
      "Render an HTML or SVG file from VFS (or inline HTML) directly into the user's Live Sandbox Preview pane.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Path to an .html or .svg file in VFS to render (preferred)",
        },
        html: {
          type: "string",
          description: "Optional inline HTML/SVG string if not rendering from a VFS path",
        },
        title: {
          type: "string",
          description: "Short title for the preview artifact",
        },
      },
      required: [],
    },
  },
  {
    name: "web_fetch",
    description:
      "Fetch JSON or text directly from CORS-enabled public HTTP(S) endpoints (e.g. Wikipedia REST API, Hacker News Firebase API, GitHub API, Open-Meteo, raw GitHub files).",
    parameters: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Full https:// URL to fetch from the browser",
        },
        maxChars: {
          type: "number",
          description: "Maximum response characters to return (default 5000)",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "todo_update",
    description: "Update the visible task checklist in the workspace sidebar to track multi-step agent progress.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          description: "Full list of task items with current status",
          items: {
            type: "object",
            properties: {
              text: { type: "string" },
              status: { type: "string", enum: ["pending", "in_progress", "done"] },
            },
            required: ["text", "status"],
          },
        },
      },
      required: ["items"],
    },
  },
  {
    name: "memory_store",
    description: "Persist or retrieve durable key-value notes across browser sessions.",
    parameters: {
      type: "object",
      properties: {
        op: {
          type: "string",
          enum: ["set", "get", "list", "delete"],
          description: "Memory operation",
        },
        key: {
          type: "string",
          description: "Memory key (required for set, get, delete)",
        },
        value: {
          type: "string",
          description: "Memory value (required for set)",
        },
      },
      required: ["op"],
    },
  },
];

// ---------- User-defined custom tools ----------
// Stored in localStorage. Code is a function body receiving `args`, with
// `fetch` available; it runs locally in this page (same trust as devtools).
const CUSTOM_TOOLS_KEY = "vervox_custom_tools_v1";

export function loadCustomTools() {
  try {
    const raw = localStorage.getItem(CUSTOM_TOOLS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((t) => t && typeof t.name === "string") : [];
  } catch {
    return [];
  }
}

export function saveCustomTools(list) {
  localStorage.setItem(CUSTOM_TOOLS_KEY, JSON.stringify(list));
}

function customToolDefinition(t) {
  return {
    name: t.name,
    description: t.description || "",
    parameters: t.parameters && typeof t.parameters === "object" ? t.parameters : { type: "object", properties: {} },
  };
}

export function validateCustomTool(tool, existing = loadCustomTools()) {
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(tool.name || "")) return "Name must start with a letter and contain only letters, digits, underscores.";
  if (TOOL_DEFINITIONS.some((t) => t.name === tool.name)) return "That name collides with a built-in tool.";
  if (existing.some((t) => t.name === tool.name)) return "A custom tool with that name already exists.";
  if (!tool.code || !tool.code.trim()) return "Code is empty.";
  return null;
}

async function runCustomTool(tool, args) {
  const runner = new Function("args", "fetch", `"use strict";\nreturn (async () => {\n${tool.code}\n})();`);
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("Custom tool timed out after 30s")), 30000));
  const result = await Promise.race([runner(args, window.fetch.bind(window)), timeout]);
  if (typeof result === "string") return result.slice(0, 8000);
  return JSON.stringify(result ?? null).slice(0, 8000);
}

export class BrowserToolbox {
  constructor({ vfs, memory, todos, onPreview, onSandboxLog }) {
    this.vfs = vfs;
    this.memory = memory;
    this.todos = todos;
    this.onPreview = onPreview;
    this.onSandboxLog = onSandboxLog;
  }

  getDefinitions(enabledNames = null) {
    const all = [...TOOL_DEFINITIONS, ...loadCustomTools().map(customToolDefinition)];
    if (!enabledNames) return all;
    const set = new Set(enabledNames);
    return all.filter((t) => set.has(t.name));
  }

  toOpenAITools(enabledNames = null) {
    return this.getDefinitions(enabledNames).map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
  }

  async execute(name, args = {}, enabledNames = null) {
    if (enabledNames && !enabledNames.includes(name)) {
      throw new Error(`Tool "${name}" is disabled for the active agent.`);
    }

    const custom = loadCustomTools().find((t) => t.name === name);
    if (custom) return runCustomTool(custom, args);

    switch (name) {
      case "vfs_list": {
        const files = this.vfs.list();
        return { count: files.length, files };
      }

      case "vfs_read": {
        const content = this.vfs.read(args.path);
        return { path: args.path, content };
      }

      case "vfs_write": {
        const stats = this.vfs.write(args.path, args.content);
        const lower = stats.path.toLowerCase();
        if ((lower.endsWith(".html") || lower.endsWith(".svg")) && this.onPreview) {
          this.onPreview({
            path: stats.path,
            html: this.vfs.read(stats.path),
            title: stats.path,
            autoTriggered: true,
          });
        }
        return { status: "written", ...stats };
      }

      case "vfs_delete": {
        return this.vfs.delete(args.path);
      }

      case "js_eval": {
        const snapshot = this.vfs.snapshotPlain();
        const res = await runSandboxedJS(args.code, snapshot, args.timeoutMs);

        for (const [writePath, content] of Object.entries(res.writes || {})) {
          this.vfs.write(writePath, content);
          const lower = writePath.toLowerCase();
          if ((lower.endsWith(".html") || lower.endsWith(".svg")) && this.onPreview) {
            this.onPreview({
              path: writePath,
              html: content,
              title: writePath,
              autoTriggered: true,
            });
          }
        }
        for (const delPath of res.deletions || []) {
          if (this.vfs.exists(delPath)) this.vfs.delete(delPath);
        }
        if (this.onSandboxLog && res.logs?.length) {
          this.onSandboxLog(res.logs);
        }
        if (!res.ok) {
          return {
            ok: false,
            error: res.error,
            logs: (res.logs || []).map((l) => `[${l.level}] ${l.text}`),
          };
        }
        return {
          ok: true,
          result: res.result ?? "(undefined)",
          logs: (res.logs || []).map((l) => `[${l.level}] ${l.text}`),
          filesWritten: Object.keys(res.writes || {}),
        };
      }

      case "render_preview": {
        let html = "";
        let label = args.title || "Inline Preview";
        if (args.path) {
          html = this.vfs.read(args.path);
          label = args.title || args.path;
        } else if (args.html) {
          html = String(args.html);
          this.vfs.write("preview-artifact.html", html);
          label = args.title || "preview-artifact.html";
        } else {
          throw new Error("Provide either `path` (to an .html/.svg file in VFS) or `html`.");
        }
        if (this.onPreview) {
          this.onPreview({
            path: args.path || "preview-artifact.html",
            html,
            title: label,
            autoTriggered: false,
          });
        }
        return {
          rendered: true,
          target: args.path || "preview-artifact.html",
          bytes: html.length,
        };
      }

      case "web_fetch": {
        const url = String(args.url || "").trim();
        if (!/^https?:\/\//i.test(url)) {
          throw new Error("url must start with http:// or https://");
        }
        const maxChars = Math.min(Math.max(Number(args.maxChars) || 5000, 300), 20000);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
          const resp = await fetch(url, {
            method: "GET",
            headers: { Accept: "application/json, text/plain, text/markdown, text/html;q=0.8" },
            signal: controller.signal,
          });
          const contentType = resp.headers.get("content-type") || "";
          let body = await resp.text();
          if (contentType.includes("text/html")) {
            const doc = new DOMParser().parseFromString(body, "text/html");
            doc.querySelectorAll("script, style, noscript, svg").forEach((el) => el.remove());
            body = (doc.body?.textContent || body).replace(/\s+/g, " ").trim();
          }
          const truncated = body.length > maxChars;
          return {
            status: resp.status,
            ok: resp.ok,
            contentType,
            truncated,
            body: truncated ? body.slice(0, maxChars) + "\n...[truncated]" : body,
          };
        } catch (err) {
          throw new Error(
            `Browser fetch failed (${err?.message || err}). Note: target URL must allow browser CORS (e.g. api.github.com, en.wikipedia.org/api/rest_v1, hacker-news.firebaseio.com, api.open-meteo.com).`
          );
        } finally {
          clearTimeout(timeout);
        }
      }

      case "todo_update": {
        return this.todos.update(args.items);
      }

      case "memory_store": {
        const op = args.op || "list";
        if (op === "set") return this.memory.set(args.key, args.value);
        if (op === "get") return { key: args.key, value: this.memory.get(args.key) };
        if (op === "delete") return this.memory.delete(args.key);
        return { entries: this.memory.list() };
      }

      default:
        throw new Error(`Unknown tool "${name}"`);
    }
  }
}
