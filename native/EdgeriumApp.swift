import Cocoa
import WebKit
import Network

// Edgerium native macOS app: WKWebView shell + embedded proxy server.
// The proxy strips X-Frame-Options/CSP and injects the bridge script (same as edgerium-proxy.ts),
// so real Chromium-class browsing works inside the app's own window.

final class ProxyServer {
    private var listener: NWListener?
    private(set) var port: UInt16 = 0
    private var queue = DispatchQueue(label: "edgerium.proxy", attributes: .concurrent)

    func start(preferred: UInt16 = 43210, completion: @escaping (UInt16) -> Void) {
        guard let portNum = NWEndpoint.Port(rawValue: preferred) else { return }
        let listener: NWListener
        do {
            listener = try NWListener(using: NWParameters.tcp, on: portNum)
        } catch {
            print("[Edgerium] create listener on \(preferred) failed: \(error), trying next")
            if preferred < 43230 { start(preferred: preferred + 1, completion: completion) }
            return
        }
        self.listener = listener
        listener.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                if let p = listener.port?.rawValue { self?.port = p; completion(p) }
            case .failed(let err):
                // Port busy (e.g. old Bun proxy) — fall through to the next one.
                print("[Edgerium] port \(preferred) failed: \(err), trying next")
                if preferred < 43230 { self?.start(preferred: preferred + 1, completion: completion) }
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] conn in self?.handle(conn) }
        listener.start(queue: queue)
    }

    // MARK: - Hosted sites (paste HTML / host a folder — served like a real web server)

    var hostedDir: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Edgerium/hosted", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }
    var hostedRoot: URL? {
        guard let p = UserDefaults.standard.string(forKey: "hostedRoot"), !p.isEmpty else { return nil }
        return URL(fileURLWithPath: p, isDirectory: true)
    }
    func slugify(_ s: String) -> String {
        let lower = s.lowercased()
        var out = ""; var lastDash = false
        for ch in lower {
            if ch.isLetter || ch.isNumber { out.append(ch); lastDash = false }
            else if !lastDash && !out.isEmpty { out.append("-"); lastDash = true }
        }
        while out.hasSuffix("-") { out.removeLast() }
        return out.isEmpty ? "site-\(Int.random(in: 1000...9999))" : out
    }

    private func handle(_ conn: NWConnection) {
        conn.start(queue: queue)
        receiveMore(conn, buffer: Data())
    }

    private func receiveMore(_ conn: NWConnection, buffer: Data) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 1 << 16) { [weak self] data, _, isComplete, error in
            guard let self, error == nil else { conn.cancel(); return }
            var buf = buffer
            if let data { buf.append(data) }
            // Parse headers; wait until Content-Length bytes of body arrived (POST HTML can be large).
            let text = String(decoding: buf, as: UTF8.self)
            guard let headEnd = text.range(of: "\r\n\r\n") else {
                if isComplete || buf.count > 16_000_000 { self.process(conn, data: buf) } else { self.receiveMore(conn, buffer: buf) }
                return
            }
            var need = 0
            for line in text[..<headEnd.lowerBound].split(separator: "\r\n") {
                let parts = line.split(separator: ":", maxSplits: 1).map { $0.trimmingCharacters(in: .whitespaces) }
                if parts.count == 2, parts[0].lowercased() == "content-length" { need = Int(parts[1]) ?? 0 }
            }
            let headerBytes = text[..<headEnd.upperBound].utf8.count
            if buf.count - headerBytes >= need { self.process(conn, data: buf) }
            else if isComplete || buf.count > 16_000_000 { self.process(conn, data: buf) }
            else { self.receiveMore(conn, buffer: buf) }
        }
    }

    private func process(_ conn: NWConnection, data: Data) {
        let req = String(decoding: data, as: UTF8.self)
        let firstLine = req.components(separatedBy: "\r\n").first ?? ""
        let parts = firstLine.split(separator: " ")
        let method = parts.count >= 1 ? String(parts[0]) : "GET"
        let rawPath = parts.count >= 2 ? String(parts[1]) : "/"
        let body = data.range(of: Data("\r\n\r\n".utf8)).map { data[$0.upperBound...] } ?? Data()
        if method == "OPTIONS" {
            send(conn, status: 200, type: "text/plain", body: Data()); return
        }
        guard let url = URLComponents(string: rawPath) else { conn.cancel(); return }
        let path = url.path
        if path == "/health" {
            send(conn, status: 200, type: "application/json",
                 body: Data("{\"ok\":true,\"service\":\"edgerium-native-proxy\",\"port\":\(port)}".utf8))
        } else if path == "/proxy", let target = url.queryItems?.first(where: { $0.name == "url" })?.value, let targetURL = URL(string: target) {
            fetchProxy(conn, targetURL: targetURL)
        } else if path == "/__host/site" && method == "POST" {
            handleHostSite(conn, body: body)
        } else if path == "/__host/list" {
            handleHostList(conn)
        } else if path == "/__host/delete" {
            handleHostDelete(conn, url: url)
        } else if path.hasPrefix("/hosted-root/") || path == "/hosted-root" {
            guard let root = hostedRoot else { send(conn, status: 404, type: "application/json", body: Data("{\"error\":\"No folder hosted yet — use File > Host Website Folder…\"}".utf8)); return }
            let rel = String(path.dropFirst("/hosted-root".count))
            serveFile(conn, base: root, rel: rel.isEmpty ? "/" : rel)
        } else if path.hasPrefix("/hosted/") || path == "/hosted" {
            let rel = String(path.dropFirst("/hosted".count))
            serveFile(conn, base: hostedDir, rel: rel.isEmpty ? "/" : rel)
        } else {
            serveStatic(conn, path: path)
        }
    }

    private func handleHostSite(_ conn: NWConnection, body: Data) {
        guard let obj = try? JSONSerialization.jsonObject(with: body) as? [String: String],
              let html = obj["html"], !html.isEmpty else {
            send(conn, status: 400, type: "application/json", body: Data("{\"error\":\"Send JSON {name, html}\"}".utf8)); return
        }
        let slug = slugify(obj["name"] ?? "site")
        let dir = hostedDir.appendingPathComponent(slug, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        do {
            try Data(html.utf8).write(to: dir.appendingPathComponent("index.html"))
        } catch {
            send(conn, status: 500, type: "application/json", body: Data("{\"error\":\"\(error.localizedDescription)\"}".utf8)); return
        }
        let js = "{\"ok\":true,\"slug\":\"\(slug)\",\"url\":\"/hosted/\(slug)/\"}"
        send(conn, status: 200, type: "application/json", body: Data(js.utf8))
    }

    private func handleHostList(_ conn: NWConnection) {
        let fm = FileManager.default
        let slugs = (try? fm.contentsOfDirectory(atPath: hostedDir.path)) ?? []
        let items = slugs.sorted().map { "{\"slug\":\"\($0)\",\"url\":\"/hosted/\($0)/\"}" }.joined(separator: ",")
        send(conn, status: 200, type: "application/json", body: Data("{\"sites\":[\(items)]}".utf8))
    }

    private func handleHostDelete(_ conn: NWConnection, url: URLComponents) {
        guard let slug = url.queryItems?.first(where: { $0.name == "slug" })?.value else {
            send(conn, status: 400, type: "application/json", body: Data("{\"error\":\"slug required\"}".utf8)); return
        }
        let dir = hostedDir.appendingPathComponent(slugify(slug), isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        send(conn, status: 200, type: "application/json", body: Data("{\"ok\":true}".utf8))
    }

    /// Serve any file under `base` (static website hosting). Directory → index.html or a listing.
    private func serveFile(_ conn: NWConnection, base: URL, rel: String) {
        let clean = rel.split(separator: "/").filter { $0 != ".." && $0 != "." }.joined(separator: "/")
        var target = base.appendingPathComponent(clean.isEmpty ? "." : clean)
        if clean.hasSuffix("/") || clean.isEmpty {
            target = target.appendingPathComponent("index.html")
        }
        var isDir = ObjCBool(false)
        let exists = FileManager.default.fileExists(atPath: target.path, isDirectory: &isDir)
        if exists && isDir.boolValue {
            let idx = target.appendingPathComponent("index.html")
            if FileManager.default.fileExists(atPath: idx.path) { target = idx }
            else {
                let names = (try? FileManager.default.contentsOfDirectory(atPath: target.path)) ?? []
                var h = "<!doctype html><title>Index of \(clean)</title><body style=\"font-family:system-ui;background:#0f172a;color:#e2e8f0;padding:32px\"><h2>📁 \(clean.isEmpty ? "/" : clean)</h2><ul>"
                for n in names.sorted() { h += "<li><a style=\"color:#60a5fa\" href=\"\(n.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? n)\">\(n)</a></li>" }
                h += "</ul><p style=\"color:#94a3b8\">Served by Edgerium — local website hosting</p></body>"
                send(conn, status: 200, type: "text/html; charset=utf-8", body: Data(h.utf8)); return
            }
        }
        guard let data = try? Data(contentsOf: target) else {
            send(conn, status: 404, type: "text/plain", body: Data("Not Found: \(clean)".utf8)); return
        }
        send(conn, status: 200, type: mime(target.pathExtension), body: data)
    }

    private func mime(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "js": return "application/javascript; charset=utf-8"
        case "json": return "application/json"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "svg": return "image/svg+xml"
        default: return "application/octet-stream"
        }
    }

    private func serveStatic(_ conn: NWConnection, path: String) {
        var name = path == "/" ? "edgerium.html" : String(path.dropFirst())
        if name.contains("/") { name = String(name.split(separator: "/").last ?? "edgerium.html") }
        let ext = (name as NSString).pathExtension
        let base = (name as NSString).deletingPathExtension
        if let p = Bundle.main.path(forResource: base.isEmpty ? name : base, ofType: ext.isEmpty ? nil : ext),
           let data = try? Data(contentsOf: URL(fileURLWithPath: p)) {
            send(conn, status: 200, type: mime(ext), body: data)
        } else {
            send(conn, status: 404, type: "text/plain", body: Data("Not Found: \(name)".utf8))
        }
    }

    func jsonString(_ s: String) -> String {
        let d = try! JSONSerialization.data(withJSONObject: [s])
        let str = String(decoding: d, as: UTF8.self) // ["..."]
        return String(str.dropFirst().dropLast())
    }

    private func injectBridge(_ html: String, target: String) -> String {
        let base = "<base href=\"\(target)\" target=\"_self\">"
        let bridge = """
        <script>(function(){try{window.parent.postMessage({type:'edgerium:page-loaded',url:\(jsonString(target)),title:document.title||\(jsonString(target)),text:(document.body&&document.body.innerText||'').slice(0,15000)},'*');}catch(e){}
        document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var raw=a.getAttribute('href');if(!raw||raw.startsWith('#')||raw.startsWith('javascript:'))return;try{var r=new URL(a.href,\(jsonString(target))).href;if(r.startsWith('http://')||r.startsWith('https://')){e.preventDefault();window.parent.postMessage({type:'edgerium:navigate',url:r,shiftKey:!!e.shiftKey,metaKey:!!(e.metaKey||e.ctrlKey)},'*');}}catch(err){}},true);})();</script>
        """
        if let range = html.range(of: "<head", options: .caseInsensitive) {
            let insertAt = html.range(of: ">", range: range.upperBound..<html.endIndex)?.upperBound ?? range.upperBound
            return html[...insertAt].description + "\n" + base + "\n" + bridge + html[insertAt...]
        }
        return base + "\n" + bridge + "\n" + html
    }

    private func fetchProxy(_ conn: NWConnection, targetURL: URL) {
        var req = URLRequest(url: targetURL)
        req.setValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 Edgerium/1.0", forHTTPHeaderField: "User-Agent")
        req.setValue("text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8", forHTTPHeaderField: "Accept")
        req.setValue("en-US,en;q=0.9", forHTTPHeaderField: "Accept-Language")
        let sem = DispatchSemaphore(value: 0)
        var outData = Data(); var outStatus = 502; var outType = "text/html; charset=utf-8"
        URLSession.shared.dataTask(with: req) { [weak self] data, resp, error in
            defer { sem.signal() }
            guard let self else { return }
            if let error {
                let msg = "<!doctype html><html><body style=\"font-family:system-ui;background:#0f172a;color:#e2e8f0;padding:40px\"><h2>Unable to reach \(targetURL)</h2><p>\(error.localizedDescription)</p></body></html>"
                outData = Data(msg.utf8); outStatus = 502; return
            }
            let http = resp as? HTTPURLResponse
            outStatus = http?.statusCode ?? 200
            let ctype = http?.value(forHTTPHeaderField: "Content-Type") ?? "text/html; charset=utf-8"
            if ctype.contains("text/html") || ctype.contains("application/xhtml+xml"), let data,
               let html = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) {
                let final = resp?.url?.absoluteString ?? targetURL.absoluteString
                outData = Data(self.injectBridge(html, target: final).utf8)
                outType = "text/html; charset=utf-8"
            } else if let data {
                outData = data; outType = ctype
            }
        }.resume()
        sem.wait()
        send(conn, status: outStatus, type: outType, body: outData)
    }

    private func send(_ conn: NWConnection, status: Int, type: String, body: Data) {
        var head = "HTTP/1.1 \(status) \(status == 200 ? "OK" : "Error")\r\n"
        head += "Content-Type: \(type)\r\nContent-Length: \(body.count)\r\n"
        head += "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nConnection: close\r\n\r\n"
        var payload = Data(head.utf8); payload.append(body)
        conn.send(content: payload, completion: .contentProcessed { _ in conn.cancel() })
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    let proxy = ProxyServer()

    func buildMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(NSMenuItem(title: "About Edgerium", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: ""))
        appMenu.addItem(.separator())
        appMenu.addItem(NSMenuItem(title: "Quit Edgerium", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        appItem.submenu = appMenu
        main.addItem(appItem)

        let fileItem = NSMenuItem()
        let fileMenu = NSMenu(title: "File")
        let hostCode = NSMenuItem(title: "Host HTML Code… (paste & publish)", action: #selector(openHostPage), keyEquivalent: "")
        fileMenu.addItem(hostCode)
        let hostFile = NSMenuItem(title: "Host an HTML File…", action: #selector(hostHTMLFile), keyEquivalent: "h")
        hostFile.keyEquivalentModifierMask = [.command, .shift]
        fileMenu.addItem(hostFile)
        let hostFolder = NSMenuItem(title: "Host a Website Folder…", action: #selector(hostFolder), keyEquivalent: "o")
        hostFolder.keyEquivalentModifierMask = [.command, .shift]
        fileMenu.addItem(hostFolder)
        fileMenu.addItem(.separator())
        let listItem = NSMenuItem(title: "My Hosted Sites", action: #selector(openHostPage), keyEquivalent: "")
        fileMenu.addItem(listItem)
        fileItem.submenu = fileMenu
        main.addItem(fileItem)
        NSApp.mainMenu = main
    }

    /// Navigate the Edgerium shell (omnibox/tab) to a URL, waiting until the shell JS is ready.
    func goInShell(_ url: String, tries: Int = 0) {
        let js = "window.edgerium ? window.edgerium.go(\(proxy.jsonString(url))) : null"
        webView.evaluateJavaScript(js) { [weak self] result, _ in
            if result == nil || "\(result!)" == "null" {
                if tries < 20 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self?.goInShell(url, tries: tries + 1) } }
            }
        }
    }

    @objc func openHostPage() {
        if proxy.port == 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in self?.openHostPage() }; return }
        goInShell("edgerium://host")
    }

    @objc func hostHTMLFile() {
        let panel = NSOpenPanel()
        panel.title = "Choose an HTML file to host"
        panel.allowedFileTypes = ["html", "htm"]
        panel.canChooseFiles = true; panel.canChooseDirectories = false; panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let src = panel.url else { return }
        guard let html = try? String(contentsOf: src, encoding: .utf8) else { return }
        let name = src.deletingPathExtension().lastPathComponent
        let slug = proxy.slugify(name)
        let dir = proxy.hostedDir.appendingPathComponent(slug, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? Data(html.utf8).write(to: dir.appendingPathComponent("index.html"))
        goInShell("http://127.0.0.1:\(proxy.port)/hosted/\(slug)/")
    }

    @objc func hostFolder() {
        let panel = NSOpenPanel()
        panel.title = "Choose a website folder to host (index.html, css, js, images…)"
        panel.canChooseFiles = false; panel.canChooseDirectories = true; panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let dir = panel.url else { return }
        UserDefaults.standard.set(dir.path, forKey: "hostedRoot")
        goInShell("http://127.0.0.1:\(proxy.port)/hosted-root/")
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        buildMenu()
        let config = WKWebViewConfiguration()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "◆ Edgerium — best of Edge + Chromium"
        window.minSize = NSSize(width: 900, height: 600)
        window.contentView = webView
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        // Start embedded proxy, then load the shell from it (so /proxy is same-origin).
        proxy.start { [weak self] port in
            DispatchQueue.main.async {
                guard let self else { return }
                let url = URL(string: "http://127.0.0.1:\(port)/edgerium.html")!
                self.webView.load(URLRequest(url: url))
                print("[Edgerium] loaded \(url)")
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // New-window requests (target=_blank inside pages) load in the same view.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        webView.load(navigationAction.request)
        return nil
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
