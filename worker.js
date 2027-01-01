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

async function pingTopic(apiKey) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("deskos-ws:" + apiKey));
  const arr = Array.from(new Uint8Array(buf));
  return "deskos-" + arr.slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function sendInstantPing(apiKey, evName) {
  try {
    const topic = await pingTopic(apiKey);
    await fetch("https://ntfy.sh/" + topic, {
      method: "POST",
      body: evName || "upd"
    });
  } catch (e) {}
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

    if (url.pathname === "/topic" && request.method === "GET") {
      const topic = await pingTopic(env.API_KEY);
      return json({ ok: true, topic: topic });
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
      await sendInstantPing(env.API_KEY, "notif");
      return json({ ok: true, id: item.id });
    }

    if (url.pathname === "/list" && request.method === "GET") {
      const since = Number(url.searchParams.get("since") || "0");
      const list = (await env.KV.get("list", "json")) || [];
      const items = since > 0 ? list.filter(x => x.ts > since) : list;
      const topic = await pingTopic(env.API_KEY);
      return json({ ok: true, items: items, topic: topic });
    }

    if (url.pathname === "/del" && request.method === "POST") {
      const id = url.searchParams.get("id") || "";
      if (!id) return json({ ok: false, error: "Missing id" }, 400);
      const list = (await env.KV.get("list", "json")) || [];
      const next = list.filter(x => x.id !== id);
      await env.KV.put("list", JSON.stringify(next));
      await sendInstantPing(env.API_KEY, "del");
      return json({ ok: true, count: next.length });
    }

    if (url.pathname === "/clear" && request.method === "POST") {
      await env.KV.put("list", "[]");
      await sendInstantPing(env.API_KEY, "clear");
      return json({ ok: true });
    }

    return json({ ok: false, error: "Not found" }, 404);
  }
};
