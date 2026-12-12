/* Property Relay: lead acquisition department (Leads section).
   Property data comes only from /api/rea (server side, usage-controlled). Nothing here is simulated. */
(() => {
const P = () => window.PR;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => n == null || n === "" || isNaN(n) ? "—" : "$" + Math.round(+n).toLocaleString("en-US");
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => ymd(new Date());
const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const nice = s => s ? new Date(s + (s.length === 10 ? "T12:00:00" : "")).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";

const TABS = [["overview", "Overview"], ["search", "Property Search"], ["map", "Map Search"], ["lists", "Saved Lists"], ["pipeline", "Lead Pipeline"], ["followups", "Follow-ups"], ["campaigns", "Campaigns"], ["analytics", "Analytics"], ["prelisting", "Pre-listing"]];
const STAGES = [["new", "New Lead"], ["research", "Researching"], ["qualified", "Qualified"], ["ready", "Ready for Outreach"], ["contacted", "Contacted"], ["followup", "Follow-up"], ["interested", "Interested"], ["appt", "Appointment Scheduled"], ["offer", "Offer Made"], ["negotiating", "Negotiating"], ["contract", "Under Contract"], ["closed", "Closed"]];
const SIDE = [["nurture", "Long-term Nurture"], ["dead", "Dead"]];
const stageName = k => (STAGES.concat(SIDE).find(s => s[0] === k) || [k, k])[1];
const FLAG = { absenteeOwner: "Absentee", outOfStateAbsenteeOwner: "Out-of-state", vacant: "Vacant", highEquity: "High equity", freeClear: "Free & clear", preForeclosure: "Pre-foreclosure", foreclosure: "Foreclosure", auction: "Auction", reo: "Bank-owned", taxLien: "Tax lien", inherited: "Inherited", corporateOwned: "Corporate", cashBuyer: "Cash buyer", negativeEquity: "Negative equity", mlsActive: "Listed (MLS)", mlsPending: "Pending (MLS)" };
const LEADTYPE = p => p.flags?.includes("preForeclosure") || p.flags?.includes("foreclosure") || p.flags?.includes("auction") ? ["Distressed", "#B42318"]
  : p.flags?.includes("vacant") ? ["Vacant", "#9A4A12"] : p.flags?.includes("freeClear") ? ["Free & clear", "#2F6B4A"]
  : p.flags?.includes("highEquity") ? ["High equity", "#2F4F7A"] : p.flags?.includes("absenteeOwner") ? ["Absentee", "#6B2E5F"] : ["Other", "#6B6570"];
const STAGECOLOR = k => ({ new: "#6B6570", research: "#2F4F7A", qualified: "#2F4F7A", ready: "#6B2E5F", contacted: "#6B2E5F", followup: "#9A4A12", interested: "#2F6B4A", appt: "#2F6B4A", offer: "#2F6B4A", negotiating: "#2F6B4A", contract: "#1C1A1F", closed: "#1C1A1F", nurture: "#9A4A12", dead: "#B42318" }[k] || "#6B6570");

/* Presets: only filters RealEstateAPI documents. */
const PRESETS = {
  wholesaler: { label: "Wholesaler: motivated, high equity", f: { property_type: "SFR", absentee_owner: true, high_equity: true } },
  flipper: { label: "Flipper: vacant or distressed", f: { property_type: "SFR", vacant: true } },
  landlord: { label: "Landlord: free & clear, long-held", f: { free_clear: true, years_owned_min: 10 } },
  agent: { label: "Agent: owners likely to list", f: { property_type: "SFR", high_equity: true, years_owned_min: 7 } },
  preforeclosure: { label: "Pre-foreclosures", f: { pre_foreclosure: true } },
  outofstate: { label: "Out-of-state owners", f: { out_of_state_owner: true } },
};

/* ---------- state kept in the shared workspace store ---------- */
const st = { tab: "overview", filters: { state: "OH" }, loc: "", results: null, page: 0, size: 25, sel: new Set(), busy: false, count: null, err: "", listId: null, mapResults: [], mapSel: new Set(), poly: null, drawing: false, drawPts: [] };
const S = () => P().S;
const props = () => S().props;
const prop = id => props().find(p => p.id === id);
const lists = () => S().plists;
const searches = () => S().searches;
const pipe = () => props().filter(p => p.stage);
const normAddr = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

function upsertProp(item, source) {
  const id = "rea" + item.id;
  let p = prop(id) || props().find(x => normAddr(x.address + x.zip) === normAddr(item.address + item.zip));
  if (p) { Object.assign(p, { ...item, id: p.id, reaId: item.id, refreshed: today() }); return p; }
  p = { ...item, id, reaId: item.id, source: source || "Property search", added: today(), notes: [], activity: [{ date: today(), text: "Saved from " + (source || "property search") }], tasks: [] };
  props().push(p); return p;
}
function addToList(listId, ids) {
  const l = lists().find(x => x.id === listId); if (!l) return 0;
  let n = 0; ids.forEach(id => { if (!l.ids.includes(id)) { l.ids.push(id); n++; } }); return n;
}

/* ---------- API ---------- */
async function call(body) { return P().api("rea", body); }
function friendlyErr(e) { return String(e.message || e).replace(/^Error: /, ""); }

/* ---------- shell ---------- */
function shell(inner) {
  return `<div class="acq-tabs" role="tablist" aria-label="Lead acquisition">${TABS.map(([k, n]) => `<a role="tab" class="acq-tab ${st.tab === k ? "on" : ""}" href="#leads/${k}" aria-selected="${st.tab === k}">${n}${k === "pipeline" && pipe().filter(p => !["dead", "closed"].includes(p.stage)).length ? ` <b>${pipe().filter(p => !["dead", "closed"].includes(p.stage)).length}</b>` : ""}${k === "followups" && dueFollowups().length ? ` <b>${dueFollowups().length}</b>` : ""}</a>`).join("")}</div>${inner}`;
}
function dueFollowups() { return pipe().filter(p => p.next?.date && p.next.date <= today() && !["dead", "closed"].includes(p.stage)); }

function view(sub, legacyBoard) {
  st.tab = TABS.some(t => t[0] === sub) ? sub : "overview";
  const v = { overview: vOverview, search: vSearch, map: vMap, lists: vLists, pipeline: vPipeline, followups: vFollowups, campaigns: vCampaigns, analytics: vAnalytics, prelisting: () => legacyBoard() }[st.tab];
  return shell(v());
}
function after() {
  if (st.tab === "map") initMap();
  if (st.tab === "pipeline") bindPipeDrag();
  if (st.tab === "search") bindAuto("#ps-loc");
  if (st.tab === "map") bindAuto("#mp-loc");
}

/* ---------- Overview ---------- */
function vOverview() {
  const open = pipe().filter(p => !["dead", "closed"].includes(p.stage));
  const due = dueFollowups();
  const ready = pipe().filter(p => p.stage === "ready");
  const noNext = open.filter(p => !p.next?.date);
  return `<div class="row" style="align-items:flex-start"><div class="sp"><h1>Lead acquisition</h1><p class="lede">Find properties, build lists, work them through the pipeline, and hand signed contracts to Deals.</p></div><button class="btn p" data-acq="go:search">Find properties</button></div>
  <div class="stats">
    <button class="stat" data-acq="go:followups"><b>${due.length}</b><span>Follow-ups due</span></button>
    <button class="stat" data-acq="go:pipeline"><b>${open.length}</b><span>Leads in pipeline</span></button>
    <button class="stat" data-acq="go:lists"><b>${props().length}</b><span>Saved properties</span></button>
    <button class="stat" data-acq="usage"><b id="ov-usage">…</b><span>Property records used this month</span></button>
  </div>
  <div class="grid2">
    <section class="card"><h2>Do next</h2><ul class="q">
      ${due.slice(0, 5).map(p => `<li><span class="dot" style="background:var(--amb)"></span><div><b>${esc(p.next.type || "Follow up")}: ${esc(p.address)}</b><small>${esc(p.next.note || "")} · due ${nice(p.next.date)}</small></div><button class="btn sm g" data-acq="open:${p.id}">Open</button></li>`).join("")}
      ${ready.slice(0, 3).map(p => `<li><span class="dot" style="background:var(--plum)"></span><div><b>Ready for outreach: ${esc(p.address)}</b><small>${esc(p.owner || "Owner not loaded")} · ${p.contact?.phone ? "phone on file" : "no contact info yet"}</small></div><button class="btn sm g" data-acq="open:${p.id}">Open</button></li>`).join("")}
      ${noNext.slice(0, 3).map(p => `<li><span class="dot" style="background:var(--red)"></span><div><b>No next step: ${esc(p.address)}</b><small>${stageName(p.stage)} · set a follow-up date</small></div><button class="btn sm g" data-acq="open:${p.id}">Open</button></li>`).join("")}
      ${!due.length && !ready.length && !noNext.length ? `<li><div><b>Nothing waiting.</b><small>Run a preset search below to fill the pipeline.</small></div></li>` : ""}
    </ul></section>
    <section class="card"><h2>Start a search</h2><p class="muted" style="margin-top:0">Presets fill the filters; you pick the area and see the free count before any records are used.</p><div class="chips">${Object.entries(PRESETS).map(([k, v]) => `<button class="chip" data-acq="preset:${k}">${esc(v.label)}</button>`).join("")}</div>
    ${searches().length ? `<h3 class="mt">Saved searches</h3><ul class="q">${searches().slice(-5).reverse().map(s => `<li><div><b>${esc(s.name)}</b><small>${esc(describe(s.filters))}</small></div><button class="btn sm g" data-acq="runsaved:${s.id}">Open</button></li>`).join("")}</ul>` : ""}</section>
  </div>`;
}

/* ---------- Property Search ---------- */
function filterForm(prefix) {
  const f = st.filters, ck = (k, n) => `<label class="ck"><input type="checkbox" data-f="${k}" ${f[k] ? "checked" : ""}> ${n}</label>`;
  const num = (k, n, ph) => `<div><label class="f" for="${prefix}-${k}">${n}</label><input id="${prefix}-${k}" type="number" data-f="${k}" value="${f[k] ?? ""}" placeholder="${ph || ""}"></div>`;
  return `<div class="fgrid">
    <div><label class="f" for="${prefix}-type">Property type</label><select id="${prefix}-type" data-f="property_type"><option value="">Any</option>${[["SFR", "Single family"], ["MFR", "Multi-family"], ["CONDO", "Condo"], ["LAND", "Land"], ["MOBILE", "Mobile"], ["OTHER", "Other"]].map(([v, n]) => `<option value="${v}" ${f.property_type === v ? "selected" : ""}>${n}</option>`).join("")}</select></div>
    ${num("value_min", "Est. value from", "$")}${num("value_max", "Est. value to", "$")}
    ${num("beds_min", "Beds at least")}${num("baths_min", "Baths at least")}
    ${num("years_owned_min", "Owned at least (yrs)")}
    <div><label class="f" for="${prefix}-lsd">Last sold before</label><input id="${prefix}-lsd" type="date" data-f="last_sale_date_max" value="${f.last_sale_date_max || ""}"></div>
  </div>
  <div class="cks">${ck("absentee_owner", "Absentee owner")}${ck("out_of_state_owner", "Out-of-state owner")}${ck("vacant", "Vacant")}${ck("high_equity", "High equity")}${ck("free_clear", "Free and clear")}${ck("pre_foreclosure", "Pre-foreclosure")}${ck("tax_lien", "Tax delinquent")}${ck("mls_active", "Listed on MLS")}</div>
  <p class="muted small">Tax delinquency and MLS status depend on your RealEstateAPI plan. If your plan doesn't include one, the search says so instead of guessing.</p>`;
}
function vSearch() {
  const r = st.results;
  return `<div class="row" style="align-items:flex-start"><div class="sp"><h1>Property Search</h1><p class="lede">Pick an area, set filters, check the free count, then load results. Records only count toward your monthly limit when results load.</p></div></div>
  <section class="card"><div class="row" style="align-items:flex-end">
    <div style="flex:2 1 280px;position:relative"><label class="f" for="ps-loc">City, ZIP, county or address</label><input id="ps-loc" type="text" value="${esc(st.loc)}" placeholder="Johnstown, OH" autocomplete="off"><div class="ac" id="ps-loc-ac"></div></div>
    <div style="flex:0 1 110px"><label class="f" for="ps-radius">Radius (mi)</label><input id="ps-radius" type="number" data-f="radius" value="${st.filters.radius ?? ""}" placeholder="optional"></div>
    <div class="row"><select id="ps-preset" aria-label="Preset"><option value="">Presets…</option>${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("")}</select></div>
  </div>${filterForm("ps")}
  <div class="row mt"><button class="btn g" data-acq="count">Count matches (free)</button><button class="btn p" data-acq="search:0">Load results</button><select id="ps-size" aria-label="Results per page">${[10, 25, 50, 100].map(n => `<option ${n === st.size ? "selected" : ""}>${n}</option>`).join("")}</select><span class="muted small">per page</span><span class="sp"></span><button class="btn sm g" data-acq="savesearch">Save these filters</button><button class="btn sm g" data-acq="clearf">Clear</button></div>
  <div id="ps-status" class="mt" role="status">${status()}</div></section>
  ${r ? resultsTable(r.items, st.sel, "ps") + pager(r) : ""}`;
}
function status() {
  if (st.busy) return `<span class="muted">Working…</span>`;
  if (st.err) return `<div class="note">${esc(st.err)}</div>`;
  if (st.count != null) return `<span class="pill t-blue">${st.count.toLocaleString()} matching properties</span> <span class="muted small">Counts are free on paid plans.</span>`;
  return "";
}
function resultsTable(items, sel, k) {
  if (!items.length) return `<section class="card mt"><p class="muted">No properties matched. Loosen a filter or widen the area.</p></section>`;
  return `<section class="card mt"><div class="row"><h2 class="sp" style="margin:0">${items.length} shown</h2>
    <button class="btn sm g" data-acq="selall:${k}">${items.every(i => sel.has(i.id)) ? "Clear selection" : "Select all"}</button>
    <button class="btn sm p" data-acq="savesel:${k}" ${sel.size ? "" : "disabled"}>Save ${sel.size || ""} to a list</button>
    <button class="btn sm g" data-acq="pipesel:${k}" ${sel.size ? "" : "disabled"}>Add to pipeline</button></div>
  <div class="scroll mt"><table class="stack"><thead><tr><th></th><th>Property</th><th>Owner</th><th class="num">Est. value</th><th class="num">Equity</th><th>Signals</th><th></th></tr></thead><tbody>
  ${items.map(i => { const saved = props().some(p => p.reaId === i.id); return `<tr><td data-l=""><input type="checkbox" aria-label="Select ${esc(i.address)}" data-sel="${k}:${esc(i.id)}" ${sel.has(i.id) ? "checked" : ""}></td>
    <td data-l="Property"><b>${esc(i.address)}</b><br><span class="muted small">${esc(i.city)}, ${esc(i.state)} ${esc(i.zip)} · ${esc(i.type || "")}${i.beds ? ` · ${i.beds} bd` : ""}${i.baths ? ` ${i.baths} ba` : ""}${i.sqft ? ` · ${i.sqft.toLocaleString()} sqft` : ""}</span></td>
    <td data-l="Owner">${esc(i.owner || "—")}${i.yearsOwned != null ? `<br><span class="muted small">${i.yearsOwned} yrs owned</span>` : ""}</td>
    <td data-l="Est. value" class="num">${money(i.value)}</td><td data-l="Equity" class="num">${i.equityPct != null ? Math.round(i.equityPct) + "%" : "—"}</td>
    <td data-l="Signals">${i.flags.slice(0, 4).map(f => `<span class="pill t-grey">${FLAG[f] || f}</span>`).join(" ")}</td>
    <td data-l="">${saved ? `<button class="btn sm g" data-acq="open:${"rea" + i.id}">Open</button>` : `<button class="btn sm g" data-acq="saveone:${k}:${esc(i.id)}">Save</button>`}</td></tr>`; }).join("")}
  </tbody></table></div></section>`;
}
function pager(r) {
  const pages = Math.ceil((r.total || 0) / r.size);
  return `<div class="row mt"><span class="muted">Page ${r.page + 1}${pages ? " of " + pages.toLocaleString() : ""} · ${(r.total || 0).toLocaleString()} total${r.cached ? " · from cache, no records used" : ""}</span><span class="sp"></span>
    <button class="btn sm g" data-acq="search:${r.page - 1}" ${r.page > 0 ? "" : "disabled"}>Previous</button><button class="btn sm g" data-acq="search:${r.page + 1}" ${r.page + 1 < pages ? "" : "disabled"}>Next page (uses up to ${r.size} records)</button></div>`;
}
function readFilters(root) {
  const f = { ...st.filters };
  (root || document).querySelectorAll("[data-f]").forEach(el => {
    const k = el.dataset.f;
    if (el.type === "checkbox") { if (el.checked) f[k] = true; else delete f[k]; }
    else if (el.value === "") delete f[k];
    else f[k] = el.type === "number" ? +el.value : el.value;
  });
  return f;
}
function locToFilters(loc, f) {
  const out = { ...f }; ["city", "state", "zip", "county", "address"].forEach(k => delete out[k]);
  const s = String(loc || "").trim(); if (!s) return out;
  if (st.picked && st.picked.title === s) Object.assign(out, st.picked.f);
  else if (/^\d{5}$/.test(s)) out.zip = s;
  else if (/county/i.test(s)) { const [c, stt] = s.split(","); out.county = c.replace(/county/i, "").trim(); out.state = (stt || "OH").trim().toUpperCase().slice(0, 2); }
  else if (/^\d+\s/.test(s)) out.address = s;
  else { const [c, stt] = s.split(","); out.city = c.trim(); out.state = (stt || out.state || "OH").trim().toUpperCase().slice(0, 2); }
  if (out.radius && !out.latitude && st.picked?.lat) { out.latitude = st.picked.lat; out.longitude = st.picked.lng; }
  if (!out.radius) { delete out.latitude; delete out.longitude; }
  return out;
}
function describe(f) {
  const loc = f.address || [f.city, f.county && f.county + " County", f.zip, f.state].filter(Boolean).join(", ") || (f.polygon ? "Drawn area" : f.latitude ? "Map area" : "Anywhere");
  const bits = Object.entries(f).filter(([k, v]) => v === true).map(([k]) => k.replace(/_/g, " "));
  return [loc, f.property_type, ...bits, f.value_min && "from " + money(f.value_min), f.value_max && "to " + money(f.value_max), f.years_owned_min && f.years_owned_min + "+ yrs owned"].filter(Boolean).join(" · ");
}

/* AutoComplete is free on all RealEstateAPI plans. */
let acT = null;
function bindAuto(sel) {
  const inp = $(sel); if (!inp) return; const box = $(sel + "-ac");
  inp.addEventListener("input", () => { clearTimeout(acT); st.picked = null; const q = inp.value.trim(); if (q.length < 3) { box.classList.remove("show"); return; }
    acT = setTimeout(async () => { try { const r = await call({ op: "autocomplete", search: q }); st.acItems = r.items || [];
      box.innerHTML = st.acItems.map((it, i) => `<button type="button" data-acpick="${sel}:${i}">${esc(it.title || it.address || [it.city, it.state].filter(Boolean).join(", "))}<small>${esc(it.searchType || "")}</small></button>`).join("") || `<p class="muted small" style="padding:8px">No suggestions.</p>`;
      box.classList.add("show"); } catch (e) { box.innerHTML = `<p class="muted small" style="padding:8px">${esc(friendlyErr(e))}</p>`; box.classList.add("show"); } }, 300); });
}
function pickAuto(sel, i) {
  const it = (st.acItems || [])[+i]; if (!it) return; const inp = $(sel);
  const title = it.title || it.address || [it.city, it.state].filter(Boolean).join(", ");
  const f = {}; const t = it.searchType;
  if (t === "Z" || (it.zip && !it.city && !it.address)) f.zip = it.zip;
  else if (t === "A" && it.address) f.address = it.address;
  else if (t === "N" && it.county) { f.county = String(it.county).replace(/county/i, "").trim(); f.state = it.state; }
  else { if (it.city) f.city = it.city; if (it.state) f.state = it.state; if (it.zip && !it.city) f.zip = it.zip; }
  st.picked = { title, f, lat: it.latitude, lng: it.longitude }; inp.value = title; $(sel + "-ac").classList.remove("show");
  if (sel === "#mp-loc" && map && it.latitude) map.flyTo({ center: [it.longitude, it.latitude], zoom: t === "A" ? 16 : 12 });
}

async function doCount() {
  st.loc = $("#ps-loc").value; st.filters = locToFilters(st.loc, readFilters($(".view")));
  st.busy = true; st.err = ""; st.count = null; P().render();
  try { const r = await call({ op: "count", filters: st.filters }); st.count = r.total; } catch (e) { st.err = friendlyErr(e); }
  st.busy = false; P().render();
}
async function doSearch(page, confirm) {
  if ($("#ps-loc")) { st.loc = $("#ps-loc").value; st.filters = locToFilters(st.loc, readFilters($(".view"))); st.size = +($("#ps-size")?.value || st.size); }
  st.busy = true; st.err = ""; P().render();
  try {
    const r = await call({ op: "search", filters: st.filters, size: st.size, page, confirm });
    if (r.needsConfirm) { st.busy = false; P().render(); return confirmSpend(r, () => doSearch(page, true)); }
    st.results = r; st.page = page; st.sel = new Set();
  } catch (e) { st.err = friendlyErr(e); }
  st.busy = false; P().render();
}
function confirmSpend(r, go) {
  st.pending = go;
  P().modal(`<h2>Use up to ${r.estimate} property records?</h2><p>This search can return up to <b>${r.estimate}</b> records. You've used <b>${r.used.toLocaleString()}</b> of <b>${r.limit.toLocaleString()}</b> this month.</p><p class="muted small">RealEstateAPI bills by records returned. Smaller pages use fewer.</p><div class="row mt"><button class="btn p" data-acq="confirmok">Run search</button><button class="btn g" data-act="closem">Cancel</button></div>`);
}

/* ---------- Map Search (MapLibre + OpenFreeMap basemap) ---------- */
let map = null, mapReady = null;
function loadMapLib() {
  if (window.maplibregl) return Promise.resolve();
  if (mapReady) return mapReady;
  mapReady = new Promise((res, rej) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/vendor/maplibre-gl.css"; document.head.appendChild(l);
    const s = document.createElement("script"); s.src = "/vendor/maplibre-gl.js"; s.onload = res; s.onerror = () => rej(new Error("Map library failed to load")); document.head.appendChild(s); });
  return mapReady;
}
function vMap() {
  const items = st.mapResults;
  return `<div class="row" style="align-items:flex-start"><div class="sp"><h1>Map Search</h1><p class="lede">Move the map or draw an area, then search it. Markers are colored by lead type, or by pipeline stage once a property is in your pipeline.</p></div></div>
  <div class="mapwrap">
    <div class="mappane"><div class="maptools"><div style="position:relative;flex:1 1 220px"><input id="mp-loc" type="text" placeholder="Go to a city, ZIP or address" aria-label="Go to location" autocomplete="off"><div class="ac" id="mp-loc-ac"></div></div>
      <button class="btn sm ${st.drawing ? "p" : "g"}" data-acq="draw">${st.drawing ? "Finish shape" : "Draw area"}</button>
      ${st.poly ? `<button class="btn sm g" data-acq="clearpoly">Clear shape</button>` : ""}
      <button class="btn sm p" data-acq="mapsearch">Search ${st.poly ? "drawn area" : "this view"}</button></div>
      <div id="map" role="application" aria-label="Property map"></div>
      <div class="legend">${["Distressed", "Vacant", "Free & clear", "High equity", "Absentee", "Other"].map(n => { const c = LEADTYPE({ flags: { Distressed: ["preForeclosure"], Vacant: ["vacant"], "Free & clear": ["freeClear"], "High equity": ["highEquity"], Absentee: ["absenteeOwner"], Other: [] }[n] })[1]; return `<span><i style="background:${c}"></i>${n}</span>`; }).join("")}<span><i style="background:#fff;border:2px solid #1C1A1F"></i>In pipeline (stage color)</span></div>
      <details class="mt"><summary class="muted small">Map filters</summary>${filterForm("mp")}</details>
      <div id="mp-status" role="status" class="mt">${st.mapErr ? `<div class="note">${esc(st.mapErr)}</div>` : st.mapBusy ? `<span class="muted">Searching…</span>` : ""}</div></div>
    <aside class="mapside card"><div class="row"><h2 class="sp" style="margin:0">${items.length ? items.length + " properties" : "Results"}</h2>${items.length ? `<button class="btn sm g" data-acq="selall:mp">${items.every(i => st.mapSel.has(i.id)) ? "Clear" : "Select all"}</button>` : ""}</div>
      ${items.length ? `<div class="row mt"><button class="btn sm p" data-acq="savesel:mp" ${st.mapSel.size ? "" : "disabled"}>Save ${st.mapSel.size || ""} to list</button><button class="btn sm g" data-acq="pipesel:mp" ${st.mapSel.size ? "" : "disabled"}>Add to pipeline</button></div>` : ""}
      <ul class="mlist">${items.map(i => `<li class="${st.mapSel.has(i.id) ? "on" : ""}"><input type="checkbox" aria-label="Select ${esc(i.address)}" data-sel="mp:${esc(i.id)}" ${st.mapSel.has(i.id) ? "checked" : ""}><button data-acq="mfocus:${esc(i.id)}"><b>${esc(i.address)}</b><small>${money(i.value)} · ${LEADTYPE(i)[0]}${i.lat == null ? " · no map location" : ""}</small></button></li>`).join("") || `<li class="muted small">Search an area to see properties here. Saved and pipeline properties always show on the map.</li>`}</ul></aside>
  </div>`;
}
async function initMap() {
  const el = $("#map"); if (!el) return;
  try { await loadMapLib(); } catch (e) { el.innerHTML = `<p class="note">${esc(e.message)}</p>`; return; }
  const center = st.mapCenter || [-82.6855, 40.1534], zoom = st.mapZoom || 12; // Johnstown, OH
  map = new maplibregl.Map({ container: el, style: "https://tiles.openfreemap.org/styles/positron", center, zoom, attributionControl: { compact: true } });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.on("moveend", () => { const c = map.getCenter(); st.mapCenter = [c.lng, c.lat]; st.mapZoom = map.getZoom(); });
  map.on("click", e => { if (!st.drawing) return; st.drawPts.push([e.lngLat.lng, e.lngLat.lat]); drawShape(); });
  map.on("load", () => { drawShape(); drawMarkers(); });
}
function drawShape() {
  if (!map || !map.isStyleLoaded()) return;
  const pts = st.drawing ? st.drawPts : st.poly || [];
  const data = { type: "FeatureCollection", features: pts.length >= 2 ? [{ type: "Feature", geometry: { type: pts.length >= 3 ? "Polygon" : "LineString", coordinates: pts.length >= 3 ? [[...pts, pts[0]]] : pts } }] : [] };
  if (map.getSource("shape")) map.getSource("shape").setData(data);
  else { map.addSource("shape", { type: "geojson", data }); map.addLayer({ id: "shape-fill", type: "fill", source: "shape", paint: { "fill-color": "#6B2E5F", "fill-opacity": .12 }, filter: ["==", "$type", "Polygon"] }); map.addLayer({ id: "shape-line", type: "line", source: "shape", paint: { "line-color": "#6B2E5F", "line-width": 2 } }); }
}
let markers = [];
function drawMarkers() {
  if (!map) return; markers.forEach(m => m.remove()); markers = [];
  const seen = new Set();
  const all = [...st.mapResults.map(i => ({ ...i, _k: "r" })), ...props().filter(p => p.lat != null).map(p => ({ ...p, id: p.reaId || p.id, _k: "p", _pid: p.id }))];
  all.forEach(i => {
    if (i.lat == null || seen.has(i.id)) return; seen.add(i.id);
    const saved = props().find(p => p.reaId === i.id || p.id === i._pid);
    const color = saved?.stage ? STAGECOLOR(saved.stage) : LEADTYPE(i)[1];
    const b = document.createElement("button"); b.className = "pin" + (st.mapSel.has(i.id) ? " sel" : "") + (saved?.stage ? " staged" : "");
    b.style.setProperty("--c", color); b.textContent = i.value ? "$" + Math.round(i.value / 1000) + "k" : "•";
    b.setAttribute("aria-label", `${i.address}${i.value ? ", est. " + money(i.value) : ""}`);
    b.addEventListener("click", ev => { ev.stopPropagation(); if (st.drawing) return; if (ev.shiftKey || ev.metaKey || ev.ctrlKey) { toggle(st.mapSel, i.id); P().render(); return; } openProfileFrom(i); });
    markers.push(new maplibregl.Marker({ element: b }).setLngLat([i.lng, i.lat]).addTo(map));
  });
}
function toggle(set, id) { set.has(id) ? set.delete(id) : set.add(id); }
function openProfileFrom(i) { const p = props().find(x => x.reaId === i.id) || upsertProp(i, "Map search"); P().save(); P().openDrawer("prop", p.id); }
async function mapSearch(confirm) {
  if (!map) return; const f = locToFilters("", readFilters($(".mappane")));
  if (st.poly) { f.polygon = st.poly.map(([lng, lat]) => ({ latitude: lat, longitude: lng })); }
  else { const c = map.getCenter(), b = map.getBounds(); const ne = b.getNorthEast(); const r = Math.min(10, Math.max(.1, haversine(c.lat, c.lng, ne.lat, ne.lng) * .75)); Object.assign(f, { latitude: +c.lat.toFixed(6), longitude: +c.lng.toFixed(6), radius: +r.toFixed(2) }); }
  st.mapBusy = true; st.mapErr = ""; P().render();
  try { const r = await call({ op: "search", filters: f, size: 25, page: 0, confirm });
    if (r.needsConfirm) { st.mapBusy = false; P().render(); return confirmSpend(r, () => mapSearch(true)); }
    st.mapResults = r.items; st.mapSel = new Set(); st.lastMapFilters = f;
  } catch (e) { st.mapErr = friendlyErr(e); }
  st.mapBusy = false; P().render();
}
function haversine(a, b, c, d) { const R = 3958.8, r = x => x * Math.PI / 180; const x = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }

/* ---------- Saved lists ---------- */
function vLists() {
  const L = st.listId && lists().find(l => l.id === st.listId);
  if (L) { const items = L.ids.map(prop).filter(Boolean);
    return `<div class="row"><button class="btn sm g" data-acq="listback">← All lists</button></div><div class="row" style="align-items:flex-start"><div class="sp"><h1>${esc(L.name)}</h1><p class="lede">${items.length} properties · created ${nice(L.created)}</p></div><button class="btn g" data-acq="csvexport:${L.id}">Export CSV</button><button class="btn g" data-acq="listpipe:${L.id}">Add all to pipeline</button></div>
    <section class="card"><div class="scroll"><table class="stack"><thead><tr><th>Property</th><th>Owner</th><th class="num">Est. value</th><th>Stage</th><th></th></tr></thead><tbody>${items.map(p => `<tr><td data-l="Property"><b>${esc(p.address)}</b><br><span class="muted small">${esc([p.city, p.state, p.zip].filter(Boolean).join(", "))} · ${esc(p.source)}</span></td><td data-l="Owner">${esc(p.owner || "—")}</td><td data-l="Est. value" class="num">${money(p.value)}</td><td data-l="Stage">${p.stage ? `<span class="pill t-plum">${stageName(p.stage)}</span>` : `<span class="muted">Not in pipeline</span>`}</td><td data-l=""><button class="btn sm g" data-acq="open:${p.id}">Open</button> <button class="btn sm lnk" data-acq="listrm:${L.id}:${p.id}">Remove</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Empty list.</td></tr>`}</tbody></table></div></section>`; }
  return `<div class="row" style="align-items:flex-start"><div class="sp"><h1>Saved Lists</h1><p class="lede">Build lists from searches, the map, or your own spreadsheet. A property is saved once, even if it's on several lists.</p></div><button class="btn g" data-acq="csvimport">Import CSV</button><button class="btn p" data-acq="newlist">New list</button></div>
  <div class="grid2">${lists().map(l => `<button class="card listcard" data-acq="list:${l.id}"><b>${esc(l.name)}</b><span class="muted">${l.ids.length} properties · ${nice(l.created)}</span>${l.from ? `<small class="muted">${esc(l.from)}</small>` : ""}</button>`).join("") || `<section class="card"><p class="muted" style="margin:0">No lists yet. Save properties from Property Search or Map Search, or import a CSV.</p></section>`}</div>
  ${searches().length ? `<section class="card mt"><h2>Saved searches</h2><ul class="q">${searches().map(s => `<li><div><b>${esc(s.name)}</b><small>${esc(describe(s.filters))}</small></div><button class="btn sm g" data-acq="runsaved:${s.id}">Open</button><button class="btn sm lnk" data-acq="rmsaved:${s.id}">Delete</button></li>`).join("")}</ul><p class="muted small">Saved searches never run on their own. You open and run them.</p></section>` : ""}`;
}
function pickList(ids, label) {
  st.pendingIds = ids;
  P().modal(`<h2>Save ${ids.length} propert${ids.length === 1 ? "y" : "ies"}</h2><label class="f" for="pl-pick">Add to list</label><select id="pl-pick">${lists().map(l => `<option value="${l.id}">${esc(l.name)} (${l.ids.length})</option>`).join("")}<option value="__new" ${lists().length ? "" : "selected"}>New list…</option></select><label class="f" for="pl-name">New list name</label><input id="pl-name" type="text" value="${esc(label || "")}"><div class="row mt"><button class="btn p" data-acq="savelistok">Save</button><button class="btn g" data-act="closem">Cancel</button></div>`);
}
function csvParse(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; } else cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); } return rows.filter(r => r.some(x => x.trim()));
}
function csvImport(text, name) {
  const rows = csvParse(text); if (rows.length < 2) return { added: 0, dup: 0, bad: 0 };
  const h = rows[0].map(x => x.trim().toLowerCase()); const col = (...ks) => h.findIndex(x => ks.some(k => x === k || x.includes(k)));
  const ia = col("address", "street"), ic = col("city"), is = col("state"), iz = col("zip", "postal"), io = col("owner", "name"), ip = col("phone"), ie = col("email"), iv = col("value", "price");
  if (ia < 0) return { error: "No address column found. Name a column \"address\"." };
  const list = { id: "l" + Date.now(), name: name || "Imported " + today(), ids: [], created: today(), from: "CSV import" }; lists().push(list);
  let added = 0, dup = 0, bad = 0;
  rows.slice(1).forEach(r => { const address = (r[ia] || "").trim(); if (!address) { bad++; return; }
    const zip = iz >= 0 ? (r[iz] || "").trim().slice(0, 5) : "";
    const ex = props().find(p => normAddr(p.address + p.zip) === normAddr(address + zip) || (!zip && normAddr(p.address) === normAddr(address)));
    if (ex) { dup++; if (!list.ids.includes(ex.id)) list.ids.push(ex.id); return; }
    const p = { id: "csv" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), reaId: null, address, city: ic >= 0 ? r[ic].trim() : "", state: is >= 0 ? r[is].trim().toUpperCase().slice(0, 2) : "", zip, owner: io >= 0 ? r[io].trim() : null,
      value: iv >= 0 && +String(r[iv]).replace(/[^\d.]/g, "") ? +String(r[iv]).replace(/[^\d.]/g, "") : null, lat: null, lng: null, flags: [], source: "CSV import", added: today(), notes: [], tasks: [],
      contact: { phone: ip >= 0 ? r[ip].trim() : "", email: ie >= 0 ? r[ie].trim() : "", source: "Your CSV" }, activity: [{ date: today(), text: "Imported from CSV" }], unverified: true };
    props().push(p); list.ids.push(p.id); added++; });
  return { added, dup, bad, list };
}
function csvExport(L) {
  const cols = ["address", "city", "state", "zip", "county", "owner", "mail", "value", "equityPct", "beds", "baths", "sqft", "yearBuilt", "lastSaleDate", "lastSaleAmount", "stage", "source"];
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [cols.join(","), ...L.ids.map(prop).filter(Boolean).map(p => cols.map(c => q(p[c])).join(","))].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = L.name.replace(/[^\w-]+/g, "_") + ".csv"; a.click();
}

