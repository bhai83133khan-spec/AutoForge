import test from "node:test";
import assert from "node:assert/strict";
import { getAIBridgeStatus, default as worker, parseCommand, isTaskCancelled, chunkText, normalizeSources, parsePlan, parseCheckpoint, buildAgentStepPrompt, taskProgressForStep, formatTaskView, formatWorkflowRun, retryDelaySeconds, retryDisposition, normalizeGitHubPath, parseGitHubEditInput, isAllowedGitHubEditPath, parseGitHubIssueInput, formatGitHubTree, formatGitHubPullRequests, formatGitHubWorkflowRuns, extractOpenRouterText, extractWorkersAIText, callAI, normalizeActiveTaskKey, findActiveDuplicateTask } from "../src/index.js";
import { completionReport, formatProgress, priorityFor } from "../src/backlog.js";

test("cancelled is a terminal task state", () => {
  assert.equal(isTaskCancelled("cancelled"), true);
  assert.equal(isTaskCancelled("running"), false);
  assert.equal(isTaskCancelled("completed"), false);
});

test("agent step prompts disclose execution limits and prohibit fabricated repository actions", () => {
  const prompt = buildAgentStepPrompt({ role: "developer", title: "Implement change", description: "Fix a bug" }, "Task", [{ title: "Research", output: "Findings" }], "Web excerpts");
  assert.match(prompt, /no repository write, shell, test-runner, commit, or pull-request tools available/i);
  assert.match(prompt, /Do not claim you modified files, ran tests, created commits, pushed branches, opened PRs, or deployed anything/i);
  assert.match(prompt, /clearly label it as unexecuted/i);
  assert.match(prompt, /Findings/);
});

test("parseCommand recognizes bot commands with args", () => {
  assert.deepEqual(parseCommand("/research solar panel basics"), { command: "research", args: "solar panel basics" });
});

test("parseCommand strips bot username suffix", () => {
  assert.deepEqual(parseCommand("/tasks@AutoForgeAI_Assistant_bot"), { command: "tasks", args: "" });
});

test("plain text is treated as task input", () => {
  assert.deepEqual(parseCommand("Create a simple reminder bot"), { command: "task", args: "Create a simple reminder bot" });
});

test("chunkText splits long text while preserving whitespace and Unicode boundaries", () => {
  const source = "alpha\n" + "x".repeat(4000) + "\nomega";
  const chunks = chunkText(source, 800);
  assert.ok(chunks.length > 1);
  assert.equal(chunks.join(""), source);
  assert.ok(chunks.every((chunk) => chunk.length <= 800));
  const unicodeSource = "line one\n\n  " + "😀".repeat(4) + " final";
  const unicodeChunks = chunkText(unicodeSource, 5);
  assert.equal(unicodeChunks.join(""), unicodeSource);
  assert.ok(unicodeChunks.every((chunk) => {
    const first = chunk.charCodeAt(0);
    const last = chunk.charCodeAt(chunk.length - 1);
    return !(last >= 0xD800 && last <= 0xDBFF) && !(first >= 0xDC00 && first <= 0xDFFF);
  }));
  assert.deepEqual(chunkText("😀x", 1), ["😀", "x"]);
  assert.equal(chunkText("abc", 0).join(""), "abc");
});

test("normalizeSources deduplicates tracking and fragment variants while preserving first citation URL", () => {
  const sources = normalizeSources([
    { title: "First", url: "https://example.com/story?utm_source=newsletter&id=7#section" },
    { title: "Tracked duplicate", url: "https://example.com/story?id=7&utm_campaign=mail&utm_source=other" },
    { title: "Facebook duplicate", url: "https://example.com/story?id=7&fbclid=abc" },
    { title: "Distinct query", url: "https://example.com/story?id=8" },
    { title: "Case-insensitive tracker", url: "https://example.com/story?id=7&UTM_SOURCE=mail" },
    { title: "Query order variant", url: "https://example.com/story?z=9&a=1&a=2" },
    { title: "Query order canonical duplicate", url: "https://example.com/story?a=1&z=9&a=2" }
  ]);
  assert.equal(sources.length, 3);
  assert.equal(sources[0].url, "https://example.com/story?utm_source=newsletter&id=7#section");
  assert.equal(sources[1].url, "https://example.com/story?id=8");
  assert.equal(sources[2].url, "https://example.com/story?z=9&a=1&a=2");
});

