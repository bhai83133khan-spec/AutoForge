-- Persist plan, completed outputs and sources so stale task retries resume at checkpoints.
ALTER TABLE tasks ADD COLUMN checkpoint_json TEXT NOT NULL DEFAULT '{}';