/* ---------- Pipeline ---------- */
function vPipeline() {
  const P2 = pipe(); const cols = STAGES.concat(SIDE);
  return `<div class="row" style="align-items:flex-start"><div class="sp"><h1>Lead Pipeline</h1><p class="lede">${P2.filter(p => !["dead", "closed"].includes(p.stage)).length} active leads. Drag a card to change its stage. Every lead keeps an owner, a next action and a follow-up date.</p></div><button class="btn g" data-acq="go:search">Find more leads</button></div>
  <div class="board pboard">${cols.map(([k, n]) => { const ls = P2.filter(p => p.stage === k); return `<div class="col" data-pstage="${k}"><h3>${n}<span class="muted">${ls.length}</span></h3>${ls.map(p => `<button class="lc pc" draggable="true" data-pcard="${p.id}" data-acq="open:${p.id}"><b>${esc(p.address)}</b><span class="a">${esc(p.city || "")} · ${money(p.value)}</span><div class="n">${p.next?.date ? `<span class="pill ${p.next.date < today() ? "t-red" : p.next.date === today() ? "t-amb" : "t-grey"}">${esc(p.next.type || "Follow up")} · ${nice(p.next.date)}</span>` : `<span class="pill t-red">No next step</span>`}<span class="muted">${esc(p.assignee || "Unassigned")}</span></div>${k === "contract" ? `<span class="pill t-grn">${p.dealId ? "In Deals" : "Ready for Deals"}</span>` : ""}</button>`).join("") || `<p class="muted small" style="padding:6px">Empty</p>`}</div>`; }).join("")}</div>`;
}
let pdrag = null;
function bindPipeDrag() {
  document.querySelectorAll(".pc").forEach(c => c.addEventListener("dragstart", e => { pdrag = c.dataset.pcard; e.dataTransfer.setData("text/plain", pdrag); }));
  document.querySelectorAll("[data-pstage]").forEach(col => {
    col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("drop"); });
    col.addEventListener("dragleave", () => col.classList.remove("drop"));
    col.addEventListener("drop", e => { e.preventDefault(); const p = prop(pdrag); if (p) setStage(p, col.dataset.pstage); P().render(); });
  });
}
function setStage(p, k) {
  if (p.stage === k) return; const was = p.stage; p.stage = k;
  p.activity.unshift({ date: today(), text: `Stage: ${was ? stageName(was) + " → " : ""}${stageName(k)}` });
  if (k === "contract") P().toast(`${p.address} is under contract. Open it to send it to Deals.`); else P().toast(`Moved to ${stageName(k)}`);
}
function addToPipeline(ids, source) {
  let n = 0; ids.forEach(id => { const p = prop(id); if (p && !p.stage) { p.stage = "new"; p.assignee = p.assignee || (P().ME?.email || "Me"); p.next = p.next || { type: "Research", date: plus(1), note: "Check owner, equity and condition" }; p.source = p.source || source; p.activity.unshift({ date: today(), text: "Added to pipeline" }); n++; } });
  return n;
}
function toDeals(p) {
  if (p.dealId) { P().go("deal-" + p.dealId); return; }
  const d0 = today(), off = n => plus(n);
  const id = "d" + Date.now();
  S().deals.push({ id, home: null, propId: p.id, addr: [p.address, p.city, p.state].filter(Boolean).join(", "), side: "Wholesale", price: p.offer?.amount || 0, stage: "Under contract", start: d0, end: off(30),
    parties: [["Sellers", p.owner || "Owner", p.contact?.phone || "", p.contact?.email || ""]],
    dls: [{ k: "em", label: "Earnest money", date: off(3), remind: [1, 0] }, { k: "insp", label: "Inspection period ends", date: off(10), remind: [3, 1, 0] }, { k: "assign", label: "Assign to end buyer", date: off(21), remind: [7, 3, 1] }, { k: "title", label: "Title commitment", date: off(25), remind: [3] }, { k: "close", label: "Closing", date: off(30), remind: [7, 1] }],
    fus: [], email: "", log: [{ date: d0, text: "Moved from Lead Pipeline (property profile stays linked)" }] });
  p.dealId = id; p.activity.unshift({ date: d0, text: "Sent to Deals" }); P().closeAll(); P().go("deal-" + id);
}

