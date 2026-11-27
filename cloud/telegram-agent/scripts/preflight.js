import { readFileSync, existsSync } from "node:fs";

const config = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const errors = [];
if (/REPLACE_WITH_D1_DATABASE_ID/.test(config)) errors.push("wrangler.toml still contains the D1 database ID placeholder.");
if (!/database_id\s*=\s*"[0-9a-f-]{20,}"/i.test(config)) errors.push("wrangler.toml does not contain a configured D1 database ID.");
for (const migration of ["0001_initial.sql", "0002_auto_retry.sql", "0003_task_checkpoints.sql", "0004_completion_engine.sql"]) {
  if (!existsSync(new URL("../migrations/" + migration, import.meta.url))) errors.push("Missing migration file: " + migration);
}
if (!/required\s*=\s*\[[^\]]*TELEGRAM_BOT_TOKEN[^\]]*OWNER_CHAT_ID[^\]]*TELEGRAM_WEBHOOK_SECRET/s.test(config)) {
  errors.push("Wrangler config must declare the required Telegram secrets.");
}
if (errors.length) {
  console.error("AutoForge deployment preflight: BLOCKED");
  for (const error of errors) console.error("- " + error);
  console.error("Resolve these configuration blockers before deploying. This script does not inspect or expose secret values.");
  process.exit(1);
}
console.log("AutoForge deployment preflight: PASS (D1 ID and migration files configured).");
console.log("Wrangler will validate remote secret presence during deployment.");
