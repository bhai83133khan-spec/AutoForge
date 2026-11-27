  if (!safe || safe.startsWith(".github/") || /(^|\/)(\.env[^/]*|wrangler\.toml|package-lock\.json|package\.json|.*secret.*|.*token.*)$/i.test(safe)) return false;
  return safe.startsWith("cloud/telegram-agent/src/") || safe.startsWith("cloud/telegram-agent/tests/");
}
export function normalizeGitHubPath(path) {
  const clean = String(path || "").trim();
  if (!clean || clean.startsWith("/") || clean.includes(String.fromCharCode(92)) || clean.split("/").some((segment) => !segment || segment === "." || segment === "..") || clean.split("").some((ch) => ch.charCodeAt(0) < 32)) return null;
  return clean;
}
