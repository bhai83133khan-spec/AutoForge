import test from "node:test";
import assert from "node:assert/strict";
import {
  priorityFor,
  prioritize,
  selectNextTask,
  normalizeTask,
  completionReport,
  formatProgress,
  isValidTaskStatus,
  TASK_STATUS
} from "../src/backlog.js";

test("TASK_STATUS covers the durable lifecycle", () => {
  assert.deepEqual(TASK_STATUS, ["pending", "in_progress", "blocked", "done", "cancelled"]);
});

test("isValidTaskStatus rejects unknown lifecycle values", () => {
  for (const status of TASK_STATUS) assert.equal(isValidTaskStatus(status), true);
  assert.equal(isValidTaskStatus("completed"), false);
  assert.equal(isValidTaskStatus(""), false);
  assert.equal(isValidTaskStatus(null), false);
});

test("priorityFor scores impact plus capped risk and dependency", () => {
  assert.equal(priorityFor({ kind: "failing_ci" }), 95);
  assert.equal(priorityFor({ kind: "security", risk: 10, dependency: 5 }), 100);
  assert.equal(priorityFor({ kind: "unknown" }), 35);
  assert.equal(priorityFor({ kind: "docs", risk: 999, dependency: 999 }), 65);
});

test("prioritize sorts by priority desc then oldest first", () => {
  const tasks = prioritize([
    { id: "b", priority: 50, created_at: 200 },
    { id: "a", priority: 50, created_at: 100 },
    { id: "c", priority: 90, created_at: 300 }
  ]);
  assert.deepEqual(tasks.map((t) => t.id), ["c", "a", "b"]);
});

test("prioritize handles malformed numeric fields deterministically", () => {
  const tasks = prioritize([
    { id: "first-invalid", priority: "bad", created_at: "bad" },
    { id: "valid", priority: 20, created_at: 5 },
    { id: "zero", priority: 0, created_at: 0 },
    { id: "same-score-second", priority: "bad", created_at: "bad" }
  ]);
  assert.deepEqual(tasks.map((t) => t.id), ["valid", "first-invalid", "zero", "same-score-second"]);
});

test("normalizeTask clamps fields and defaults status", () => {
  const now = 1000;
  const task = normalizeTask({ id: "x", repo: "r", kind: "issue", title: "t".repeat(400), detail: "d".repeat(3000), status: "bogus", risk: 5 }, now);
  assert.equal(task.title.length, 300);
  assert.equal(task.detail.length, 2000);
  assert.equal(task.status, "pending");
  assert.equal(task.created_at, now);
});

test("completionReport counts all open tasks and completed tasks in estimate", () => {
  const project = { repo: "r", tests_status: "pending", ci_status: "pending", review_status: "pending", delivery_status: "none", deployment_status: "pending" };
  const report = completionReport(project, [
    { status: "done", kind: "todo" },
    { status: "pending", kind: "issue" },
    { status: "blocked", kind: "issue" },
    { status: "cancelled", kind: "todo" }
  ]);
  assert.equal(report.openBacklog, 2);
  assert.equal(report.blockedCount, 1);
  assert.equal(report.gates.backlogClear, false);
  assert.equal(report.codeCompletion, 33);
  assert.equal(report.percent, 7);
});

test("completionReport never marks overall verified unless every gate passes", () => {
  const project = { repo: "r", tests_status: "passing", ci_status: "success", review_status: "completed", delivery_status: "pushed", deployment_status: "not-required" };
  const clear = completionReport(project, []);
  assert.equal(clear.overallVerified, true);
  assert.equal(clear.percent, 100);

  const withTodo = completionReport(project, [{ status: "pending", kind: "todo" }]);
  assert.equal(withTodo.overallVerified, false);
  assert.ok(withTodo.percent < 100);

  const blocked = completionReport(project, [{ status: "blocked", kind: "todo", title: "x", blocked_reason: "need creds" }]);
  assert.equal(blocked.overallVerified, false);
  assert.match(formatProgress(blocked), /need creds/);
});

test("selectNextTask picks the highest-priority pending item and skips non-pending statuses", () => {
  const selected = selectNextTask([
    { id: "blocked-high", status: "blocked", priority: 100, created_at: 1 },
    { id: "done-high", status: "done", priority: 99, created_at: 2 },
    { id: "pending-low", status: "pending", priority: 40, created_at: 3 },
    { id: "pending-old", status: "pending", priority: 70, created_at: 10 },
    { id: "pending-new", status: "pending", priority: 70, created_at: 20 },
    { id: "running", status: "in_progress", priority: 100, created_at: 0 }
  ]);
  assert.equal(selected.id, "pending-old");
});

test("selectNextTask returns null when no pending task is eligible", () => {
  assert.equal(selectNextTask([{ status: "blocked" }, { status: "done" }, { status: "cancelled" }]), null);
  assert.equal(selectNextTask([]), null);
});

test("formatProgress displays code completion estimate instead of overall score", () => {
  const report = completionReport(
    { repo: "r", tests_status: "pending", ci_status: "pending", review_status: "pending", delivery_status: "none", deployment_status: "pending" },
    [
      { status: "done", kind: "todo" },
      { status: "pending", kind: "issue" },
      { status: "blocked", kind: "issue" },
      { status: "cancelled", kind: "todo" }
    ]
  );
  const formatted = formatProgress(report);
  assert.match(formatted, /Code completion: 33%/);
  assert.doesNotMatch(formatted, /Code completion: 7%/);
});