test("normalizeSources keeps only valid unique HTTP URLs and rejects malformed or credentialed URLs", () => {
  const sources = normalizeSources([
    { title: "One", url: "https://example.com/a" },
    { title: "Duplicate", url: "https://example.com/a" },
    { title: "Invalid scheme", url: "javascript:alert(1)" },
    { title: "Malformed", url: "https://[invalid" },
    { title: "Credentialed", url: "https://user:pass@example.org/" },
    { title: "Two", uri: "https://example.org/b" },
    { title: "Whitespace", url: "  https://example.net/path  " }
  ]);
  assert.equal(sources.length, 3);
  assert.equal(sources[0].title, "One");
  assert.equal(sources[2].url, "https://example.net/path");
});

test("parsePlan parses JSON and restricts to four valid roles", () => {
  const parsed = parsePlan(JSON.stringify({ steps: [
    { title: "Research", role: "researcher", description: "Search sources" },
    { title: "Review", role: "tester", description: "Check findings" },
    { title: "Build", role: "developer", description: "Create output" },
    { title: "Plan", role: "planner", description: "Plan" },
    { title: "Extra", role: "developer", description: "Ignored" }
  ] }), "fallback");
  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].role, "researcher");
});

test("parsePlan safely falls back for invalid model JSON", () => {
  const parsed = parsePlan("not json", "fallback task");
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].description, "fallback task");
});

test("parsePlan ignores null and malformed step entries without crashing", () => {
  const parsed = parsePlan(JSON.stringify({ steps: [null, {}, "not-a-step", { title: "Research", role: "researcher", description: "Find credible sources" }] }), "fallback");
  assert.deepEqual(parsed, [{ title: "Research", role: "researcher", description: "Find credible sources" }]);
  const fallback = parsePlan(JSON.stringify({ steps: [null, {}, false] }), "safe fallback");
  assert.equal(fallback[0].description, "safe fallback");
});


test("formatTaskView includes plan, result, progress and sources for completed tasks", () => {
  const formatted = formatTaskView({
    id: "AF-TEST1234", title: "Research topic", status: "completed", progress: 100,
    current_step: 2, total_steps: 2,
    plan_json: JSON.stringify([{ role: "researcher", title: "Search", description: "Find sources" }]),
    result: "Final findings", sources_json: JSON.stringify([{ title: "Docs", url: "https://example.com/docs" }]), error: ""
  });
  assert.match(formatted, /COMPLETED \(100%\)/);
  assert.match(formatted, /Steps completed: 2\/2/);
  assert.match(formatted, /Find sources/);
  assert.match(formatted, /Final findings/);
  assert.match(formatted, /https:\/\/example\.com\/docs/);
});

test("formatTaskView shows waiting guidance for tasks without result", () => {
  const formatted = formatTaskView({
    id: "AF-TEST5678", title: "Pending task", status: "running", progress: 35,
    current_step: 1, total_steps: 3, plan_json: "invalid", result: "", sources_json: "invalid", error: ""
  });
  assert.match(formatted, /RUNNING \(35%\)/);
  assert.match(formatted, /No final result saved yet/);
});


test("formatWorkflowRun reports running and completed workflow links", () => {
  assert.match(formatWorkflowRun({ name: "CI", status: "in_progress", html_url: "https://github.com/example/repo/actions/runs/1" }), /RUNNING/);
  assert.match(formatWorkflowRun({ name: "CI", status: "completed", conclusion: "success", html_url: "https://github.com/example/repo/actions/runs/2" }), /SUCCESS/);
  assert.match(formatWorkflowRun(null), /no workflow run found/);
});

