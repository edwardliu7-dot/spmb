import assert from "node:assert/strict";
import test from "node:test";
// Node's native TypeScript runner needs the .ts extension; the project build does not.
// @ts-expect-error TS5097: test-only native Node import
import { isTransferRegistration, isValidTransferClass } from "./registration-type.ts";

test("only SD and SMP transfer applications use the separate unlimited quota", () => {
  assert.equal(isTransferRegistration("Pindahan", "SD"), true);
  assert.equal(isTransferRegistration("Pindahan", "SMP"), true);
  assert.equal(isTransferRegistration("Siswa Baru", "SD"), false);
  assert.equal(isTransferRegistration("Pindahan", "TK-A"), false);
});

test("transfer class is restricted to the grades in the selected level", () => {
  assert.equal(isValidTransferClass("SD", "1"), true);
  assert.equal(isValidTransferClass("SD", "6"), true);
  assert.equal(isValidTransferClass("SD", "7"), false);
  assert.equal(isValidTransferClass("SMP", "7"), true);
  assert.equal(isValidTransferClass("SMP", "9"), true);
  assert.equal(isValidTransferClass("SMP", "6"), false);
  assert.equal(isValidTransferClass("SMP", "10"), false);
});
