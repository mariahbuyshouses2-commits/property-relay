# Property Relay: going live

About 30 minutes for the first three steps. Texting needs one more step (Twilio), which has a few days of carrier approval. Until then the app works fully, and texts run in **test mode** (marked sent, never delivered).

You paste every key into Vercel yourself. Never commit keys to the repo.

## 1. Supabase (database + sign-in)

1. Create a free project at https://supabase.com/dashboard.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and run it.
3. **Authentication → URL Configuration**: set *Site URL* to your Vercel URL (for example `https://property-relay.vercel.app`) and add the same URL under *Redirect URLs*. You can come back to this after step 2.
4. **Project Settings → API**: copy the *Project URL*, the *anon public* key and the *service_role* key for step 2.

Optional: under **Authentication → Providers → Email**, keep magic links on. To stop strangers creating accounts, turn off "Allow new users to sign up" after you and Julian have signed in once.

## 2. Vercel (hosting)

1. At https://vercel.com/new, import the GitHub repo `property-relay`. Framework preset: **Other**. No build command needed.
2. Under **Settings → Environment Variables**, add:

| Name | Value | Needed for |
|---|---|---|
| `SUPABASE_URL` | Supabase Project URL | required |
| `SUPABASE_ANON_KEY` | Supabase anon public key | required |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key (secret) | required |
| `PUBLIC_URL` | your Vercel URL, no trailing slash | texts (reply webhook) |
| `TIME_ZONE` | `America/New_York` (default) | optional |
| `ANTHROPIC_API_KEY` | from https://console.anthropic.com | AI drafts |
| `TWILIO_ACCOUNT_SID` | Twilio console | live texts |
| `TWILIO_AUTH_TOKEN` | Twilio console (secret) | live texts |
| `TWILIO_MESSAGING_SERVICE_SID` | `MG...` (preferred) or use `TWILIO_FROM_NUMBER` `+1614...` | live texts |
| `RESEND_API_KEY` | from https://resend.com | live email |
| `EMAIL_FROM` | e.g. `Property Relay <relay@yourdomain.com>` (verified domain) | live email |
| `EMAIL_REPLY_TO` | your own inbox | optional |
| `DEFAULT_WORKSPACE_ID` | your workspace id (see below) | texts from unknown numbers |

3. Redeploy after adding variables (Deployments → ⋯ → Redeploy).
4. Open the site, sign in with your email, click the link in the email. Your workspace is created on first sign-in. Use **Load sample data** to start from the demo data, or add your own.

Anything you leave out simply turns that feature into test mode; the app still runs.

## 3. Invite Julian

Sidebar → **Team and settings** → Invite, enter Julian's email. Send Julian the site URL. When Julian signs in with that email, they join your workspace and see the same deals live.

To find your workspace id for `DEFAULT_WORKSPACE_ID`: Supabase → Table Editor → `workspaces`.

## 4. Twilio (real texts)

1. Create an account at https://www.twilio.com and buy a local number (about $1.15/month).
2. US business texting needs **A2P 10DLC** registration: Console → Messaging → Regulatory Compliance → A2P 10DLC. Register a brand (sole proprietor works for one person) and a campaign ("customer care / real estate updates"). Approval usually takes a few days, and texts are blocked until then.
3. Create a **Messaging Service**, add your number to it, and attach the approved campaign. Use its `MG...` id as `TWILIO_MESSAGING_SERVICE_SID`.
4. In the Messaging Service (or the number) → *Incoming messages* → webhook URL: `https://YOUR-VERCEL-URL/api/twilio-inbound` (HTTP POST). Replies to a sent text then bring that task back to **Needs you**. Texts from new numbers land in the inbox.

## What is not live yet

- Email replies are not captured; replies come back by text only.
- Renter applications are entered by the team, not through a public link.
