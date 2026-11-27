import test from "node:test";
import assert from "node:assert/strict";
import { QUEUE_LOCK_LEASE_SECONDS, STALE_TASK_RECOVERY_SECONDS, queueLockExpiresAt, staleTaskCutoff } from "../src/queue-lock.js";

test("queue lease outlasts stale task recovery window", () => {
  assert.ok(QUEUE_LOCK_LEASE_SECONDS > 0);
  assert.ok(STALE_TASK_RECOVERY_SECONDS > QUEUE_LOCK_LEASE_SECONDS);
  assert.equal(QUEUE_LOCK_LEASE_SECONDS, 1800);
  assert.equal(STALE_TASK_RECOVERY_SECONDS, 2400);
});

test("queue lock expiration is based on current time", () => {
  assert.equal(queueLockExpiresAt(1000), 2800);
});

test("stale recovery cutoff uses the configured recovery window", () => {
  assert.equal(staleTaskCutoff(3000), 600);
});
