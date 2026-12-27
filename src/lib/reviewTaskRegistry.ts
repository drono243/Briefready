export type ReviewTaskKind = 'extract' | 'transcribe' | 'analyse';

export interface ActiveReviewTask {
  token: string;
  reviewId: string;
  kind: ReviewTaskKind;
  status: string;
  startedAt: number;
  controller: AbortController;
  cancelled: boolean;
}

const activeTasks = new Map<string, ActiveReviewTask>();
const listeners = new Set<() => void>();

let seq = 0;

function emit(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors.
    }
  }
}

export function subscribeReviewTasks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveReviewTask(reviewId: string | null | undefined): ActiveReviewTask | null {
  if (!reviewId) return null;
  return activeTasks.get(reviewId) ?? null;
}

export function isReviewTaskActive(reviewId: string | null | undefined): boolean {
  return Boolean(getActiveReviewTask(reviewId));
}

export function startReviewTask(
  reviewId: string,
  kind: ReviewTaskKind,
  initialStatus: string
): ActiveReviewTask | null {
  if (activeTasks.has(reviewId)) {
    return null; // Block duplicate submissions for the same review ID.
  }
  seq += 1;
  const task: ActiveReviewTask = {
    token: `task_${Date.now()}_${seq}`,
    reviewId,
    kind,
    status: initialStatus,
    startedAt: Date.now(),
    controller: new AbortController(),
    cancelled: false,
  };
  activeTasks.set(reviewId, task);
  emit();
  return task;
}

export function updateReviewTaskStatus(
  reviewId: string,
  token: string,
  status: string
): void {
  const existing = activeTasks.get(reviewId);
  if (!existing || existing.token !== token || existing.cancelled) return;
  existing.status = status;
  emit();
}

export function isReviewTaskCurrent(reviewId: string, token: string): boolean {
  const existing = activeTasks.get(reviewId);
  return Boolean(existing && existing.token === token && !existing.cancelled);
}

export function cancelReviewTask(reviewId: string): boolean {
  const existing = activeTasks.get(reviewId);
  if (!existing) return false;
  existing.cancelled = true;
  activeTasks.delete(reviewId);
  try {
    existing.controller.abort();
  } catch {
    // Ignore abort error.
  }
  emit();
  return true;
}

export function finishReviewTask(reviewId: string, token: string): void {
  const existing = activeTasks.get(reviewId);
  if (!existing || existing.token !== token) return;
  activeTasks.delete(reviewId);
  emit();
}

export function clearAllReviewTasksForTest(): void {
  for (const task of activeTasks.values()) {
    task.cancelled = true;
    try {
      task.controller.abort();
    } catch {
      // Ignore abort error.
    }
  }
  activeTasks.clear();
  emit();
}
