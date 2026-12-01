# Postwise

**Postwise turns what you actually did into LinkedIn posts in your own voice. Every claim gets checked against your sources, and nothing goes out until you approve it.**

You add sources: GitHub repos, your résumé or notes, links. Postwise breaks them into **facts with evidence**, writes drafts that cite those facts, rotates topics and formats so you don't repeat yourself, and runs every draft through a **fact-check gate**. After you approve a draft you can publish it now, schedule it (capped per day), or copy-paste it yourself.

> Status: pre-launch. Runs locally without any credentials (preview mode). Not deployed.

## Principles (non-negotiable)

1. **Official OAuth only.** We only use LinkedIn's documented OAuth 2.0 / OpenID Connect and the official `/rest/posts` and `/rest/images` endpoints with the `w_member_social` scope. **No scraping, browser automation, password collection, auto-DMs, auto-comments, auto-likes or bulk invites. None of that exists anywhere in this codebase.**
2. **A human approves every post.** A draft can only be published or scheduled after you approve it, and approval needs a fact-check *pass* **and** a profile check of *aligned*. Editing the text resets approval. The database enforces this with triggers, not just the UI.
3. **No made-up facts.** Numbers, dates, names and metrics must trace back to one of your source facts. Deterministic checks block invented metrics even if the LLM says the draft is fine.
4. **Conservative safety.** There's a daily cap (1/day by default, at most 3), a kill switch (a 401/403 or two failures in a row pauses everything), an audit log of the exact text and time of every post, and copy-paste mode as the fallback.
5. **Your data is yours.** You can export everything as JSON, delete your account (which also revokes the LinkedIn token), store tokens AES-256-GCM encrypted, and pasted comments are purged after 48h.

## Features

| Area | What you get |
| --- | --- |
| Onboarding | Consent, **LinkedIn profile import** (data export .zip/CSVs or paste), pillars, timezone, daily cap, banned words, voice samples → **style card** |
| Profile check | Every draft is checked against your imported headline, About, usual topics and past posts → **aligned / off-topic / off-tone** with a reason (OpenAI, or an offline heuristic) |
| Sources | GitHub repo import (public API), PDF/text résumé upload, notes, links → `source_facts` with evidence + embeddings |
| Draft from a topic | Name one topic → web research (OpenAI Responses API `web_search`) → 3–6 findings saved with their links → 2 variants about that topic only; sources listed on the draft page; same profile check + fact-check gates |
| Drafts | Generated from facts with `[F#]` citations; rotation rules (14-day topic memory, cosine ≥ 0.85 blocked, ≤ 2 per format in 7 days, no repeated pillar+format back-to-back); A/B hook variants; edit history |
| Fact-check | Claim extraction → evidence match → verdicts (supported / unsupported / contradicted) + deterministic overrides; review UI to fix, cite or remove claims |
| LinkedIn | Connect (w_member_social), publish now, image upload, encrypted tokens, reconnect reminders at day 50/57 |
| Scheduler | Supabase `pg_cron` → `/api/publish-due` every minute, daily cap, kill switch, audit log, copy-paste mode |
| Analytics | Manual stats check-in (+24h etc.), best-time suggestions from *your* data, weekly report + PNG card |
| Co-pilot | Paste in comments → classify + draft replies (copy only); outreach drafts for people *you* pick (copy only, never sent) |
| Billing | Paystack subscriptions (Free / Creator / Pro), plan limits, manage link. `FREE_BETA=true` switches everyone to a free beta plan with fair-use caps (no Paystack needed) |
| Account | Consent record, JSON export, delete account |
| Interface ("Proof Press") | Light and dark themes (follows your device, toggle in the top bar or Settings → Appearance), Ctrl/⌘+K command palette, draft workbench with inline claim highlights + live LinkedIn preview (desktop/mobile, "…see more" fold), gate stepper (profile check → fact-check → approve), drag-to-reschedule calendar with undo, Today dashboard with streak heatmap and charts from your logged stats, keyboard shortcuts on the draft page (A approve, R re-check, J/K next/previous), toasts with undo for reject/delete. Animations are plain CSS and switch off under `prefers-reduced-motion`. |
| CM analytics | Community Management API snapshots (+1h/+3h/+24h) behind `FEATURE_CM_ANALYTICS=false` (off by default) |

Stack: Next.js 16 (App Router), TypeScript, Tailwind 4, Supabase (Postgres + Auth + Storage + pg_cron + pgvector), OpenAI (optional), Paystack, Vitest + PGlite for tests. UI libraries: `lucide-react` (icons), `cmdk` (command palette), `@dnd-kit/core` + `@dnd-kit/utilities` (calendar drag and drop, keyboard accessible).

---

## Run it locally on Windows (PowerShell)

