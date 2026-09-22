import { test } from "node:test";
import assert from "node:assert/strict";
import { registerConfirmation, answerConfirmation } from "../lib/confirmRegistry";

test("registerConfirmation's promise resolves with the answered value", async () => {
  const [id, promise] = registerConfirmation();
  const ok = answerConfirmation(id, true);
  assert.equal(ok, true);
  const approved = await promise;
  assert.equal(approved, true);
});

test("registerConfirmation's promise resolves false when denied", async () => {
  const [id, promise] = registerConfirmation();
  answerConfirmation(id, false);
  assert.equal(await promise, false);
});

test("answerConfirmation returns false for an unknown id", () => {
  assert.equal(answerConfirmation("does-not-exist", true), false);
});

test("answerConfirmation can only resolve a given id once", () => {
  const [id] = registerConfirmation();
  assert.equal(answerConfirmation(id, true), true);
  assert.equal(answerConfirmation(id, true), false);
});

test("each registration gets a distinct id", () => {
  const [id1] = registerConfirmation();
  const [id2] = registerConfirmation();
  assert.notEqual(id1, id2);
});
