import { env, httpError } from "./_lib.js";

/* RealEstateAPI, server side only. The key never leaves this file's requests and is never logged. */
const BASE = "https://api.realestateapi.com/v2/";
export const reaLive = () => !!env("REALESTATEAPI_KEY");

export async function rea(path, body, userId) {
  if (!reaLive()) throw httpError(503, "Property data is off. Add REALESTATEAPI_KEY in Vercel.");
  const headers = { "Content-Type": "application/json", Accept: "application/json", "x-api-key": env("REALESTATEAPI_KEY") };
  if (userId) headers["x-user-id"] = String(userId).slice(0, 64);
  let r;
  try { r = await fetch(BASE + path, { method: "POST", headers, body: JSON.stringify(body || {}) }); }
  catch { throw httpError(502, "Couldn't reach the property data service. Try again in a minute."); }
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  const code = json?.statusCode && json.statusCode >= 400 ? json.statusCode : r.status;
  if (code >= 400) throw httpError(mapStatus(code), friendly(code, json?.statusMessage || json?.message || ""));
  return json || {};
}

function mapStatus(c) { return c === 401 || c === 403 ? 402 : c === 429 ? 429 : c === 404 ? 404 : c >= 500 ? 502 : 400; }
function friendly(code, msg) {
  const m = String(msg).slice(0, 200);
  if (code === 401) return "The property data key was rejected. Check REALESTATEAPI_KEY in Vercel.";
  if (code === 403) return "Your RealEstateAPI plan doesn't include this feature" + (m ? ` (${m})` : ".");
  if (code === 402) return "Out of RealEstateAPI credits. Add credits or upgrade your plan.";
  if (code === 429) return /daily/i.test(m) ? "Daily property data limit reached. It resets at 7 PM Eastern." : "Too many searches at once. Wait a few seconds and try again.";
  if (code === 404) return "No property found for that search.";
  return "Property data error" + (m ? `: ${m}` : ".");
}

/* Only these search filters are passed through, so the browser can't send arbitrary paid options. */
const SEARCH_KEYS = ["address","house","street","city","county","state","zip","latitude","longitude","radius","polygon","multi_polygon",
  "property_type","absentee_owner","vacant","high_equity","free_clear","out_of_state_owner","pre_foreclosure","pre_foreclosure_date_min","pre_foreclosure_date_max",
  "tax_lien","mls_active","mls_pending","mls_cancelled","mls_sold","value_min","value_max","beds_min","beds_max","baths_min","baths_max",
  "years_owned_min","years_owned_max","last_sale_date_min","last_sale_date_max","equity_percent","equity_percent_operator","corporate_owned","inherited","auction","reo","cash_buyer"];
export function cleanSearch(p = {}) {
  const out = {};
  for (const k of SEARCH_KEYS) if (p[k] !== undefined && p[k] !== "" && p[k] !== null) out[k] = p[k];
  return out;
}

/* The fields the app shows in results and on the map. */
export function slim(d) {
  const a = d.address || {};
  return {
    id: String(d.id ?? d.propertyId ?? ""), address: a.street || [a.house, a.street].filter(Boolean).join(" ") || String(a.address || "").split(",")[0],
    street: a.street || "", city: a.city || "", state: a.state || "", zip: a.zip || "", county: a.county || "",
    lat: d.latitude ?? null, lng: d.longitude ?? null, type: d.propertyType || "", beds: d.bedrooms ?? null, baths: d.bathrooms ?? null,
    sqft: d.squareFeet ?? null, yearBuilt: d.yearBuilt ?? null, value: num(d.estimatedValue), equity: num(d.estimatedEquity),
    equityPct: d.equityPercent ?? null, mortgage: num(d.openMortgageBalance), lastSaleDate: d.lastSaleDate || null, lastSaleAmount: num(d.lastSaleAmount),
    yearsOwned: d.yearsOwned ?? null, owner: [d.owner1FirstName, d.owner1LastName].filter(Boolean).join(" ") || null,
    mail: d.mailAddress ? (/,/.test(d.mailAddress.address || "") ? d.mailAddress.address : [d.mailAddress.address, d.mailAddress.city, d.mailAddress.state, d.mailAddress.zip].filter(Boolean).join(", ")) : null,
    flags: ["absenteeOwner","outOfStateAbsenteeOwner","vacant","highEquity","freeClear","preForeclosure","foreclosure","auction","reo","taxLien","inherited","corporateOwned","cashBuyer","negativeEquity","mlsActive","mlsPending"].filter(k => d[k] === true),
    mlsStatus: d.mlsStatus || null, mlsPrice: d.mlsListingPrice ?? null,
  };
}

const num = v => v == null || v === "" || isNaN(+v) ? null : +v;
