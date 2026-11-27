// Queue lock lease is longer than stale recovery to reduce overlapping runner risk.
export const QUEUE_LOCK_LEASE_SECONDS = 1800;
export const STALE_TASK_RECOVERY_SECONDS = 2400;

export function queueLockExpiresAt(nowSeconds) {
  return Math.floor(Number(nowSeconds) || 0) + QUEUE_LOCK_LEASE_SECONDS;
}

export function staleTaskCutoff(nowSeconds) {
  return Math.floor(Number(nowSeconds) || 0) - STALE_TASK_RECOVERY_SECONDS;
}