test("GitHub workflow-run formatter shows recent states, limits to five, and rejects unsafe links", () => {
  const runs = [
    { name: "Worker CI", status: "completed", conclusion: "success", head_branch: "main", head_sha: "abcdef123", display_title: "Worker check", html_url: "https://github.com/example/repo/actions/runs/42" },
    { name: "Agent tests", status: "completed", conclusion: "failure", head_branch: "feature", head_sha: "123456789", display_title: "Unit tests" },
    { name: "Deploy preview", status: "in_progress", head_branch: "preview" },
    { name: "Queued run", status: "queued", head_branch: "main" },
    { name: "Unsafe link", status: "completed", conclusion: "success", html_url: "https://evil.example/actions/runs/7" },
    { name: "Sixth run", status: "completed", conclusion: "success" }
  ];
  const formatted = formatGitHubWorkflowRuns(runs, "example/repo");
  assert.ok(formatted.includes("Recent GitHub Actions runs — example/repo"));
  assert.ok(formatted.includes("[SUCCESS] Worker CI — main (abcdef1)"));
  assert.ok(formatted.includes("[FAILURE] Agent tests — feature (1234567)"));
  assert.ok(formatted.includes("[RUNNING] Deploy preview — preview"));
  assert.ok(formatted.includes("[QUEUED] Queued run — main"));
  assert.ok(formatted.includes("https://github.com/example/repo/actions/runs/42"));
  assert.ok(!formatted.includes("evil.example"));
  assert.ok(!formatted.includes("Sixth run"));
  assert.ok(formatGitHubWorkflowRuns([], "example/repo").includes("No workflow runs found"));
});

test("automatic retry uses capped exponential backoff and exhausts after configured attempts", () => {
  assert.deepEqual(retryDisposition(1, 3), { retry: true, delaySeconds: 30 });
  assert.deepEqual(retryDisposition(2, 3), { retry: true, delaySeconds: 60 });
  assert.deepEqual(retryDisposition(3, 3), { retry: false, delaySeconds: 120 });
  assert.equal(retryDelaySeconds(4), 240);
  assert.equal(retryDelaySeconds(6), 300);
});

test("task view displays retry attempt information when present", () => {
  const formatted = formatTaskView({
    id: "AF-RETRY", title: "Retryable task", status: "queued", progress: 0,
    current_step: 0, total_steps: 0, attempt_count: 2, max_attempts: 3,
    plan_json: "[]", result: "", sources_json: "[]", error: "Transient API error"
  });
  assert.match(formatted, /Attempts: 2\/3/);
});

test("parseGitHubIssueInput supports title-only and title plus details", () => {
  assert.deepEqual(parseGitHubIssueInput("Bug: worker retry"), { title: "Bug: worker retry", body: "" });
  assert.deepEqual(parseGitHubIssueInput("Feature | Add an owner-confirmed issue command"), { title: "Feature", body: "Add an owner-confirmed issue command" });
});

test("parseGitHubIssueInput validates empty title and body size", () => {
  assert.match(parseGitHubIssueInput(" | body").error, /title is required/);
  assert.match(parseGitHubIssueInput("Title | " + "x".repeat(10001)).error, /too long/);
  assert.equal(parseGitHubIssueInput("x".repeat(300)).title.length, 256);
});
test("GitHub file path validator rejects traversal and absolute paths", () => {
  assert.equal(normalizeGitHubPath("cloud/telegram-agent/src/index.js"), "cloud/telegram-agent/src/index.js");
  assert.equal(normalizeGitHubPath("../secret"), null);
  assert.equal(normalizeGitHubPath("cloud/../secret"), null);
  assert.equal(normalizeGitHubPath("/absolute/path"), null);
  assert.equal(normalizeGitHubPath("cloud\\bad"), null);
});

