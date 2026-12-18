/* Edgerium extras: Edge sidebar (Copilot/Collections/Drop/History/Downloads), Immersive Reader, Web Capture, Chromium DevTools dock, Command palette data. */
(function () {
  "use strict";
  function esc(s) { return window.EdgeriumPages.esc(s); }

  function panelCopilot(S, tab) {
    var msgs = (S.copilotThread || []).map(m => '<div class="msg ' + (m.role === "user" ? "user" : "ai") + '">' + esc(m.text) + '</div>').join("");
    var h = '<div class="sb-header"><span>✦ Copilot</span><span class="badge">Edge sidebar</span></div><div class="sb-body">';
    h += '<p class="dim">Reads the current page (' + esc(tab ? tab.title : "—") + '). Local demo brain — no server, no key.</p>';
    h += '<div class="col" id="copilot-msgs">' + (msgs || '<div class="msg ai">Ask me about this page, or try: <b>summarize</b>, <b>key points</b>, <b>translate</b>.</div>') + '</div>';
    h += '<div class="row"><input id="copilot-input" type="text" placeholder="Ask Copilot…" style="flex:1"><button class="btn-primary" id="copilot-send">Send</button></div></div>';
    return h;
  }
  function copilotReply(tab, q) {
    var t = (tab && tab.title) || "this page";
    var body = (tab && tab._text || "").slice(0, 600).replace(/\s+/g, " ").trim();
    var ql = q.toLowerCase();
    if (ql.includes("summar") || ql.includes("summary")) return "Summary of “" + t + "”: " + (body ? body.slice(0, 280) + (body.length > 280 ? "…" : "") : "Open a real page via the proxy (bun edgerium-proxy.ts) and I can summarise its text.");
    if (ql.includes("key") || ql.includes("points") || ql.includes("takeaway")) return "Key points from “" + t + "”:\n• " + (body ? body.split(/[.!?]\s+/).slice(0, 3).join("\n• ") : "No readable text captured yet — use Immersive Reader 📖 once the page loads.") + "\n\nWant links extracted? Type “links”.";
    if (ql.includes("link")) return "Links on this page are clickable — ⇧+click opens them in split-screen right, ⌘+click in a new tab (Chromium-style link chaining via the proxy bridge).";
    if (ql.includes("translate")) return "Translation (local demo): I can translate page text when the proxy has loaded it. Try Immersive Reader → Read aloud for spoken translation playback.";
    return "On “" + t + "”: " + (body ? body.slice(0, 240) + "…" : "I don't have page text yet. Load the page (proxy), then ask again — or open 📖 Immersive Reader.");
  }

  function panelCollections(S) {
    var h = '<div class="sb-header"><span>🗂️ Collections</span><button class="btn-primary" id="col-new">＋ New</button></div><div class="sb-body">';
    if (!S.collections.length) h += '<p class="dim">No collections yet.</p>';
    S.collections.forEach(function (c) {
      h += '<div class="ui-card"><div class="row"><span style="color:' + esc(c.color || "#3b82f6") + '">●</span><b style="flex:1">' + esc(c.name) + '</b><span class="dim">' + c.items.length + ' items</span></div>';
      c.items.forEach(function (it, i) { h += '<div class="row" style="font-size:12px"><span style="flex:1;cursor:pointer" data-nav="' + esc(it.url) + '">' + esc(it.title) + '</span><button class="icon-btn" data-col-del="' + esc(c.id) + ':' + i + '">✕</button></div>'; });
      h += '<button class="btn-secondary" data-col-add="' + esc(c.id) + '">＋ Add current page</button></div>';
    });
    return h + '</div>';
  }

  function panelDrop(S) {
    var h = '<div class="sb-header"><span>💬 Drop</span><span class="badge">notes</span></div><div class="sb-body">';
    h += '<div class="ui-card" style="border-style:dashed"><b>Scratchpad</b><span class="dim">Quick notes &amp; copied snippets. Persists locally.</span></div>';
    h += '<div class="col" id="drop-list">' + S.dropNotes.map(function (n) { return '<div class="msg ai">' + esc(n.text) + '<div class="dim">' + esc(n.when) + '</div></div>'; }).join("") + '</div>';
    h += '<textarea id="drop-input" rows="3" placeholder="Type a note… ↵ to add" style="width:100%"></textarea><button class="btn-primary" id="drop-add">Add note</button></div>';
    return h;
  }

  function panelHistory(S) {
    var h = '<div class="sb-header"><span>🕘 History</span><button class="btn-secondary" data-act="clear-history">Clear</button></div><div class="sb-body">';
    if (!S.history.length) h += '<p class="dim">Nothing yet.</p>';
    h += S.history.slice().reverse().slice(0, 60).map(function (x) { return '<div class="row" data-nav="' + esc(x.url) + '" style="cursor:pointer"><span>' + esc(x.fav || "🌐") + '</span><span style="flex:1"><b style="font-size:12px">' + esc(x.title) + '</b><br><span class="dim">' + esc(x.url) + '</span></span></div>'; }).join("");
    return h + '</div>';
  }
  function panelDownloads(S) {
    var h = '<div class="sb-header"><span>⬇️ Downloads</span></div><div class="sb-body">';
    h += S.downloads.map(function (d) { return '<div class="ui-card row"><span>📄</span><span style="flex:1"><b>' + esc(d.name) + '</b><br><span class="dim">' + esc(d.size) + ' • ' + esc(d.when) + '</span></span><span class="badge">' + esc(d.state) + '</span></div>'; }).join("") || '<p class="dim">No downloads.</p>';
    return h + '</div>';
  }

  function renderSidebar(panel, S, tab) {
    if (panel === "copilot") return panelCopilot(S, tab);
    if (panel === "collections") return panelCollections(S);
    if (panel === "drop") return panelDrop(S);
    if (panel === "history") return panelHistory(S);
    if (panel === "downloads") return panelDownloads(S);
    return "";
  }

  /* ---- Immersive Reader (Microsoft Edge) ---- */
  function readerArticle(tab) {
    var text = (tab && tab._text || "").trim();
    var title = (tab && tab.title) || "Untitled";
    if (!text) text = "No readable text captured yet.\n\nLoad this page through the local proxy (bun run edgerium-proxy.ts) so Edgerium can strip ads/nav and extract the article — or this demo text stands in.\n\nImmersive Reader gives you themes, text size, line focus, grammar highlighting and read-aloud — all without leaving the page.";
    var paras = text.split(/\n{1,}/).filter(Boolean).slice(0, 40);
    return '<h1>' + esc(title) + '</h1><p class="dim">' + esc(tab ? tab.url : "") + '</p>' + paras.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join("");
  }
  function renderReader(tab, S) {
    var th = (S.settings.readerTheme || "sepia");
    var fs = S.settings.readerFont || 20;
    var h = '<div class="row" style="padding:10px 14px;border-bottom:1px solid var(--border);background:var(--bg-toolbar);color:var(--fg)">';
    h += '<b>📖 Immersive Reader</b><span class="dim">' + esc(tab ? tab.title : "") + '</span><span style="flex:1"></span>';
    h += '<div class="seg">' + [["sepia", "Sepia"], ["light", "Light"], ["dark", "Dark"]].map(function (t) { return '<button data-reader-theme="' + t[0] + '" class="' + (th === t[0] ? "active" : "") + '">' + t[1] + '</button>'; }).join("") + '</div>';
    h += '<button class="btn-secondary" data-reader-act="fontdec">A−</button><button class="btn-secondary" data-reader-act="fontinc">A＋</button>';
    h += '<button class="btn-secondary" data-reader-act="focus">◎ Line focus</button>';
    h += '<button class="btn-secondary" data-reader-act="grammar">Grammar</button>';
    h += '<button class="btn-primary" data-reader-act="speak">🔊 Read aloud</button>';
    h += '<button class="icon-btn" data-reader-act="close">✕</button></div>';
    h += '<div id="reader-body"><div id="reader-article" style="font-size:' + fs + 'px">' + readerArticle(tab) + '</div></div>';
    h += '<div id="reader-line-focus"></div>';
    return h;
  }

  /* ---- Chromium DevTools dock ---- */
  function renderDevtools(S, tab) {
    var cur = S.devtoolsTab || "console";
    var tabs = [["elements", "Elements"], ["console", "Console"], ["network", "Network"], ["performance", "Performance"], ["memory", "Memory"]];
    var h = '<div id="dt-tabs"><span class="dim" style="font-weight:700">&lt;/&gt; DevTools</span>' + tabs.map(function (t) { return '<button class="dt-tab' + (cur === t[0] ? " active" : "") + '" data-dt="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '<span style="flex:1"></span><span class="dim">' + esc(tab ? tab.url : "") + '</span><button class="icon-btn" data-dt-close="1">✕</button></div><div id="dt-body">';
    if (cur === "console") {
      h += (S.consoleLog || []).map(function (l) { return '<div class="dt-line dt-' + esc(l.level || "info") + '">' + esc(l.text) + '</div>'; }).join("");
      h += '<div class="row" style="margin-top:6px"><span class="dt-ok">›</span><input id="dt-console-input" type="text" placeholder="JS REPL — try: 1+1  •  document.title  •  edgerium.tabs()" style="flex:1;background:transparent;border:none;color:var(--fg);font-family:inherit"></div>';
    } else if (cur === "elements") {
      var txt = tab && tab._text ? esc(tab._text.slice(0, 1200)) : "(page text not captured — load via proxy, then F12 → Elements shows the extracted DOM text)";
      h += '<div class="dim">&lt;html&gt; — live DOM (proxy-extracted text preview)</div><pre style="white-space:pre-wrap;color:var(--fg-muted)">&lt;body&gt;\n' + txt + '\n&lt;/body&gt;&lt;/html&gt;</pre><p class="dim">Tip: in a real Chromium build this is the full editable DOM tree. Here the proxy-injected bridge reports title/URL/text.</p>';
    } else if (cur === "network") {
      h += (S.networkLog && S.networkLog.length ? S.networkLog.map(function (n) { return '<div class="dt-line"><span class="dt-ok">' + esc(n.method) + '</span> ' + esc(n.url) + ' <span class="dt-dim">' + esc(n.ms) + 'ms • ' + esc(n.status) + '</span></div>'; }).join("") : '<div class="dt-dim">No requests yet. Navigate — proxy fetches are logged here.</div>');
    } else if (cur === "performance") {
      var mem = S.tabs.reduce(function (a, t) { return a + (t.memMB || 0); }, 0);
      h += '<div class="dt-line">Tabs: ' + S.tabs.length + ' • Sleeping: ' + S.tabs.filter(function (t) { return t.sleeping; }).length + ' • Est. memory: ' + mem + ' MB</div><div class="dt-line dt-dim">Efficiency mode: ' + (S.settings.efficiency ? "ON (background throttled)" : "off") + ' • Sleeping tabs flag: ' + ((S.flags.find(function (f) { return f.id === "sleeping-tabs"; }) || {}).enabled ? "on" : "off") + '</div>';
    } else if (cur === "memory") {
      h += '<table class="data-table">' + S.tabs.map(function (t) { return '<tr><td>' + esc(t.title) + '</td><td>' + (t.memMB || 0) + ' MB</td><td>' + (t.sleeping ? "discarded (sleeping)" : "live") + '</td></tr>'; }).join("") + '</table>';
    }
    return h + '</div>';
  }

  /* ---- Command palette items (Chromium ⌘K × Edge features) ---- */
  function paletteItems(S) {
    var items = [
      { icon: "＋", label: "New tab", hint: "Ctrl+T", act: { type: "newtab" } },
      { icon: "◫", label: "Toggle split screen", hint: "Edge", act: { type: "split" } },
      { icon: "⧉", label: "Toggle vertical tabs", hint: "Edge", act: { type: "vtabs" } },
      { icon: "📖", label: "Immersive Reader", hint: "Edge", act: { type: "reader" } },
      { icon: "✂️", label: "Web Capture", hint: "Edge", act: { type: "capture" } },
      { icon: "💤", label: "Sleep inactive tabs", hint: "Edge", act: { type: "sleep-all" } },
      { icon: "🍃", label: "Toggle Efficiency mode", hint: "Edge", act: { type: "efficiency" } },
      { icon: "✦", label: "Copilot sidebar", hint: "Edge", act: { type: "panel", panel: "copilot" } },
      { icon: "🗂️", label: "Collections sidebar", hint: "Edge", act: { type: "panel", panel: "collections" } },
      { icon: "⚙️", label: "Open edgerium://flags", hint: "Chromium", act: { type: "nav", url: "edgerium://flags" } },
      { icon: "🧪", label: "Task manager", hint: "Shift+Esc", act: { type: "nav", url: "edgerium://tasks" } },
      { icon: "</>", label: "Toggle DevTools", hint: "F12", act: { type: "devtools" } },
      { icon: "🧩", label: "Extensions", hint: "Chromium", act: { type: "nav", url: "edgerium://extensions" } },
      { icon: "⚙️", label: "Settings", hint: "edgerium://settings", act: { type: "nav", url: "edgerium://settings" } },
      { icon: "⌨️", label: "Keyboard shortcuts", hint: "help", act: { type: "nav", url: "edgerium://shortcuts" } },
      { icon: "🌐", label: "Host a website / HTML code", hint: "edgerium://host", act: { type: "nav", url: "edgerium://host" } },
    ];
    S.tabs.forEach(function (t) { items.push({ icon: t.fav || "🌐", label: t.title, hint: "tab • " + (window.EdgeriumData.hostOf(t.url)), act: { type: "tab", id: t.id } }); });
    return items;
  }

  window.EdgeriumExtras = { esc, renderSidebar, copilotReply, renderReader, readerArticle, renderDevtools, paletteItems };
})();
