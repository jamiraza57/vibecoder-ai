import { test } from "node:test";
import assert from "node:assert/strict";
import { createProviderFromEnv } from "../src/providers/createProvider";
import { AnthropicProvider } from "../src/providers/AnthropicProvider";
import { GoogleProvider } from "../src/providers/GoogleProvider";

test("createProviderFromEnv picks anthropic when only its key is set", () => {
  const selection = createProviderFromEnv({ ANTHROPIC_API_KEY: "key", ANTHROPIC_MODEL: "claude-x" });
  assert.equal(selection.providerName, "anthropic");
  assert.equal(selection.model, "claude-x");
  assert.ok(selection.provider instanceof AnthropicProvider);
});

test("createProviderFromEnv picks google when only its key is set", () => {
  const selection = createProviderFromEnv({ GOOGLE_API_KEY: "key", GOOGLE_MODEL: "gemini-x" });
  assert.equal(selection.providerName, "google");
  assert.equal(selection.model, "gemini-x");
  assert.ok(selection.provider instanceof GoogleProvider);
});

test("createProviderFromEnv throws when both keys are set and MODEL_PROVIDER is unset", () => {
  assert.throws(
    () =>
      createProviderFromEnv({
        ANTHROPIC_API_KEY: "a",
        ANTHROPIC_MODEL: "claude-x",
        GOOGLE_API_KEY: "g",
        GOOGLE_MODEL: "gemini-x",
      }),
    /Both ANTHROPIC_API_KEY and GOOGLE_API_KEY/
  );
});

test("createProviderFromEnv honors an explicit MODEL_PROVIDER even when both keys are set", () => {
  const selection = createProviderFromEnv({
    MODEL_PROVIDER: "google",
    ANTHROPIC_API_KEY: "a",
    ANTHROPIC_MODEL: "claude-x",
    GOOGLE_API_KEY: "g",
    GOOGLE_MODEL: "gemini-x",
  });
  assert.equal(selection.providerName, "google");
});

test("createProviderFromEnv throws when neither key is set", () => {
  assert.throws(() => createProviderFromEnv({}), /No model provider configured/);
});

test("createProviderFromEnv throws a clear error for an unknown MODEL_PROVIDER value", () => {
  assert.throws(
    () => createProviderFromEnv({ MODEL_PROVIDER: "openai", ANTHROPIC_API_KEY: "a" }),
    /Unknown MODEL_PROVIDER "openai"/
  );
});

test("createProviderFromEnv throws when the selected provider's model id is missing", () => {
  assert.throws(
    () => createProviderFromEnv({ ANTHROPIC_API_KEY: "a" }),
    /No Anthropic model id given/
  );
  assert.throws(
    () => createProviderFromEnv({ GOOGLE_API_KEY: "g" }),
    /No Google model id given/
  );
});

test("createProviderFromEnv lets a modelOverride (e.g. --model flag) take precedence over the env model var", () => {
  const selection = createProviderFromEnv(
    { ANTHROPIC_API_KEY: "a", ANTHROPIC_MODEL: "claude-env" },
    "claude-override"
  );
  assert.equal(selection.model, "claude-override");
});
