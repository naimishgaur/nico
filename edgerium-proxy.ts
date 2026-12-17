// Edgerium Local Web Proxy & Reader Server
// Enables full real-web browsing inside Edgerium by stripping X-Frame-Options/CSP
// and injecting navigation/reader hooks for Omnibox sync, Split Screen Link-Chain, and Immersive Reader.

const PORT = Number(process.env.EDGERIUM_PORT || 43210);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function injectBridgeScript(html: string, targetUrl: string): string {
  const baseTag = `<base href="${targetUrl.replace(/"/g, "&quot;")}" target="_self">`;
  const bridge = `
<script>
(function() {
  try {
    window.parent.postMessage({
      type: 'edgerium:page-loaded',
      url: ${JSON.stringify(targetUrl)},
      title: document.title || ${JSON.stringify(targetUrl)},
      text: (document.body && document.body.innerText || '').slice(0, 15000)
    }, '*');
  } catch (e) {}

  document.addEventListener('click', function(e) {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    const rawHref = a.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
    try {
      const resolved = new URL(a.href, ${JSON.stringify(targetUrl)}).href;
      if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
        e.preventDefault();
        window.parent.postMessage({
          type: 'edgerium:navigate',
          url: resolved,
          shiftKey: !!e.shiftKey,
          metaKey: !!(e.metaKey || e.ctrlKey)
        }, '*');
      }
    } catch (err) {}
  }, true);
})();
</script>`;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n${baseTag}\n${bridge}`);
  }
  return `${baseTag}\n${bridge}\n${html}`;
}

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "edgerium-proxy", port: PORT }, { headers: CORS_HEADERS });
    }

    if (url.pathname === "/proxy") {
      const target = url.searchParams.get("url");
      if (!target) {
        return new Response("Missing ?url= parameter", { status: 400, headers: CORS_HEADERS });
      }
      try {
        const parsed = new URL(target);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          return new Response("Only http/https supported", { status: 400, headers: CORS_HEADERS });
        }
        const upstream = await fetch(parsed.href, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 Edgerium/1.0",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
          redirect: "follow",
        });

        const contentType = upstream.headers.get("content-type") || "text/html; charset=utf-8";
        if (contentType.includes("text/html") || contentType.includes("application/xhtml+xml")) {
          const rawHtml = await upstream.text();
          const finalUrl = upstream.url || parsed.href;
          const modified = injectBridgeScript(rawHtml, finalUrl);
          return new Response(modified, {
            status: upstream.status,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": "text/html; charset=utf-8",
            },
          });
        }

        const buf = await upstream.arrayBuffer();
        return new Response(buf, {
          status: upstream.status,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": contentType,
          },
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return new Response(
          `<!doctype html><html><body style="font-family:system-ui;background:#0f172a;color:#e2e8f0;padding:40px;">
            <h2>Unable to reach ${target.replace(/</g, "&lt;")}</h2>
            <p style="color:#94a3b8;">${msg.replace(/</g, "&lt;")}</p>
          </body></html>`,
          {
            status: 502,
            headers: { ...CORS_HEADERS, "Content-Type": "text/html; charset=utf-8" },
          }
        );
      }
    }

    // Serve static files from workspace root so http://127.0.0.1:43210/edgerium.html works too
    const filePath = url.pathname === "/" ? "./edgerium.html" : `.${url.pathname}`;
    const file = Bun.file(filePath);
    if (await file.exists()) {
      return new Response(file, { headers: CORS_HEADERS });
    }

    return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
  },
});

console.log(`Edgerium proxy listening on http://127.0.0.1:${PORT}`);
