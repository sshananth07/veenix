# 11: Deployment

> Start this only when you decide to go live. It needs the Vercel CLI (`npm i -g vercel`) and your own accounts. Nothing here is provisioned yet.
>
> **Updated 2026-12-07** for what was built after this plan was first written: the assistant (VeenBot) and room concepts, WhatsApp, the support desk and the operator console.

**Goal:** the web app and the API on Vercel in Singapore, with MongoDB Atlas, Upstash Redis, Cloudflare R2, an SMTP provider and OpenAI.

**Architecture:** two Vercel projects from the one repo (`apps/web`, `apps/api`), both in region `sin1`. Every service is wired by environment variables only; no code changes.

**Spec:** [../spec.md](../spec.md) §19.

## Constraints to know first
- **Launch decision (2026-12-07): Hobby and Atlas M0, free early access.** The steps below say where Hobby differs. Move to Pro and M10 before charging anyone.
- **Vercel Pro before paying customers.**
  - **Terms:** Hobby is for non-commercial use only.
  - **Timing:** Hobby's cron runs only once a day, so a job runs when the next request arrives after it's due. That is late for task reminders (`assistant.reminder`), the morning summary (`assistant.morning`), email retries and room concepts, and they may not come at all on a quiet day. Pro's per-minute cron runs them on time.
- **Function duration:** jobs run inside the request that started them (`waitUntil`). A high-quality concept render can take up to 5 minutes (`lockMs: 300_000` in `concepts.jobs.ts`), and an assistant turn with documents takes well over a minute. On Pro, set the API project's **Settings → Functions → Max Duration to 800 s**. The default of 300 s cuts off the slowest renders; the job lock then expires and the render is retried and charged again. **On Hobby, 300 s is the ceiling:** most renders fit, the slowest may fail and retry. Watch the OpenAI bill for repeats.
- **Atlas M0 (free)** has no continuous backups. Use **M10 or above** before real customer data goes in (spec §19 backups). **On M0, take your own backup** at least weekly: `mongodump --uri "$MONGODB_URI" --out backups/<date>`, kept off your laptop too. The app needs one Atlas Search index (`search_entries`), so M0 is fine for a trial.
- **Static IPs:** Hobby has none, so Atlas network access needs either the Atlas Vercel integration or `0.0.0.0/0` with a strong database password over TLS. Pro or Enterprise static IPs remove that.
- **Legal pages:** the app has no privacy notice or terms page yet. Add them before inviting customers, including the disclosure that platform operators can open a firm's account ("open in firm"). The Personal Data Protection Act (PDPA) requires a privacy notice.

---

### Task 11.1: Provision the services

- [ ] **MongoDB Atlas.**
  - Create a cluster on AWS `ap-southeast-1` (Singapore), version 8.x, either through the Vercel Marketplace integration (`vercel integration add mongodbatlas`; ⚠ check the slug with `vercel integration discover --category storage`) or directly in Atlas.
  - Create a database user with `readWrite` on the `veenix` database only.
  - Note the connection string as `MONGODB_URI`, with `/veenix?retryWrites=true&w=majority`.
- [ ] **Upstash Redis** through the Vercel Marketplace, in the Singapore region. Use the TLS URL (`rediss://…`) as `REDIS_URL`.
- [ ] **Cloudflare R2.**
  - Create the bucket `veenix-prod` and an API token with Object Read & Write on that bucket only.
  - Set:

    | Variable | Value |
    |---|---|
    | `S3_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` |
    | `S3_REGION` | `auto` |
    | `S3_BUCKET` | `veenix-prod` |
    | `S3_FORCE_PATH_STYLE` | `true` |
    | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | from the token |

  - **Set the bucket's CORS policy in the Cloudflare dashboard** (bucket → Settings → CORS policy). The Object Read & Write token can't set it, so `pnpm storage:init` only logs "Bucket CORS not set". Without the policy every browser upload fails.
    ```json
    [{ "AllowedOrigins": ["https://<web domain>"], "AllowedMethods": ["PUT", "GET"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3000 }]
    ```
- [ ] **Email.**
  - Add an SMTP-capable provider from the Vercel Marketplace (messaging category) and verify your sending domain (SPF and DKIM records).
  - Set `SMTP_URL`, e.g. `smtps://<user>:<password>@<host>:465`, and `MAIL_FROM="Veenix <no-reply@yourdomain.my>"`.
- [ ] **OpenAI** (VeenBot, document reading and room concepts).
  - Create a project key as `OPENAI_API_KEY`.
  - Set a monthly budget limit on the OpenAI project.
  - Without a key, the assistant is switched off and the rest of the app works.
