import test from "node:test";
import assert from "node:assert/strict";
import { isValidD1DatabaseId } from "../scripts/config-validation.js";

test("D1 database ID validation accepts UUIDs case-insensitively", () => {
  assert.equal(isValidD1DatabaseId("a1b2c3d4-e5f6-4789-abcd-0123456789ab"), true);
  assert.equal(isValidD1DatabaseId("A1B2C3D4-E5F6-4789-ABCD-0123456789AB"), true);
});

test("D1 database ID validation rejects placeholders and malformed identifiers", () => {
  for (const value of ["", "REPLACE_WITH_D1_DATABASE_ID", "12345678901234567890", "a1b2c3d4-e5f6-4789-abcd-0123456789aZ", " a1b2c3d4-e5f6-4789-abcd-0123456789ab "]) {
    assert.equal(isValidD1DatabaseId(value), false, String(value));
  }
});

test("D1 database name validation allows configured singular and plural names only", async () => {
  const { isValidD1DatabaseName } = await import("../scripts/config-validation.js");
  assert.equal(isValidD1DatabaseName("autoforge-task"), true);
  assert.equal(isValidD1DatabaseName("autoforge-tasks"), true);
  for (const value of ["", "autoforge", "autoforge-task ", "autoforge-tasks-extra", "REPLACE_WITH_D1_DATABASE_NAME"]) {
    assert.equal(isValidD1DatabaseName(value), false, String(value));
  }
});
