# AutoForge ↔ ChatGPT Collaboration Architecture

## Goal
Build a single Telegram-controlled AutoForge agent that continues cloud execution while requesting ChatGPT help on a schedule or immediately when blocked. ChatGPT provides analysis/research/fixes; AutoForge remains the executor and verifies changes.

## Non-negotiable safety and cost rules
- Free/open-source options are preferred and evaluated first.
- Do not initiate purchases, paid API calls, subscriptions, upgrades, billing changes, or add payment methods without explicit owner approval.
- A resource must be recorded with its name, URL/source, free/paid status, free-tier limits (if known), and reason for use.
- If payment is required, stop only the affected step, save a checkpoint, and notify the owner. Continue independent work that does not require the paid resource.
- Never claim a resource is free without checking its pricing/terms. Unknown pricing is marked **unverified**.

## Collaboration loop
1. AutoForge accepts/queues a project task and saves state in D1.
2. The runner executes the next step and records logs, sources, output, checkpoint, and progress.
3. A checkpoint heartbeat is scheduled every **5 minutes** (configurable, minimum 5 minutes by default).
4. On a blocker, AutoForge sends an urgent assistance request immediately; it does not wait for the next heartbeat.
5. Assistance request includes task/project ID, goal, current step, exact error/log excerpts, relevant file/code context, resource URLs, provider/quota state, attempts already made, and checkpoint.
6. A ChatGPT-capable bridge (when implemented and configured) returns diagnosis, research, proposed patch/instructions, and alternatives.
7. AutoForge applies the returned proposal in a restricted executor, records it, runs checks/tests, and sends outcome back.
8. If failed, another help cycle is allowed with the updated evidence and retry budget. Avoid repeating identical attempts; use exponential backoff and a bounded retry count.
9. A completed task is marked complete only when verification evidence exists. Then queue processing may move to the next authorized project.

## 5-minute heartbeat and urgent event triggers
- Default heartbeat interval: 300 seconds (5 minutes), configurable to 5/10/15/60 minutes.
- Immediate events: blocked/error, free resource exhausted, tests fail after fix, suspected billing requirement, task completion, or owner approval needed.
- Heartbeats must be checkpoint-driven; do not keep duplicate requests for unchanged state.
- The heartbeat is a Cloudflare scheduled Worker invocation, not a continuously awake process.
- IMPORTANT: A scheduled Worker cannot directly wake this ChatGPT conversation. A real ChatGPT bridge/invocation integration must be configured and tested before claiming ChatGPT is automatically responding in background. Until then, AutoForge can create/log assistance requests, but they remain pending.

## Assistance request envelope (proposed)
```json
{
  "schema_version": 1,
  "event": "heartbeat | urgent_blocker | payment_gate | task_completed",
  "task_id": "AF-...",
  "repo": "owner/repo",
  "goal": "...",
  "current_step": "...",
  "progress": 0,
  "checkpoint": {},
  "error": {
    "message": "...",
    "logs": "...",
    "attempts": []
  },
  "resources": [
    {"name": "...", "url": "...", "pricing_status": "free | paid | unknown", "limits": "..."}
  ],
  "constraints": {
    "free_only_until_owner_approval": true,
    "no_payment_actions": true
  },
  "requested_help": ["diagnosis", "research alternatives", "patch proposal"]
}
```

## Bridge response envelope (proposed)
```json
{
  "schema_version": 1,
  "request_id": "...",
  "diagnosis": "...",
  "alternatives": [],
  "patch_or_steps": [],
  "verification_plan": [],
  "payment_gate": {
    "required": false,
    "reason": "",
    "owner_approval_needed": false
  }
}
```

## Implementation phases and acceptance checks
- [ ] **Phase 1 — Durable event/checkpoint plumbing:** store assistance requests and responses in D1; deduplicate event IDs; record resource ledger and payment gates.
- [ ] **Phase 2 — Heartbeat scheduler:** scheduled invocation at 5-minute intervals; only report changed state; prove scheduler runs with logs.
- [ ] **Phase 3 — Urgent blocker dispatch:** trigger on planner/tool/test/resource/payment blockers; save context before dispatch.
- [ ] **Phase 4 — ChatGPT bridge:** implement an authenticated bridge endpoint/connector for actual model invocation or approved ChatGPT task invocation. Keep this separate from Telegram webhook; validate auth, signatures, rate limits, payload size, and redact secrets.
- [ ] **Phase 5 — Reply handling and executor:** validate structured assistance replies; apply code suggestions through bounded/allowlisted executor; never run arbitrary untrusted commands from bridge payload.
- [ ] **Phase 6 — Retry and recovery:** attempt ledger, exponential backoff, maximum attempts, checkpoint resume, prevent loops.
- [ ] **Phase 7 — Resource/payment policy:** resource registry and ledger; classify pricing; payment-required state; owner approval workflow.
- [ ] **Phase 8 — End-to-end validation:** create a test task that deliberately fails a safe test, dispatch assistance, apply a harmless fix, rerun checks, confirm task status and Telegram report. Also prove paid actions are blocked without owner approval.

## Definition of done
The collaboration system is **not complete** until a real 5-minute heartbeat is observed, urgent blocker dispatch is observed, the ChatGPT bridge successfully receives and returns an assistance response, AutoForge applies the response and verifies it, D1 checkpoints persist across restart, and paid actions are demonstrably gated. Documentation or passing unit tests alone do not count as end-to-end completion.
