/* Edgerium app core — tabs, workspaces, split screen, omnibox, navigation, proxy bridge. */
(function () {
  "use strict";
  var D = window.EdgeriumData, P = window.EdgeriumPages, X = window.EdgeriumExtras;
  var S = D.load();
  if (!S.activeTabId || !S.tabs.find(t => t.id === S.activeTabId)) S.activeTabId = (S.tabs[0] || {}).id;
  var paneFocus = "left";
  var $ = s => document.querySelector(s);
  function save() { D.save(S); }
  function esc(s) { return P.esc(s); }
  function toast(msg) { var t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200); }
  function flagOn(id) { var f = S.flags.find(x => x.id === id); return f ? f.enabled : false; }
  function tabById(id) { return S.tabs.find(t => t.id === id); }
  function activeTab() { return tabById(S.activeTabId) || S.tabs[0]; }
  function rightTab() { return S.rightTabId ? tabById(S.rightTabId) : null; }
  function wsTabs() { return S.tabs.filter(t => !t.workspaceId || t.workspaceId === S.activeWorkspaceId); }
  function groupOf(id) { return id ? S.tabGroups.find(g => g.id === id) : null; }

  /* ---------- URL resolution (Chromium omnibox) ---------- */
  var ENGINES = { duckduckgo: "https://duckduckgo.com/?q=", google: "https://www.google.com/search?q=", bing: "https://www.bing.com/search?q=", brave: "https://search.brave.com/search?q=" };
  var BANGS = { "!yt": "https://www.youtube.com/results?search_query=", "!gh": "https://github.com/search?q=", "!wiki": "https://en.wikipedia.org/wiki/Special:Search?search=", "!hn": "https://hn.algolia.com/?q=", "!mdn": "https://developer.mozilla.org/en-US/search?q=" };
  function calcOrConvert(q) {
    var m;
    if ((m = q.match(/^([\d.]+)\s*%\s*of\s*([\d.]+)$/i))) return { type: "calc", text: q + " = " + (+(+m[1] / 100 * +m[2]).toFixed(4)) };
    if ((m = q.match(/^([\d.]+)\s*(h|hr|hrs|hour|hours)\s+in\s+(min|mins|minutes)$/i))) return { type: "calc", text: q + " = " + (+m[1] * 60) + " min" };
    if ((m = q.match(/^([\d.]+)\s*(km|mi|kg|lb|°c|°f|c|f)\s+(to|in)\s+([\w°]+)$/i))) { var v = +m[1], u = m[2].toLowerCase(), to = m[4].toLowerCase(); if (u === "km" && to === "mi") return { type: "calc", text: q + " ≈ " + (v * 0.621371).toFixed(3) + " mi" }; if (u === "mi" && to === "km") return { type: "calc", text: q + " ≈ " + (v * 1.60934).toFixed(3) + " km" }; if (u === "kg" && to === "lb") return { type: "calc", text: q + " ≈ " + (v * 2.20462).toFixed(3) + " lb" }; if (u === "lb" && to === "kg") return { type: "calc", text: q + " ≈ " + (v * 0.453592).toFixed(3) + " kg" }; if (u === "°c" && to === "°f") return { type: "calc", text: q + " = " + (v * 9 / 5 + 32).toFixed(1) + " °F" }; if (u === "°f" && to === "°c") return { type: "calc", text: q + " = " + ((v - 32) * 5 / 9).toFixed(1) + " °C" }; }
    if (/^[\d\s.+\-*/()]+$/.test(q) && /\d/.test(q) && /[+\-*/]/.test(q)) { try { var v2 = Function('"use strict";return(' + q + ')')(); if (typeof v2 === "number" && isFinite(v2)) return { type: "calc", text: q + " = " + (+v2.toFixed(6)) }; } catch (e) {} }
    return null;
  }
  function resolveInput(raw) {
    var q = (raw || "").trim(); if (!q) return null;
    for (var b in BANGS) if (q.startsWith(b + " ")) return { type: "url", url: BANGS[b] + encodeURIComponent(q.slice(b.length + 1)) };
    var c = calcOrConvert(q); if (c) return c;
    if (/^edgerium:\/\//i.test(q)) return { type: "url", url: q.toLowerCase() };
    if (/^[^\s]+\.[a-z]{2,}($|\/|\?|#)/i.test(q) && !/\s/.test(q)) { var u = /^https?:\/\//i.test(q) ? q : "https://" + q; return { type: "url", url: u }; }
    return { type: "url", url: (ENGINES[S.settings.searchEngine] || ENGINES.duckduckgo) + encodeURIComponent(q) };
  }
  function proxyWrap(url) {
    if (!/^https?:\/\//i.test(url)) return null;
    if (url.startsWith(location.origin + "/") || url === location.origin) return url; /* hosted sites: served directly, no double-proxy */
    var base = location.protocol === "http:" || location.protocol === "https:" ? location.origin : "http://127.0.0.1:43210";
    return base.replace(/\/$/, "") + "/proxy?url=" + encodeURIComponent(url);
  }

  /* ---------- Tab CRUD ---------- */
  function newTab(url, opts) {
    opts = opts || {};
    var t = { id: D.uid("tab"), fav: "🌐", title: "New Tab", url: "edgerium://newtab", pinned: false, sleeping: false, groupId: opts.groupId || null, workspaceId: S.activeWorkspaceId, memMB: 28 + Math.round(Math.random() * 40), trackers: Math.floor(Math.random() * 6), adsBlocked: Math.floor(Math.random() * 8), createdAt: Date.now(), history: [], hIndex: -1, pane: opts.pane || "left", _text: "" };
    S.tabs.push(t);
    if (opts.pane === "right") { S.rightTabId = t.id; } else { S.activeTabId = t.id; }
    if (url) navigateTab(t, url, true);
    save(); renderAll(); return t;
  }
  function closeTab(id) {
    var i = S.tabs.findIndex(t => t.id === id); if (i < 0) return;
    var wasActive = S.activeTabId === id, wasRight = S.rightTabId === id;
    S.tabs.splice(i, 1);
    if (!S.tabs.length) { S.tabs = D.seedTabs(); S.activeTabId = S.tabs[0].id; S.rightTabId = null; }
    if (wasRight) S.rightTabId = null;
    if (wasActive) { var nxt = wsTabs()[0] || S.tabs[0]; S.activeTabId = nxt.id; }
    save(); renderAll();
  }
  function activateTab(id, pane) {
    var t = tabById(id); if (!t) return;
    if (t.sleeping) { t.sleeping = false; toast("💤 Waking “" + t.title + "”"); if (tabById(S.activeTabId)) {/* keep history */} }
    if (pane === "right") { S.rightTabId = id; paneFocus = "right"; } else if (flagOn("split-screen") && S.rightTabId === id) { paneFocus = "right"; } else { S.activeTabId = id; paneFocus = "left"; }
    save(); renderAll();
  }
  function pinTab(id) { var t = tabById(id); if (t) { t.pinned = !t.pinned; save(); renderAll(); } }
  function sleepInactive() {
    var now = Date.now(), n = 0;
    S.tabs.forEach(t => { if (t.id !== S.activeTabId && t.id !== S.rightTabId && !t.pinned && !t.sleeping) { t.sleeping = true; S.savedMemoryMB += 42; n++; } });
    toast(n ? "💤 Slept " + n + " tab(s) — ~" + n * 42 + " MB freed" : "No inactive tabs to sleep");
    save(); renderAll();
  }
  function groupTabs(ids, name) {
    var g = { id: D.uid("g"), name: name || "New group", color: D.GROUP_COLORS[Math.floor(Math.random() * D.GROUP_COLORS.length)], collapsed: false };
    S.tabGroups.push(g); ids.forEach(id => { var t = tabById(id); if (t) t.groupId = g.id; });
    save(); renderAll(); return g;
  }

  /* ---------- Rendering: tab strips ---------- */
  function tabHTML(t) {
    var active = t.id === S.activeTabId, rightActive = t.id === S.rightTabId;
    var g = groupOf(t.groupId);
    var style = (active || rightActive) && g ? 'border-top:2px solid ' + g.color : "";
    var badges = (t.pinned ? '<span title="Pinned">📌</span>' : "") + (t.sleeping ? '<span title="Sleeping">💤</span>' : "") + (t.id === S.rightTabId && flagOn("split-screen") ? '<span class="badge" style="font-size:9px;padding:0 4px">◫</span>' : "");
    return '<div class="tab-item' + (active ? " active" : "") + (t.pinned ? " pinned" : "") + (t.sleeping ? " sleeping" : "") + '" data-tab="' + t.id + '" style="' + style + '" title="' + esc(t.title + "\n" + t.url) + '">' +
      '<span class="tab-fav">' + esc(t.fav || "🌐") + '</span>' + (t.pinned ? "" : '<span class="tab-title">' + esc(t.title) + '</span>') +
      '<span class="tab-badges">' + badges + (t.pinned ? "" : '<button class="tab-act" data-tab-close="' + t.id + '" title="Close">✕</button>') + '</span></div>';
  }
  function renderTabs() {
    var list = wsTabs().slice().sort((a, b) => (b.pinned - a.pinned) || (a.createdAt - b.createdAt));
    var horiz = $("#horiz-tabstrip"), vert = $("#vtabs-list");
    var seenGroups = {};
    var html = "";
    list.forEach(t => {
      if (t.groupId && flagOn("tab-groups")) {
        var g = groupOf(t.groupId);
        if (g && !seenGroups[g.id]) { seenGroups[g.id] = 1; html += '<button class="tab-group-chip" data-group-toggle="' + g.id + '" style="background:' + g.color + '22;color:' + g.color + ';border:1px solid ' + g.color + '">' + (g.collapsed ? "▸" : "▾") + " " + esc(g.name) + "</button>"; }
        if (g && g.collapsed) return;
      }
      html += tabHTML(t);
    });
    horiz.innerHTML = html + '<button class="pill-btn" id="tab-add-h" title="New tab">＋</button>';
    vert.innerHTML = html;
    var mem = S.tabs.reduce((a, t) => a + (t.memMB || 0), 0);
    var sleepingN = S.tabs.filter(t => t.sleeping).length;
    $("#mem-pill").textContent = mem + " MB • " + sleepingN + " sleeping";
    var addH = $("#tab-add-h"); if (addH) addH.onclick = () => { newTab(); $("#omnibox-input").focus(); };
  }
  function renderBookmarks() {
    var bar = $("#bookmarks-bar");
    bar.style.display = S.settings.showBookmarksBar ? "flex" : "none";
    bar.innerHTML = (S.bookmarks || []).map(b => '<button class="bm-item" data-nav="' + esc(b.url) + '">' + esc(b.fav || "🌐") + " " + esc(b.title) + "</button>").join("") + '<button class="bm-item dim" data-nav="edgerium://bookmarks">⭐ All bookmarks</button>';
  }

  /* ---------- Pane rendering ---------- */
  function internalHTML(url) {
    if (url.startsWith("edgerium://newtab")) return P.pageNewTab(S);
    if (url.startsWith("edgerium://flags")) return P.pageFlags(S);
    if (url.startsWith("edgerium://extensions")) return P.pageExtensions(S);
    if (url.startsWith("edgerium://settings")) return P.pageSettings(S);
    if (url.startsWith("edgerium://history")) return P.pageHistory(S);
    if (url.startsWith("edgerium://downloads")) return P.pageDownloads(S);
    if (url.startsWith("edgerium://bookmarks")) return P.pageBookmarks(S);
    if (url.startsWith("edgerium://tasks")) return P.pageTasks(S);
    if (url.startsWith("edgerium://shortcuts")) return P.pageShortcuts();
    if (url.startsWith("edgerium://host")) { setTimeout(loadHostList, 60); return P.pageHost(S); }
    if (url.startsWith("edgerium://about")) return P.pageAbout(S);
    return '<div class="page-wrap"><h1 style="font-size:20px">◆ ' + esc(url) + '</h1><p class="muted">Unknown internal page. Try edgerium://newtab</p><p><button class="btn-primary" data-nav="edgerium://newtab">New tab</button></p></div>';
  }
  function extOn(key) { var e = S.extensions.find(x => x.builtin === key); return e ? e.enabled : false; }
  function applyUnhook(url) {
    if (!extOn("unhook") && !extOn("minulo")) return url;
    try {
      var u = new URL(url);
      if ((u.hostname.includes("youtube.com") || u.hostname.includes("youtu.be")) && u.pathname.startsWith("/shorts/")) {
        var rest = u.pathname.replace("/shorts/", "");
        return "https://www.youtube.com/watch?v=" + rest.split("/")[0];
      }
    } catch (e) {}
    return url;
  }
  function isShorts(url) { try { return /youtube\.com\/shorts\//.test(url); } catch (e) { return false; } }

  function renderPane(bodyEl, tab, paneName) {
    if (!tab) { bodyEl.innerHTML = '<div class="page-wrap"><p class="muted">No tab in this pane. Click a link with <span class="kbd">⇧</span> or press ◫ Split.</p></div>'; return; }
    if (tab.sleeping) {
      bodyEl.innerHTML = '<div style="height:100%;display:flex;align-items:center;justify-content:center;background:var(--bg-viewport)"> <div style="text-align:center;padding:28px">' + '<div style="font-size:40px">💤</div><h2 style="margin:10px 0 4px">' + esc(tab.title) + '</h2><p class="muted">This tab is sleeping (Edge) — memory discarded.</p><p class="dim">' + esc(tab.url) + '</p><button class="btn-primary" data-wake="' + tab.id + '" style="margin-top:12px">Wake tab</button></div></div>';
      return;
    }
    var url = tab.url;
    if (P.isInternal(url)) { bodyEl.innerHTML = internalHTML(url); return; }
    var finalUrl = applyUnhook(url);
    var proxied = proxyWrap(finalUrl);
    var src = proxied || finalUrl;
    var shortNote = isShorts(url) && (extOn("unhook") || extOn("minulo")) ? '<div style="padding:8px 12px;background:rgba(245,158,11,.14);border-bottom:1px solid var(--border);font-size:12px">🚫 Shorts blocked by ' + (extOn("unhook") ? "Unhook" : "minulo") + ' — opened as watch page instead.</div>' : "";
    bodyEl.innerHTML = shortNote + '<iframe class="pane-iframe" data-pane="' + paneName + '" data-tabid="' + tab.id + '" src="' + esc(src) + '" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" title="' + esc(tab.title) + '"></iframe>' +
      '<div class="dim" style="position:absolute;left:8px;bottom:6px;background:rgba(0,0,0,.55);color:#e2e8f0;padding:3px 8px;border-radius:99px;pointer-events:none">via proxy — if blank, run: <code>bun edgerium-proxy.ts</code> then reload</div>';
  }
  function renderPanes() {
    var split = flagOn("split-screen");
    $("#viewport-split").classList.toggle("split-on", split);
    $("#pane-left").classList.toggle("focused-pane", paneFocus === "left" || !split);
    $("#pane-right").classList.toggle("focused-pane", split && paneFocus === "right");
    $("#pane-left-title").textContent = "◧ " + (activeTab() ? activeTab().title : "");
    $("#pane-right-title").textContent = "◨ " + (rightTab() ? rightTab().title : "—");
    renderPane($("#pane-left-body"), activeTab(), "left");
    if (split) renderPane($("#pane-right-body"), rightTab(), "right");
    var t = activeTab();
    if (t) { $("#omnibox-input").value = t.url === "edgerium://newtab" ? "" : t.url; $("#omni-lock").textContent = /^https:/.test(t.url) ? "🔒" : (/^http:/.test(t.url) ? "⚠️" : "◆"); }
    var blocked = t ? (t.adsBlocked + t.trackers) : 0;
    $("#shield-count").textContent = blocked;
    $("#bookmark-btn").textContent = t && S.bookmarks.some(b => b.url === t.url) ? "★" : "☆";
    $("#eff-btn").classList.toggle("active", !!S.settings.efficiency);
    $("#eff-btn").textContent = S.settings.efficiency ? "🍃 Efficiency ON" : "🍃 Efficiency";
    document.body.classList.toggle("dark-reader-on", flagOn("dark-mode-force") || extOn("darkreader") && flagOn("dark-mode-force"));
  }

  /* ---------- Navigation ---------- */
  function navigateTab(tab, url, push) {
    if (!tab) return;
    tab.url = url; tab.sleeping = false; tab.fav = D.faviconFor(url);
    if (!P.isInternal(url)) tab.title = D.hostOf(url);
    else tab.title = url.replace("edgerium://", "◆ ");
    if (push !== false) {
      tab.history = tab.history.slice(0, tab.hIndex + 1); tab.history.push(url); tab.hIndex = tab.history.length - 1;
      if (!P.isInternal(url)) S.history.push({ title: tab.title, url: url, fav: tab.fav, when: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
      if (S.history.length > 300) S.history = S.history.slice(-300);
    }
    S.networkLog = S.networkLog || [];
    if (!P.isInternal(url)) S.networkLog.unshift({ method: "GET", url: D.hostOf(url), ms: 40 + Math.floor(Math.random() * 180), status: "via proxy" });
    S.networkLog = S.networkLog.slice(0, 60);
    save();
  }
  function go(url, opts) {
    opts = opts || {};
    var r = resolveInput(url); if (!r) return;
    if (r.type === "calc") { toast("🧮 " + r.text); return; }
    var finalUrl = applyUnhook(r.url);
    if (opts.pane === "right" || opts.splitRight) {
      if (!flagOn("split-screen")) setFlag("split-screen", true);
      var t = rightTab();
      if (!t) { newTab(finalUrl, { pane: "right" }); return; }
      S.rightTabId = t.id; paneFocus = "right"; navigateTab(t, finalUrl, true); save(); renderAll(); return;
    }
    if (opts.newTab) { newTab(finalUrl); return; }
    var at = paneFocus === "right" && flagOn("split-screen") && rightTab() ? rightTab() : activeTab();
    if (!at) { newTab(finalUrl); return; }
    navigateTab(at, finalUrl, true); save(); renderAll();
  }
  function navHistory(delta) {
    var t = paneFocus === "right" && flagOn("split-screen") ? rightTab() : activeTab(); if (!t) return;
    var ni = t.hIndex + delta; if (ni < 0 || ni >= t.history.length) return;
    t.hIndex = ni; t.url = t.history[ni]; t.fav = D.faviconFor(t.url); save(); renderAll();
  }
  function setFlag(id, val) {
    var f = S.flags.find(x => x.id === id); if (!f) return;
    f.enabled = val;
    if (id === "vertical-tabs") { S.verticalTabs = val; document.body.classList.toggle("vertical-tabs-on", val); }
    if (id === "split-screen" && val && !S.rightTabId) { var cand = S.tabs.find(t => t.id !== S.activeTabId); if (cand) S.rightTabId = cand.id; else { var nt = newTab("edgerium://newtab", { pane: "right" }); return; } }
    if (id === "efficiency") S.settings.efficiency = val;
    if (id === "dark-mode-force") document.body.classList.toggle("dark-reader-on", val);
    save(); renderAll();
  }

  /* ---------- Sidebar / DevTools / Reader / Capture ---------- */
  function renderSidebar() {
    var panel = S.sidebarPanel, el = $("#edge-sidebar-panel");
    document.querySelectorAll(".rail-btn[data-panel]").forEach(b => b.classList.toggle("active", b.dataset.panel === panel));
    if (!panel) { el.classList.remove("open"); el.innerHTML = ""; return; }
    el.classList.add("open"); el.innerHTML = X.renderSidebar(panel, S, activeTab());
    bindSidebar();
  }
  function bindSidebar() {
    var send = $("#copilot-send");
    if (send) { var doSend = () => { var inp = $("#copilot-input"); var q = inp.value.trim(); if (!q) return; S.copilotThread.push({ role: "user", text: q }); var rep = X.copilotReply(activeTab(), q); S.copilotThread.push({ role: "ai", text: rep }); save(); renderSidebar(); }; send.onclick = doSend; $("#copilot-input").onkeydown = e => { if (e.key === "Enter") doSend(); }; }
    var colNew = $("#col-new"); if (colNew) colNew.onclick = () => { var n = prompt("Collection name?", "New collection"); if (!n) return; S.collections.push({ id: D.uid("col"), name: n, color: D.GROUP_COLORS[Math.floor(Math.random() * D.GROUP_COLORS.length)], items: [] }); save(); renderSidebar(); };
    document.querySelectorAll("[data-col-add]").forEach(b => b.onclick = () => { var c = S.collections.find(x => x.id === b.dataset.colAdd); var t = activeTab(); if (c && t) { c.items.push({ title: t.title, url: t.url }); save(); renderSidebar(); toast("🗂️ Added to “" + c.name + "”"); } });
    document.querySelectorAll("[data-col-del]").forEach(b => b.onclick = () => { var parts = b.dataset.colDel.split(":"); var c = S.collections.find(x => x.id === parts[0]); if (c) { c.items.splice(+parts[1], 1); save(); renderSidebar(); } });
    var da = $("#drop-add"); if (da) { var addNote = () => { var v = $("#drop-input").value.trim(); if (!v) return; S.dropNotes.unshift({ id: D.uid("note"), text: v, when: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}); save(); renderSidebar(); }; da.onclick = addNote; $("#drop-input").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addNote(); } }; }
  }
  function renderDevtools() {
    var dk = $("#devtools-dock"); dk.classList.toggle("open", !!S.devtoolsOpen);
    if (!S.devtoolsOpen) return;
    dk.innerHTML = X.renderDevtools(S, activeTab());
    var inp = $("#dt-console-input");
    if (inp) inp.onkeydown = e => { if (e.key !== "Enter") return; var code = inp.value.trim(); if (!code) return; S.consoleLog.push({ level: "info", text: "› " + code }); try { var out; if (code === "edgerium.tabs()") out = S.tabs.map(t => t.title + " — " + t.url).join("\n"); else if (code === "location.href") out = activeTab().url; else if (code === "document.title") out = activeTab().title; else out = Function("return (" + code + ")")(); S.consoleLog.push({ level: "ok", text: String(out == null ? "undefined" : out) }); } catch (err) { S.consoleLog.push({ level: "err", text: String(err && err.message || err) }); } save(); renderDevtools(); var ni = $("#dt-console-input"); if (ni) ni.focus(); };
  }
  function openReader(open) {
    var ov = $("#reader-overlay");
    if (open === false) { ov.classList.remove("open"); ov.innerHTML = ""; if (window.speechSynthesis) speechSynthesis.cancel(); return; }
    if (!flagOn("immersive-reader")) { setFlag("immersive-reader", true); }
    ov.dataset.rtheme = S.settings.readerTheme || "sepia";
    ov.innerHTML = X.renderReader(activeTab(), S); ov.classList.add("open");
  }
  function openCapture(open) {
    var ov = $("#capture-overlay");
    if (open === false) { ov.classList.remove("open"); return; }
    if (!flagOn("web-capture")) setFlag("web-capture", true);
    ov.classList.add("open");
    var cv = $("#capture-canvas"); cv.width = ov.clientWidth; cv.height = Math.max(200, ov.clientHeight);
    var ctx = cv.getContext("2d"); ctx.fillStyle = "rgba(15,23,42,.12)"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#f1f5f9"; ctx.font = "14px system-ui"; ctx.fillText("✂️ Drag to select an area of the page behind this overlay…", 16, 28);
    var start = null, sel = $("#capture-sel");
    cv.onmousedown = e => { start = { x: e.offsetX, y: e.offsetY }; sel.style.display = "block"; sel.style.left = e.offsetX + "px"; sel.style.top = (e.offsetY + 40) + "px"; sel.style.width = "0px"; sel.style.height = "0px"; };
    cv.onmousemove = e => { if (!start) return; sel.style.width = Math.abs(e.offsetX - start.x) + "px"; sel.style.height = Math.abs(e.offsetY - start.y) + "px"; sel.style.left = Math.min(e.offsetX, start.x) + "px"; sel.style.top = (Math.min(e.offsetY, start.y) + 40) + "px"; };
    cv.onmouseup = e => { if (!start) return; var w = Math.abs(e.offsetX - start.x), hh = Math.abs(e.offsetY - start.y); ctx.strokeStyle = "#3b82f6"; ctx.lineWidth = 2; ctx.strokeRect(Math.min(e.offsetX, start.x), Math.min(e.offsetY, start.y), w, hh); ctx.fillStyle = "rgba(59,130,246,.12)"; ctx.fillRect(Math.min(e.offsetX, start.x), Math.min(e.offsetY, start.y), w, hh); S.captures.push({ w: w, h: hh, at: new Date().toLocaleTimeString() }); save(); start = null; };
  }

  /* ---------- Omnibox dropdown ---------- */
  function renderOmni(q) {
    var dd = $("#omnibox-dropdown");
    if (!q || !q.trim()) { dd.classList.remove("open"); return; }
    var r = resolveInput(q), rows = [];
    if (r && r.type === "calc") rows.push({ icon: "🧮", main: r.text, sub: "Calculator — ↵ to copy result", calc: r.text.split(" = ")[1] });
    if (r && r.url) rows.push({ icon: "↵", main: r.url, sub: "Go to / search" });
    S.tabs.filter(t => (t.title + " " + t.url).toLowerCase().includes(q.toLowerCase())).slice(0, 4).forEach(t => rows.push({ icon: t.fav || "🌐", main: t.title, sub: t.url, tabId: t.id }));
    (S.history || []).filter(h => (h.title + " " + h.url).toLowerCase().includes(q.toLowerCase())).slice(-3).forEach(h => rows.push({ icon: h.fav || "🌐", main: h.title, sub: h.url, url: h.url }));
    (S.bookmarks || []).filter(b => b.title.toLowerCase().includes(q.toLowerCase())).slice(0, 3).forEach(b => rows.push({ icon: b.fav || "⭐", main: b.title, sub: b.url, url: b.url }));
    dd.innerHTML = rows.map((x, i) => '<div class="omni-row' + (i === 0 ? " selected" : "") + '" data-omni="' + i + '"><span>' + esc(x.icon) + '</span><span style="flex:1;overflow:hidden"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(x.main) + '</b><span class="dim">' + esc(x.sub) + '</span></span></div>').join("");
    dd.classList.add("open");
    dd._rows = rows;
    dd.querySelectorAll("[data-omni]").forEach(el => el.onclick = () => { var x = rows[+el.dataset.omni]; if (x.calc) { navigator.clipboard && navigator.clipboard.writeText(x.calc); toast("🧮 Copied: " + x.calc); } else if (x.tabId) activateTab(x.tabId); else if (x.url) go(x.url); else go(q); dd.classList.remove("open"); });
  }

  /* ---------- Palette & tab search ---------- */
  var palSel = 0, palItems = [];
  function runPaletteAct(a) {
    if (!a) return;
    if (a.type === "newtab") newTab();
    else if (a.type === "split") setFlag("split-screen", !flagOn("split-screen"));
    else if (a.type === "vtabs") setFlag("vertical-tabs", !flagOn("vertical-tabs"));
    else if (a.type === "reader") openReader(true);
    else if (a.type === "capture") openCapture(true);
    else if (a.type === "sleep-all") sleepInactive();
    else if (a.type === "efficiency") { S.settings.efficiency = !S.settings.efficiency; save(); renderAll(); }
    else if (a.type === "panel") { S.sidebarPanel = S.sidebarPanel === a.panel ? null : a.panel; save(); renderSidebar(); }
    else if (a.type === "devtools") { S.devtoolsOpen = !S.devtoolsOpen; save(); renderDevtools(); }
    else if (a.type === "nav") go(a.url);
    else if (a.type === "tab") activateTab(a.id);
  }
  function renderPalette(q) {
    palItems = X.paletteItems(S).filter(i => !q || (i.label + " " + i.hint).toLowerCase().includes(q.toLowerCase()));
    palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
    $("#palette-list").innerHTML = palItems.map((it, i) => '<div class="pal-row' + (i === palSel ? " sel" : "") + '" data-pal="' + i + '"><span>' + esc(it.icon) + '</span><span style="flex:1">' + esc(it.label) + '</span><span class="dim">' + esc(it.hint) + '</span></div>').join("") || '<p class="dim" style="padding:12px">No matches.</p>';
    document.querySelectorAll("[data-pal]").forEach(el => el.onclick = () => { $("#palette-modal").classList.remove("open"); runPaletteAct(palItems[+el.dataset.pal].act); });
  }
  function openPalette(open) { var m = $("#palette-modal"); m.classList.toggle("open", open); if (open) { palSel = 0; $("#palette-input").value = ""; renderPalette(""); setTimeout(() => $("#palette-input").focus(), 30); } }
  function renderTabSearch(q) {
    var list = S.tabs.filter(t => !q || (t.title + " " + t.url).toLowerCase().includes(q.toLowerCase()));
    $("#tabsearch-list").innerHTML = list.map(t => '<div class="pal-row" data-ts-tab="' + t.id + '"><span>' + esc(t.fav || "🌐") + '</span><span style="flex:1"><b>' + esc(t.title) + '</b><br><span class="dim">' + esc(t.url) + '</span></span>' + (t.sleeping ? '<span class="badge">💤</span>' : "") + '</div>').join("") || '<p class="dim" style="padding:12px">No tabs match.</p>';
    document.querySelectorAll("[data-ts-tab]").forEach(el => el.onclick = () => { $("#tabsearch-modal").classList.remove("open"); activateTab(el.dataset.tsTab); });
  }

  /* ---------- Popovers ---------- */
  function closePops() { document.querySelectorAll(".popover").forEach(p => p.classList.remove("open")); }
  function showShield() {
    var t = activeTab(), pop = $("#shield-pop"); closePops();
    var host = t ? D.hostOf(t.url) : "";
    var sh = S.shieldByHost[host] || { ads: t ? t.adsBlocked : 0, trackers: t ? t.trackers : 0, dark: false };
    pop.innerHTML = '<b>🛡️ Privacy shield</b><p class="dim">' + esc(host || "—") + '</p><div class="switch-row"><span>Ads blocked</span><b>' + sh.ads + '</b></div><div class="switch-row"><span>Trackers blocked</span><b>' + sh.trackers + '</b></div>' +
      '<div class="switch-row"><div><b>Dark mode for this site</b><div class="dim">Invert filter (Edge/Dark Reader)</div></div><button class="toggle' + (sh.dark ? " on" : "") + '" id="shield-dark"></button></div>' +
      '<p class="dim" style="margin-top:8px">Unhook/minulo Shorts blocking is ' + ((extOn("unhook") || extOn("minulo")) ? "ON" : "off") + ' (🧩 Extensions). Telemetry is off globally.</p>';
    var r = $("#shield-btn").getBoundingClientRect(); pop.style.left = Math.max(8, r.left) + "px"; pop.style.top = (r.bottom + 6) + "px"; pop.classList.add("open");
    var b = $("#shield-dark"); if (b) b.onclick = () => { sh.dark = !sh.dark; S.shieldByHost[host] = sh; save(); document.body.classList.toggle("dark-reader-on", sh.dark || flagOn("dark-mode-force")); showShield(); };
  }
  function showMenu() {
    var pop = $("#menu-pop"); closePops();
    var item = (icon, label, act) => '<button class="pal-row" style="width:100%;text-align:left" data-menu-act="' + act + '"><span>' + icon + '</span><span style="flex:1">' + label + '</span></button>';
    pop.innerHTML = '<b style="display:block;margin-bottom:6px">⋯ Menu</b>' +
      item("＋", "New tab", "newtab") + item("◫", "Split screen", "split") + item("⧉", "Vertical tabs", "vtabs") + item("📖", "Immersive Reader", "reader") + item("✂️", "Web Capture", "capture") +
      item("🗂️", "Collections", "collections") + item("🕘", "History", "history") + item("⭐", "Bookmarks", "bookmarks") + item("⬇️", "Downloads", "downloads") +
      item("🌐", "Host a website / HTML code", "host") + item("🧪", "Task manager", "tasks") + item("🧩", "Extensions", "extensions") + item("⚙️", "Flags", "flags") + item("⚙️", "Settings", "settings") + item("</>", "DevTools (F12)", "devtools");
    var r = $("#menu-btn").getBoundingClientRect(); pop.style.left = (r.right - 280) + "px"; pop.style.top = (r.bottom + 6) + "px"; pop.classList.add("open");
    pop.querySelectorAll("[data-menu-act]").forEach(b => b.onclick = () => { closePops(); var a = b.dataset.menuAct; if (a === "newtab") newTab(); else if (a === "split") setFlag("split-screen", !flagOn("split-screen")); else if (a === "vtabs") setFlag("vertical-tabs", !flagOn("vertical-tabs")); else if (a === "reader") openReader(true); else if (a === "capture") openCapture(true); else if (a === "devtools") { S.devtoolsOpen = !S.devtoolsOpen; save(); renderDevtools(); } else if (a === "collections" || a === "history" || a === "downloads") { S.sidebarPanel = a; save(); renderSidebar(); } else go("edgerium://" + a); });
  }
  function showWs() {
    var pop = $("#ws-pop"); closePops();
    pop.innerHTML = '<b style="display:block;margin-bottom:6px">◆ Workspaces</b>' + S.workspaces.map(w => '<button class="pal-row" style="width:100%" data-ws="' + w.id + '"><span style="color:' + w.color + '">' + w.icon + '</span><span style="flex:1;text-align:left">' + esc(w.name) + '</span>' + (S.activeWorkspaceId === w.id ? '<span class="badge">active</span>' : '<span class="dim">' + S.tabs.filter(t => t.workspaceId === w.id).length + '</span>') + '</button>').join("") + '<button class="btn-secondary" id="ws-new" style="margin-top:8px;width:100%">＋ New workspace</button>';
    var r = $("#workspace-btn").getBoundingClientRect(); pop.style.left = r.left + "px"; pop.style.top = (r.bottom + 6) + "px"; pop.classList.add("open");
    pop.querySelectorAll("[data-ws]").forEach(b => b.onclick = () => { S.activeWorkspaceId = b.dataset.ws; var first = wsTabs()[0]; if (first) S.activeTabId = first.id; save(); closePops(); renderAll(); });
    var nw = $("#ws-new"); if (nw) nw.onclick = () => { var n = prompt("Workspace name?", "New workspace"); if (!n) return; var colors = ["#3b82f6", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6"]; var w = { id: D.uid("ws"), name: n, color: colors[S.workspaces.length % colors.length], icon: "●" }; S.workspaces.push(w); S.activeWorkspaceId = w.id; newTab(); closePops(); };
  }

  /* ---------- Website hosting (edgerium://host) ---------- */
  function hostOrigin() { return (location.protocol === "http:" || location.protocol === "https:") ? location.origin : "http://127.0.0.1:43210"; }
  function loadHostList() {
    var el = $("#host-list"); if (!el) return;
    fetch(hostOrigin() + "/__host/list").then(r => r.json()).then(j => {
      if (!j.sites || !j.sites.length) { el.innerHTML = '<p class="dim">No sites hosted yet — paste code above and hit Publish 🚀</p>'; return; }
      el.innerHTML = '<div class="col">' + j.sites.map(s => '<div class="ui-card row"><span>🌐</span><span style="flex:1"><b>' + esc(s.slug) + '</b><br><span class="dim">' + esc(hostOrigin() + s.url) + '</span></span><button class="btn-primary" data-host-open="' + esc(s.url) + '">Open</button><button class="btn-secondary" data-host-del="' + esc(s.slug) + '">Delete</button></div>').join("") + '</div>';
      el.querySelectorAll("[data-host-open]").forEach(b => b.onclick = () => newTab(hostOrigin() + b.dataset.hostOpen));
      el.querySelectorAll("[data-host-del]").forEach(b => b.onclick = () => { fetch(hostOrigin() + "/__host/delete?slug=" + encodeURIComponent(b.dataset.hostDel)).then(() => { toast("🗑️ Deleted " + b.dataset.hostDel); loadHostList(); }); });
    }).catch(() => { el.innerHTML = '<p class="dim">Hosting server unreachable — open Edgerium via the app (Edgerium.app) or <code>bun edgerium-proxy.ts</code>.</p>'; });
  }
  function publishHost() {
    var nameEl = $("#host-name"), codeEl = $("#host-code"), st = $("#host-status");
    var name = (nameEl && nameEl.value || "my-site").trim() || "my-site";
    var html = codeEl ? codeEl.value : "";
    if (!html.trim()) { toast("✏️ Paste some HTML code first"); if (st) st.textContent = "Paste code first ↑"; return; }
    if (st) st.textContent = "Publishing…";
    fetch(hostOrigin() + "/__host/site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name, html: html }) })
      .then(r => r.json()).then(j => {
        if (!j.ok) throw new Error(j.error || "publish failed");
        if (st) st.textContent = "✅ Live at " + hostOrigin() + j.url;
        toast("🌐 Hosted “" + j.slug + "” — opening…");
        S.downloads.unshift({ id: D.uid("dl"), name: "hosted/" + j.slug + "/index.html", size: (new Blob([html]).size / 1024).toFixed(1) + " KB", state: "hosted", when: "just now" }); save();
        newTab(hostOrigin() + j.url);
      }).catch(e => { if (st) st.textContent = "❌ " + e.message; toast("❌ Hosting failed: " + e.message); });
  }

  /* ---------- Global render ---------- */
  function renderAll() {
    document.documentElement.dataset.theme = S.theme || "obsidian";
    var ws = S.workspaces.find(w => w.id === S.activeWorkspaceId) || S.workspaces[0];
    if (ws) { $("#ws-name").textContent = ws.name; $("#ws-dot").style.background = ws.color; }
    document.body.classList.toggle("vertical-tabs-on", !!S.verticalTabs || flagOn("vertical-tabs"));
    $("#vtabs-sidebar").classList.toggle("collapsed", !!S.vtabsCollapsed);
    $("#vtabs-toggle").classList.toggle("active", !!S.verticalTabs);
    $("#split-btn").classList.toggle("active", flagOn("split-screen"));
    renderTabs(); renderBookmarks(); renderPanes(); renderSidebar(); renderDevtools();
  }

  /* ---------- Events ---------- */
  function bind() {
    $("#nav-back").onclick = () => navHistory(-1);
    $("#nav-fwd").onclick = () => navHistory(1);
    $("#nav-reload").onclick = () => { renderPanes(); toast("⟳ Reloaded"); };
    $("#nav-home").onclick = () => go(S.settings.homepage || "edgerium://newtab");
    $("#newtab-btn-h").onclick = () => newTab();
    $("#palette-btn").onclick = () => openPalette(true);
    $("#tabsearch-btn").onclick = () => { $("#tabsearch-modal").classList.add("open"); renderTabSearch(""); setTimeout(() => $("#tabsearch-input").focus(), 30); };
    $("#vtabs-toggle").onclick = () => setFlag("vertical-tabs", !flagOn("vertical-tabs"));
    $("#vtabs-collapse").onclick = () => { S.vtabsCollapsed = !S.vtabsCollapsed; save(); renderAll(); };
    $("#vtabs-add").onclick = () => newTab();
    $("#vtabs-sleep").onclick = sleepInactive;
    $("#split-btn").onclick = () => setFlag("split-screen", !flagOn("split-screen"));
    $("#close-split").onclick = () => setFlag("split-screen", false);
    $("#swap-panes").onclick = () => { var a = S.activeTabId; S.activeTabId = S.rightTabId; S.rightTabId = a; save(); renderAll(); };
    $("#right-home").onclick = () => go("edgerium://newtab", { pane: "right" });
    $("#right-close-tab").onclick = () => { if (S.rightTabId) closeTab(S.rightTabId); };
    $("#pane-left").onclick = () => { paneFocus = "left"; renderPanes(); };
    $("#pane-right").onclick = () => { paneFocus = "right"; renderPanes(); };
    $("#reader-btn").onclick = () => openReader(true);
    $("#capture-btn").onclick = () => openCapture(true);
    $("#capture-cancel").onclick = () => openCapture(false);
    $("#capture-save").onclick = () => { openCapture(false); S.downloads.unshift({ id: D.uid("dl"), name: "capture-" + Date.now() + ".png", size: (120 + Math.round(Math.random() * 400)) + " KB", state: "done", when: "just now" }); save(); toast("✂️ Capture saved to Downloads"); };
    $("#devtools-btn").onclick = () => { S.devtoolsOpen = !S.devtoolsOpen; save(); renderDevtools(); };
    $("#ext-btn").onclick = () => go("edgerium://extensions");
    $("#eff-btn").onclick = () => { S.settings.efficiency = !S.settings.efficiency; save(); renderAll(); toast("🍃 Efficiency " + (S.settings.efficiency ? "ON — background tabs throttled" : "off")); };
    $("#shield-btn").onclick = e => { e.stopPropagation(); showShield(); };
    $("#menu-btn").onclick = e => { e.stopPropagation(); showMenu(); };
    $("#workspace-btn").onclick = e => { e.stopPropagation(); showWs(); };
    $("#bookmark-btn").onclick = () => { var t = activeTab(); if (!t) return; var i = S.bookmarks.findIndex(b => b.url === t.url); if (i >= 0) { S.bookmarks.splice(i, 1); toast("☆ Bookmark removed"); } else { S.bookmarks.push({ id: D.uid("bm"), title: t.title, url: t.url, fav: t.fav }); toast("★ Bookmarked"); } save(); renderAll(); };
    $("#rail-settings").onclick = () => go("edgerium://settings");
    document.querySelectorAll(".rail-btn[data-panel]").forEach(b => b.onclick = () => { S.sidebarPanel = S.sidebarPanel === b.dataset.panel ? null : b.dataset.panel; save(); renderSidebar(); });
    var omni = $("#omnibox-input");
    omni.addEventListener("input", () => renderOmni(omni.value));
    omni.addEventListener("focus", () => { omni.select(); renderOmni(omni.value); });
    omni.addEventListener("keydown", e => { if (e.key === "Enter") { $("#omnibox-dropdown").classList.remove("open"); go(omni.value); } if (e.key === "Escape") $("#omnibox-dropdown").classList.remove("open"); });
    document.addEventListener("click", e => { if (!e.target.closest("#omnibox-wrap")) $("#omnibox-dropdown").classList.remove("open"); if (!e.target.closest(".popover") && !e.target.closest("#shield-btn,#menu-btn,#workspace-btn")) closePops(); });
    $("#palette-input").addEventListener("input", e => { palSel = 0; renderPalette(e.target.value); });
    $("#palette-input").addEventListener("keydown", e => { if (e.key === "ArrowDown") { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); renderPalette($("#palette-input").value); } else if (e.key === "ArrowUp") { e.preventDefault(); palSel = Math.max(0, palSel - 1); renderPalette($("#palette-input").value); } else if (e.key === "Enter") { $("#palette-modal").classList.remove("open"); runPaletteAct(palItems[palSel] && palItems[palSel].act); } else if (e.key === "Escape") openPalette(false); });
    $("#palette-modal").addEventListener("click", e => { if (e.target.id === "palette-modal") openPalette(false); });
    $("#tabsearch-input").addEventListener("input", e => renderTabSearch(e.target.value));
    $("#tabsearch-modal").addEventListener("click", e => { if (e.target.id === "tabsearch-modal") e.currentTarget.classList.remove("open"); });
    /* Delegated clicks inside panes / strips */
    document.addEventListener("click", e => {
      var nav = e.target.closest("[data-nav]"); if (nav) { go(nav.dataset.nav, { splitRight: e.shiftKey, newTab: e.metaKey || e.ctrlKey }); return; }
      var tabEl = e.target.closest("[data-tab]"); if (tabEl && !e.target.closest("[data-tab-close]")) { activateTab(tabEl.dataset.tab); return; }
      var close = e.target.closest("[data-tab-close]"); if (close) { e.stopPropagation(); closeTab(close.dataset.tabClose); return; }
      var wake = e.target.closest("[data-wake]"); if (wake) { var t = tabById(wake.dataset.wake); if (t) { t.sleeping = false; save(); renderAll(); } return; }
      var gt = e.target.closest("[data-group-toggle]"); if (gt) { var g = groupOf(gt.dataset.groupToggle); if (g) { g.collapsed = !g.collapsed; save(); renderAll(); } return; }
      var fl = e.target.closest("[data-flag]"); if (fl) { setFlag(fl.dataset.flag, !flagOn(fl.dataset.flag)); return; }
      var ex = e.target.closest("[data-ext]"); if (ex) { var ext = S.extensions.find(x => x.id === ex.dataset.ext); if (ext) { ext.enabled = !ext.enabled; save(); renderAll(); toast((ext.enabled ? "🧩 Enabled " : "🧩 Disabled ") + ext.name); } return; }
      var th = e.target.closest("[data-theme-set]"); if (th) { S.theme = th.dataset.themeSet; save(); renderAll(); return; }
      var nl = e.target.closest("[data-ntplayout]"); if (nl) { S.settings.defaultNewTab = nl.dataset.ntplayout; save(); renderAll(); return; }
      var stt = e.target.closest("[data-setting-toggle]"); if (stt) { var k = stt.dataset.settingToggle; S.settings[k] = !S.settings[k]; save(); renderAll(); return; }
      var act = e.target.closest("[data-act]"); if (act) { if (act.dataset.act === "clear-history") { S.history = []; save(); renderAll(); toast("🕘 History cleared"); } if (act.dataset.act === "reset-all") { if (confirm("Reset Edgerium to factory defaults?")) { localStorage.removeItem(D.LS_KEY); location.reload(); } } if (act.dataset.act === "host-publish") { publishHost(); } if (act.dataset.act === "host-sample") { var ce = $("#host-code"), ne = $("#host-name"); if (ne && !ne.value) ne.value = "hello-world"; if (ce) ce.value = '<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>Hello from Edgerium</title>\n<style>body{font-family:system-ui;background:#0f172a;color:#f1f5f9;display:grid;place-items:center;height:100vh;margin:0;text-align:center}h1{font-size:42px}button{background:#3b82f6;color:#fff;border:0;padding:10px 18px;border-radius:8px;font-size:16px;cursor:pointer}</style></head>\n<body><div><h1>🎉 It works!</h1><p>This HTML was hosted by Edgerium — no server setup.</p><button onclick="this.textContent=\'Clicked! 🎉\'">Click me</button></div></body></html>'; } return; }
      var kt = e.target.closest("[data-kill-tab]"); if (kt) { closeTab(kt.dataset.killTab); return; }
      var dt = e.target.closest("[data-dt]"); if (dt) { S.devtoolsTab = dt.dataset.dt; save(); renderDevtools(); return; }
      if (e.target.closest("[data-dt-close]")) { S.devtoolsOpen = false; save(); renderDevtools(); return; }
      var rt = e.target.closest("[data-reader-theme]"); if (rt) { S.settings.readerTheme = rt.dataset.readerTheme; save(); openReader(true); return; }
      var ra = e.target.closest("[data-reader-act]"); if (ra) { readerAct(ra.dataset.readerAct); return; }
      var oc = e.target.closest("[data-open-collection]"); if (oc) { S.sidebarPanel = "collections"; save(); renderSidebar(); return; }
    });
    document.addEventListener("change", e => {
      if (e.target.matches("[data-setting]")) { S.settings[e.target.dataset.setting] = e.target.value; save(); toast("⚙️ Setting saved"); }
      if (e.target.id === "host-file" && e.target.files && e.target.files[0]) {
        var f = e.target.files[0]; var rd = new FileReader();
        rd.onload = () => { var ce = $("#host-code"), ne = $("#host-name"); if (ce) ce.value = String(rd.result); if (ne && !ne.value) ne.value = f.name.replace(/\.html?$/i, ""); toast("📂 Loaded " + f.name + " — hit Publish 🚀"); };
        rd.readAsText(f);
      }
    });
    document.addEventListener("keydown", e => {
      var inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName || "");
      if (e.key === "Escape") { openReader(false); openCapture(false); openPalette(false); $("#tabsearch-modal").classList.remove("open"); closePops(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "a") { e.preventDefault(); $("#tabsearch-modal").classList.add("open"); renderTabSearch(""); setTimeout(() => $("#tabsearch-input").focus(), 30); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "t") { e.preventDefault(); newTab(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "w") { e.preventDefault(); closeTab(S.activeTabId); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") { e.preventDefault(); $("#omnibox-input").focus(); $("#omnibox-input").select(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") { e.preventDefault(); $("#bookmark-btn").click(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") { e.preventDefault(); renderPanes(); return; }
      if (e.shiftKey && e.key === "Escape") { e.preventDefault(); go("edgerium://tasks"); return; }
      if (e.key === "F12") { e.preventDefault(); S.devtoolsOpen = !S.devtoolsOpen; save(); renderDevtools(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === "Tab") { e.preventDefault(); var tabs = wsTabs(); var i = tabs.findIndex(t => t.id === S.activeTabId); var n = tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length]; if (n) activateTab(n.id); return; }
      if ((e.ctrlKey || e.metaKey) && /^[1-9]$/.test(e.key)) { var t9 = wsTabs()[+e.key - 1]; if (t9) activateTab(t9.id); return; }
      if (e.altKey && e.key === "ArrowLeft") { navHistory(-1); return; }
      if (e.altKey && e.key === "ArrowRight") { navHistory(1); return; }
      if (!inField && (e.key === "j" || e.key === "k")) { var body = (paneFocus === "right" ? $("#pane-right-body") : $("#pane-left-body")); body.scrollTop += e.key === "j" ? 120 : -120; }
    });
    /* Bridge from proxy iframes */
    window.addEventListener("message", e => {
      var d = e.data || {};
      if (d.type === "edgerium:page-loaded") {
        var t = activeTab();
        /* attribute to whichever iframe sent it: fall back to active/right by url match */
        var cand = S.tabs.find(x => x.url === d.url) || t;
        if (cand) { cand.title = d.title || cand.title; cand._text = d.text || cand._text; cand.fav = D.faviconFor(d.url); save(); renderTabs(); }
      } else if (d.type === "edgerium:navigate") {
        go(d.url, { splitRight: d.shiftKey, newTab: d.metaKey });
      }
    });
    /* NTP search inputs (delegated, re-bound after pane render via capture) */
    document.addEventListener("keydown", e => { if (e.target.matches("[data-ntp-search]") && e.key === "Enter") { go(e.target.value); } });
    /* Split divider drag (simple) */
    var dragging = false;
    $("#split-divider").addEventListener("mousedown", () => dragging = true);
    document.addEventListener("mousemove", e => { if (!dragging) return; var r = $("#viewport-split").getBoundingClientRect(); var ratio = Math.min(0.85, Math.max(0.15, (e.clientX - r.left) / r.width)); $("#pane-left").style.flex = ratio; $("#pane-right").style.flex = 1 - ratio; });
    document.addEventListener("mouseup", () => dragging = false);
  }
  function readerAct(a) {
    if (a === "close") { openReader(false); return; }
    if (a === "fontinc") { S.settings.readerFont = Math.min(28, (S.settings.readerFont || 20) + 2); save(); openReader(true); return; }
    if (a === "fontdec") { S.settings.readerFont = Math.max(14, (S.settings.readerFont || 20) - 2); save(); openReader(true); return; }
    if (a === "focus") { var lf = $("#reader-line-focus"); if (lf) { lf.style.display = lf.style.display === "block" ? "none" : "block"; lf.style.top = "220px"; } return; }
    if (a === "grammar") { var art = $("#reader-article"); if (art) { art.querySelectorAll("p").forEach((p, i) => p.classList.toggle("mark", i % 3 === 0)); toast("✏️ Grammar highlighting toggled"); } return; }
    if (a === "speak") { var txt = (activeTab() && activeTab()._text || "").slice(0, 1200); if (window.speechSynthesis && txt) { speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(txt); u.rate = 1; speechSynthesis.speak(u); toast("🔊 Reading aloud… press ✕ to stop"); } else toast("🔊 No page text to read yet — load via proxy first"); return; }
  }

  /* Public API for DevTools REPL & tinkering: edgerium.tabs() etc. */
  window.edgerium = { tabs: () => S.tabs.map(t => ({ title: t.title, url: t.url, pinned: t.pinned, sleeping: t.sleeping })), state: () => S, newTab, go, sleepInactive, version: "1.0" };

  function init() {
    S.verticalTabs = !!S.verticalTabs || flagOn("vertical-tabs");
    bind(); renderAll();
    if (!activeTab()) newTab();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
