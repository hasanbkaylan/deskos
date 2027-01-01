/**
 * DeskOS Bildirim Köprüsü (Cloudflare Worker + KV)
 * Kurulum:
 * 1) KV Namespace oluştur: DESKOS_NOTIFS -> Binding adı: KV
 * 2) Secret ekle: API_KEY = (uzun rastgele şifre)
 * 3) NotifyHook -> Webhook URL: https://SENIN-WORKER.workers.dev/hook
 *    Header: X-API-Key: {{secrets.DESKOS_KEY}}
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-API-Key"
};

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, CORS)
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);
    const key = request.headers.get("X-API-Key") || url.searchParams.get("key") || "";

    if (!env.API_KEY || key !== env.API_KEY) {
      return json({ ok: false, error: "Unauthorized" }, 401);
    }

    if (url.pathname === "/hook" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch (e) {
        return json({ ok: false, error: "Bad JSON" }, 400);
      }

      const list = (await env.KV.get("list", "json")) || [];
      const item = {
        id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        ts: Date.now(),
        app: String(body.app || "Bildirim").slice(0, 60),
        pkg: String(body.package || "").slice(0, 100),
        title: String(body.title || "").slice(0, 120),
        text: String(body.text || "").slice(0, 400)
      };

      list.unshift(item);
      await env.KV.put("list", JSON.stringify(list.slice(0, 50)));
      return json({ ok: true, id: item.id });
    }

    if (url.pathname === "/list" && request.method === "GET") {
      const since = Number(url.searchParams.get("since") || "0");
      const list = (await env.KV.get("list", "json")) || [];
      const items = since > 0 ? list.filter(x => x.ts > since) : list;
      return json({ ok: true, items });
    }

    if (url.pathname === "/clear" && request.method === "POST") {
      await env.KV.put("list", "[]");
      return json({ ok: true });
    }

    return json({ ok: false, error: "Not found" }, 404);
  }
};
