// Shared story and client project progress calculations.
// Keeps the Clients list, Client Detail page, server persistence, and Employee Dashboard in exact sync.

export const STATUS_PROGRESS: Record<string, number> = {
  "To Do": 0,
  Blocked: 15,
  "In Progress": 50,
  Review: 80,
  Done: 100,
};

export interface ProgressStory {
  status?: string | null;
  progressPercent?: number | null;
}

export interface ProgressBreakdown {
  percent: number;
  total: number;
  counts: {
    todo: number;
    inProgress: number;
    blocked: number;
    review: number;
    done: number;
  };
}

/**
 * Effective completion percentage (0-100) for a single story.
 * - Done is always 100%.
 * - Manual progressPercent (when 1-99, or 1-100 on non-Done/non-To-Do) is respected.
 * - Otherwise falls back to a sensible status baseline (Review 80%, In Progress 50%, Blocked 15%, To Do 0%).
 */
export function storyProgress(story: ProgressStory): number {
  const status = story.status ?? "To Do";
  if (status === "Done") return 100;
  const raw = Number(story.progressPercent ?? 0);
  const manual = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
  if (status === "To Do") return manual >= 100 ? 0 : manual;
  if (manual > 0 && manual < 100) return manual;
  return STATUS_PROGRESS[status] ?? 0;
}

/**
 * Overall project progress (0-100) and status counts across a set of stories.
 */
export function computeProgress(stories: ProgressStory[]): ProgressBreakdown {
  const counts = { todo: 0, inProgress: 0, blocked: 0, review: 0, done: 0 };
  const total = stories.length;
  if (total === 0) return { percent: 0, total: 0, counts };

  let sum = 0;
  for (const s of stories) {
    sum += storyProgress(s);
    switch (s.status) {
      case "Done":
        counts.done++;
        break;
      case "Review":
        counts.review++;
        break;
      case "In Progress":
        counts.inProgress++;
        break;
      case "Blocked":
        counts.blocked++;
        break;
      default:
        counts.todo++;
        break;
    }
  }

  return {
    percent: Math.round(sum / total),
    total,
    counts,
  };
}
