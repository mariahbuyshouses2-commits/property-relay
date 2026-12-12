import { handle, send, httpError, env } from "./_lib.js";
import { rea, reaLive, slim } from "./_rea.js";

/* Preview-only connection check: free autocomplete, a count, and a 3-record search in Johnstown, OH.
   Disabled on production so the public can't spend credits. */
export default handle(async (req, res) => {
  if (env("VERCEL_ENV") === "production") throw httpError(404, "Not found");
  if (!reaLive()) return send(res, 200, { key: false });
  const raw = process.env.REALESTATEAPI_KEY || "";
  /* Shape only, never the value. */
  const out = { key: true, keyShape: { length: raw.trim().length, hadOuterSpaces: raw !== raw.trim(), quoted: /^["']|["']$/.test(raw.trim()),
    hasInnerSpace: /\s/.test(raw.trim()), hasEquals: raw.includes("="), looksLikeName: /REALESTATEAPI/i.test(raw) } };
  try {
    const r = await fetch("https://api.realestateapi.com/v2/AutoComplete", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": raw.trim() }, body: JSON.stringify({ search: "Johnstown, OH" }) });
    const t = await r.text(); out.rawAutocomplete = { http: r.status, body: t.slice(0, 300) };
  } catch (e) { out.rawAutocomplete = { error: String(e).slice(0, 200) }; }
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = { error: e.message, status: e.status }; } };
  await step("autocomplete", async () => {
    const r = await rea("AutoComplete", { search: "Johnstown, OH", search_types: ["C"] });
    return { statusCode: r.statusCode, count: (r.data || []).length, first: (r.data || [])[0] || null };
  });
  await step("count", async () => {
    const r = await rea("PropertySearch", { city: "Johnstown", state: "OH", count: true });
    return { statusCode: r.statusCode, resultCount: r.resultCount ?? r.recordCount ?? null, credits: r.credits ?? null, keys: Object.keys(r) };
  });
  await step("search", async () => {
    const r = await rea("PropertySearch", { city: "Johnstown", state: "OH", property_type: "SFR", size: 3 });
    return { statusCode: r.statusCode, resultCount: r.resultCount ?? null, recordCount: r.recordCount ?? null, credits: r.credits ?? null, live: r.live ?? null,
      keys: Object.keys(r), sample: (r.data || []).map(slim) };
  });
  send(res, 200, out);
});
