export function isValidD1DatabaseId(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
}

export function isValidD1DatabaseName(value) {
  return ["autoforge-task", "autoforge-tasks"].includes(String(value || ""));
}
