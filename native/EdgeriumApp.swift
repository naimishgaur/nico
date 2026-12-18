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

    private func handle(_ conn: NWConnection) {
        conn.start(queue: queue)
        conn.receive(minimumIncompleteLength: 1, maximumLength: 1 << 16) { [weak self] data, _, isComplete, error in
            guard let self, let data, error == nil else { conn.cancel(); return }
            let req = String(decoding: data, as: UTF8.self)
            let firstLine = req.components(separatedBy: "\r\n").first ?? ""
            let parts = firstLine.split(separator: " ")
            let rawPath = parts.count >= 2 ? String(parts[1]) : "/"
            if let url = URLComponents(string: rawPath) {
                if url.path == "/health" {
                    self.send(conn, status: 200, type: "application/json",
                              body: Data("{\"ok\":true,\"service\":\"edgerium-native-proxy\",\"port\":\(self.port)}".utf8))
                } else if url.path == "/proxy", let target = url.queryItems?.first(where: { $0.name == "url" })?.value, let targetURL = URL(string: target) {
                    self.fetchProxy(conn, targetURL: targetURL)
                } else {
                    self.serveStatic(conn, path: url.path)
                }
            } else { conn.cancel() }
            _ = isComplete
        }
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

    private func jsonString(_ s: String) -> String {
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

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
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
