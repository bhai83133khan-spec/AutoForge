// Durable assistance queue primitives. The caller must authenticate any bridge/dispatch
// endpoint; this module intentionally does not execute commands or make paid API calls.
export function makeAssistanceId() {
  return "HELP-" + crypto.randomUUID().slice(0, 12).toUpperCase();
}

const ALLOWED_EVENTS = new Set(["heartbeat", "urgent_blocker", "payment_gate", "task_completed"]);

export function normalizeAssistanceRequest(input) {
  const event = String(input?.event || "");
  if (!ALLOWED_EVENTS.has(event)) throw new Error("Unsupported assistance event");
  const safePayload = {
    schema_version: 1,
    event,
    // Compact wake-up notice for the owner/AI reviewer. Full context stays in D1.
    notification: {
      title: event === "urgent_blocker" ? "AutoForge needs engineering review" : event === "task_completed" ? "AutoForge task completed" : event === "payment_gate" ? "AutoForge needs owner approval" : "AutoForge checkpoint review",
      message: String(input.notification || input.current_step || input.error?.message || "Review the latest project checkpoint").slice(0, 240),
      reminder_only: true,
      no_code_in_notification: true
    },
    task_id: String(input.task_id || "").slice(0, 80),
    repo: String(input.repo || "").slice(0, 200),
    goal: String(input.goal || "").slice(0, 2000),
    current_step: String(input.current_step || "").slice(0, 500),
    progress: Math.max(0, Math.min(100, Number(input.progress) || 0)),
    checkpoint: input.checkpoint && typeof input.checkpoint === "object" ? input.checkpoint : {},
    error: input.error && typeof input.error === "object" ? {
      message: String(input.error.message || "").slice(0, 2000),
      logs: String(input.error.logs || "").slice(0, 8000),
      attempts: Array.isArray(input.error.attempts) ? input.error.attempts.slice(0, 20).map(v => String(v).slice(0, 500)) : []
    } : {},
    resources: Array.isArray(input.resources) ? input.resources.slice(0, 30).map(r => ({
      name: String(r?.name || "").slice(0, 200),
      url: /^https?:\/\//i.test(String(r?.url || "")) ? String(r.url).slice(0, 1000) : "",
      pricing_status: ["free", "paid", "unknown"].includes(r?.pricing_status) ? r.pricing_status : "unknown",
      limits: String(r?.limits || "").slice(0, 1000)
    })) : [],
    constraints: { free_only_until_owner_approval: true, no_payment_actions: true },
    requested_help: Array.isArray(input.requested_help) ? input.requested_help.slice(0, 10).map(v => String(v).slice(0, 100)) : ["diagnosis", "research alternatives", "fix proposal"]
  };
  return safePayload;
}

export async function enqueueAssistance(env, input, now = Math.floor(Date.now()/1000)) {
  const payload = normalizeAssistanceRequest(input);
  const id = makeAssistanceId();
  await env.DB.prepare(
    "INSERT INTO assistance_requests(id,task_id,repo,event_type,payload_json,status,attempts,created_at,updated_at,next_attempt_at) VALUES(?,?,?,?,?,'pending',0,?,?,?)"
  ).bind(id, payload.task_id, payload.repo, payload.event, JSON.stringify(payload), now, now, now).run();
  return { id, payload, status: "pending" };
}

export async function getPendingAssistance(env, limit = 10, now = Math.floor(Date.now()/1000)) {
  return env.DB.prepare("SELECT id,task_id,repo,event_type,status,attempts,created_at,updated_at,next_attempt_at,last_error FROM assistance_requests WHERE status='pending' AND next_attempt_at<=? ORDER BY created_at LIMIT ?")
    .bind(now, Math.max(1, Math.min(50, limit))).all();
}

export async function recordAssistanceResponse(env, id, response, now = Math.floor(Date.now()/1000)) {
  const json = JSON.stringify(response || {});
  return env.DB.prepare("UPDATE assistance_requests SET status='responded',response_json=?,updated_at=?,resolved_at=? WHERE id=? AND status IN ('pending','processing')")
    .bind(json.slice(0, 30000), now, now, id).run();
}

export async function recordPaymentGate(env, gate, now = Math.floor(Date.now()/1000)) {
  const id = String(gate.id || makeAssistanceId()).slice(0, 80);
  await env.DB.prepare("INSERT INTO payment_gates(id,task_id,resource_name,reason,estimated_cost,status,created_at,updated_at) VALUES(?,?,?,?,?,'approval_required',?,?)")
    .bind(id, String(gate.task_id || "").slice(0,80), String(gate.resource_name || "Unknown resource").slice(0,200), String(gate.reason || "").slice(0,2000), String(gate.estimated_cost || "unknown").slice(0,100), now, now).run();
  return id;
}

export async function recordResource(env, resource, now = Math.floor(Date.now()/1000)) {
  const pricing = ["free", "paid", "unknown"].includes(resource?.pricing_status) ? resource.pricing_status : "unknown";
  const url = /^https?:\/\//i.test(String(resource?.source_url || "")) ? String(resource.source_url).slice(0,1000) : "";
  await env.DB.prepare("INSERT INTO resource_ledger(task_id,resource_name,source_url,pricing_status,usage_notes,owner_approval_required,created_at) VALUES(?,?,?,?,?,?,?)")
    .bind(String(resource?.task_id || "").slice(0,80), String(resource?.resource_name || "Unknown").slice(0,200), url, pricing, String(resource?.usage_notes || "").slice(0,2000), pricing !== "free" ? 1 : 0, now).run();
}
