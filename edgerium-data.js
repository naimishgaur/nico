/* Edgerium — data layer. Best of Edge + Chromium. No deps. */
(function () {
  "use strict";
  const LS = "edgerium_state_v1";

  function uid(p) { return p + "-" + Math.random().toString(36).slice(2, 9); }
  function faviconFor(url, title) {
    try {
      const h = new URL(url).hostname;
      if (h.includes("github")) return "🐙";
      if (h.includes("youtube") || h.includes("youtu.be")) return "▶️";
      if (h.includes("wikipedia")) return "📚";
      if (h.includes("news.ycombinator")) return "🟠";
      if (h.includes("duckduckgo")) return "🦆";
      if (h.includes("google")) return "🔍";
      if (h.includes("stackoverflow") || h.includes("stackexchange")) return "🧱";
      if (h.includes("x.com") || h.includes("twitter")) return "𝕏";
      if (h.includes("reddit")) return "🤖";
      if (h.includes("vercel") || h.includes("vercel")) return "▲";
      return "🌐";
    } catch (e) { return url.startsWith("edgerium://") ? "◆" : "🌐"; }
  }
  function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; } }

  const WORKSPACES = [
    { id: "ws-main", name: "Main", color: "#3b82f6", icon: "◆" },
    { id: "ws-work", name: "Work", color: "#10b981", icon: "●" },
    { id: "ws-dev", name: "Dev", color: "#f59e0b", icon: "▲" },
    { id: "ws-play", name: "Play", color: "#ec4899", icon: "♥" },
  ];
  const GROUP_COLORS = ["#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6", "#06b6d4", "#ec4899"];

  function seedTabs() {
    const mk = (o) => Object.assign({
      id: uid("tab"), fav: "", title: "New Tab", url: "edgerium://newtab",
      pinned: false, sleeping: false, groupId: null, workspaceId: "ws-main",
      memMB: 0, trackers: 0, adsBlocked: 0, createdAt: Date.now(),
      history: [], hIndex: -1, pane: "left",
    }, o);
    return [
      mk({ title: "New Tab", url: "edgerium://newtab", pinned: true }),
      mk({ title: "GitHub — trending", url: "https://github.com/trending", memMB: 118, trackers: 2, adsBlocked: 4 }),
      mk({ title: "Wikipedia — Chromium (web browser)", url: "https://en.wikipedia.org/wiki/Chromium_(web_browser)", memMB: 84, groupId: "g-research" }),
      mk({ title: "Microsoft Edge — Sleeping tabs", url: "https://learn.microsoft.com/en-us/microsoft-edge/", memMB: 96, groupId: "g-research" }),
      mk({ title: "Hacker News", url: "https://news.ycombinator.com/", memMB: 42 }),
      mk({ title: "DuckDuckGo", url: "https://duckduckgo.com/", memMB: 58, sleeping: true }),
    ].map(t => { t.fav = faviconFor(t.url); t.history = [t.url]; t.hIndex = 0; return t; });
  }

  const EXTENSIONS = [
    { id: "ext-unhook", name: "Unhook — Hide YouTube Shorts", icon: "🚫", desc: "Hides Shorts shelf, /shorts/ redirects to watch. (Yours, from 2026-11-09)", rating: "4.9", users: "—", enabled: true, builtin: "unhook", store: "Chromium Web Store" },
    { id: "ext-ublock", name: "uBlock Origin Lite", icon: "🛡️", desc: "Blocks ads, trackers & miners. Matrix rules per-site.", rating: "4.8", users: "10M+", enabled: true, builtin: "ublock", store: "Chromium Web Store" },
    { id: "ext-dark", name: "Dark Reader (built-in)", icon: "🌙", desc: "Edge-style dark mode for every site — invert filter, per-site toggle in Shield.", rating: "4.7", users: "built-in", enabled: true, builtin: "darkreader", store: "Built-in" },
    { id: "ext-immersive", name: "Immersive Reader (built-in)", icon: "📖", desc: "Edge Immersive Reader: themes, line focus, read aloud, grammar tools.", rating: "—", users: "built-in", enabled: true, builtin: "reader", store: "Built-in" },
    { id: "ext-capture", name: "Web Capture (built-in)", icon: "✂️", desc: "Edge Web Capture: area/full-page screenshots with markup.", rating: "—", users: "built-in", enabled: true, builtin: "capture", store: "Built-in" },
    { id: "ext-shopping", name: "Shopping in Edgerium", icon: "🏷️", desc: "Edge Shopping: price comparison + coupons (opt-in, off by default here).", rating: "4.3", users: "opt-in", enabled: false, builtin: "shopping", store: "Built-in" },
    { id: "ext-minulo", name: "minulo Shorts Guard", icon: "⏱️", desc: "Your Shorts blocker from Nov — time-locks youtube.com/shorts.", rating: "—", users: "local", enabled: false, builtin: "minulo", store: "Local" },
    { id: "ext-vimium", name: "Vimium — keyboard nav", icon: "⌨️", desc: "Chromium classic: j/k scroll, f links, gg/G top/bottom.", rating: "4.6", users: "2M+", enabled: false, builtin: "vimium", store: "Chromium Web Store" },
  ];

  const FLAGS = [
    { id: "vertical-tabs", name: "Vertical Tabs", desc: "Edge sidebar tabs instead of top strip", enabled: false, cat: "Edge" },
    { id: "split-screen", name: "Split Screen", desc: "Two pages side-by-side — click a link with ⇧ to open right", enabled: false, cat: "Edge" },
    { id: "sleeping-tabs", name: "Sleeping Tabs", desc: "Discard inactive tabs to save memory (Edge)", enabled: true, cat: "Performance" },
    { id: "efficiency", name: "Efficiency Mode", desc: "Throttles background tabs, caps CPU (Edge)", enabled: false, cat: "Performance" },
    { id: "sidebar-copilot", name: "Sidebar Copilot", desc: "AI pane in the right sidebar, reads current page", enabled: true, cat: "Edge" },
    { id: "workspaces", name: "Workspaces", desc: "Separate tab sets per workspace (Edge)", enabled: true, cat: "Edge" },
    { id: "immersive-reader", name: "Immersive Reader", desc: "Book-like reading, themes + read aloud", enabled: true, cat: "Reading" },
    { id: "web-capture", name: "Web Capture", desc: "Screenshot area of page with markup tools", enabled: true, cat: "Edge" },
    { id: "chrome-flags-ui", name: "edgerium://flags UI", desc: "Chromium-style experimental flags page", enabled: true, cat: "Chromium" },
    { id: "devtools", name: "DevTools Dock", desc: "Chromium Elements/Console/Network/Perf dock (F12)", enabled: true, cat: "Chromium" },
    { id: "omnibox-calc", name: "Omnibox Calculator", desc: "Type `15% of 240` or `2h in min` in the address bar", enabled: true, cat: "Chromium" },
    { id: "tab-groups", name: "Tab Groups", desc: "Colour-coded groups, collapse & rename", enabled: true, cat: "Chromium" },
    { id: "tab-search", name: "Tab Search (Ctrl+Shift+A)", desc: "Search every open tab by title/domain", enabled: true, cat: "Chromium" },
    { id: "dark-mode-force", name: "Force Dark Mode", desc: "Darken all sites (applies invert filter to iframes)", enabled: false, cat: "Appearance" },
    { id: "reader-auto", name: "Reader Auto-Detect", desc: "Offer Immersive Reader on article-like pages", enabled: true, cat: "Reading" },
    { id: "pwa-install", name: "Install as App", desc: "Install sites as standalone apps (PWA prompt)", enabled: true, cat: "Chromium" },
  ];

  function defaultState() {
    return {
      version: 1,
      workspaces: JSON.parse(JSON.stringify(WORKSPACES)),
      activeWorkspaceId: "ws-main",
      tabs: seedTabs(),
      activeTabId: null,
      rightTabId: null,
      splitRatio: 0.5,
      verticalTabs: false,
      vtabsCollapsed: false,
      sidebarPanel: null, /* copilot|collections|history|downloads|drop */
      devtoolsOpen: false,
      devtoolsTab: "console",
      bookmarksBar: true,
      theme: "obsidian",
      bookmarks: [
        { id: uid("bm"), title: "GitHub", url: "https://github.com/", fav: "🐙" },
        { id: uid("bm"), title: "Wikipedia", url: "https://en.wikipedia.org/", fav: "📚" },
        { id: uid("bm"), title: "Hacker News", url: "https://news.ycombinator.com/", fav: "🟠" },
        { id: uid("bm"), title: "DuckDuckGo", url: "https://duckduckgo.com/", fav: "🦆" },
        { id: uid("bm"), title: "MDN Web Docs", url: "https://developer.mozilla.org/", fav: "🦖" },
      ],
      history: [],
      downloads: [
        { id: uid("dl"), name: "edgerium-proxy.ts", size: "4.9 KB", state: "done", when: "2m ago" },
      ],
      collections: [
        { id: uid("col"), name: "Browser research", color: "#3b82f6", items: [
          { title: "Chromium (web browser) — Wikipedia", url: "https://en.wikipedia.org/wiki/Chromium_(web_browser)" },
          { title: "Microsoft Edge docs", url: "https://learn.microsoft.com/en-us/microsoft-edge/" },
          { title: "Edge Workspaces", url: "https://www.microsoft.com/en-us/edge/features/workspaces" },
        ]},
        { id: uid("col"), name: "Read later", color: "#10b981", items: [] },
      ],
      tabGroups: [
        { id: "g-research", name: "Research", color: "#3b82f6", collapsed: false },
      ],
      flags: JSON.parse(JSON.stringify(FLAGS)),
      extensions: JSON.parse(JSON.stringify(EXTENSIONS)),
      settings: {
        searchEngine: "duckduckgo", homepage: "edgerium://newtab",
        defaultNewTab: "focus", /* focus|minimal|dev */
        efficiency: false, sleepAfterMin: 30, blockTrackers: true,
        blockAds: true, httpsOnly: true, telemetry: false,
        showBookmarksBar: true, readerTheme: "sepia", readerFont: 20,
      },
      shieldByHost: {}, /* host -> {ads, trackers, dark} */
      savedMemoryMB: 0,
      copilotThread: [],
      dropNotes: [{ id: uid("note"), text: "Drop notes & scratchpad — drag text here. Try the capture tool ✂️ on any page.", when: "seed" }],
      networkLog: [],
      consoleLog: [{ level: "info", text: "[Edgerium] DevTools ready — type in Console, try: edgerium.tabs()  •  location.href" }],
      captures: [],
    };
  }
  function load() {
    try {
      const raw = localStorage.getItem(LS);
      if (!raw) return defaultState();
      const s = JSON.parse(raw);
      if (!s || s.version !== 1 || !Array.isArray(s.tabs)) return defaultState();
      return s;
    } catch (e) { return defaultState(); }
  }
  function save(state) {
    try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) {}
  }

  window.EdgeriumData = {
    uid, faviconFor, hostOf, WORKSPACES, GROUP_COLORS,
    EXTENSIONS, FLAGS, defaultState, load, save, LS_KEY: LS, seedTabs,
  };
})();
