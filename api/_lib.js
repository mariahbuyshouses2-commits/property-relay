import { createClient } from "@supabase/supabase-js";

export const env = k => (process.env[k] || "").trim();
export const admin = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/* Reads the signed-in user from the Bearer token and checks they belong to the workspace. */
export async function requireMember(req, workspaceId) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) throw httpError(401, "Sign in first");
  const sb = admin();
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) throw httpError(401, "Your session expired. Sign in again.");
  if (!workspaceId) throw httpError(400, "Missing workspace");
  const { data: m } = await sb.from("members").select("user_id").eq("workspace_id", workspaceId).eq("user_id", data.user.id).maybeSingle();
  if (!m) throw httpError(403, "Not a member of this workspace");
  return { sb, user: data.user };
}

export function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
}

export function send(res, status, body) { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); }

export function handle(fn) {
  return async (req, res) => {
    try { await fn(req, res); }
    catch (e) { send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong" }); if (!e.status) console.error(e); }
  };
}

/* US-friendly E.164: "(614) 555-0142" -> "+16145550142" */
export function e164(p) {
  const s = String(p || "").trim(); if (!s) return "";
  if (s.startsWith("+")) return "+" + s.slice(1).replace(/\D/g, "");
  const d = s.replace(/\D/g, "");
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d.startsWith("1")) return "+" + d;
  return d ? "+" + d : "";
}

export const smsLive = () => !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && (env("TWILIO_FROM_NUMBER") || env("TWILIO_MESSAGING_SERVICE_SID")));
export const emailLive = () => !!(env("RESEND_API_KEY") && env("EMAIL_FROM"));
export const aiLive = () => !!env("ANTHROPIC_API_KEY");
