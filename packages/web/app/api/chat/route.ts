import { NextRequest } from "next/server";
import * as path from "node:path";
import { AnthropicProvider, buildDefaultRegistry, AgentLoop, buildProjectMap, formatProjectMap, createCheckpoint, type Permission } from "vibecoder-ai";
import { getOrCreateSession, updateSessionMessages } from "@/lib/sessionStore";
import { registerConfirmation } from "@/lib/confirmRegistry";
import type { ChatRequestBody, ServerEvent } from "@/lib/protocol";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function ndjson(event: ServerEvent): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(event) + "\n");
}

export async function POST(req: NextRequest) {
  let body: ChatRequestBody;
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }

  if (!body.sessionId || !body.workspace || !body.task) {
    return new Response("sessionId, workspace, and task are required", { status: 400 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return new Response("ANTHROPIC_API_KEY is not set on the server.", { status: 500 });
  }
  const model = body.model || process.env.ANTHROPIC_MODEL;
  if (!model) {
    return new Response("No model configured. Set ANTHROPIC_MODEL or pass model in the request.", { status: 500 });
  }

  const workspaceRoot = path.resolve(body.workspace);
  const session = getOrCreateSession(body.sessionId, workspaceRoot);
  const autoApprove = new Set((body.autoApprove ?? []) as Permission[]);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ServerEvent) => controller.enqueue(ndjson(event));

      try {
        const provider = new AnthropicProvider({ apiKey, model });
        const registry = buildDefaultRegistry();
        const loop = new AgentLoop(provider, registry, workspaceRoot, model);

        const projectMap = await buildProjectMap(workspaceRoot);
        const projectContext = formatProjectMap(projectMap);

        if (body.checkpoint) {
          try {
            createCheckpoint(workspaceRoot, `chat-${new Date().toISOString()}`);
          } catch {
            // Non-fatal — e.g. not a git repo yet. The run proceeds without a checkpoint.
          }
        }

        const run = await loop.run(
          body.task,
          {
            maxSteps: body.maxSteps ?? 50,
            maxRepeatedIdenticalCalls: 3,
            projectContext,
            initialMessages: session.messages,
            onEvent: (e) => {
              if (e.type === "assistant_text") emit({ type: "assistant_text", text: e.text });
              else if (e.type === "tool_call_start") emit({ type: "tool_call_start", toolName: e.toolName, input: e.input });
              else if (e.type === "tool_call_end") emit({ type: "tool_call_end", toolName: e.toolName, ok: e.ok, summary: e.summary });
              else if (e.type === "loop_protection") emit({ type: "loop_protection", reason: e.reason });
            },
          },
          {
            confirm: async (message: string) => {
              const [confirmId, answered] = registerConfirmation();
              emit({ type: "confirm_request", confirmId, message });
              return answered; // blocks here until POST /api/confirm resolves it
            },
            autoApprove,
          }
        );

        updateSessionMessages(body.sessionId, run.finalMessages);
        emit({ type: "run_complete", state: run.state, finalText: run.finalText, failureReason: run.failureReason });
      } catch (err) {
        emit({ type: "error", message: (err as Error).message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
