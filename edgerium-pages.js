/* Edgerium internal pages: edgerium://newtab flags extensions settings history downloads bookmarks tasks shortcuts about */
(function () {
  "use strict";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  var QUICK = [
    ["🐙", "GitHub", "https://github.com/"], ["🦆", "DuckDuckGo", "https://duckduckgo.com/"],
    ["📚", "Wikipedia", "https://en.wikipedia.org/"], ["🟠", "Hacker News", "https://news.ycombinator.com/"],
    ["🦖", "MDN", "https://developer.mozilla.org/"], ["▶️", "YouTube", "https://www.youtube.com/"],
    ["◆", "Flags", "edgerium://flags"], ["🧩", "Extensions", "edgerium://extensions"],
  ];
  var NEWS = [
    ["Chromium passes 10 years of open-source milestones", "en.wikipedia.org"],
    ["Edge Workspaces & sleeping tabs keep RAM in check", "microsoft.com"],
    ["Vertical tabs win: studies show less tab chaos", "theverge.com"],
    ["WebAssembly & WebGPU reshape the browser platform", "web.dev"],
  ];

  function pageNewTab(S) {
    var layout = (S.settings && S.settings.defaultNewTab) || "focus";
    var h = '<div class="page-wrap">';
    if (layout === "minimal") {
      h += '<div style="text-align:center;padding:56px 0 8px"><div style="font-size:44px">◆</div><h1 style="font-size:26px;margin:10px 0 4px">Edgerium</h1><p class="muted">Minimal — Chromium-style bare new tab.</p></div>';
      h += '<div style="max-width:560px;margin:18px auto"><input data-ntp-search type="text" placeholder="Search DuckDuckGo…" style="width:100%;padding:12px 14px;border-radius:99px;font-size:14px"></div>';
      h += '<div class="ntp-grid" style="margin-top:22px">' + QUICK.map(q => '<div class="ntp-tile" data-nav="' + esc(q[2]) + '"><div style="font-size:24px">' + q[0] + '</div><div style="margin-top:6px;font-weight:600">' + esc(q[1]) + '</div></div>').join("") + '</div>';
    } else if (layout === "dev") {
      h += '<div class="row" style="justify-content:space-between"><div><h1 style="font-size:22px">◆ Dev Dashboard</h1><p class="dim">Chromium-style: tasks, flags &amp; network at a glance</p></div><span class="badge">Dev layout</span></div>';
      var sleeping = S.tabs.filter(t => t.sleeping).length;
      var mem = S.tabs.reduce((a, t) => a + (t.memMB || 0), 0);
      h += '<div class="card-grid" style="margin-top:16px">';
      h += stat("Open tabs", String(S.tabs.length), "in " + S.workspaces.length + " workspaces");
      h += stat("Sleeping tabs", String(sleeping), "saves ~" + Math.round(sleeping * 42) + " MB");
      h += stat("Tab memory", mem + " MB", "est. renderer RSS");
      h += stat("Trackers blocked", String(S.tabs.reduce((a, t) => a + (t.trackers || 0), 0)), "this session");
      h += '</div><div class="card-grid" style="margin-top:12px">';
      h += tile("⚙️ Flags", "edgerium://flags", "Experimental features");
      h += tile("🧪 Task manager", "edgerium://tasks", "Per-tab CPU / memory");
      h += tile("🧩 Extensions", "edgerium://extensions", S.extensions.filter(e => e.enabled).length + " enabled");
      h += tile("⌨️ Shortcuts", "edgerium://shortcuts", "Keyboard-first browsing");
      h += '</div>';
      h += '<h3 style="margin:22px 0 8px">Live feed</h3>' + newsList();
    } else {
      h += '<div style="text-align:center;padding:36px 0 6px"><div style="font-size:40px">◆</div><h1 style="font-size:28px;margin:8px 0 4px">Good evening</h1><p class="muted">Edge Focus layout — quick tiles, news &amp; your collections.</p></div>';
      h += '<div style="max-width:600px;margin:16px auto"><input data-ntp-search type="text" placeholder="Search the web…" style="width:100%;padding:12px 14px;border-radius:99px;font-size:14px"></div>';
      h += '<div class="ntp-grid" style="margin-top:18px">' + QUICK.map(q => '<div class="ntp-tile" data-nav="' + esc(q[2]) + '"><div style="font-size:24px">' + q[0] + '</div><div style="margin-top:6px;font-weight:600">' + esc(q[1]) + '</div></div>').join("") + '</div>';
      h += '<div class="row" style="justify-content:space-between;margin-top:26px"><h3>🗞️ Discover</h3><button class="btn-secondary" data-nav="edgerium://newtab">Refresh</button></div>' + newsList();
      if (S.collections.length) { h += '<h3 style="margin:20px 0 8px">🗂️ Collections</h3><div class="row" style="flex-wrap:wrap">' + S.collections.map(c => '<button class="btn-secondary" data-open-collection="' + esc(c.id) + '">' + esc(c.color ? "● " : "") + esc(c.name) + ' (' + c.items.length + ')</button>').join("") + '</div>'; }
    }
    h += '<p class="dim" style="margin-top:26px;text-align:center">Edgerium = Edge shell × Chromium engine. Try <span class="kbd">Ctrl</span>+<span class="kbd">K</span>, split screen ◫, or <span class="kbd">F12</span> DevTools.</p></div>';
    return h;
  }
  function stat(label, val, sub) { return '<div class="ui-card"><div class="dim">' + esc(label) + '</div><div style="font-size:22px;font-weight:700">' + esc(val) + '</div><div class="dim">' + esc(sub) + '</div></div>'; }
  function tile(t, url, d) { return '<div class="ui-card" data-nav="' + esc(url) + '" style="cursor:pointer"><b>' + esc(t) + '</b><span class="dim">' + esc(d) + '</span></div>'; }
  function newsList() { return '<div class="col" style="margin-top:8px">' + NEWS.map(n => '<div class="ui-card row" style="cursor:pointer" data-nav="https://duckduckgo.com/?q=' + encodeURIComponent(n[0]) + '"><span style="font-size:16px">📰</span><span style="flex:1"><b>' + esc(n[0]) + '</b><br><span class="dim">' + esc(n[1]) + '</span></span><span class="dim">›</span></div>').join("") + '</div>'; }

  function pageFlags(S) {
    var cats = [];
    S.flags.forEach(f => { if (!cats.includes(f.cat)) cats.push(f.cat); });
    var h = '<div class="page-wrap"><h1 style="font-size:22px">⚙️ edgerium://flags</h1><p class="muted" style="margin:6px 0 14px">Chromium-style experimental flags. Toggles apply ???</p>';
    h = h.replace("???", "instantly — no relaunch. Edge features included.");
    cats.forEach(cat => {
      h += '<h3 style="margin:16px 0 4px">' + esc(cat) + '</h3>';
      S.flags.filter(f => f.cat === cat).forEach(f => {
        h += '<div class="flag-row"><div><b>' + esc(f.name) + '</b> <span class="badge">' + esc(f.id) + '</span><div class="dim">' + esc(f.desc) + '</div></div><button class="toggle' + (f.enabled ? " on" : "") + '" data-flag="' + esc(f.id) + '" aria-label="toggle"></button></div>';
      });
    });
    return h + '</div>';
  }

  function pageExtensions(S) {
    var h = '<div class="page-wrap"><div class="row" style="justify-content:space-between"><div><h1 style="font-size:22px">🧩 Extensions</h1><p class="muted">Chromium Web Store compatible — built-ins from Edge marked ◆</p></div><button class="btn-primary" data-nav="https://chromewebstore.google.com/">Visit Web Store</button></div>';
    h += '<div class="card-grid" style="margin-top:16px">';
    S.extensions.forEach(e => {
      h += '<div class="ui-card"><div class="row"><span style="font-size:22px">' + esc(e.icon) + '</span><b style="flex:1">' + esc(e.name) + '</b><button class="toggle' + (e.enabled ? " on" : "") + '" data-ext="' + esc(e.id) + '"></button></div><p class="muted" style="font-size:12px">' + esc(e.desc) + '</p><div class="row"><span class="badge">★ ' + esc(e.rating) + '</span><span class="dim">' + esc(e.users) + ' • ' + esc(e.store) + '</span></div>' + (e.builtin === "unhook" && e.enabled ? '<span class="badge" style="background:rgba(16,185,129,.15);color:var(--success)">Shorts hidden on youtube.com</span>' : "") + '</div>';
    });
    return h + '</div></div>';
  }

  function swRow(label, desc, on, attr) {
    return '<div class="switch-row"><div><b>' + esc(label) + '</b><div class="dim">' + esc(desc) + '</div></div><button class="toggle' + (on ? " on" : "") + '" ' + attr + '></button></div>';
  }
  function pageSettings(S) {
    var st = S.settings;
    var h = '<div class="page-wrap" style="max-width:860px"><h1 style="font-size:22px">⚙️ Settings</h1><p class="muted">Edge settings familiarity × Chromium chrome://settings depth.</p>';
    h += '<h3 style="margin:18px 0 6px">Appearance — theme</h3><div class="seg" style="display:inline-flex">' + [["obsidian", "Obsidian (Mica)"], ["mica-blue", "Mica Blue"], ["chromium-light", "Chromium Light"]].map(t => '<button data-theme-set="' + t[0] + '" class="' + (S.theme === t[0] ? "active" : "") + '">' + t[1] + '</button>').join("") + '</div>';
    h += '<h3 style="margin:18px 0 6px">New tab layout</h3><div class="seg" style="display:inline-flex">' + [["focus", "Edge Focus"], ["minimal", "Chromium Minimal"], ["dev", "Dev Dashboard"]].map(t => '<button data-ntplayout="' + t[0] + '" class="' + (st.defaultNewTab === t[0] ? "active" : "") + '">' + t[1] + '</button>').join("") + '</div>';
    h += '<h3 style="margin:18px 0 6px">Search</h3><div class="row"><label>Default engine</label><select data-setting="searchEngine">' + [["duckduckgo", "DuckDuckGo"], ["google", "Google"], ["bing", "Bing (Edge default)"], ["brave", "Brave"]].map(e => '<option value="' + e[0] + '"' + (st.searchEngine === e[0] ? " selected" : "") + '>' + e[1] + '</option>').join("") + '</select></div>';
    h += '<h3 style="margin:18px 0 6px">Privacy &amp; performance</h3>';
    h += swRow("Block trackers", "Shield blocks known trackers per site", st.blockTrackers, 'data-setting-toggle="blockTrackers"');
    h += swRow("Block ads", "uBlock-class filtering built in", st.blockAds, 'data-setting-toggle="blockAds"');
    h += swRow("HTTPS-Only", "Upgrade http → https automatically", st.httpsOnly, 'data-setting-toggle="httpsOnly"');
    h += swRow("Efficiency mode", "Edge: throttle background tabs, save battery", st.efficiency, 'data-setting-toggle="efficiency"');
    h += swRow("Show bookmarks bar", "", st.showBookmarksBar, 'data-setting-toggle="showBookmarksBar"');
    h += swRow("Telemetry", "Off by default — no phoning home", st.telemetry, 'data-setting-toggle="telemetry"');
    h += '<h3 style="margin:18px 0 6px">Data</h3><div class="row"><button class="btn-secondary" data-act="clear-history">Clear history</button><button class="btn-secondary" data-act="reset-all">Reset Edgerium (factory)</button></div>';
    h += '<p class="dim" style="margin-top:14px">State persists locally in localStorage (' + esc("edgerium_state_v1") + '). No account, no sync server.</p></div>';
    return h;
  }

  function pageHistory(S) {
    var h = '<div class="page-wrap"><div class="row" style="justify-content:space-between"><h1 style="font-size:22px">🕘 History</h1><button class="btn-secondary" data-act="clear-history">Clear all</button></div>';
    if (!S.history.length) h += '<div class="ui-card" style="margin-top:14px"><b>No history yet</b><span class="muted">Pages you visit will appear here.</span></div>';
    else h += '<div class="col" style="margin-top:14px">' + S.history.slice().reverse().map(x => '<div class="ui-card row" data-nav="' + esc(x.url) + '" style="cursor:pointer"><span>' + esc(x.fav || "🌐") + '</span><span style="flex:1"><b>' + esc(x.title) + '</b><br><span class="dim">' + esc(x.url) + '</span></span><span class="dim">' + esc(x.when) + '</span></div>').join("") + '</div>';
    return h + '</div>';
  }

  function pageDownloads(S) {
    var h = '<div class="page-wrap"><h1 style="font-size:22px">⬇️ Downloads</h1>';
    h += '<div class="col" style="margin-top:14px">' + S.downloads.map(d => '<div class="ui-card row"><span>📄</span><span style="flex:1"><b>' + esc(d.name) + '</b><br><span class="dim">' + esc(d.size) + ' • ' + esc(d.when) + '</span></span><span class="badge">' + esc(d.state) + '</span></div>').join("") + '</div></div>';
    return h;
  }

  function pageBookmarks(S) {
    var h = '<div class="page-wrap"><h1 style="font-size:22px">⭐ Bookmarks</h1><div class="card-grid" style="margin-top:14px">';
    S.bookmarks.forEach(b => { h += '<div class="ui-card row" data-nav="' + esc(b.url) + '" style="cursor:pointer"><span style="font-size:18px">' + esc(b.fav || "🌐") + '</span><span style="flex:1"><b>' + esc(b.title) + '</b><br><span class="dim">' + esc(b.url) + '</span></span></div>'; });
    return h + '</div></div>';
  }

  function pageTasks(S) {
    var total = S.tabs.reduce((a, t) => a + (t.memMB || 0), 0) || 1;
    var h = '<div class="page-wrap"><h1 style="font-size:22px">🧪 Task manager</h1><p class="muted">Chromium-style per-tab resource use. <span class="kbd">Shift</span>+<span class="kbd">Esc</span> opens this.</p>';
    h += '<table class="data-table" style="margin-top:14px"><tr><th>Tab</th><th>Memory</th><th>Share</th><th>State</th><th></th></tr>';
    S.tabs.forEach(t => {
      var pct = Math.round((t.memMB || 0) / total * 100);
      h += '<tr><td>' + esc(t.fav || "🌐") + ' ' + esc(t.title) + '</td><td>' + (t.memMB || 0) + ' MB</td><td style="width:180px"><div class="prog"><i style="width:' + pct + '%"></i></div></td><td>' + (t.sleeping ? '<span class="badge">💤 Sleeping</span>' : '<span class="badge" style="background:rgba(16,185,129,.15);color:var(--success)">Running</span>') + '</td><td><button class="btn-secondary" data-kill-tab="' + esc(t.id) + '">End task</button></td></tr>';
    });
    return h + '</table><p class="dim" style="margin-top:10px">Total estimated: ' + total + ' MB across ' + S.tabs.length + ' tabs.</p></div>';
  }

  function pageShortcuts() {
    var rows = [["Ctrl+T", "New tab"], ["Ctrl+W", "Close tab"], ["Ctrl+Tab / Shift+Tab", "Next / prev tab"], ["Ctrl+L", "Focus address bar"], ["Ctrl+D", "Bookmark page"], ["Ctrl+R", "Reload"], ["Ctrl+K", "Command palette"], ["Ctrl+Shift+A", "Tab search"], ["Ctrl+Shift+N", "New workspace tab"], ["F12", "DevTools dock"], ["Shift+Esc", "Task manager"], ["Ctrl+1…9", "Switch to tab N"], ["⇧ + click link", "Open in split right"], ["⌘/Ctrl + click link", "Open in new tab"], ["Alt+←/→", "Back / forward"]];
    var h = '<div class="page-wrap" style="max-width:720px"><h1 style="font-size:22px">⌨️ Keyboard shortcuts</h1><table class="data-table" style="margin-top:12px">';
    rows.forEach(r => { h += '<tr><td style="width:220px"><span class="kbd">' + esc(r[0]) + '</span></td><td>' + esc(r[1]) + '</td></tr>'; });
    return h + '</table></div>';
  }

  function pageHost(S) {
    var h = '<div class="page-wrap"><h1 style="font-size:22px">🌐 Host a website — in Edgerium</h1><p class="muted" style="margin:6px 0 14px">Paste HTML code, upload an .html file, or use <b>File ▸ Host a Website Folder…</b> in the app menu. Edgerium serves it like a real web server on this machine and opens it in a tab.</p>';
    h += '<div class="ui-card"><div class="row"><label style="width:110px" class="muted">Site name</label><input id="host-name" type="text" placeholder="my-site" style="flex:1"></div>';
    h += '<textarea id="host-code" rows="14" spellcheck="false" placeholder="&lt;!DOCTYPE html&gt;&#10;&lt;html&gt;&lt;head&gt;&lt;title&gt;Hello&lt;/title&gt;&lt;style&gt;body{font-family:system-ui}&lt;/style&gt;&lt;/head&gt;&#10;&lt;body&gt;&lt;h1&gt;It works 🎉&lt;/h1&gt;&lt;p&gt;My hosted site, served by Edgerium.&lt;/p&gt;&lt;/body&gt;&lt;/html&gt;" style="width:100%;font-family:ui-monospace,Menlo,monospace;font-size:12.5px;user-select:text"></textarea>';
    h += '<div class="row"><button class="btn-primary" data-act="host-publish">🚀 Publish &amp; open</button><label class="btn-secondary" style="cursor:pointer">📂 Load .html file<input id="host-file" type="file" accept=".html,.htm" class="hidden"></label><button class="btn-secondary" data-act="host-sample">✨ Sample code</button><span class="dim" id="host-status"></span></div></div>';
    h += '<h3 style="margin:20px 0 8px">📁 My hosted sites</h3><div id="host-list"><p class="dim">Loading…</p></div>';
    h += '<div class="ui-card" style="margin-top:16px"><b>How hosting works</b><span class="muted" style="font-size:12px">Your code is saved to <code>~/Library/Application Support/Edgerium/hosted/&lt;site&gt;/index.html</code> and served by the app\'s built-in server (same port as this page). Folder hosting serves your chosen folder directly — index.html + css/js/images all work. Localhost only: visible on this Mac, not the public internet.</span></div></div>';
    return h;
  }

  function pageAbout(S) {
    return '<div class="page-wrap" style="max-width:720px;text-align:center;padding-top:56px"><div style="font-size:52px">◆</div><h1 style="font-size:26px;margin:10px 0">Edgerium 1.0</h1><p class="muted">The best of Edge × Chromium in one browser.</p><div class="card-grid" style="margin-top:22px;text-align:left">' +
      '<div class="ui-card"><b>From Edge ◆</b><span class="dim">Vertical tabs • Split screen • Sleeping tabs • Efficiency • Workspaces • Sidebar Copilot • Collections • Immersive Reader • Web Capture • Drop</span></div>' +
      '<div class="ui-card"><b>From Chromium ▲</b><span class="dim">Omnibox calculator • Tab groups • Tab search ⌘K • DevTools dock • Task manager • edgerium://flags • Extensions store • Keyboard nav</span></div>' +
      '<div class="ui-card"><b>Only in Edgerium ✦</b><span class="dim">Privacy-first: trackers/ads blocked by default, zero telemetry, local proxy for real browsing (bun edgerium-proxy.ts).</span></div></div>' +
      '<p class="dim" style="margin-top:18px">Engine: Chromium-class rendering via iframe + local proxy • Shell: HTML/CSS/JS • Data: localStorage only</p></div>';
  }

  window.EdgeriumPages = { esc, pageNewTab, pageFlags, pageExtensions, pageSettings, pageHistory, pageDownloads, pageBookmarks, pageTasks, pageShortcuts, pageAbout, pageHost,
    isInternal: function (u) { return u && u.indexOf("edgerium://") === 0; } };
})();
