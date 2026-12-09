import { env, handle, readJson, requireMember, send, httpError, e164, smsLive, emailLive } from "./_lib.js";

/* Sends a message the page saved as an item (kind "msg").
   The text and recipient come from the saved row, so what goes out is exactly what the team sees. */
export default handle(async (req, res) => {
  if (req.method !== "POST") throw httpError(405, "POST only");
  const { workspaceId, msgId } = await readJson(req);
  const { sb, user } = await requireMember(req, workspaceId);
  const { data: row } = await sb.from("items").select("data").eq("workspace_id", workspaceId).eq("kind", "msg").eq("id", msgId).maybeSingle();
  if (!row) throw httpError(404, "Message not found");
  const m = row.data;
  if (m.status !== "sending") return send(res, 200, { status: m.status });

  let patch;
  try {
    if (m.channel === "email") {
      if (!m.email) throw httpError(400, "No email address");
      if (!emailLive()) patch = { status: "sent", test: true };
      else {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: env("EMAIL_FROM"), to: [m.email], subject: m.subject || "Quick follow-up", text: m.text, reply_to: env("EMAIL_REPLY_TO") || undefined }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw httpError(502, j.message || "Email service refused the message");
        patch = { status: "sent", providerId: j.id };
      }
    } else {
      const to = e164(m.phone);
      if (!to) throw httpError(400, "No phone number");
      if (!smsLive()) patch = { status: "sent", test: true, phoneE164: to };
      else {
        const form = new URLSearchParams({ To: to, Body: m.text });
        if (env("TWILIO_MESSAGING_SERVICE_SID")) form.set("MessagingServiceSid", env("TWILIO_MESSAGING_SERVICE_SID")); else form.set("From", env("TWILIO_FROM_NUMBER"));
        const sid = env("TWILIO_ACCOUNT_SID");
        const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
          method: "POST",
          headers: { Authorization: "Basic " + Buffer.from(`${sid}:${env("TWILIO_AUTH_TOKEN")}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
          body: form,
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw httpError(502, j.message || "Twilio refused the text");
        patch = { status: "sent", providerId: j.sid, phoneE164: to };
      }
    }
  } catch (e) {
    patch = { status: "failed", error: e.message };
  }
  const data = { ...m, ...patch, sentAtIso: new Date().toISOString() };
  await sb.from("items").update({ data, updated_at: new Date().toISOString(), updated_by: user.id }).eq("workspace_id", workspaceId).eq("kind", "msg").eq("id", msgId);
  send(res, patch.status === "failed" ? 502 : 200, { status: patch.status, test: !!patch.test, error: patch.error });
});
