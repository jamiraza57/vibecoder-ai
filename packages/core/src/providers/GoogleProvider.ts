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
   * unsure which id to use — Google retires model ids over time, and a
   * retired one fails with a 404 whose message names the replacement.
   */
  model: string;
  /** Override for tests; defaults to the real Gemini API host. */
  baseUrl?: string;
  /**
   * How many times to retry a transient failure (HTTP 429 "rate limited" or
   * 503 "model overloaded / high demand" — both observed live against the
   * real API) before giving up. Each retry is a fresh attempt, so the total
   * number of HTTP requests for a persistently-failing call is maxRetries + 1.
   * Default 4. Set to 0 to disable retries entirely.
   */
  maxRetries?: number;
  /** Base delay in ms for exponential backoff (doubles each retry, with jitter). Default 1000. */
  retryBaseDelayMs?: number;
  /** Ceiling on any single backoff delay, in ms. Default 15000. */
  retryMaxDelayMs?: number;
  /** Injectable for tests, so retry-logic tests don't actually wait. Defaults to a real timer-based sleep. */
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MAX_RETRIES = 4;
const DEFAULT_RETRY_BASE_DELAY_MS = 1000;
const DEFAULT_RETRY_MAX_DELAY_MS = 15000;
const RETRYABLE_STATUSES = new Set([429, 503]);

function realSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readErrorDetail(res: Response): Promise<string> {
  try {
    const errBody = (await res.json()) as { error?: { message?: string } };
    return errBody.error?.message ?? JSON.stringify(errBody);
  } catch {
    return (await res.text().catch(() => "")) || "";
  }
}

/**
 * ModelProvider implementation for Google's Gemini API, targeting the
 * classic/stable `generateContent` REST endpoint (confirmed current, not
 * deprecated, as of this writing — see convert.ts for the doc reference, and
 * ARCHITECTURE.md for a note on Google now labeling that page "Legacy").
 * Uses the platform's native fetch (Node 18+) rather than the `@google/genai`
 * SDK, since that SDK's documented examples covered a different, newer
 * "Interactions API" whose shape was not verified for this use case.
 */
export class GoogleProvider implements ModelProvider {
  readonly name = "google";
  private apiKey: string;
  private model: string;
  private baseUrl: string;
  private maxRetries: number;
  private retryBaseDelayMs: number;
  private retryMaxDelayMs: number;
  private sleep: (ms: number) => Promise<void>;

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
    this.maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.retryBaseDelayMs = opts.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;
    this.retryMaxDelayMs = opts.retryMaxDelayMs ?? DEFAULT_RETRY_MAX_DELAY_MS;
    this.sleep = opts.sleep ?? realSleep;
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
    const payload = JSON.stringify(body);

    let attempt = 0;
    while (true) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });

      if (res.ok) {
        const raw = (await res.json()) as GeminiGenerateContentResponse;
        return fromGeminiResponse(raw);
      }

      const canRetry = RETRYABLE_STATUSES.has(res.status) && attempt < this.maxRetries;
      const detail = await readErrorDetail(res);

      if (!canRetry) {
        const triedNote = attempt > 0 ? ` (gave up after ${attempt + 1} attempts)` : "";
        throw new Error(`Gemini API request failed (${res.status} ${res.statusText})${triedNote}: ${detail}`);
      }

      attempt += 1;
      const exponential = this.retryBaseDelayMs * 2 ** (attempt - 1);
      const capped = Math.min(exponential, this.retryMaxDelayMs);
      const jittered = Math.round(capped * (0.5 + Math.random() * 0.5));
      await this.sleep(jittered);
    }
  }
}
