import { readFileSync, existsSync } from "node:fs";
import { isValidD1DatabaseId, isValidD1DatabaseName } from "./config-validation.js";

const config = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const errors = [];
const databaseName = config.match(/^\s*database_name\s*=\s*"([^"]*)"\s*$/m)?.[1] || "";
const databaseId = config.match(/^\s*database_id\s*=\s*"([^"]*)"\s*$/m)?.[1] || "";
if (!isValidD1DatabaseName(databaseName)) errors.push("wrangler.toml must use autoforge- only as the D1 database name.");
if (databaseId === "REPLACE_WITH_D1_DATABASE_ID") errors.push("wrangler.toml still contains the D1 database ID placeholder.");
if (!isValidD1DatabaseId(databaseId)) errors.push("wrangler.toml must contain a valid UUID-form D1 database ID.");
for (const migration of ["0001_initial.sql", "0002_auto_retry.sql", "0003_task_checkpoints.sql", "0004_completion_engine.sql", "0005_collaboration_queue.sql"]) {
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
console.log("AutoForge deployment preflight: PASS (valid D1 database name, UUID and migration files configured).");
console.log("Wrangler will validate remote secret presence during deployment.");