Prerequisites: [Node.js 22+](https://nodejs.org) and [Git](https://git-scm.com/download/win).

```powershell
git clone https://github.com/SammyCodes1/postwise.git
cd postwise
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000. With an empty `.env.local` the app runs in **preview mode**: the landing page, login and dashboard all render, and every feature that needs a key shows a "not configured" note instead of crashing.

Useful commands:

```powershell
npm run lint        # ESLint
npm test            # Vitest: fact-check, rotation, RLS (in-memory Postgres via PGlite), units
npm run typecheck   # tsc --noEmit
npm run build       # production build
```

---

## Full setup (real accounts)

### 1. Supabase project

1. Create a project at https://supabase.com/dashboard → **New project**. Pick a region close to your users and save the database password in your password manager.
2. **Project Settings → API**: copy the **Project URL**, the **anon / publishable key** and the **service_role / secret key** into `.env.local`:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   ```
3. **Database → Extensions**: enable `vector`, `pg_cron`, `pg_net` and `supabase_vault`. The migrations also try to enable them.
4. **Authentication → URL Configuration**: Site URL `http://localhost:3000` (later your real domain). Redirect URLs: `http://localhost:3000/auth/callback` (plus `https://<your-domain>/auth/callback` later).
5. **Authentication → Providers → Email**: enabled (magic link).

### 2. Run the migrations

Use the Supabase CLI (no global install needed):

```powershell
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

`db push` applies `supabase/migrations/*` in order:

| File | Contents |
| --- | --- |
| `20261130000001_init_schema.sql` | All tables (profiles, connections, voice, sources/facts, pillars, formats, drafts, claims, publications, stats, co-pilot, reports, rotation log, safety events, subscriptions, audit log, LLM usage) |
| `20261130000002_rls_policies.sql` | RLS on every user table, column-level grants, the draft state machine and audit triggers, RPCs |
| `20261130000003_seed_formats.sql` | Global post formats |
| `20261130000004_storage.sql` | Private `sources` and `media` buckets with owner-only policies |
| `20261130000005_scheduler_cron.sql` | `pg_cron` jobs that call the app (publish-due every minute, daily housekeeping) |
| `20261201000001_linkedin_profile_alignment.sql` | `linkedin_profiles` (owner-only RLS), draft profile-check columns, updated draft trigger (approve needs fact-check pass + profile aligned; edits clear both) |
| `20261201000002_topic_research.sql` | `research` sources and `finding` facts (URL required, server-written only), `drafts.research_source_id` (own sources only), `research` usage kind |

Then tell the scheduler where the app lives. Run this in **SQL Editor**, using your real deployed URL and the same value as `CRON_SECRET`:

```sql
select vault.create_secret('https://YOUR-APP-DOMAIN', 'postwise_app_url');
select vault.create_secret('PASTE-THE-SAME-VALUE-AS-CRON_SECRET', 'postwise_cron_secret');
```

If those secrets are missing the cron jobs do nothing, which is the safe default.

> Alternative without the CLI: paste each migration file into **SQL Editor**, in order, and run it.

### 3. LinkedIn developer app

1. Go to https://www.linkedin.com/developers/apps → **Create app**. You need a LinkedIn Company Page to associate it with; a simple page for Postwise is fine.
2. **Products** tab: request **Sign In with LinkedIn using OpenID Connect** and **Share on LinkedIn**. Both are self-serve.
3. **Auth** tab → **Authorized redirect URLs**: add **both** of these:
   ```
   https://<project-ref>.supabase.co/auth/v1/callback
   http://localhost:3000/api/linkedin/callback
   ```
   Later, also add `https://<your-domain>/api/linkedin/callback`.
4. Copy the **Client ID** and **Primary Client Secret**:
   - **Login:** Supabase → Authentication → Providers → **LinkedIn (OIDC)** → enable, paste the Client ID and Secret.
   - **Publishing connection:** in `.env.local`:
     ```
     LINKEDIN_CLIENT_ID=...
     LINKEDIN_CLIENT_SECRET=...
     LINKEDIN_API_VERSION=202611
     ```

Login asks for `openid profile email`. The separate "Connect LinkedIn" button in Settings asks for `openid profile w_member_social` and nothing more. Tokens last about 60 days; Postwise reminds users on day 50 and day 57.

The Community Management API (analytics) needs a **separate** app with its own approval. Leave `FEATURE_CM_ANALYTICS=false` until LinkedIn approves it.

### 4. Other keys

Generate the encryption key and cron secret in PowerShell:

```powershell
# TOKEN_ENCRYPTION_KEY (32 random bytes, base64)
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
# CRON_SECRET (long random hex string)
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString("x2") }) -join ""
```

| Variable | Where it comes from | Required? |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` locally, your domain in prod | yes |
| `TOKEN_ENCRYPTION_KEY` | command above | for LinkedIn connect |
| `CRON_SECRET` | command above; also stored in Vault (step 2) | for scheduler |
| `OPENAI_API_KEY` | https://platform.openai.com/api-keys (see step 5 below) | optional; offline heuristics otherwise |
| `OPENAI_MODEL` / `OPENAI_MODEL_STRONG` / `OPENAI_EMBED_MODEL` | defaults: `gpt-6-luna`, same as `OPENAI_MODEL`, `text-embedding-3-small` | optional |
| `OPENAI_RESEARCH_MODEL` | default `gpt-6-luna`; any model that supports the Responses API `web_search` tool | optional (topic research) |
| `GITHUB_TOKEN` | fine-grained token, public repos read-only | optional (higher rate limit) |
| `PAYSTACK_SECRET_KEY` | Paystack → Settings → API Keys & Webhooks (use `sk_test_...` first) | for billing |
| `PAYSTACK_PLAN_CREATOR` / `PAYSTACK_PLAN_PRO` | Paystack → Products → Plans → create monthly plans → copy `PLN_...` codes | for billing |
| `RESEND_API_KEY` / `EMAIL_FROM` | https://resend.com (verified domain) | optional (reminder and report emails) |
| `FEATURE_CM_ANALYTICS` / `LINKEDIN_CM_CLIENT_*` | separate CM app, once approved | optional, off |
| `FREE_BETA` | `true` = everyone gets the free beta plan (everything unlocked, fair-use caps: 1 post/day, 5 research runs/week, 100 AI calls/week, 30 co-pilot/month); Paystack upgrades hidden. Unset or `false` = normal Free/Creator/Pro + Paystack | optional, off unless `true` |

### 5. OpenAI (optional)

Without a key everything still works with offline heuristics (style card, claim checks, topics, profile check, comment labels). AI drafting, **topic research**, screenshot reading and AI replies need a key. Without a key, "Draft from a topic" says research needs a key. It never makes facts up.

Topic research uses the Responses API with the hosted `web_search` tool. Web search is billed per tool call on top of tokens, so research runs are capped per plan (Free 2, Creator 20, Pro 60 a week).

1. Sign in at https://platform.openai.com → **Settings → Billing**: add a payment method and a small monthly budget limit (e.g. $10).
2. **API keys** (https://platform.openai.com/api-keys) → **Create new secret key** → name it `postwise` → copy it once.
3. Add it to `.env.local` (PowerShell, from the project folder):

   ```powershell
   notepad .env.local
   # set:  OPENAI_API_KEY=sk-...   (leave OPENAI_MODEL / OPENAI_RESEARCH_MODEL at gpt-6-luna unless you want another model)
   ```
4. Restart `npm run dev`. **Settings → Server configuration** should show OpenAI as configured.

OpenAI doesn't use API data for training by default. Never put the key in a `NEXT_PUBLIC_` variable.

### LinkedIn profile import (in the app)

LinkedIn sign-in (OIDC) only shares your name, photo and email, not your headline or About. Postwise needs those to check drafts fit you, so **drafts can't be approved until you import your profile**:

- **Option A (export):** LinkedIn → **Me → Settings & Privacy → Data privacy → Get a copy of your data** → choose Profile and Shares → download the archive when LinkedIn emails you → upload the `.zip` (or just `Profile.csv` and `Shares.csv`) on **Voice & pillars**, **Onboarding** or **Settings**.
- **Option B (paste):** type or paste your headline, About and a few recent posts.

Postwise reads only Headline, Summary and the text of your own past posts, then works out your usual topics (OpenAI, or keyword frequency offline).

### 6. Paystack

1. Create two monthly plans (Products → Plans): **Creator** and **Pro**. Put their plan codes in `.env.local`.
2. Settings → API Keys & Webhooks → **Webhook URL**: `https://<your-domain>/api/paystack/webhook`. Webhooks need a public URL, so billing can't be tested end-to-end on localhost without a tunnel.
3. Postwise checks every webhook against the `x-paystack-signature` HMAC-SHA512 and ignores anything that fails.

### 7. Deploying (later)

This hasn't been deployed yet. When it is: set every env var on the host, add the production redirect URLs (Supabase and LinkedIn), set the two Vault secrets to the production URL, and point the Paystack webhook at production.

---

## Project layout

```
src/app/            routes: landing, login, auth callbacks, dashboard/*, api/*
src/lib/            pure logic (fact-check, rotation, plans, safety, time, linkedin, paystack)
src/lib/services/   server-side workflows (drafts, publish, sources, voice, reports...)
supabase/migrations SQL schema, RLS, storage, cron
tests/              vitest suites (tests/db uses PGlite + pgvector to exercise RLS)
```

## Security notes

- Never commit `.env.local`. `.gitignore` excludes `.env*` except `.env.example`.
- The service-role key is only used server-side (cron, webhooks, token storage, account deletion).
- Users can't read token columns (column grants) or change their own plan, fact-check verdict or published state (triggers).

## License

[MIT](LICENSE) © 2026 SammyCodes1
