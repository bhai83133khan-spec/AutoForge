# OpenAI checkpoint reviewer setup

The checkpoint reviewer is disabled by default to prevent recurring API charges.

## Required Cloudflare Worker configuration

Set these in the Cloudflare Worker dashboard for `autoforge-agent-core`:

- Secret: `OPENAI_API_KEY` (the OpenAI API key; do not commit it)
- Variable: `OPENAI_CHECKPOINT_REVIEW_ENABLED` = `true` (opt-in; causes a model call during each 5-minute heartbeat)
- Variable: `OPENAI_CHECKPOINT_MODEL` = `gpt-4.1-mini` (optional; defaults to this model)

The `OPENAI_API_KEY` secret added to GitHub repository Actions secrets is not automatically available to the Cloudflare Worker. Configure the Worker secret separately in Cloudflare, or configure a trusted deployment workflow to transfer it securely.

## Cost and behavior

- When enabled, the scheduled 5-minute checkpoint calls the OpenAI API and sends a short AI review with the reminder.
- This can generate recurring API charges. Keep the flag `false` until you're ready to enable it.
- When disabled or the key is missing, AutoForge sends the regular reminder only.
- The reviewer only receives a compact task queue snapshot; it does not independently inspect GitHub, deploy code, or execute actions.
- It fails closed: API errors are logged and the checkpoint reminder continues without AI review.