test("GitHub PR formatter lists open pull requests", () => {
  const prs = [
    { number: 12, title: "Worker retry fix", state: "open", draft: false, html_url: "https://github.com/example/repo/pull/12" },
    { number: 13, title: "Telegram control panel", state: "open", draft: true, html_url: "https://github.com/example/repo/pull/13" }
  ];
  const formatted = formatGitHubPullRequests(prs, "example/repo");
  assert.match(formatted, /#12 \[open\]/);
  assert.match(formatted, /#13 \[open, draft\]/);
  assert.match(formatted, /Worker retry fix/);
  assert.match(formatted, /https:\/\/github\.com\/example\/repo\/pull\/13/);
});

test("GitHub tree formatter sorts, filters and limits files", () => {
  const files = [
    { type: "blob", path: "cloud/telegram-agent/src/z.js" },
    { type: "blob", path: "cloud/telegram-agent/src/a.js" },
    { type: "blob", path: "README.md" },
    { type: "tree", path: "cloud/telegram-agent/src" }
  ];
  assert.equal(formatGitHubTree(files, "cloud/telegram-agent/src", 1), "cloud/telegram-agent/src/a.js\n… and 1 more file(s)");
  assert.equal(formatGitHubTree(files, "missing"), "(no files found for this path)");
});

test("parseCheckpoint restores a saved plan, outputs and sources safely", () => {
  const saved = {
    plan: [
      { title: "Search", role: "researcher", description: "Find current sources" },
      { title: "Synthesize", role: "reporter", description: "Summarize findings" }
    ],
    outputs: [{ title: "Search", output: "Found two useful pages" }, { title: "Synthesize", output: "partial" }],
    sources: [{ title: "Docs", url: "https://example.com/docs" }, { title: "Unsafe", url: "javascript:alert(1)" }],
    completedSteps: 1,
    inProgressStep: 1
  };
  const checkpoint = parseCheckpoint(JSON.stringify(saved));
  assert.equal(checkpoint.plan.length, 2);
  assert.equal(checkpoint.plan[1].role, "developer", "unknown roles are sanitized");
  assert.equal(checkpoint.outputs.length, 1, "only checkpointed completed steps are restored");
  assert.equal(checkpoint.outputs[0].output, "Found two useful pages");
  assert.equal(checkpoint.sources.length, 1);
  assert.equal(checkpoint.completedSteps, 1);
  assert.equal(checkpoint.inProgressStep, 1);
});

test("parseCheckpoint returns an empty checkpoint for malformed input", () => {
  assert.deepEqual(parseCheckpoint("broken-json"), {
    plan: [], outputs: [], sources: [], completedSteps: 0, inProgressStep: null
  });
});

test("checkpoint progress derives from completed steps and clamps invalid values", () => {
  assert.equal(taskProgressForStep(0, 4), 10);
  assert.equal(taskProgressForStep(1, 4), 29);
  assert.equal(taskProgressForStep(4, 4), 85);
  assert.equal(taskProgressForStep(8, 4), 85);
  assert.equal(taskProgressForStep(-2, 4), 10);
  assert.equal(taskProgressForStep(0, 0), 5);
});

test("formatTaskView shows saved checkpoint output and pending step for interrupted tasks", () => {
  const formatted = formatTaskView({
    id: "AF-CHECKPOINT", title: "Resume research", status: "queued", progress: 29,
    current_step: 1, total_steps: 3, attempt_count: 1, max_attempts: 3,
    plan_json: JSON.stringify([{ role: "researcher", title: "Research", description: "Search" }]),
    checkpoint_json: JSON.stringify({
      plan: [{ title: "Research", role: "researcher", description: "Search" }, { title: "Analyze", role: "developer", description: "Analyze" }],
      outputs: [{ title: "Research", output: "Two sources saved" }],
      sources: [{ title: "Docs", url: "https://example.com" }],
      completedSteps: 1, inProgressStep: 1
    }),
    result: "", sources_json: "[]", error: ""
  });
  assert.match(formatted, /Saved checkpoint outputs/);
  assert.match(formatted, /Two sources saved/);
  assert.match(formatted, /Last started step: 2\/2/);
});

test("health endpoint reports degraded when required secrets or D1 are missing", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), {
    DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) }
  });
  const data = await response.json();
  assert.equal(data.status, "degraded");
  assert.equal(data.readiness, false);
  assert.equal(data.d1, "ok");
  assert.equal(data.required.telegramToken, false);
});

