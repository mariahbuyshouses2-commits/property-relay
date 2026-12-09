# Property Relay

Real estate operations app for agents and landlords: pre-listing leads, deals with follow-ups and deadlines, contractor work orders through payment, a calendar, and the property map. Texts go out through Twilio, email through Resend, and Claude drafts messages.

- `public/`: the web app (static, no build step)
- `api/`: Vercel serverless functions: `config`, `send`, `draft`, `twilio-inbound`
- `supabase/schema.sql`: database tables, row-level security, realtime

Setup: see [SETUP.md](SETUP.md).

Local run: `npx vercel dev` with the variables from SETUP.md in `.env.local`.
