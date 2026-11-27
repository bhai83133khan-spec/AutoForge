import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAssistanceRequest } from "../src/collaboration.js";

test("normalizes assistance events and enforces free-only guardrails", () => {
  const p = normalizeAssistanceRequest({ event:"urgent_blocker", task_id:"AF-1", progress:180,
    error:{message:"oops", logs:"trace", attempts:["retry 1"]},
    resources:[{name:"API",url:"https://example.com",pricing_status:"paid"}] });
  assert.equal(p.progress,100);
  assert.equal(p.constraints.no_payment_actions,true);
  assert.equal(p.resources[0].pricing_status,"paid");
});

test("rejects unsupported assistance event types", () => {
  assert.throws(()=>normalizeAssistanceRequest({event:"arbitrary"}),/Unsupported assistance event/);
});

test("sanitizes non-http resource URLs and clamps progress", () => {
  const p=normalizeAssistanceRequest({event:"heartbeat",progress:-5,resources:[{url:"javascript:alert(1)"}]});
  assert.equal(p.progress,0);
  assert.equal(p.resources[0].url,"");
  assert.equal(p.resources[0].pricing_status,"unknown");
});


test("creates a short reminder-only notification without code content", () => {
  const p = normalizeAssistanceRequest({event:"heartbeat", current_step:"Testing deployment health", notification:"Please review current checkpoint"});
  assert.equal(p.notification.reminder_only,true);
  assert.equal(p.notification.no_code_in_notification,true);
  assert.ok(p.notification.message.length<=240);
  assert.match(p.notification.title,/checkpoint review/i);
});