test("health endpoint reports ready only when D1 and required Telegram secrets are present", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), {
    DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) },
    TELEGRAM_BOT_TOKEN: "test-token",
    OWNER_CHAT_ID: "123",
    TELEGRAM_WEBHOOK_SECRET: "test-secret"
  });
  const data = await response.json();
  assert.equal(data.status, "ready");
  assert.equal(data.readiness, true);
});

test("OpenRouter response extraction handles standard string content", () => {
  assert.equal(extractOpenRouterText({ choices: [{ message: { content: "  routed model answer  " } }] }), "routed model answer");
});

test("OpenRouter response extraction handles text-part arrays and ignores empty responses", () => {
  assert.equal(extractOpenRouterText({ choices: [{ message: { content: [{ type: "text", text: "first" }, { text: "second" }, "third"] } }] }), "first\nsecond\nthird");
  assert.equal(extractOpenRouterText({ choices: [{ message: { content: null } }] }), "");
  assert.equal(extractOpenRouterText(null), "");
});

test("AI provider falls back from Gemini to OpenRouter", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes("generativelanguage.googleapis.com")) return new Response(JSON.stringify({ error: { message: "quota exhausted" } }), { status: 429 });
      if (String(url).includes("openrouter.ai/api/v1/chat/completions")) return new Response(JSON.stringify({ choices: [{ message: { content: "OpenRouter fallback answer" } }] }), { status: 200 });
      throw new Error("Unexpected mocked URL");
    };
    const result = await callAI({ GEMINI_API_KEY: "test-gemini-key", OPENROUTER_API_KEY: "test-openrouter-key" }, "test prompt");
    assert.equal(result.text, "OpenRouter fallback answer");
    assert.equal(calls.length, 3);
    assert.match(calls[0], /generativelanguage\.googleapis\.com/);
    assert.match(calls[1], /generativelanguage\.googleapis\.com/);
    assert.match(calls[2], /openrouter\.ai\/api\/v1\/chat\/completions/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI provider falls back from OpenRouter to Cloudflare Workers AI", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: "free model rate limited" } }), { status: 429 });
    const result = await callAI({
      OPENROUTER_API_KEY: "test-openrouter-key",
      AI: { run: async () => ({ response: "Workers AI fallback answer" }) }
    }, "test prompt");
    assert.equal(result.text, "Workers AI fallback answer");
    assert.deepEqual(result.sources, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenRouter JSON mode sends response_format", async () => {
  const originalFetch = globalThis.fetch;
  let payload;
  try {
    globalThis.fetch = async (_url, options) => {
      payload = JSON.parse(options.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: "{\"ok\":true}" } }] }), { status: 200 });
    };
    const result = await callAI({ OPENROUTER_API_KEY: "test-openrouter-key", OPENROUTER_MODEL: "openrouter/free" }, "plan", false, true);
    assert.deepEqual(payload.response_format, { type: "json_object" });
    assert.equal(result.text, "{\"ok\":true}");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("webhook ignores unauthorized updates before writing dedupe records", async () => {
  const originalFetch = globalThis.fetch;
  let inserts = 0;
  let telegramCalls = 0;
  try {
    globalThis.fetch = async () => { telegramCalls++; return new Response(JSON.stringify({ ok: true }), { status: 200 }); };
    const db = { prepare: (sql) => ({ bind: (...args) => ({ run: async () => {
      if (sql.startsWith("INSERT OR IGNORE INTO telegram_updates")) inserts++;
      return { meta: { changes: 1 } };
    } }) }) };
    const request = new Request("https://worker.test/telegram/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "secret" },
      body: JSON.stringify({ update_id: 1, message: { from: { id: 999 }, chat: { id: 999, type: "private" }, text: "/start" } })
    });
    const response = await worker.fetch(request, { DB: db, TELEGRAM_BOT_TOKEN: "token", OWNER_CHAT_ID: "123", TELEGRAM_WEBHOOK_SECRET: "secret" });
    assert.equal(response.status, 200);
    assert.equal(inserts, 0);
    assert.equal(telegramCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("webhook deduplicates authorized owner updates before replying", async () => {
  const originalFetch = globalThis.fetch;
  const seen = new Set();
  let telegramCalls = 0;
  let insertCalls = 0;
  try {
    globalThis.fetch = async () => { telegramCalls++; return new Response(JSON.stringify({ ok: true }), { status: 200 }); };
    const db = { prepare: (sql) => ({ bind: (...args) => ({ run: async () => {
      if (sql.startsWith("INSERT OR IGNORE INTO telegram_updates")) {
        insertCalls++;
        const id = args[0];
        if (seen.has(id)) return { meta: { changes: 0 } };
        seen.add(id);
      }
      return { meta: { changes: 1 } };
    } }) }) };
    const env = { DB: db, TELEGRAM_BOT_TOKEN: "token", OWNER_CHAT_ID: "123", TELEGRAM_WEBHOOK_SECRET: "secret" };
    const update = { update_id: 7, message: { from: { id: 123 }, chat: { id: 123, type: "private" }, text: "/start" } };
    const makeRequest = () => new Request("https://worker.test/telegram/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "secret" },
      body: JSON.stringify(update)
    });
    const first = await worker.fetch(makeRequest(), env);
    const duplicate = await worker.fetch(makeRequest(), env);
    assert.equal(first.status, 200);
    assert.equal(duplicate.status, 200);
    assert.equal(insertCalls, 2);
    assert.equal(telegramCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("backlog and progress commands reply with honest reports", async () => {
  const originalFetch = globalThis.fetch;
  const replies = [];
  try {
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(options.body);
      replies.push(body.text);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const db = {
      prepare: (sql) => ({
        bind: (...args) => ({
          all: async () => {
            if (sql.includes("FROM backlog_tasks")) {
              return { results: [{ id: "b1", repo: "r", kind: "todo", title: "Ship feature", detail: "", priority: priorityFor({ kind: "todo" }), status: "pending", blocked_reason: "", branch: "", pr_url: "", created_at: 1, updated_at: 1, completed_at: null }] };
            }
            return { results: [] };
          },
          first: async () => null,
          run: async () => ({ meta: { changes: 1 } })
        })
      })
    };
    const env = { DB: db, TELEGRAM_BOT_TOKEN: "t", OWNER_CHAT_ID: "1", TELEGRAM_WEBHOOK_SECRET: "s", GITHUB_REPO: "o/r" };
    const request = (text) => new Request("https://worker.test/telegram/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "s" },
      body: JSON.stringify({ update_id: Math.floor(Math.random() * 1e9), message: { from: { id: 1 }, chat: { id: 1, type: "private" }, text } })
    });
    await worker.fetch(request("/backlog"), env);
    await worker.fetch(request("/progress"), env);
    assert.equal(replies.length, 2);
    assert.match(replies[0], /Prioritized backlog/);
    assert.match(replies[1], /OVERALL VERIFIED 100%: NO/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Workers AI response parser supports common nested and multipart response formats", () => {
  assert.equal(extractWorkersAIText({ response: "  response field  " }), "response field");
  assert.equal(extractWorkersAIText({ result: { text: "nested text" } }), "nested text");
  assert.equal(extractWorkersAIText({ choices: [{ message: { content: "choice text" } }] }), "choice text");
  assert.equal(extractWorkersAIText({ response: [{ text: "part one" }, { content: "part two" }] }), "part one\npart two");
  assert.equal(extractWorkersAIText({}), "");
});

test("Gemini model fallback retries a secondary model before failing over providers", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes("gemini-3.8-flash")) return new Response(JSON.stringify({ error: { message: "model unavailable" } }), { status: 404 });
      if (String(url).includes("gemini-3.5-flash-lite")) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Gemini secondary model answer" }] } }] }), { status: 200 });
      throw new Error("Unexpected mocked URL");
    };
    const result = await callAI({ GEMINI_API_KEY: "test-key", GEMINI_MODEL: "gemini-3.8-flash" }, "test");
    assert.equal(result.text, "Gemini secondary model answer");
    assert.equal(calls.length, 2);
    assert.match(calls[0], /gemini-3\.8-flash/);
    assert.match(calls[1], /gemini-3\.5-flash-lite/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GitHub edit parser accepts complete file content and limits targets to source and tests", () => {
  const parsed = parseGitHubEditInput("cloud/telegram-agent/src/example.js | const ok = true;\n");
  assert.deepEqual(parsed, { path: "cloud/telegram-agent/src/example.js", content: "const ok = true;\n" });
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/src/example.js"), true);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/tests/example.test.js"), true);
  assert.equal(isAllowedGitHubEditPath(".github/workflows/ci.yml"), false);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/wrangler.toml"), false);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/src/../secret.js"), false);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/src/.env.local"), false);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/tests/.env.production"), false);
});
test("GitHub edit parser rejects empty, invalid, and oversized edits", () => {
  assert.match(parseGitHubEditInput("no separator").error, /Usage/);
  assert.match(parseGitHubEditInput("README.md | content").error, /restricted/);
  assert.match(parseGitHubEditInput("cloud/telegram-agent/src/x.js | ").error, /required/);
  assert.match(parseGitHubEditInput("cloud/telegram-agent/src/x.js | " + "x".repeat(12001)).error, /12,000/);
});


