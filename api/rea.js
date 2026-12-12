import { createHash } from "node:crypto";
import { handle, readJson, requireMember, send, httpError } from "./_lib.js";
import { rea, reaLive, cleanSearch, slim } from "./_rea.js";

/* Property data for signed-in members. Every call is checked against the workspace's limits and logged.
   ops: autocomplete (free), count (free on paid plans), search (costs records), detail (costs 1 record). */
const CACHE_HOURS = { search: 24, detail: 24 * 7, count: 6 };
const DEFAULTS = { monthly_records: 1000, confirm_over: 25, per_minute: 20 };

export default handle(async (req, res) => {
  if (req.method !== "POST") throw httpError(405, "POST only");
  const body = await readJson(req);
  const { workspaceId, op } = body;
  const { sb, user } = await requireMember(req, workspaceId);
  if (!reaLive()) throw httpError(503, "Property data is off. Add REALESTATEAPI_KEY in Vercel.");

  const limits = await getLimits(sb, workspaceId);
  const log = (endpoint, records, extra = {}) => sb.from("api_usage").insert({ workspace_id: workspaceId, user_id: user.id, endpoint, records, ...extra });

  if (op === "autocomplete") {
    const q = String(body.search || "").trim();
    if (q.length < 3) return send(res, 200, { items: [] });
    await rateCheck(sb, workspaceId, limits);
    const r = await rea("AutoComplete", { search: q.slice(0, 120) }, user.id);
    await log("AutoComplete", 0);
    return send(res, 200, { items: (r.data || []).slice(0, 10) });
  }

  if (op === "count") {
    const params = cleanSearch(body.filters);
    if (!Object.keys(params).length) throw httpError(400, "Add a location or filter first.");
    const hit = await cached(sb, workspaceId, "count", params);
    if (hit) return send(res, 200, { ...hit, cached: true });
    await rateCheck(sb, workspaceId, limits);
    const r = await rea("PropertySearch", { ...params, count: true }, user.id);
    const out = { total: r.resultCount ?? r.recordCount ?? 0 };
    await log("PropertySearch:count", 0); await putCache(sb, workspaceId, "count", params, out);
    return send(res, 200, out);
  }

  if (op === "search") {
    const params = cleanSearch(body.filters);
    if (!Object.keys(params).length) throw httpError(400, "Add a location or filter first.");
    const size = Math.max(1, Math.min(100, parseInt(body.size, 10) || 25));
    const resultIndex = Math.max(0, parseInt(body.page, 10) || 0) * size;
    const ckey = { ...params, size, resultIndex };
    const hit = await cached(sb, workspaceId, "search", ckey);
    if (hit) { await log("PropertySearch", 0, { cached: true }); return send(res, 200, { ...hit, cached: true }); }
    const used = await monthUsed(sb, workspaceId);
    if (used + size > limits.monthly_records) throw httpError(402, `This search could use up to ${size} records, and only ${Math.max(0, limits.monthly_records - used)} are left this month (limit ${limits.monthly_records}). Raise the limit in Usage settings.`);
    if (size > limits.confirm_over && !body.confirm) return send(res, 200, { needsConfirm: true, estimate: size, used, limit: limits.monthly_records });
    await rateCheck(sb, workspaceId, limits);
    const r = await rea("PropertySearch", { ...params, size, resultIndex }, user.id);
    const items = (r.data || []).map(slim);
    const out = { items, total: r.resultCount ?? r.recordCount ?? items.length, page: resultIndex / size, size };
    await log("PropertySearch", items.length); await putCache(sb, workspaceId, "search", ckey, out);
    return send(res, 200, out);
  }

  if (op === "detail") {
    const id = String(body.id || "").replace(/\D/g, "");
    if (!id) throw httpError(400, "Missing property id");
    const hit = await cached(sb, workspaceId, "detail", { id });
    if (hit) { await log("PropertyDetail", 0, { cached: true }); return send(res, 200, { ...hit, cached: true }); }
    const used = await monthUsed(sb, workspaceId);
    if (used + 1 > limits.monthly_records) throw httpError(402, `Monthly property data limit reached (${limits.monthly_records}). Raise it in Usage settings.`);
    await rateCheck(sb, workspaceId, limits);
    const r = await rea("PropertyDetail", { id }, user.id);
    const out = { detail: r.data || null };
    await log("PropertyDetail", r.data ? 1 : 0); await putCache(sb, workspaceId, "detail", { id }, out);
    return send(res, 200, out);
  }

  if (op === "usage") {
    return send(res, 200, { used: await monthUsed(sb, workspaceId), ...limits });
  }

  throw httpError(400, "Unknown request");
});

async function getLimits(sb, ws) {
  const { data, error } = await sb.from("usage_limits").select("monthly_records,confirm_over,per_minute").eq("workspace_id", ws).maybeSingle();
  if (error) throw httpError(503, "Usage controls aren't set up yet. Run supabase/phase2.sql in Supabase.");
  return { ...DEFAULTS, ...(data || {}) };
}
async function monthUsed(sb, ws) {
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const { data, error } = await sb.from("api_usage").select("records").eq("workspace_id", ws).gte("created_at", start.toISOString()).limit(10000);
  if (error) throw httpError(503, "Couldn't check usage. Try again.");
  return (data || []).reduce((a, r) => a + (r.records || 0), 0);
}
async function rateCheck(sb, ws, limits) {
  const since = new Date(Date.now() - 60000).toISOString();
  const { count } = await sb.from("api_usage").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("cached", false).gte("created_at", since);
  if ((count || 0) >= limits.per_minute) throw httpError(429, "Too many property lookups in the last minute. Wait a moment and try again.");
}
const canon = v => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);
const keyOf = (ws, ep, p) => createHash("sha256").update(ws + "|" + ep + "|" + canon(p)).digest("hex");
async function cached(sb, ws, ep, p) {
  const since = new Date(Date.now() - CACHE_HOURS[ep] * 3600000).toISOString();
  const { data } = await sb.from("api_cache").select("response").eq("key", keyOf(ws, ep, p)).gte("created_at", since).maybeSingle();
  return data ? data.response : null;
}
async function putCache(sb, ws, ep, p, response) {
  await sb.from("api_cache").upsert({ key: keyOf(ws, ep, p), workspace_id: ws, endpoint: ep, response, created_at: new Date().toISOString() });
}
