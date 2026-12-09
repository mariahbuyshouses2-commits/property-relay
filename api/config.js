import { env, send, smsLive, emailLive, aiLive } from "./_lib.js";

/* Public settings the page needs to start. The anon key is safe to expose: row-level security guards the data. */
export default function handler(req, res) {
  send(res, 200, {
    supabaseUrl: env("SUPABASE_URL"),
    supabaseAnonKey: env("SUPABASE_ANON_KEY"),
    sms: smsLive() ? "live" : "test",
    email: emailLive() ? "live" : "test",
    ai: aiLive(),
    smsNumber: env("TWILIO_FROM_NUMBER"),
  });
}
