import { ContentBlock, ModelMessage, ModelResponse, ToolDefinition } from "../ModelProvider";

/**
 * Translation layer between our shared (Anthropic-shaped) wire types and the
 * Gemini `generateContent` REST API's request/response shape, confirmed
 * current (not deprecated) against the official docs at
 * https://ai.google.dev/api/generate-content as of this writing.
 *
 * Kept as pure functions, separate from GoogleProvider's network code, so the
 * translation logic can be unit-tested without hitting the real API.
 *
 * Key mismatch this file has to bridge: our ToolUseBlock/ToolResultBlock pair
 * is matched by a synthetic `id` (Anthropic-style), but Gemini's
 * functionCall/functionResponse parts carry no call id at all — they are
 * matched by function `name`. We invent an id when parsing a Gemini response
 * (so the rest of the app, which assumes every tool_use has an id, keeps
 * working unmodified) and resolve it back to a name via a lookup built from
 * message history when converting back to Gemini's shape.
 */

export interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  /**
   * Thinking models attach this to a functionCall part (only the first of a
   * parallel batch) and sometimes to the final text part. It must be returned
   * unchanged in the same part, or Gemini answers 400 ("Function call ... is
   * missing a thought_signature"). Google's docs show both camelCase and
   * snake_case spellings, so reading accepts either; we always write camelCase.
   */
  thoughtSignature?: string;
  thought_signature?: string;
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: { role?: string; parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

let callIdCounter = 0;

/** Reset the synthetic call-id counter. Exposed for deterministic tests only. */
export function _resetCallIdCounterForTests(): void {
  callIdCounter = 0;
}

function nextSyntheticId(): string {
  callIdCounter += 1;
  return `gemini_call_${callIdCounter}`;
}

/**
 * Build a tool_use_id -> function name lookup by scanning every assistant
 * message's tool_use blocks across the whole conversation. Needed because
 * ToolResultBlock only carries the id, not the name, but Gemini's
 * functionResponse requires the name.
 */
function buildIdToNameMap(messages: ModelMessage[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const message of messages) {
    if (typeof message.content === "string") continue;
    for (const block of message.content) {
      if (block.type === "tool_use") {
        map.set(block.id, block.name);
      }
    }
  }
  return map;
}

export function toGeminiContents(messages: ModelMessage[]): GeminiContent[] {
  const idToName = buildIdToNameMap(messages);

  return messages.map((message): GeminiContent => {
    const role = message.role === "assistant" ? "model" : "user";

    if (typeof message.content === "string") {
      return { role, parts: [{ text: message.content }] };
    }

    const parts: GeminiPart[] = message.content.map((block): GeminiPart => {
      if (block.type === "text") {
        return block.thoughtSignature
          ? { text: block.text, thoughtSignature: block.thoughtSignature }
          : { text: block.text };
      }
      if (block.type === "tool_use") {
        const part: GeminiPart = { functionCall: { name: block.name, args: block.input } };
        if (block.thoughtSignature) part.thoughtSignature = block.thoughtSignature;
        return part;
      }
      // tool_result
      const name = idToName.get(block.tool_use_id) ?? "unknown_function";
      const response = block.is_error
        ? { error: block.content }
        : { output: block.content };
      return { functionResponse: { name, response } };
    });

    return { role, parts };
  });
}

export function toGeminiTools(
  tools: ToolDefinition[] | undefined
): Array<{ functionDeclarations: GeminiFunctionDeclaration[] }> | undefined {
  if (!tools || tools.length === 0) return undefined;
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.input_schema,
      })),
    },
  ];
}

export function fromGeminiResponse(raw: GeminiGenerateContentResponse): ModelResponse {
  const candidate = raw.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];

  const content: ContentBlock[] = parts.map((part): ContentBlock => {
    const signature = part.thoughtSignature ?? part.thought_signature;
    if (part.functionCall) {
      const block: ContentBlock = {
        type: "tool_use",
        id: nextSyntheticId(),
        name: part.functionCall.name,
        input: part.functionCall.args ?? {},
      };
      if (signature) block.thoughtSignature = signature;
      return block;
    }
    const block: ContentBlock = { type: "text", text: part.text ?? "" };
    if (signature) block.thoughtSignature = signature;
    return block;
  });

  const hasToolUse = content.some((block) => block.type === "tool_use");
  const stopReason = hasToolUse ? "tool_use" : candidate?.finishReason ?? "unknown";

  const usage = raw.usageMetadata
    ? {
        inputTokens: raw.usageMetadata.promptTokenCount ?? 0,
        outputTokens: raw.usageMetadata.candidatesTokenCount ?? 0,
      }
    : undefined;

  return { content, stopReason, usage };
}
