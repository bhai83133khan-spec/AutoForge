// Backlog prioritization, persistence and the verified-completion rule.

export const TASK_STATUS = ["pending", "in_progress", "blocked", "done", "cancelled"];

export function isValidTaskStatus(status) {
  return TASK_STATUS.includes(status);
}

/** Impact classes feed the priority score. Higher = more important. */
const KIND_IMPACT = {
  failing_ci: 95,
  security: 90,
  broken_build: 85,
  issue: 70,
  missing_tests: 60,
  feature: 55,
  todo: 40,
  docs: 30,
  resource: 20
};

export function priorityFor(finding) {
  const impact = KIND_IMPACT[finding.kind] ?? 35;
  const risk = Math.min(20, Math.max(0, Number(finding.risk) || 0));
  const dependency = Math.min(15, Math.max(0, Number(finding.dependency) || 0));
  const score = impact + risk + dependency;
  return Math.max(1, Math.min(100, score));
}

/** Sorts by priority desc, then oldest first so nothing starves. */
export function prioritize(tasks) {
  // Normalize comparison values so malformed rows cannot produce NaN ordering.
  // Stable input order is the final tie-breaker for deterministic selection.
  return (tasks || []).map((task, index) => ({ task, index })).sort((a, b) => {
    const priorityA = Number(a.task && a.task.priority) || 0;
    const priorityB = Number(b.task && b.task.priority) || 0;
    const createdA = Number(a.task && a.task.created_at) || 0;
    const createdB = Number(b.task && b.task.created_at) || 0;
    return (priorityB - priorityA) || (createdA - createdB) || (a.index - b.index);
  }).map(({ task }) => task);
}

/** Returns the highest-priority pending task, or null when none is eligible. */
export function selectNextTask(tasks) {
  return prioritize((tasks || []).filter((task) => task && task.status === "pending"))[0] || null;
}

export function normalizeTask(input, now) {
  const status = isValidTaskStatus(input.status) ? input.status : "pending";
  return {
    id: String(input.id || ""),
    repo: String(input.repo || ""),
    kind: String(input.kind || "todo"),
    title: String(input.title || "").slice(0, 300),
    detail: String(input.detail || "").slice(0, 2000),
    priority: priorityFor(input),
    status,
    blocked_reason: String(input.blocked_reason || ""),
    branch: String(input.branch || ""),
    pr_url: String(input.pr_url || ""),
    created_at: Number(input.created_at) || now,
    updated_at: Number(input.updated_at) || now,
    completed_at: input.completed_at ?? null
  };
}

/**
 * The 100% rule. overallVerified is true only when every gate passes:
 * no actionable backlog, tests green, CI green, review done, changes
 * pushed or a PR opened, and deployment verified when required.
 * Estimated progress never sets the flag.
 */
export function completionReport(project, tasks) {
  const list = tasks || [];
  const actionable = list.filter((t) => t.status === "pending" || t.status === "in_progress");
  const blocked = list.filter((t) => t.status === "blocked");
  const openIssues = list.filter((t) => t.kind === "issue" && t.status !== "done" && t.status !== "cancelled");
  const todos = list.filter((t) => t.kind === "todo" && t.status !== "done" && t.status !== "cancelled");

  const backlogClear = actionable.length === 0 && blocked.length === 0 && openIssues.length === 0;
  const testsGreen = project.tests_status === "passing";
  const ciGreen = project.ci_status === "success";
  const reviewDone = project.review_status === "completed";
  const changesDelivered = project.delivery_status === "pushed" || project.delivery_status === "pr-open";
  const deploymentOk = project.deployment_status === "verified" || project.deployment_status === "not-required";

  const gates = { backlogClear, testsGreen, ciGreen, reviewDone, changesDelivered, deploymentOk };
  const overallVerified = Object.values(gates).every(Boolean);

  const parts = [
    actionable.length === 0 && blocked.length === 0 ? 100 : Math.round(100 * todos.length / Math.max(1, todos.length + actionable.length + blocked.length)),
    testsGreen ? 100 : 0,
    ciGreen ? 100 : 0,
    reviewDone ? 100 : 0,
    changesDelivered ? 100 : 0
  ];
  const percent = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);

  return {
    repo: project.repo,
    codeCompletion: percent,
    tests: project.tests_status,
    ci: project.ci_status,
    deployment: project.deployment_status,
    review: project.review_status || "pending",
    delivery: project.delivery_status || "none",
    openBacklog: actionable.length,
    blockedCount: blocked.length,
    blockers: blocked.map((t) => t.title + ": " + (t.blocked_reason || "unspecified")),
    gates,
    overallVerified,
    percent
  };
}

