-- Durable collaboration requests and resource/payment audit trail.
CREATE TABLE IF NOT EXISTS assistance_requests (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL DEFAULT '',
  repo TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  response_json TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_assistance_pending ON assistance_requests(status, next_attempt_at, created_at);

CREATE TABLE IF NOT EXISTS resource_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL DEFAULT '',
  resource_name TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT '',
  pricing_status TEXT NOT NULL DEFAULT 'unknown',
  usage_notes TEXT NOT NULL DEFAULT '',
  owner_approval_required INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_gates (
  id TEXT PRIMARY PRIMARY KEY,
  task_id TEXT NOT NULL DEFAULT '',
  resource_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  estimated_cost TEXT NOT NULL DEFAULT 'unknown',
  status TEXT NOT NULL DEFAULT 'approval_required',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