/* ---------- Follow-ups, Campaigns, Analytics ---------- */
function vFollowups() {
  const open = pipe().filter(p => !["dead", "closed"].includes(p.stage));
  const late = open.filter(p => p.next?.date && p.next.date < today()), now = open.filter(p => p.next?.date === today()), soon = open.filter(p => p.next?.date > today() && p.next.date <= plus(7)), none = open.filter(p => !p.next?.date);
  const sec = (t, arr, tone) => arr.length ? `<section class="card mt"><h2>${t} <span class="muted">${arr.length}</span></h2><ul class="q">${arr.sort((a, b) => (a.next?.date || "") < (b.next?.date || "") ? -1 : 1).map(p => `<li><span class="dot" style="background:var(--${tone})"></span><div><b>${esc(p.next?.type || "Set next step")}: ${esc(p.address)}</b><small>${esc(p.next?.note || "")} · ${stageName(p.stage)} · ${esc(p.assignee || "Unassigned")}${p.next?.date ? " · " + nice(p.next.date) : ""}</small></div><button class="btn sm g" data-acq="open:${p.id}">Open</button>${p.next?.date ? `<button class="btn sm lnk" data-acq="snooze:${p.id}">+3 days</button>` : ""}</li>`).join("")}</ul></section>` : "";
  return `<h1>Follow-ups</h1><p class="lede">Every active lead, by when it needs you next.</p>${sec("Late", late, "red")}${sec("Today", now, "amb")}${sec("Next 7 days", soon, "blue")}${sec("No next step set", none, "red")}${!open.length ? `<section class="card"><p class="muted" style="margin:0">No leads in the pipeline yet.</p></section>` : ""}`;
}
function vCampaigns() {
  return `<h1>Campaigns</h1><p class="lede">Outreach to a saved list: text, mail or call sequences.</p><section class="card"><div class="note calm">Not built yet. Campaigns will send only after you approve each batch, and will need skip-traced contact info, which costs credits and needs your approval per list.</div><p class="muted">For now, use the "Agent sends a text" button on a property profile once it has a phone number. Every message is reviewed before it goes.</p></section>`;
}
function vAnalytics() {
  const all = pipe(); const by = k => all.filter(p => p.stage === k).length;
  const src = {}; all.forEach(p => { src[p.source || "Other"] = (src[p.source || "Other"] || 0) + 1; });
  const reached = STAGES.map(([k], i) => [k, all.filter(p => STAGES.findIndex(s => s[0] === p.stage) >= i).length]);
  return `<h1>Analytics</h1><p class="lede">How leads move through the pipeline. Counts come from your own records.</p>
  <div class="grid2"><section class="card"><h2>Funnel</h2><table><tbody>${STAGES.map(([k, n], i) => `<tr><td>${n}</td><td class="num">${reached[i][1]}</td><td style="width:50%"><div class="bar"><i style="width:${all.length ? reached[i][1] / all.length * 100 : 0}%"></i></div></td></tr>`).join("")}</tbody></table><p class="muted small">Dead: ${by("dead")} · Nurture: ${by("nurture")}</p></section>
  <section class="card"><h2>Lead sources</h2><table><tbody>${Object.entries(src).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v}</td></tr>`).join("") || `<tr><td class="muted">No leads yet.</td></tr>`}</tbody></table><h2 class="mt">Property data use</h2><p id="an-usage" class="muted">Loading…</p></section></div>`;
}

/* ---------- Property profile (drawer) ---------- */
const tag = k => ({ v: `<span class="src v" title="From public records via RealEstateAPI">Record</span>`, e: `<span class="src e" title="Model estimate">Estimate</span>`, m: `<span class="src m">Missing</span>`, u: `<span class="src u" title="Entered by you or imported, not verified">Unverified</span>`, a: `<span class="src a">AI analysis</span>` }[k]);
function fact(label, val, kind) { const missing = val == null || val === "" || val === "—"; return `<div><span>${label} ${missing ? tag("m") : tag(kind)}</span><b>${missing ? "Not available" : val}</b></div>`; }
function drawer(id) {
  const p = prop(id); if (!p) return `<button class="x" data-act="close" aria-label="Close">×</button><p>Property not found.</p>`;
  const d = p.detail || {}, src = p.unverified ? "u" : "v";
  const lt = LEADTYPE(p);
  return `<button class="x" data-act="close" aria-label="Close">×</button>
  <span class="pill" style="background:${lt[1]}22;color:${lt[1]}">${lt[0]}</span> ${p.stage ? `<span class="pill t-plum">${stageName(p.stage)}</span>` : ""}
  <h2 style="font-size:24px;margin-top:10px">${esc(p.address)}</h2><p class="muted" style="margin:0">${esc([p.city, p.state, p.zip].filter(Boolean).join(", "))}${p.county ? " · " + esc(p.county) + " County" : ""} · ${esc(p.source || "")}</p>
  <div class="row mt">${p.stage ? `<select id="pp-stage" data-pp="${p.id}" aria-label="Stage">${STAGES.concat(SIDE).map(([k, n]) => `<option value="${k}" ${k === p.stage ? "selected" : ""}>${n}</option>`).join("")}</select>` : `<button class="btn sm p" data-acq="pipeone:${p.id}">Add to pipeline</button>`}
    ${p.stage === "contract" ? `<button class="btn sm p" data-acq="todeals:${p.id}">${p.dealId ? "Open deal" : "Send to Deals"}</button>` : ""}
    ${p.reaId ? `<button class="btn sm g" data-acq="detail:${p.id}">${p.detail ? "Refresh full record" : "Load full record (1 record)"}</button>` : ""}</div>

  ${p.stage ? `<div class="card mt" style="background:var(--plum-s);border:0"><h3>Next action</h3><div class="row"><select id="pn-type" style="flex:1 1 120px">${["Research", "Call", "Text", "Mail", "Visit", "Make offer", "Follow up"].map(t => `<option ${t === p.next?.type ? "selected" : ""}>${t}</option>`).join("")}</select><input id="pn-date" type="date" value="${p.next?.date || ""}" style="flex:1 1 150px" aria-label="Follow-up date"></div><input id="pn-note" type="text" class="mt" value="${esc(p.next?.note || "")}" placeholder="What exactly?" aria-label="Next action note"><div class="row mt"><input id="pn-who" type="text" value="${esc(p.assignee || "")}" placeholder="Responsible team member" style="flex:1 1 160px" aria-label="Responsible"><button class="btn sm p" data-acq="setnext:${p.id}">Save</button></div><p class="muted small" style="margin:6px 0 0">Recommended: ${esc(recommend(p))}</p></div>` : ""}

  <h3 class="mt">Property</h3><div class="kv">${fact("Type", esc(p.type), src)}${fact("Beds / baths", p.beds != null ? `${p.beds} / ${p.baths ?? "?"}` : null, src)}${fact("Square feet", p.sqft ? p.sqft.toLocaleString() : null, src)}${fact("Year built", p.yearBuilt, src)}</div>
  <h3>Value and equity</h3><div class="kv">${fact("Estimated value", p.value != null ? money(p.value) : null, p.unverified ? "u" : "e")}${fact("Estimated equity", p.equity != null ? money(p.equity) + (p.equityPct != null ? ` (${Math.round(p.equityPct)}%)` : "") : null, "e")}${fact("Open mortgage balance", p.mortgage != null ? money(p.mortgage) : null, "e")}${fact("Last sale", p.lastSaleDate ? `${nice(p.lastSaleDate)}${p.lastSaleAmount ? " · " + money(p.lastSaleAmount) : ""}` : null, src)}</div>
  <h3>Owner</h3><div class="kv">${fact("Owner", esc(p.owner), src)}${fact("Years owned", p.yearsOwned, src)}<div style="grid-column:1/-1">${fact("Mailing address", esc(p.mail), src).replace(/^<div>|<\/div>$/g, "")}</div></div>
  <h3>Contact</h3><div class="kv">${fact("Phone", esc(p.contact?.phone), "u")}${fact("Email", esc(p.contact?.email), "u")}</div>
  <p class="muted small" style="margin-top:-6px">${p.contact?.phone || p.contact?.email ? "Source: " + esc(p.contact.source || "you") : "No contact info. Skip tracing is a paid lookup and isn't connected yet; it will always ask before spending."}</p>
  <div class="row"><input id="pc-phone" type="text" placeholder="Add phone" value="${esc(p.contact?.phone || "")}" aria-label="Phone"><input id="pc-email" type="text" placeholder="Add email" value="${esc(p.contact?.email || "")}" aria-label="Email"><button class="btn sm g" data-acq="setcontact:${p.id}">Save contact</button></div>

  <h3 class="mt">Distress signals</h3><p>${p.flags?.length ? p.flags.map(f => `<span class="pill t-grey">${FLAG[f] || f}</span>`).join(" ") : `<span class="muted">None reported ${p.reaId ? "in the search record" : "(imported property, not looked up)"}</span>`}</p>
  ${detailBlocks(d)}

  <h3 class="mt">Deal analysis ${tag("u")}</h3><div class="row"><div style="flex:1 1 120px"><label class="f" for="da-arv">After-repair value</label><input id="da-arv" type="number" value="${p.deal?.arv ?? (p.value || "")}"></div><div style="flex:1 1 120px"><label class="f" for="da-rep">Repairs</label><input id="da-rep" type="number" value="${p.deal?.repairs ?? ""}"></div><div style="flex:1 1 120px"><label class="f" for="da-fee">Your fee</label><input id="da-fee" type="number" value="${p.deal?.fee ?? 10000}"></div></div>
  <div class="row"><div style="flex:1 1 120px"><label class="f" for="da-pct">Investor buys at (% of ARV)</label><input id="da-pct" type="number" value="${p.deal?.pct ?? 70}"></div><div style="flex:1 1 160px"><label class="f">Max offer</label><b id="da-mao" style="font-size:20px">${money(mao(p.deal || { arv: p.value, repairs: 0, fee: 10000, pct: 70 }))}</b></div></div>
  <div class="row mt"><button class="btn sm g" data-acq="savedeal:${p.id}">Save numbers</button><button class="btn sm g" data-acq="repairs:${p.id}">Quick repair estimate</button></div>
  <p class="muted small">Max offer = ARV × % − repairs − your fee. Estimates only. Confirm condition and comps before offering.</p>

  <h3 class="mt">Notes</h3><div class="row"><input id="pn-text" type="text" placeholder="Add a note" aria-label="Note" style="flex:1 1 200px"><button class="btn sm g" data-acq="note:${p.id}">Add</button></div>
  <ul class="log">${(p.notes || []).map(n => `<li><time>${nice(n.date)}</time><span>${esc(n.text)}</span></li>`).join("")}</ul>
  <h3 class="mt">Activity</h3><ul class="log">${(p.activity || []).map(n => `<li><time>${nice(n.date)}</time><span>${esc(n.text)}</span></li>`).join("")}</ul>
  <p class="muted small mt">Labels: ${tag("v")} public record · ${tag("e")} model estimate · ${tag("u")} entered or imported by you · ${tag("m")} not available. Documents, comps and the AI assistant come next.</p>`;
}
function detailBlocks(d) {
  if (!d || !Object.keys(d).length) return "";
  const sales = (d.saleHistory || []).slice(0, 6), morts = (d.currentMortgages || d.mortgageHistory || []).slice(0, 4), fc = d.foreclosureInfo || [];
  return `<h3 class="mt">Transaction history ${tag("v")}</h3><ul class="log">${sales.map(s => `<li><time>${nice(String(s.saleDate || s.recordingDate || "").slice(0, 10))}</time><span>${money(s.saleAmount)} · ${esc(s.documentType || s.transactionType || "")}${s.buyerNames ? " · to " + esc(s.buyerNames) : ""}</span></li>`).join("") || "<li>None on record.</li>"}</ul>
  <h3>Mortgages ${tag("v")}</h3><ul class="log">${morts.map(m => `<li><time>${nice(String(m.recordingDate || m.documentDate || "").slice(0, 10))}</time><span>${money(m.amount)} · ${esc(m.lenderName || "Lender unknown")}${m.loanType ? " · " + esc(m.loanType) : ""}${m.interestRate ? " · " + m.interestRate + "%" : ""}</span></li>`).join("") || "<li>None on record.</li>"}</ul>
  ${fc.length ? `<h3>Foreclosure ${tag("v")}</h3><ul class="log">${fc.slice(0, 3).map(f => `<li><time>${nice(String(f.recordingDate || f.auctionDate || "").slice(0, 10))}</time><span>${esc(f.documentType || f.noticeType || "Notice")}${f.defaultAmount ? " · default " + money(f.defaultAmount) : ""}</span></li>`).join("")}</ul>` : ""}`;
}
const mao = x => { const arv = +x.arv || 0; if (!arv) return null; return arv * ((+x.pct || 70) / 100) - (+x.repairs || 0) - (+x.fee || 0); };
function recommend(p) {
  if (!p.reaId && !p.value) return "Look up the property to confirm value and owner.";
  if (p.reaId && !p.detail && ["new", "research"].includes(p.stage)) return "Load the full record to check mortgages and sale history.";
  if (!p.contact?.phone && !p.contact?.email && ["qualified", "ready"].includes(p.stage)) return "Find a phone number (your records, mail, or an approved skip trace).";
  if (!p.deal?.arv && ["interested", "appt"].includes(p.stage)) return "Run deal numbers before the appointment.";
  if (p.stage === "offer" || p.stage === "negotiating") return "Follow up on the offer within 2 days.";
  if (p.stage === "contract" && !p.dealId) return "Send it to Deals to track contract deadlines.";
  if (!p.next?.date) return "Set a follow-up date.";
  return "Keep the follow-up date.";
}
const REPAIR = { light: 15, medium: 30, heavy: 55 };

/* ---------- actions ---------- */
const AC = {
  go: t => P().go("leads/" + t),
  preset: k => { st.filters = { ...(st.filters.state ? { state: st.filters.state } : {}), ...PRESETS[k].f }; st.count = null; st.results = null; P().go("leads/search"); P().toast(PRESETS[k].label + ": pick an area, then count"); },
  count: doCount,
  search: pg => doSearch(+pg || 0),
  confirmok: () => { P().closeModal(); const g = st.pending; st.pending = null; g && g(); },
  clearf: () => { st.filters = { state: "OH" }; st.loc = ""; st.count = null; st.results = null; st.err = ""; P().render(); },
  savesearch: () => { st.loc = $("#ps-loc").value; const f = locToFilters(st.loc, readFilters($(".view"))); P().modal(`<h2>Save these filters</h2><p class="muted">${esc(describe(f))}</p><label class="f" for="ss-name">Name</label><input id="ss-name" type="text" value="${esc(describe(f).split(" · ").slice(0, 2).join(" · "))}"><p class="muted small">Saved searches never run on their own.</p><div class="row mt"><button class="btn p" data-acq="savesearchok">Save</button><button class="btn g" data-act="closem">Cancel</button></div>`); st.toSave = { f, loc: st.loc }; },
  savesearchok: () => { const n = $("#ss-name").value.trim() || "Search"; if (searches().some(s => JSON.stringify(s.filters) === JSON.stringify(st.toSave.f))) { P().toast("Already saved"); P().closeModal(); return; } searches().push({ id: "s" + Date.now(), name: n, filters: st.toSave.f, loc: st.toSave.loc, created: today() }); P().closeModal(); P().render(); P().toast("Search saved"); },
  runsaved: id => { const s = searches().find(x => x.id === id); if (!s) return; st.filters = { ...s.filters }; st.loc = s.loc || ""; st.picked = null; st.count = null; st.results = null; P().go("leads/search"); },
  rmsaved: id => { const i = searches().findIndex(x => x.id === id); if (i >= 0) searches().splice(i, 1); P().render(); },
  selall: k => { const items = k === "mp" ? st.mapResults : st.results?.items || [], set = k === "mp" ? st.mapSel : st.sel; const all = items.every(i => set.has(i.id)); items.forEach(i => all ? set.delete(i.id) : set.add(i.id)); P().render(); },
  saveone: (k, id) => { const it = (k === "mp" ? st.mapResults : st.results.items).find(i => i.id === id); if (!it) return; const p = upsertProp(it, k === "mp" ? "Map search" : "Property search"); P().render(); P().toast("Saved. Open it to add notes or move it into the pipeline."); P().openDrawer("prop", p.id); },
  savesel: k => { const items = (k === "mp" ? st.mapResults : st.results.items).filter(i => (k === "mp" ? st.mapSel : st.sel).has(i.id)); const ps = items.map(i => upsertProp(i, k === "mp" ? "Map search" : "Property search")); pickList(ps.map(p => p.id), describe(k === "mp" ? st.lastMapFilters || {} : st.filters)); },
  savelistok: () => { const v = $("#pl-pick").value; let l; if (v === "__new") { l = { id: "l" + Date.now(), name: $("#pl-name").value.trim() || "List " + today(), ids: [], created: today() }; lists().push(l); } else l = lists().find(x => x.id === v);
    const before = l.ids.length, n = addToList(l.id, st.pendingIds); P().closeModal(); P().render(); P().toast(`${n} added to ${l.name}${st.pendingIds.length - n ? ` · ${st.pendingIds.length - n} already there` : ""}`); },
  pipesel: k => { const items = (k === "mp" ? st.mapResults : st.results.items).filter(i => (k === "mp" ? st.mapSel : st.sel).has(i.id)); const ps = items.map(i => upsertProp(i, k === "mp" ? "Map search" : "Property search")); const n = addToPipeline(ps.map(p => p.id)); P().render(); P().toast(`${n} added to the pipeline${ps.length - n ? ` · ${ps.length - n} were already in it` : ""}`); },
  pipeone: id => { addToPipeline([id]); P().render(); P().refreshDrawer(); },
  listpipe: id => { const l = lists().find(x => x.id === id); const n = addToPipeline(l.ids, "List: " + l.name); P().render(); P().toast(`${n} added to the pipeline`); },
  open: id => P().openDrawer("prop", id),
  list: id => { st.listId = id; P().render(); }, listback: () => { st.listId = null; P().render(); },
  listrm: (lid, pid) => { const l = lists().find(x => x.id === lid); l.ids = l.ids.filter(x => x !== pid); P().render(); },
  newlist: () => P().modal(`<h2>New list</h2><label class="f" for="nl-name">Name</label><input id="nl-name" type="text"><div class="row mt"><button class="btn p" data-acq="newlistok">Create</button><button class="btn g" data-act="closem">Cancel</button></div>`),
  newlistok: () => { lists().push({ id: "l" + Date.now(), name: $("#nl-name").value.trim() || "List " + today(), ids: [], created: today() }); P().closeModal(); P().render(); },
  csvimport: () => P().modal(`<h2>Import a CSV</h2><p class="muted">Needs an <b>address</b> column. Also reads city, state, zip, owner, phone, email and value if present. Properties already saved are matched, not duplicated. Imported rows are marked unverified until you look them up.</p><label class="f" for="ci-name">List name</label><input id="ci-name" type="text" value="Imported ${today()}"><label class="f" for="ci-file">File</label><input id="ci-file" type="file" accept=".csv,text/csv"><div class="row mt"><button class="btn p" data-acq="csvok">Import</button><button class="btn g" data-act="closem">Cancel</button></div>`),
  csvok: async () => { const f = $("#ci-file").files[0]; if (!f) { P().toast("Pick a file"); return; } if (f.size > 5e6) { P().toast("File is over 5 MB"); return; } const r = csvImport(await f.text(), $("#ci-name").value.trim()); if (r.error) { P().toast(r.error); return; } P().closeModal(); st.listId = r.list?.id || null; P().go("leads/lists"); P().render(); P().toast(`Imported ${r.added} · ${r.dup} already saved${r.bad ? ` · ${r.bad} rows without an address skipped` : ""}`); },
  csvexport: id => csvExport(lists().find(x => x.id === id)),
  draw: () => { if (st.drawing) { if (st.drawPts.length >= 3) st.poly = st.drawPts.slice(); st.drawPts = []; st.drawing = false; } else { st.drawing = true; st.drawPts = []; st.poly = null; P().toast("Click points on the map, then Finish shape"); } P().render(); },
  clearpoly: () => { st.poly = null; st.drawPts = []; P().render(); },
  mapsearch: () => mapSearch(false),
  mfocus: id => { const i = st.mapResults.find(x => x.id === id); if (i && map && i.lat != null) map.flyTo({ center: [i.lng, i.lat], zoom: 16 }); if (i) openProfileFrom(i); },
  todeals: id => toDeals(prop(id)),
  detail: async id => { const p = prop(id); P().toast("Loading full record…"); try { const r = await call({ op: "detail", id: p.reaId }); const d = r.detail || {};
      p.detail = { saleHistory: d.saleHistory || [], currentMortgages: d.currentMortgages || [], mortgageHistory: d.mortgageHistory || [], foreclosureInfo: d.foreclosureInfo || [], loaded: today() };
      const oi = d.ownerInfo || {}; if (oi.owner1FullName) p.owner = oi.owner1FullName; if (oi.mailAddress?.label) p.mail = oi.mailAddress.label;
      p.activity.unshift({ date: today(), text: "Full record loaded" + (r.cached ? " (cached, no record used)" : "") }); P().refreshDrawer(); P().render(); } catch (e) { P().toast(friendlyErr(e)); } },
  setnext: id => { const p = prop(id); p.next = { type: $("#pn-type").value, date: $("#pn-date").value, note: $("#pn-note").value.trim() }; p.assignee = $("#pn-who").value.trim() || p.assignee; p.activity.unshift({ date: today(), text: `Next: ${p.next.type}${p.next.date ? " on " + nice(p.next.date) : ""}` }); P().render(); P().refreshDrawer(); P().toast("Saved"); },
  snooze: id => { const p = prop(id); const d = new Date((p.next.date || today()) + "T12:00:00"); d.setDate(d.getDate() + 3); p.next.date = ymd(d); P().render(); },
  setcontact: id => { const p = prop(id); p.contact = { phone: $("#pc-phone").value.trim(), email: $("#pc-email").value.trim(), source: "Entered by you" }; p.activity.unshift({ date: today(), text: "Contact info updated" }); P().refreshDrawer(); P().render(); },
  note: id => { const p = prop(id), t = $("#pn-text").value.trim(); if (!t) return; (p.notes = p.notes || []).unshift({ date: today(), text: t }); P().refreshDrawer(); P().render(); },
  savedeal: id => { const p = prop(id); p.deal = { arv: +$("#da-arv").value || null, repairs: +$("#da-rep").value || 0, fee: +$("#da-fee").value || 0, pct: +$("#da-pct").value || 70 }; p.activity.unshift({ date: today(), text: `Deal numbers: max offer ${money(mao(p.deal))}` }); P().refreshDrawer(); P().render(); },
  repairs: id => { const p = prop(id); P().modal(`<h2>Quick repair estimate</h2><p class="muted">Rough cost per square foot. Replace with a contractor's number when you have one.</p><label class="f" for="rp-sq">Square feet</label><input id="rp-sq" type="number" value="${p.sqft || ""}"><label class="f" for="rp-lv">Condition</label><select id="rp-lv"><option value="light">Light (paint, flooring) · $15/sqft</option><option value="medium">Medium (kitchen, baths) · $30/sqft</option><option value="heavy">Heavy (systems, roof) · $55/sqft</option></select><div class="row mt"><button class="btn p" data-acq="repairsok:${id}">Use estimate</button><button class="btn g" data-act="closem">Cancel</button></div>`); },
  repairsok: id => { const p = prop(id), est = (+$("#rp-sq").value || 0) * REPAIR[$("#rp-lv").value]; p.deal = { ...(p.deal || { arv: p.value, fee: 10000, pct: 70 }), repairs: est }; P().closeModal(); P().refreshDrawer(); P().render(); },
  usage: () => usageModal(),
  usagesave: async () => { const v = { workspace_id: P().WS(), monthly_records: +$("#us-m").value || 1000, confirm_over: +$("#us-c").value || 25, per_minute: +$("#us-r").value || 20, updated_at: new Date().toISOString() };
    const { error } = await P().sb().from("usage_limits").upsert(v); if (error) { P().toast(/row-level|permission/i.test(error.message) ? "Only the workspace owner can change limits" : error.message); return; } P().closeModal(); P().toast("Limits saved"); },
};
async function usageModal() {
  P().modal(`<h2>Property data usage</h2><p id="us-body" class="muted">Loading…</p>`);
  try { const u = await call({ op: "usage" });
    $("#us-body").outerHTML = `<p>${u.used.toLocaleString()} of ${u.monthly_records.toLocaleString()} property records used this month.</p><div class="bar"><i style="width:${Math.min(100, u.used / u.monthly_records * 100)}%"></i></div>
    <label class="f" for="us-m">Monthly record limit</label><input id="us-m" type="number" value="${u.monthly_records}"><label class="f" for="us-c">Ask before any search returning more than</label><input id="us-c" type="number" value="${u.confirm_over}"><label class="f" for="us-r">Max lookups per minute</label><input id="us-r" type="number" value="${u.per_minute}">
    <p class="muted small">Counts and autocomplete use no records. Repeat searches within 24 hours come from cache. Nothing runs on a schedule.</p><div class="row mt"><button class="btn p" data-acq="usagesave">Save limits</button><button class="btn g" data-act="closem">Close</button></div>`;
  } catch (e) { $("#us-body").textContent = friendlyErr(e); }
}
async function fillUsage() {
  const els = [$("#ov-usage"), $("#an-usage")].filter(Boolean); if (!els.length) return;
  try { const u = await call({ op: "usage" }); els.forEach(e => e.textContent = e.id === "ov-usage" ? `${u.used.toLocaleString()} / ${u.monthly_records.toLocaleString()}` : `${u.used.toLocaleString()} of ${u.monthly_records.toLocaleString()} property records this month.`); }
  catch (e) { els.forEach(x => x.textContent = x.id === "ov-usage" ? "—" : friendlyErr(e)); }
}

