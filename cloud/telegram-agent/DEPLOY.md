# Deploy AutoForge Agent Core

This Worker is a separate cloud backend. It does not replace the existing Telegram echo webhook until the owner explicitly switches Telegram's webhook after verifying the deployment.

## Prerequisites

- Cloudflare account and Wrangler login
- Telegram bot token and numeric owner Telegram user ID
- D1 database
- Gemini API key (recommended for grounded web research)
- Optional Tavily search key
- Optional GitHub token (public repository read-only calls also work without it)

## 1. Run checks and deployment preflight

From this directory:

```sh
npm run check
npm test
npm run preflight
```

The preflight blocks deploy/migration commands until the real D1 ID is configured and all expected migration files exist. Wrangler's `secrets.required` declaration separately validates required Telegram secrets during deployment; preflight never reads secret values.

## 2. Create D1 database

```sh
npx wrangler login
npx wrangler d1 create autoforge-task
```

Copy the returned database ID into `wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`. Do not commit account tokens.

## 3. Apply schema

```sh
npx wrangler d1 migrations apply autoforge-task --remote
```

## 4. Set secrets

Run these one at a time; Wrangler prompts for each secret value:

```sh
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put OWNER_CHAT_ID
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put GEMINI_API_KEY
```

Optional AI, search and GitHub integration:

```sh
npx wrangler secret put OPENROUTER_API_KEY
npx wrangler secret put TAVILY_API_KEY
npx wrangler secret put GITHUB_TOKEN
```

- AI provider fallback order is Gemini, OpenRouter, then Cloudflare Workers AI. Gemini provides Google Search grounding on research steps when its key and API are available.
- OpenRouter uses `OPENROUTER_MODEL` (default `openrouter/free`), which routes to currently available free models; free capacity is rate-limited and may be unavailable. Set `OPENROUTER_API_KEY` in Worker runtime secrets to enable it.
- Workers AI binding is configured as `AI` and serves as the last fallback model.
- Tavily is used for explicit web-search excerpts when configured. OpenRouter and Workers AI do not independently provide live web sources in this implementation.
- GitHub integration includes read-only repository/status commands and an explicitly invoked `/github issue TITLE | DETAILS` command that creates an issue in the configured repository. Issue creation requires `GITHUB_TOKEN` with Issues write permission; AutoForge does not create issues autonomously without this explicit owner command.

Never put secret values in this repository, Telegram logs, or chat screenshots.

## 5. GitHub Actions cloud deployment (manual)

The repository includes a **Cloud Agent Deploy** workflow at `.github/workflows/cloud-agent-deploy.yml`. It reuses the owner's existing `autoforge-task` database (singular) when found, falls back to the legacy `autoforge-tasks` name, and creates the singular database if neither exists. It patches the selected D1 name and ID on the runner only, applies migrations, bootstraps the separate Worker, sets runtime secrets, deploys it, and verifies `/health`. It **does not switch the Telegram webhook**.

Important: **GitHub Agent secrets are separate from GitHub Actions secrets**. Values saved under Settings → Secrets and variables → Agents are not available to Actions. Add the following under Settings → Secrets and variables → Actions:

Required:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `TELEGRAM_BOT_TOKEN`
- `OWNER_CHAT_ID`
- `TELEGRAM_WEBHOOK_SECRET`

Optional:
- `GEMINI_API_KEY`
- `OPENROUTER_API_KEY`
- `TAVILY_API_KEY`
- `AUTOFORGE_GITHUB_TOKEN` (fine-grained token with Contents read and Issues write if you want the explicit issue-creation command)

The Cloudflare token should have account-scoped D1 Read/Write, Workers Scripts Write, Workers Secrets Write, Workers AI Read, and Workers Metadata Read permissions. Use the account ID from Cloudflare's dashboard. Do not print token values.

To run the deploy: GitHub → Actions → **Cloud Agent Deploy** → Run workflow → enable the confirmation checkbox. The workflow patches the D1 ID and account ID only on the runner; it does not commit them to the repository. It applies migrations before deployment, then checks that the live Worker reports `status: ready` and `d1: ok`. If a required Actions secret is missing or Cloudflare access is insufficient, it stops with an explicit blocker.

