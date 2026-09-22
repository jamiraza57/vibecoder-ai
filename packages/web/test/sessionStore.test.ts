import { test } from "node:test";
import assert from "node:assert/strict";
import { getOrCreateSession, updateSessionMessages, resetSession } from "../lib/sessionStore";

test("getOrCreateSession creates a fresh session with empty messages", () => {
  const session = getOrCreateSession("session-a", "/tmp/workspace-a");
  assert.equal(session.workspaceRoot, "/tmp/workspace-a");
  assert.deepEqual(session.messages, []);
});

test("getOrCreateSession returns the same session on a second call with the same workspace", () => {
  const first = getOrCreateSession("session-b", "/tmp/workspace-b");
  updateSessionMessages("session-b", [{ role: "user", content: "hello" }]);
  const second = getOrCreateSession("session-b", "/tmp/workspace-b");
  assert.equal(second.messages.length, 1);
  assert.notEqual(first, undefined);
});

test("getOrCreateSession starts a fresh conversation when the workspace changes", () => {
  getOrCreateSession("session-c", "/tmp/workspace-c1");
  updateSessionMessages("session-c", [{ role: "user", content: "in workspace 1" }]);

  const switched = getOrCreateSession("session-c", "/tmp/workspace-c2");
  assert.equal(switched.workspaceRoot, "/tmp/workspace-c2");
  assert.deepEqual(switched.messages, []);
});

test("updateSessionMessages is a no-op for an unknown session id", () => {
  // Must not throw.
  updateSessionMessages("never-created", [{ role: "user", content: "x" }]);
});

test("resetSession removes the session so the next call creates a fresh one", () => {
  getOrCreateSession("session-d", "/tmp/workspace-d");
  updateSessionMessages("session-d", [{ role: "user", content: "x" }]);
  resetSession("session-d");

  const fresh = getOrCreateSession("session-d", "/tmp/workspace-d");
  assert.deepEqual(fresh.messages, []);
});
