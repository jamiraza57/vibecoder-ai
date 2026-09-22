interface PendingConfirmation {
  resolve: (approved: boolean) => void;
  createdAt: number;
}

const pending = new Map<string, PendingConfirmation>();

/** Registers a new pending confirmation and returns [confirmId, promiseThatResolvesWhenAnswered]. */
export function registerConfirmation(): [string, Promise<boolean>] {
  const id = crypto.randomUUID();
  const promise = new Promise<boolean>((resolve) => {
    pending.set(id, { resolve, createdAt: Date.now() });
  });
  return [id, promise];
}

/** Called by POST /api/confirm when the browser user clicks Approve/Deny. Returns false if the id is unknown (already answered or expired). */
export function answerConfirmation(id: string, approved: boolean): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  pending.delete(id);
  entry.resolve(approved);
  return true;
}
