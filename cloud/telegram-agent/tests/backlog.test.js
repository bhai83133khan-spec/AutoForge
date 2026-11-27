import test from "node:test";
import assert from "node:assert/strict";
import {
  priorityFor,
  prioritize,
  normalizeTask,
  completionReport,
  formatProgress,
  TASK_STATUS
} from "../src/backlog.js";

test("TASK_STATUS covers the durable lifecycle", () => {
  assert.deepEqual(TASK_STATUS, ["pending", "in_progress", "blocked", "done", "cancelled"]);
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

test("normalizeTask clamps fields and defaults status", () => {
  const now = 1000;
  const task = normalizeTask({ id: "x", repo: "r", kind: "issue", title: "t".repeat(400), detail: "d".repeat(3000), status: "bogus", risk: 5 }, now);
  assert.equal(task.title.length, 300);
  assert.equal(task.detail.length, 2000);
  assert.equal(task.status, "pending");
  assert.equal(task.created_at, now);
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