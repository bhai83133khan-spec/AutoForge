# AutoForge — Telegram-only Cloud Agent

AutoForge is being developed as a cloud-hosted autonomous task agent controlled entirely through Telegram. **No Android app or APK is planned.**

## Cloud architecture

Telegram → Cloudflare Worker webhook → durable Cloudflare D1 task queue → planner/worker steps → AI/search services → Telegram results

- **Telegram:** primary control panel, commands, task progress, final results.
- **Cloudflare Worker:** webhook and scheduled queue runner.
- **D1:** persistent task queue, task logs, processed Telegram update IDs, queue lock.
- **Cloudflare Workers AI:** optional/fallback model via the AI binding.
- **Gemini API:** optional planner/reasoner; Google Search grounding for research when configured.
- **Tavily:** optional live web-search fallback when configured.
- **GitHub API:** repository read/status and latest Actions lookup; `/github issue` creates an issue only when the owner explicitly invokes it and a token with Issues write permission is configured.
- **Completion engine:** `src/backlog.js` + migration `0004_completion_engine.sql` add a prioritized backlog, per-project verification gates and an honest completion report that never claims 100% from estimates.

## Commands

- `/start`, `/help`
- `/task <goal>` — create autonomous task
- `/research <topic>` — research task
- `/tasks`, `/status`, `/agent`
- `/backlog [repo]` — prioritized backlog
- `/progress [repo]` — verified completion report (never claims 100% from estimates)
- `/github` — repository and latest CI status
- `/github file PATH` — read a repository file
- `/github tree [PREFIX]` — list repository files
- `/github commits` — latest commits
- `/github issue TITLE | DETAILS` — create an issue (explicit command; requires `GITHUB_TOKEN` with Issues write permission)
- `/logs [TASK-ID]`, `/result [TASK-ID]`, `/view [TASK-ID]`
- `/retry TASK-ID`, `/cancel TASK-ID`
- `/settings`, `/build`

Plain text messages are also treated as tasks.

## Current implementation

See `cloud/telegram-agent` for the cloud Worker, D1 migration, Wrangler configuration and tests. This is an initial task runner: tasks are planned and executed in sequential AI steps, progress/logs are stored, and research sources are attached when returned by configured live-search providers.

The Worker has not been deployed from this repository. Deployment needs Cloudflare credentials, a D1 database ID, and Telegram/AI secrets. The existing echo webhook is preserved; the new `autoforge-agent-core` Worker is intended to be deployed separately first.

## Setup

Follow [Cloud Worker setup](cloud/telegram-agent/DEPLOY.md).

## Security

Secrets must be stored using Cloudflare Worker secrets and must never be committed. The webhook accepts private messages only from the configured owner Telegram ID. Task data is stored in D1.
