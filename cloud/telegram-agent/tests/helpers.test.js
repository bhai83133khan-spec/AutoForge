import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand, chunkText, normalizeSources, parsePlan } from "../src/index.js";

test("parseCommand recognizes bot commands with args", () => {
  assert.deepEqual(parseCommand("/research solar panel basics"), { command: "research", args: "solar panel basics" });
});

test("parseCommand strips bot username suffix", () => {
  assert.deepEqual(parseCommand("/tasks@AutoForgeAI_Assistant_bot"), { command: "tasks", args: "" });
});

test("plain text is treated as task input", () => {
  assert.deepEqual(parseCommand("Create a simple reminder bot"), { command: "task", args: "Create a simple reminder bot" });
});

test("chunkText splits long text and preserves all content", () => {
  const source = "alpha\n" + "x".repeat(4000) + "\nomega";
  const chunks = chunkText(source, 800);
  assert.ok(chunks.length > 1);
  assert.equal(chunks.join("").replace(/\n/g, ""), source.replace(/\n/g, ""));
  assert.ok(chunks.every((chunk) => chunk.length <= 800));
});

test("normalizeSources keeps only valid unique HTTP URLs", () => {
  const sources = normalizeSources([
    { title: "One", url: "https://example.com/a" },
    { title: "Duplicate", url: "https://example.com/a" },
    { title: "Invalid", url: "javascript:alert(1)" },
    { title: "Two", uri: "https://example.org/b" }
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].title, "One");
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
