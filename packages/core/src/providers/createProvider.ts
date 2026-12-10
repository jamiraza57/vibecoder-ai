import { AnthropicProvider } from "./AnthropicProvider";
import { GoogleProvider } from "./GoogleProvider";
import { ModelProvider } from "./ModelProvider";

export interface ProviderSelection {
  provider: ModelProvider;
  providerName: "anthropic" | "google";
  model: string;
}

export interface ProviderEnv {
  MODEL_PROVIDER?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  GOOGLE_API_KEY?: string;
  GOOGLE_MODEL?: string;
  [key: string]: string | undefined;
}

/**
 * Picks and constructs a ModelProvider from environment configuration. Pure
 * function of its inputs (no direct process.env read) so it's unit-testable
 * without mutating global env state.
 *
 * Selection rule: MODEL_PROVIDER wins if set. Otherwise, if exactly one of
 * ANTHROPIC_API_KEY / GOOGLE_API_KEY is present, that provider is used. If
 * both or neither are present, this throws with a clear message rather than
 * guessing — a silently-wrong provider choice is worse than a loud error.
 */
export function createProviderFromEnv(env: ProviderEnv, modelOverride?: string): ProviderSelection {
  const hasAnthropic = !!env.ANTHROPIC_API_KEY;
  const hasGoogle = !!env.GOOGLE_API_KEY;

  let providerName = (env.MODEL_PROVIDER ?? "").trim().toLowerCase();

  if (!providerName) {
    if (hasAnthropic && hasGoogle) {
      throw new Error(
        "Both ANTHROPIC_API_KEY and GOOGLE_API_KEY are set. Set MODEL_PROVIDER=anthropic or MODEL_PROVIDER=google to choose which one to use."
      );
    }
    if (hasAnthropic) providerName = "anthropic";
    else if (hasGoogle) providerName = "google";
    else {
      throw new Error(
        "No model provider configured. Set ANTHROPIC_API_KEY (with ANTHROPIC_MODEL) or GOOGLE_API_KEY (with GOOGLE_MODEL)."
      );
    }
  }

  if (providerName === "anthropic") {
    const apiKey = env.ANTHROPIC_API_KEY;
    const model = modelOverride || env.ANTHROPIC_MODEL;
    if (!apiKey) throw new Error("MODEL_PROVIDER=anthropic but ANTHROPIC_API_KEY is not set.");
    if (!model) throw new Error("No Anthropic model id given. Set ANTHROPIC_MODEL or pass --model.");
    return { provider: new AnthropicProvider({ apiKey, model }), providerName: "anthropic", model };
  }

  if (providerName === "google") {
    const apiKey = env.GOOGLE_API_KEY;
    const model = modelOverride || env.GOOGLE_MODEL;
    if (!apiKey) throw new Error("MODEL_PROVIDER=google but GOOGLE_API_KEY is not set.");
    if (!model) throw new Error("No Google model id given. Set GOOGLE_MODEL or pass --model.");
    return { provider: new GoogleProvider({ apiKey, model }), providerName: "google", model };
  }

  throw new Error(`Unknown MODEL_PROVIDER "${providerName}". Use "anthropic" or "google".`);
}