After a successful health check, review the live Worker before manually switching Telegram's webhook using the instructions in section 8 below.

CI also checks Worker syntax, the deployment workflow YAML, a Wrangler bundling dry-run (using a temporary dummy D1 UUID), and the unit tests. The dry-run never deploys or changes Cloudflare resources.

## 6. Deploy separate Worker

```sh
npx wrangler deploy
```

The Worker name in Wrangler config is `autoforge-agent-core`. Keep the existing echo Worker untouched until the new backend's health check and webhook tests are verified.

## 7. Health check

Open:

```
https://autoforge-agent-core.<your-workers-subdomain>.workers.dev/health
```

Expected JSON includes service name, mode `telegram-only`, configuration-presence flags and readiness. `status: ready` requires a reachable D1 binding plus Telegram token, owner ID, and webhook secret. Missing config or D1 health returns `status: degraded`. It never returns secret values.

## 8. Switch Telegram webhook (only after verification)

Set environment variables in your shell without committing them:

```sh
export TELEGRAM_BOT_TOKEN='your-token'
export TELEGRAM_WEBHOOK_SECRET='your-secret'
export WORKER_HOST='autoforge-agent-core.your-subdomain.workers.dev'
curl -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  -d "url=https://${WORKER_HOST}/telegram/webhook" \
  -d "secret_token=${TELEGRAM_WEBHOOK_SECRET}"
```

**Switching webhook replaces the bot's current webhook.** Save the existing webhook URL first so you can restore it if necessary.

## 9. Smoke test

- Send `/start`
- Send `/status`
- Send `/task Write a short plan for improving AutoForge`
- Send `/tasks` and `/logs`
- Try `/research Cloudflare Workers D1 task queue` after Gemini or Tavily is configured
- Try `/github`

## 10. Known limitations in this initial implementation

- Task steps are sequential; no independent parallel agents.
- AI can research and produce analysis/code suggestions but does not yet execute arbitrary GitHub writes or external side effects.
- Live research requires Gemini Google Search grounding or Tavily configuration; Cloudflare AI alone is not live web search.
- The Worker processes one queued task per cron tick, with a D1 lock and stale-task recovery.
- Deployment and Telegram webhook switch have not been performed by this repository automation.

## 11. Automatic retry and recovery

Migration `0002_auto_retry.sql` adds durable retry scheduling. Migration `0003_task_checkpoints.sql` adds durable step checkpoints and resume support. Tasks default to three total attempts. Failed executions are re-queued with exponential backoff (30s, 60s, 120s; capped at 300s). Stale tasks are automatically queued when attempts remain. The minute Cron Trigger picks tasks whose `next_run_at` is due. Migration `0003_task_checkpoints.sql` stores the execution plan, completed step outputs, source list, and step cursor; recovery resumes at the first uncompleted step, and a task that completed all steps but crashed during final reporting resumes at finalization. Apply all migrations before deploying:

```sh
npx wrangler d1 migrations apply autoforge-task --remote
```


## 12. GitHub read commands

The Telegram owner can use /github for repository/CI status, /github file cloud/telegram-agent/src/index.js to read a text file, /github tree cloud/telegram-agent to list paths, and /github commits to see the latest commits. These are read-only operations. File paths are validated to reject absolute paths and traversal segments. Files are capped in Telegram output.


## 13. Deployment readiness changes (2026-11-27)

- `wrangler.toml` declares required Telegram secrets so Wrangler can reject deploys when they are missing.
- `npm run preflight` checks for a real D1 ID and migration files; `npm run deploy` and `npm run migrate:remote` run this guard first.
- Health endpoint now distinguishes `ready` from `degraded`; a healthy Worker process alone is not considered deployment readiness.
- This repo automation cannot provision Cloudflare resources, enter secret values, or deploy because no Cloudflare account/API credentials are connected. The existing Telegram webhook must remain unchanged until deployment and health checks pass.
