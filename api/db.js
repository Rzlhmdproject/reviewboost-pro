const crypto = require("crypto");

function sbConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

async function sb(cfg, path, opts = {}) {
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    "Content-Type": "application/json",
    ...(opts.headers || {})
  };
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, { ...opts, headers });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error(data?.message || data?.error || `Supabase HTTP ${res.status}`);
  return data;
}

function sha256(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

function rnd(n, set = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789") {
  const b = crypto.randomBytes(n);
  return Array.from(b, v => set[v % set.length]).join("");
}

function adminCreds() {
  return {
    email: (process.env.ADMIN_EMAIL || "admin@reviewboost.id").trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || "admin-demo"
  };
}

function adminToken() {
  const c = adminCreds();
  return sha256(`admin:${c.email}:${c.password}`);
}

function publicUnit(u) {
  if (!u) return null;
  return {
    token: u.token,
    status: u.status,
    store: u.store ? { name: u.store.name, category: u.store.category, kw: u.store.kw, maps: u.store.maps } : null
  };
}


async function resolveMapsUrl(raw) {
  const v = String(raw || "").trim();
  if (!v) return "";
  if (/^ChIJ[A-Za-z0-9_-]{10,}$/.test(v)) {
    return "https://search.google.com/local/writereview?placeid=" + encodeURIComponent(v);
  }
  try {
    const parsed = new URL(v);
    if (parsed.protocol !== "https:") return v;
    const allowed = parsed.hostname === "maps.app.goo.gl" || parsed.hostname === "g.page" || parsed.hostname === "search.google.com" || /(^|\.)google\.[a-z.]+$/.test(parsed.hostname);
    if (!allowed) return v;
    if (parsed.hostname === "g.page" && /\/review\/?$/i.test(parsed.pathname)) return v;
    const existingPid = parsed.searchParams.get("placeid") || parsed.searchParams.get("place_id") || parsed.searchParams.get("query_place_id");
    if (existingPid) return "https://search.google.com/local/writereview?placeid=" + encodeURIComponent(existingPid);

    // Follow shortlink redirects server-side
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    let finalUrl = v;
    let body = "";
    try {
      const resp = await fetch(v, {
        method: "GET",
        redirect: "follow",
        signal: ctrl.signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ReviewBoost/1.0)" }
      });
      finalUrl = resp.url || v;
      if (/html/i.test(resp.headers.get("content-type") || "")) {
        body = (await resp.text()).slice(0, 120000);
      }
    } finally {
      clearTimeout(timer);
    }

    // 1. Check Place ID in finalUrl
    try {
      const fu = new URL(finalUrl);
      const pid = fu.searchParams.get("placeid") || fu.searchParams.get("place_id") || fu.searchParams.get("query_place_id");
      if (pid) return "https://search.google.com/local/writereview?placeid=" + encodeURIComponent(pid);
    } catch {}

    // 2. Check direct review URL or ChIJ Place ID in finalUrl or HTML body
    const gpage = (finalUrl + " " + body).match(/https:\/\/g\.page\/r\/[A-Za-z0-9_-]+\/review/);
    if (gpage) return gpage[0];
    const chij = finalUrl.match(/ChIJ[A-Za-z0-9_-]{18,}/) || body.match(/["'](ChIJ[A-Za-z0-9_-]{18,})["']/);
    if (chij) {
      const id = chij[1] || chij[0];
      return "https://search.google.com/local/writereview?placeid=" + encodeURIComponent(id);
    }

    // 3. Fallback: extract Google Maps place URL with reviews fragment if available
    const cidHex = finalUrl.match(/!1s0x[0-9a-f]+:0x([0-9a-f]+)/i);
    if (cidHex) {
      try {
        const cid = BigInt("0x" + cidHex[1]).toString();
        return "https://maps.google.com/?cid=" + cid;
      } catch {}
    }
    return finalUrl;
  } catch {
    return v;
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method Not Allowed" });
  const cfg = sbConfig();
  if (!cfg) return res.status(503).json({ error: "DB_NOT_CONFIGURED" });

  try {
    const { action, ...p } = req.body || {};

    if (action === "resolve_maps") {
      const url = await resolveMapsUrl(p.url);
      return res.status(200).json({ url });
    }

    if (action === "get_unit") {
      const token = String(p.token || "").trim().toUpperCase();
      if (!token) {
        const rows = await sb(cfg, "rb_units?status=eq.ACTIVE&limit=1");
        return res.status(200).json({ unit: publicUnit(rows[0]) });
      }
      const rows = await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}&limit=1`);
      return res.status(200).json({ unit: publicUnit(rows[0]) });
    }

    if (action === "log_event") {
      const token = String(p.token || "").trim().toUpperCase();
      if (!token || !p.type) return res.status(400).json({ error: "Invalid payload" });
      await sb(cfg, "rb_events", {
        method: "POST",
        body: JSON.stringify({
          token,
          type: p.type,
          rating: p.rating || null,
          text: p.text || null,
          name: p.name || null,
          aspects: p.aspects || null,
          price: p.price || null,
          media: p.media || null,
          handled: Boolean(p.handled),
          ts: Number(p.ts) || Date.now()
        })
      });
      return res.status(200).json({ ok: true });
    }

    if (action === "activate") {
      const token = String(p.token || "").trim().toUpperCase();
      const email = String(p.email || "").trim().toLowerCase();
      const rows = await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}&limit=1`);
      const u = rows[0];
      if (!u || u.status !== "UNCLAIMED") return res.status(400).json({ error: "Kode stand tidak ditemukan atau sudah aktif." });
      if (u.email.toLowerCase() !== email) return res.status(400).json({ error: "Email tidak sama dengan email pembelian." });
      await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "ACTIVE", store: p.store })
      });
      return res.status(200).json({ ok: true, auth: p.store.hash });
    }

    if (action === "check_activate") {
      const token = String(p.token || "").trim().toUpperCase();
      const rows = await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}&limit=1`);
      const u = rows[0];
      if (!u) return res.status(200).json({ found: false });
      return res.status(200).json({ found: true, status: u.status, invoice: u.invoice, emailHash: sha256(u.email.toLowerCase()) });
    }

    if (action === "login") {
      const email = String(p.email || "").trim().toLowerCase();
      const pin = String(p.pin || "");
      const adm = adminCreds();
      if (email === adm.email && pin === adm.password) {
        return res.status(200).json({ role: "admin", auth: adminToken() });
      }
      const rows = await sb(cfg, `rb_units?status=neq.UNCLAIMED`);
      for (const u of rows) {
        if (u.store && u.store.ownerEmail === email && sha256(u.store.salt + pin) === u.store.hash) {
          return res.status(200).json({ role: "owner", token: u.token, auth: u.store.hash });
        }
      }
      return res.status(401).json({ error: "Email atau PIN tidak cocok." });
    }

    if (action === "owner_data") {
      const token = String(p.token || "").trim().toUpperCase();
      const rows = await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}&limit=1`);
      const u = rows[0];
      if (!u || !u.store || u.store.hash !== p.auth) return res.status(401).json({ error: "Sesi tidak valid." });
      const events = await sb(cfg, `rb_events?token=eq.${encodeURIComponent(token)}&order=ts.desc&limit=500`);
      return res.status(200).json({ unit: u, events });
    }

    if (action === "owner_update") {
      const token = String(p.token || "").trim().toUpperCase();
      const rows = await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}&limit=1`);
      const u = rows[0];
      if (!u || !u.store || u.store.hash !== p.auth) return res.status(401).json({ error: "Sesi tidak valid." });
      const patch = {};
      if (p.status) patch.status = p.status;
      if (p.store) patch.store = p.store;
      await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}`, { method: "PATCH", body: JSON.stringify(patch) });
      return res.status(200).json({ ok: true, auth: p.store?.hash || u.store.hash });
    }

    if (action === "mark_handled") {
      const token = String(p.token || "").trim().toUpperCase();
      const rows = await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}&limit=1`);
      const u = rows[0];
      if (!u || !u.store || u.store.hash !== p.auth) return res.status(401).json({ error: "Sesi tidak valid." });
      await sb(cfg, `rb_events?token=eq.${encodeURIComponent(token)}&ts=eq.${Number(p.ts)}&type=eq.private`, {
        method: "PATCH",
        body: JSON.stringify({ handled: true })
      });
      return res.status(200).json({ ok: true });
    }

    if (action === "admin_data") {
      if (p.auth !== adminToken()) return res.status(401).json({ error: "Sesi admin tidak valid." });
      const units = await sb(cfg, "rb_units?order=created_at.desc");
      return res.status(200).json({ units });
    }

    if (action === "admin_new_unit") {
      if (p.auth !== adminToken()) return res.status(401).json({ error: "Sesi admin tidak valid." });
      const token = "RB-" + rnd(8);
      await sb(cfg, "rb_units", {
        method: "POST",
        body: JSON.stringify({
          token,
          email: String(p.email || "").trim().toLowerCase(),
          invoice: String(p.invoice || "").trim().toUpperCase(),
          variant: p.variant || "Stand Akrilik",
          status: "UNCLAIMED",
          store: null
        })
      });
      return res.status(200).json({ ok: true, token });
    }

    if (action === "admin_reset_pin") {
      if (p.auth !== adminToken()) return res.status(401).json({ error: "Sesi admin tidak valid." });
      const token = String(p.token || "").trim().toUpperCase();
      const rows = await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}&limit=1`);
      const u = rows[0];
      if (!u || !u.store) return res.status(404).json({ error: "Stand tidak ditemukan." });
      const pin = rnd(4, "0123456789");
      const salt = rnd(8);
      const store = { ...u.store, salt, hash: sha256(salt + pin) };
      await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}`, { method: "PATCH", body: JSON.stringify({ store }) });
      return res.status(200).json({ ok: true, name: store.name, pin });
    }

    if (action === "admin_toggle_status") {
      if (p.auth !== adminToken()) return res.status(401).json({ error: "Sesi admin tidak valid." });
      const token = String(p.token || "").trim().toUpperCase();
      const status = p.status === "PAUSED" ? "PAUSED" : "ACTIVE";
      await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}`, { method: "PATCH", body: JSON.stringify({ status }) });
      return res.status(200).json({ ok: true });
    }

    if (action === "admin_delete_unit") {
      if (p.auth !== adminToken()) return res.status(401).json({ error: "Sesi admin tidak valid." });
      const token = String(p.token || "").trim().toUpperCase();
      await sb(cfg, `rb_units?token=eq.${encodeURIComponent(token)}`, { method: "DELETE" });
      return res.status(200).json({ ok: true });
    }

    if (action === "admin_import") {
      if (p.auth !== adminToken()) return res.status(401).json({ error: "Sesi admin tidak valid." });
      if (Array.isArray(p.units) && p.units.length) {
        await sb(cfg, "rb_units", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify(p.units)
        });
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Unknown action" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
