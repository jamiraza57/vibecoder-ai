import type { AgentState } from "vibecoder-ai";

export type ServerEvent =
  | { type: "assistant_text"; text: string }
  | { type: "tool_call_start"; toolName: string; input: Record<string, unknown> }
  | { type: "tool_call_end"; toolName: string; ok: boolean; summary: string }
  | { type: "confirm_request"; confirmId: string; message: string }
  | { type: "loop_protection"; reason: string }
  | { type: "run_complete"; state: AgentState; finalText?: string; failureReason?: string }
  | { type: "error"; message: string };

export interface ChatRequestBody {
  sessionId: string;
  workspace: string;
  model?: string;
  task: string;
  maxSteps?: number;
  autoApprove?: string[];
  checkpoint?: boolean;
}

export interface ConfirmRequestBody {
  confirmId: string;
  approved: boolean;
}
