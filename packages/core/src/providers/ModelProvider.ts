export type Role = "user" | "assistant";

export interface TextBlock {
  type: "text";
  text: string;
  /**
   * Opaque provider-specific token (Gemini "thought signature") that must be
   * echoed back unchanged when this block is sent again as history. Ignored
   * by providers that don't use it.
   */
  thoughtSignature?: string;
}

export interface ToolUseBlock {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
  /**
   * Opaque provider-specific token (Gemini "thought signature") attached by
   * thinking models to a function call. Gemini rejects the next request with
   * a 400 if it is not returned unchanged in the same part, so it must
   * survive a round trip through the agent loop's message history.
   */
  thoughtSignature?: string;
}

export interface ToolResultBlock {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

export type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock;

export interface ModelMessage {
  role: Role;
  content: string | ContentBlock[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface ChatRequest {
  system?: string;
  messages: ModelMessage[];
  tools?: ToolDefinition[];
  maxTokens?: number;
}

export interface ModelResponse {
  content: ContentBlock[];
  stopReason: string;
  usage?: { inputTokens: number; outputTokens: number };
}

/**
 * Common contract every model provider implements. The agent loop and the
 * rest of the application talk only to this interface — never to a
 * provider's SDK types directly — so a new provider is a drop-in.
 */
export interface ModelProvider {
  readonly name: string;
  supportsTools(): boolean;
  supportsVision(): boolean;
  chat(request: ChatRequest): Promise<ModelResponse>;
}