test("AI bridge status exposes configured providers without secret values", () => {
  const status = getAIBridgeStatus({ GEMINI_API_KEY: "secret-test", OPENROUTER_API_KEY: "", AI: { run() {} }, GEMINI_MODEL: "test-model" });
  assert.equal(status.ready, true);
  assert.equal(status.active.length, 2);
  assert.equal(status.fallbackCount, 1);
  assert.equal(status.providers[0].model, "test-model");
  assert.ok(status.providers.every((p) => !("key" in p) && !("secret" in p)));
});
test("AI bridge status is offline when no providers are configured", () => {
  const status = getAIBridgeStatus({});
  assert.equal(status.ready, false);
  assert.equal(status.active.length, 0);
  assert.equal(status.fallbackCount, 0);
});

test("GitHub edit path policy rejects sensitive nested directories, not only filenames", () => {
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/src/secret-folder/file.js"), false);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/tests/token-cache/helper.test.js"), false);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/src/nested/.env.backup/file.js"), false);
  assert.equal(isAllowedGitHubEditPath("cloud/telegram-agent/src/utils/safe-helper.js"), true);
});

test("active task deduplication normalizes case, Unicode compatibility and whitespace", () => {
  assert.equal(normalizeActiveTaskKey("  Fix   Queue   Locks  ", "TASK"), "task:fix queue locks");
  assert.equal(normalizeActiveTaskKey("ＡＩ   Bridge", "research"), "research:ai bridge");
});
test("active task duplicate lookup requires same type and an active status", () => {
  const tasks = [
    { id: "AF-DONE", title: "fix the worker", task_type: "task", status: "completed" },
    { id: "AF-RESEARCH", title: "fix the worker", task_type: "research", status: "queued" },
    { id: "AF-OTHER", title: "other goal", task_type: "task", status: "running" },
    { id: "AF-ACTIVE", title: " Fix   The Worker ", task_type: "task", status: "planning" }
  ];
  assert.equal(findActiveDuplicateTask(tasks, "fix the worker", "task").id, "AF-ACTIVE");
  assert.equal(findActiveDuplicateTask(tasks, "fix the worker", "research").id, "AF-RESEARCH");
  assert.equal(findActiveDuplicateTask(tasks, "new goal", "task"), null);
});
test("active task duplicate lookup ignores cancelled rows", () => {
  assert.equal(findActiveDuplicateTask([{ id: "AF-CANCEL", title: "same", task_type: "task", status: "cancelled" }], "same", "task"), null);
});