- [ ] **WhatsApp (optional at launch).**
  - Leave the `WHATSAPP_*` variables empty to launch without it; the webhook then answers 503.
  - To turn it on, set the Meta app's webhook to `https://<api domain>/v1/webhooks/whatsapp` with your `WHATSAPP_VERIFY_TOKEN`.
  - The message templates must be approved in Meta before proactive messages work: `morning_summary`, `task_reminder` and `concept_ready` (bodies in `docs/backend/plan/15-copilot-proactive.md` and plan 16).
- [ ] **Uptime monitor** on `https://<api domain>/v1/health`. It returns 503 when a required service is down. Any free monitor (UptimeRobot, Better Stack) will do.

### Task 11.2: Vercel projects and environment variables

- [ ] **API project** (`veenix-api`):
  - Root directory `apps/api`, framework NestJS.
  - Region, build command and cron are in `apps/api/vercel.json` (committed). Vercel runs `src/main.ts` with its `app.listen()` as written (checked 2026-12-07 against Vercel's NestJS docs).
  - **On Hobby the cron schedule must be daily** (`0 0 * * *`), or the deploy is refused. On Pro, change it to `"* * * * *"`.
  - Set Max Duration to 800 s on Pro, or 300 s on Hobby (see Constraints).
  - Env (`apps/api/.env.example` lists every variable), mark every secret as Sensitive:

    | Variable | Production value |
    |---|---|
    | `NODE_ENV` | `production` |
    | `NODE_OPTIONS` | `--experimental-require-module`: Vercel's runtime doesn't `require()` ES modules by default (Node 24 locally does), and `jose` and `@react-pdf/renderer` are ESM-only. Without it the API crashes on start with `ERR_REQUIRE_ESM`. |
    | `WEB_ORIGIN` | `https://<web domain>` |
    | `AUTH_JWKS_URL` | `https://<web domain>/api/auth/jwks` |
    | `AUTH_ISSUER` | `https://<web domain>` |
    | `AUTH_AUDIENCE` | `veenix-api` |
    | `SIGNUP_MODE` | `open` |
    | `LIVE_TICKET_SECRET`, `CRON_SECRET`, `FIELD_ENCRYPTION_KEY` | new random values (`openssl rand -base64 32`) |
    | `MONGODB_URI`, `REDIS_URL`, `S3_*`, `SMTP_URL`, `MAIL_FROM` | from 11.1 |
    | `OPENAI_API_KEY` | from 11.1 |
    | `OPENAI_MODEL` | `gpt-6.1-sol` |
    | `OPS_ALERT_EMAIL` | your email: told when WhatsApp or OpenAI stop serving VeenBot |
    | `APP_VERSION` | the release or commit, recorded on support tickets |
    | `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_NUMBER`, `STT_API_KEY` | empty, or from 11.1 |

- [ ] **Web project** (`veenix-web`):
  - Root directory `apps/web`, framework Next.js. Region and build command are in `apps/web/vercel.json` (committed). The build must build `@veenix/shared` first: the web imports it from `dist`.
  - Env:

    | Variable | Production value |
    |---|---|
    | `BETTER_AUTH_URL` | `https://<web domain>` |
    | `BETTER_AUTH_SECRET` | new random value |
    | `MONGODB_URI`, `REDIS_URL`, `SMTP_URL`, `MAIL_FROM` | same as the API |
    | `API_URL`, `NEXT_PUBLIC_API_URL` | `https://<api domain>` |
    | `STORAGE_ORIGIN` | `https://<account id>.r2.cloudflarestorage.com`, the origin of presigned links. **The build fails without it** (`next.config.mjs`), and images from anywhere else are blocked. |

- [ ] **First deploy and one-time setup.** From your machine, with the production variables pulled into a local file that is never committed:
  ```bash
  vercel env pull apps/api/.env.production.local --environment=production --cwd apps/api
  (cd apps/api && set -a && . ./.env.production.local && set +a && pnpm db:indexes && pnpm storage:init)
  rm apps/api/.env.production.local
  ```
  The search index and search entries are created by the API on startup and on every cron run; nothing to run for them.
- [ ] **Smoke test.**
  - `https://<api domain>/v1/health` returns `{"ok":true}`.
  - Sign up, verify the email, set up MFA and create an organization.
  - Upload a file (proves the R2 CORS policy), generate a PDF and email it.
  - Ask VeenBot a question about a project.
  - Raise a support ticket and see it in the operator console.
  - On Pro: wait two minutes and check that no job is stuck `pending` past its `runAt` (proves the cron). On Hobby: call `/v1/internal/jobs/run` once with `Authorization: Bearer $CRON_SECRET` and check it returns 200.
- [ ] **Before inviting customers:**
  - Go through the release-gate checklist in spec §18. Every box must be ticked. `pnpm audit --prod --audit-level high` was clean on 2026-12-07.
  - The privacy notice and terms (`/privacy`, `/terms`) have their placeholders filled in `apps/web/app/(legal)/company.ts`, a Malay version (the PDPA asks for the notice in Malay and English), and a lawyer's review.
