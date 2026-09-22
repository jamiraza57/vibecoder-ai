export type ActivityEvent =
  | { type: "assistant_text"; text: string }
  | { type: "tool_call_start"; toolName: string; input: Record<string, unknown> }
  | { type: "tool_call_end"; toolName: string; ok: boolean; summary: string }
  | { type: "loop_protection"; reason: string };

export interface PendingConfirm {
  confirmId: string;
  message: string;
}

export interface ChatTurn {
  id: string;
  userText: string;
  events: ActivityEvent[];
  pendingConfirm: PendingConfirm | null;
  finalText?: string;
  state?: "COMPLETED" | "FAILED" | "CANCELLED";
  failureReason?: string;
  error?: string;
  streaming: boolean;
}
