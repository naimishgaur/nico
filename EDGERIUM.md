# Edgerium — best of Edge + Chromium

A new browser shell combining Microsoft Edge features (◆) with Chromium features (▲), plus fixes neither has.

## Real macOS app (recommended)

```sh
./build-edgerium-app.sh        # builds Edgerium.app → ~/Applications/Edgerium.app
open ~/Applications/Edgerium.app
```

Native Swift app (`native/EdgeriumApp.swift`): its own window + Dock icon, WKWebView shell, and the proxy server **embedded in the app** (Network framework, :43210) so real browsing works with no terminal/server running. Double-click it in Finder/Spotlight like any app. Rebuild after editing the web files (quit the app first).

## Host any website / HTML code (in the app)

Three ways, all served by Edgerium's built-in server on this Mac (localhost only):

1. **Paste HTML code** — open `edgerium://host` (⋯ menu → *Host a website / HTML code*, or `Ctrl+K` → *Host*), paste code (or *Load .html file*), name it, **Publish & open**. Live instantly at `http://127.0.0.1:43210/hosted/<name>/`, saved to `~/Library/Application Support/Edgerium/hosted/<name>/index.html`. Manage/delete sites on the same page.
2. **Host an HTML file** — app menu **File ▸ Host an HTML File…** (`⇧⌘H`).
3. **Host a whole website folder** — **File ▸ Host a Website Folder…** (`⇧⌘O`): pick any folder (index.html + css/js/images); served at `/hosted-root/` with correct MIME types and directory listings. Path traversal (`../`) is blocked. The chosen folder persists across launches.

The same endpoints exist in browser mode (`edgerium-proxy.ts`): `POST /__host/site {name,html}`, `GET /__host/list`, `GET /__host/delete?slug=`, `GET /hosted/*`.

## Run in a browser instead (real web browsing)

```sh
bun edgerium-proxy.ts          # proxy + static server on :43210
# open http://127.0.0.1:43210/edgerium.html
```

Without the proxy the UI still works on internal pages (`edgerium://newtab`, `flags`, `extensions`, `tasks`…); external sites need the proxy because Chrome/Edge refuse most sites in iframes (X-Frame-Options/CSP). The proxy strips those headers and injects a bridge that syncs title/text and intercepts link clicks (⇧ = split-right, ⌘ = new tab).

## Edge ◆ features
Vertical tabs, split screen (drag divider), sleeping tabs, Efficiency mode, Workspaces, right sidebar (Copilot / Collections / Drop / History / Downloads), Immersive Reader (themes, line focus, grammar, read-aloud), Web Capture, bookmarks bar, Discover feed on new tab.

## Chromium ▲ features
Omnibox with calculator/unit conversion + bangs (`!yt`, `!gh`, `!wiki`), tab groups, tab search `Ctrl+Shift+A`, command palette `Ctrl+K`, DevTools dock `F12` (Elements/Console/Network/Performance/Memory), task manager `Shift+Esc`, `edgerium://flags`, extensions page, full keyboard shortcuts (`edgerium://shortcuts`).

## Edgerium-only
Privacy shield (ads/trackers blocked, per-site dark mode), Unhook/minulo built in to block YouTube Shorts (from 2026-11-09), zero telemetry, all state in `localStorage` (`edgerium_state_v1`). Reset anytime: Settings → Reset Edgerium.

## Files
`edgerium.html` shell · `edgerium-styles.css` · `edgerium-data.js` (seed/state) · `edgerium-pages.js` (`edgerium://*`) · `edgerium-extras.js` (sidebar/reader/devtools/palette) · `edgerium-app.js` (tabs/omnibox/nav) · `edgerium-proxy.ts` (Bun server). DevTools REPL: `edgerium.tabs()`.
