// Library entry point. Unlike index.ts (the CLI), importing this module has
// no side effects — safe to import from a long-running server process such
// as the Next.js web app in packages/web.

export { AnthropicProvider } from "./providers/AnthropicProvider";
export { GoogleProvider } from "./providers/GoogleProvider";
export * from "./providers/ModelProvider";
export { createProviderFromEnv } from "./providers/createProvider";
export type { ProviderSelection, ProviderEnv } from "./providers/createProvider";

export { buildDefaultRegistry, ToolRegistry } from "./tools";
export type { Tool, ToolContext, ToolResult, Permission } from "./tools";

export { AgentLoop } from "./agent/AgentLoop";
export type { AgentRun, AgentStep, AgentEvent, AgentLoopOptions, AgentState, ToolCallRecord } from "./agent/types";

export { buildProjectMap, formatProjectMap } from "./context";
export type { ProjectMap } from "./context";

export { createCheckpoint, listCheckpoints, revertToCheckpoint, CheckpointError } from "./git/checkpoint";
export type { Checkpoint } from "./git/checkpoint";

export { runVerification, formatVerificationReport } from "./verify";
export type { VerificationReport, VerificationResult, VerificationKind } from "./verify";
