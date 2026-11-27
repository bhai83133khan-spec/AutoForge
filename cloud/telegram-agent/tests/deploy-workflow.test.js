import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../../../.github/workflows/cloud-agent-deploy.yml", import.meta.url), "utf8");

test("deployment reuses the owner's singular D1 database or the legacy plural one", () => {
  assert.match(workflow, /select\(\.name == "autoforge-task" or \.name == "autoforge-tasks"\)/);
  assert.match(workflow, /database_name=\$database_name/);
  assert.match(workflow, /D1_DATABASE_NAME: \$\{\{ steps\.d1\.outputs\.database_name \}\}/);
  assert.match(workflow, /database_name\s*=\s*"\$\{D1_DATABASE_NAME\}"/);
  assert.match(workworkflow, /d1 migrations apply "\$D1_DATABASE_NAME" --remote/);
  assert.match(workflow, /manual switch remains pending after owner verification/);
});
