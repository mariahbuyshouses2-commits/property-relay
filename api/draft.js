import Anthropic from "@anthropic-ai/sdk";
import { handle, readJson, requireMember, send, httpError, aiLive } from "./_lib.js";

/* The agent writes or rewrites a short text or email. A person always sees it before it goes out. */
const SYSTEM = `You write short follow-up messages for a real estate agent and small landlord.
Write as the agent, in first person, friendly and plain. No emojis, no hashtags, no sign-off name.
A text message stays under 320 characters. An email is under 120 words with no subject line.
Ask for one clear thing with a date when it helps. Never invent facts, prices or dates that are not in the context.
Reply with only the message text.`;

export default handle(async (req, res) => {
  if (req.method !== "POST") throw httpError(405, "POST only");
  const { workspaceId, channel, to, context, current, instruction } = await readJson(req);
  await requireMember(req, workspaceId);
  if (!aiLive()) throw httpError(503, "AI drafting is off. Add ANTHROPIC_API_KEY in Vercel.");

  const client = new Anthropic();
  const prompt = [
    `Channel: ${channel === "email" ? "email" : "text message"}`,
    `To: ${String(to || "").slice(0, 200)}`,
    `What this is about: ${String(context || "").slice(0, 2000)}`,
    current ? `Current draft:\n${String(current).slice(0, 2000)}` : "",
    `Task: ${String(instruction || "Write the message.").slice(0, 500)}`,
  ].filter(Boolean).join("\n\n");

  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "low" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "refusal") throw httpError(422, "The agent couldn't write this one. Edit it yourself.");
  const text = response.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
  send(res, 200, { text });
});