export function formatProgress(report) {
  const yn = (v) => (v ? "PASS" : "FAIL");
  return [
    "Verified completion — " + report.repo,
    "Code completion: " + report.percent + "% (estimate)",
    "Tests: " + String(report.tests).toUpperCase(),
    "CI: " + String(report.ci).toUpperCase(),
    "Deployment: " + String(report.deployment).toUpperCase(),
    "Review: " + String(report.review).toUpperCase(),
    "Delivery: " + String(report.delivery).toUpperCase(),
    "Open backlog: " + report.openBacklog + " • Blocked: " + report.blockedCount,
    "Gates: backlog " + yn(report.gates.backlogClear) + " • tests " + yn(report.gates.testsGreen) +
      " • ci " + yn(report.gates.ciGreen) + " • review " + yn(report.gates.reviewDone) +
      " • delivery " + yn(report.gates.changesDelivered) + " • deploy " + yn(report.gates.deploymentOk),
    "OVERALL VERIFIED 100%: " + (report.overallVerified ? "YES" : "NO — estimated progress never counts"),
    ...(report.blockers.length ? ["Blockers:", ...report.blockers.map((b) => "• " + b)] : [])
  ].join("\n");
}

// ---- D1 persistence ----

export async function engineStateGet(env, key, fallback = "") {
  const row = await env.DB.prepare("SELECT value FROM engine_state WHERE key=?").bind(key).first();
  return row ? row.value : fallback;
}

export async function engineStateSet(env, key, value) {
  await env.DB.prepare("INSERT INTO engine_state(key,value,updated_at) VALUES(?,?,?) " +
    "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at")
    .bind(key, String(value), Date.now()).run();
}

export async function loadBacklog(env, repo) {
  const rows = await env.DB.prepare("SELECT * FROM backlog_tasks WHERE repo=?").bind(repo).all();
  return prioritize(rows.results || []);
}

export async function upsertBacklogTask(env, task) {
  const now = Date.now();
  const normalized = normalizeTask({ ...task, updated_at: now }, now);
  await env.DB.prepare(
    "INSERT INTO backlog_tasks(id,repo,kind,title,detail,priority,status,blocked_reason,branch,pr_url,created_at,updated_at,completed_at) " +
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) " +
    "ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,detail=excluded.detail," +
    "priority=excluded.priority,status=excluded.status,blocked_reason=excluded.blocked_reason," +
    "branch=excluded.branch,pr_url=excluded.pr_url,updated_at=excluded.updated_at,completed_at=excluded.completed_at"
  ).bind(
    normalized.id, normalized.repo, normalized.kind, normalized.title, normalized.detail,
    normalized.priority, normalized.status, normalized.blocked_reason, normalized.branch,
    normalized.pr_url, normalized.created_at, normalized.updated_at, normalized.completed_at
  ).run();
  return normalized;
}

export async function setTaskStatus(env, id, status, extra = {}) {
  if (!isValidTaskStatus(status)) throw new Error("Invalid task status: " + String(status));
  const now = Date.now();
  const completedAt = status === "done" ? now : null;
  await env.DB.prepare(
    "UPDATE backlog_tasks SET status=?, blocked_reason=?, branch=?, pr_url=?, updated_at=?, " +
    "completed_at=CASE WHEN ?='done' THEN ? ELSE completed_at END WHERE id=?"
  ).bind(
    status, String(extra.blocked_reason ?? ""), String(extra.branch ?? ""),
    String(extra.pr_url ?? ""), now, status, completedAt, id
  ).run();
}

export async function recordAgentRun(env, run) {
  await env.DB.prepare(
    "INSERT INTO agent_runs(task_id,repo,agent,provider,outcome,message,created_at) VALUES(?,?,?,?,?,?,?)"
  ).bind(
    String(run.task_id || ""), String(run.repo || ""), String(run.agent || ""),
    String(run.provider || ""), String(run.outcome || ""),
    String(run.message || "").slice(0, 1000), Date.now()
  ).run();
}
