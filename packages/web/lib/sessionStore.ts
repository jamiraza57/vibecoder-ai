import type { ModelMessage } from "vibecoder-ai";

export interface ChatSession {
  workspaceRoot: string;
  messages: ModelMessage[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Process-local in-memory store. This is fine for the intended use case (one
 * developer running `npm run dev` locally against their own machine) but
 * does NOT survive a server restart and does NOT work across multiple
 * serverless instances — there is deliberately no database here. If this
 * ever needs to run as a real multi-instance deployment, this is the file
 * to replace with a real store (see ARCHITECTURE.md).
 */
const sessions = new Map<string, ChatSession>();

export function getOrCreateSession(sessionId: string, workspaceRoot: string): ChatSession {
  const existing = sessions.get(sessionId);
  if (existing) {
    // Allow switching workspace mid-session by starting a fresh conversation history —
    // continuing an agent conversation against a different directory would be incoherent.
    if (existing.workspaceRoot !== workspaceRoot) {
      const fresh: ChatSession = { workspaceRoot, messages: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      sessions.set(sessionId, fresh);
      return fresh;
    }
    return existing;
  }
  const created: ChatSession = { workspaceRoot, messages: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  sessions.set(sessionId, created);
  return created;
}

export function updateSessionMessages(sessionId: string, messages: ModelMessage[]): void {
  const session = sessions.get(sessionId);
  if (!session) return;
  session.messages = messages;
  session.updatedAt = new Date().toISOString();
}

export function resetSession(sessionId: string): void {
  sessions.delete(sessionId);
}
