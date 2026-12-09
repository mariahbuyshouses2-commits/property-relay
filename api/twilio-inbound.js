import crypto from "node:crypto";
import { env, admin, e164 } from "./_lib.js";

/* Twilio calls this when someone texts your number.
   A reply to a message the agent sent marks that message "replied", so its task comes back to the top of Today.
   A text from anyone else lands in "Texts from vendors". */

async function rawBody(req) { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks).toString("utf8"); }

function validSignature(url, params, signature) {
  const data = url + Object.keys(params).sort().map(k => k + params[k]).join("");
  const expected = crypto.createHmac("sha1", env("TWILIO_AUTH_TOKEN")).update(data, "utf8").digest("base64");
  const a = Buffer.from(expected), b = Buffer.from(signature || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const twiml = res => { res.statusCode = 200; res.setHeader("Content-Type", "text/xml"); res.end("<Response></Response>"); };

export default async function handler(req, res) {
  if (req.method !== "POST") { res.statusCode = 405; return res.end(); }
  const params = Object.fromEntries(new URLSearchParams(await rawBody(req)));
  const url = env("PUBLIC_URL").replace(/\/$/, "") + "/api/twilio-inbound";
  if (!env("TWILIO_AUTH_TOKEN") || !validSignature(url, params, req.headers["x-twilio-signature"])) { res.statusCode = 403; return res.end("Bad signature"); }

  const from = e164(params.From), body = String(params.Body || "").slice(0, 1600);
  const sb = admin(), now = new Date();
  const { data: sent } = await sb.from("items").select("workspace_id,id,data").eq("kind", "msg").eq("data->>phoneE164", from).eq("data->>status", "sent").order("updated_at", { ascending: false }).limit(1);
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: env("TIME_ZONE") || "America/New_York" });

  if (sent && sent.length) {
    const m = sent[0];
    await sb.from("items").update({ data: { ...m.data, status: "replied", reply: body, repliedAt: time, repliedAtIso: now.toISOString() }, updated_at: now.toISOString() })
      .eq("workspace_id", m.workspace_id).eq("kind", "msg").eq("id", m.id);
    return twiml(res);
  }
  // Not a reply to anything open: put it in the inbox of the workspace that last texted this number, else the default one.
  const { data: any } = await sb.from("items").select("workspace_id").eq("kind", "msg").eq("data->>phoneE164", from).order("updated_at", { ascending: false }).limit(1);
  const ws = any?.[0]?.workspace_id || env("DEFAULT_WORKSPACE_ID");
  if (ws) {
    const id = "t" + now.getTime();
    await sb.from("items").insert({ workspace_id: ws, kind: "inbox", id, data: { id, from: params.From, phone: params.From, time, text: body, _o: now.getTime() } });
  }
  return twiml(res);
}
