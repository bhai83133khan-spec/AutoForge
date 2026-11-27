CREATE TABLE IF NOT EXISTS projects (
  repo TEXT PRIMARY KEY,
  authorized_at INTEGER NOT NULL,
  last_scan_at INTEGER DEFAULT 0,
  last_scan_sha TEXT DEFAULT '',
  paused INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 0,
  code_completion INTEGER NOT NULL DEFAULT 0,
  tests_status TEXT NOT NULL DEFAULT 'unknown',
  ci_status TEXT NOT NULL DEFAULT 'unknown',
  deployment_status TEXT NOT NULL DEFAULT 'not-required',
  blockers TEXT NOT NULL DEFAULT '',
  overall_verified INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS backlog_tasks (
  id TEXT PRIMARY KEY,
  repo TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'pending',
  blocked_reason TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT '',
  pr_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_backlog_repo_status ON backlog_tasks(repo, status, priority);

CREATE TABLE IF NOT EXISTS engine_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL DEFAULT '',
  repo TEXT NOT NULL DEFAULT '',
  agent TEXT NOT NULL,
  provider TEXT NOT NULL,
  outcome TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_created ON agent_runs(created_at);
