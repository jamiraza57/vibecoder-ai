import { ChatRequest, ModelProvider, ModelResponse } from "./ModelProvider";
import {
  fromGeminiResponse,
  GeminiGenerateContentResponse,
  toGeminiContents,
  toGeminiTools,
} from "./google/convert";

export interface GoogleProviderOptions {
  apiKey: string;
  /**
   * No default hardcoded on purpose, same reasoning as AnthropicProvider:
   * set via GOOGLE_MODEL env var / --model flag. Check Google's current
   * Gemini model list (https://ai.google.dev/gemini-api/docs/models) if
   * unsure which id to use.
   */
  model: string;
  /** Override for tests; defaults to the real Gemini API host. */
  baseUrl?: string;
}

const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

/**
 * ModelProvider implementation for Google's Gemini API, targeting the
 * classic/stable `generateContent` REST endpoint (confirmed current, not
 * deprecated, as of this writing — see convert.ts for the doc reference).
 * Uses the platform's native fetch (Node 18+) rather than the `@google/genai`
 * SDK, since that SDK's documented examples covered a different, newer
 * "Interactions API" whose shape was not verified for this use case.
 */
export class GoogleProvider implements ModelProvider {
  readonly name = "google";
  private apiKey: string;
  private model: string;
  private baseUrl: string;

  constructor(opts: GoogleProviderOptions) {
    if (!opts.apiKey) {
      throw new Error("GoogleProvider requires an API key (GOOGLE_API_KEY).");
    }
    if (!opts.model) {
      throw new Error("GoogleProvider requires a model id (GOOGLE_MODEL / --model).");
    }
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.baseUrl = opts.baseUrl ?? DEFAULT_BASE_URL;
  }

  supportsTools(): boolean {
    return true;
  }

  supportsVision(): boolean {
    // Gemini models generally support image input, but this provider only
    // implements text/tool content translation so far — no image content
    // block exists yet in our shared ContentBlock union.
    return false;
  }

  async chat(request: ChatRequest): Promise<ModelResponse> {
    const body: Record<string, unknown> = {
      contents: toGeminiContents(request.messages),
    };

    if (request.system) {
      body.systemInstruction = { parts: [{ text: request.system }] };
    }

    const tools = toGeminiTools(request.tools);
    if (tools) {
      body.tools = tools;
    }

    if (request.maxTokens) {
      body.generationConfig = { maxOutputTokens: request.maxTokens };
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(
      this.apiKey
    )}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      let detail = "";
      try {
        const errBody = (await res.json()) as { error?: { message?: string } };
        detail = errBody.error?.message ?? JSON.stringify(errBody);
      } catch {
        detail = await res.text().catch(() => "");
      }
      throw new Error(`Gemini API request failed (${res.status} ${res.statusText}): ${detail}`);
    }

    const raw = (await res.json()) as GeminiGenerateContentResponse;
    return fromGeminiResponse(raw);
  }
}