document.addEventListener("click", e => {
  const pick = e.target.closest("[data-acpick]"); if (pick) { const [sel, i] = pick.dataset.acpick.split(/:(?=\d+$)/); pickAuto(sel, i); return; }
  const a = e.target.closest("[data-acq]"); if (!a) { document.querySelectorAll(".ac.show").forEach(x => { if (!x.contains(e.target)) x.classList.remove("show"); }); return; }
  const card = e.target.closest(".pc"); if (card && e.defaultPrevented) return;
  const [k, ...args] = a.dataset.acq.split(":"); if (AC[k]) { e.preventDefault(); e.stopPropagation(); AC[k](...args); }
}, true);
document.addEventListener("change", e => {
  const s = e.target.dataset.sel; if (s) { const [k, id] = s.split(/:(.+)/); toggle(k === "mp" ? st.mapSel : st.sel, id); P().render(); return; }
  if (e.target.id === "pp-stage") { const p = prop(e.target.dataset.pp); setStage(p, e.target.value); P().render(); P().refreshDrawer(); return; }
  if (e.target.id === "ps-preset" && e.target.value) { st.loc = $("#ps-loc").value; AC.preset(e.target.value); return; }
  if (/^da-/.test(e.target.id)) { const x = { arv: $("#da-arv").value, repairs: $("#da-rep").value, fee: $("#da-fee").value, pct: $("#da-pct").value }; $("#da-mao").textContent = money(mao(x)); }
});
document.addEventListener("input", e => { if (/^da-/.test(e.target.id)) { const x = { arv: $("#da-arv").value, repairs: $("#da-rep").value, fee: $("#da-fee").value, pct: $("#da-pct").value }; $("#da-mao").textContent = money(mao(x)); } });

window.ACQ = { view, after: () => { after(); fillUsage(); if (st.tab === "map") setTimeout(drawMarkers, 0); }, drawer, search: q => props().filter(p => (p.address + " " + (p.owner || "") + " " + (p.city || "")).toLowerCase().includes(q)).slice(0, 5), stageName };
})();
