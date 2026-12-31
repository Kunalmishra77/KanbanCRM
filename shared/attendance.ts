// Present / absent for a person on a day, worked out from their daily (repeating) stories and the comments they wrote, unless someone marked it by hand.
export type AttStatus = "present" | "absent" | "pending";
export type AttMark = "present" | "absent" | null;

/** Comments count towards attendance from the day that rule went live. Earlier days are judged by the rule of their time. */
export const COMMENT_COUNTS_FROM = "2026-12-26";
/** From this day, anyone with unfinished work who updates nothing all day is absent (Sundays and founders excepted). */
export const OPEN_WORK_COUNTS_FROM = "2027-01-01";

/**
 * - A hand mark always wins (it can be taken off again).
 * - Otherwise: updated a daily story (even if it was done late), commented, or (from 1 Jan) changed any story that day -> present;
 *   neither and the day is over -> absent; neither yet today -> pending.
 */
export function attendanceStatus(a: { date: string; today: string; updated: number; commented?: boolean; acted?: boolean; mark: AttMark }): AttStatus {
  if (a.mark) return a.mark;
  if (a.updated > 0 || a.commented || a.acted) return "present";
  return a.date < a.today ? "absent" : "pending";
}

export type AttRow = { userId: string; userName: string; team: string | null; date: string; stories: number; updated: number; commented?: boolean; acted?: boolean; mark: AttMark; markedByName?: string | null; status: AttStatus };

/** Counts per day for the calendar. */
export function dayCounts(rows: AttRow[]): Map<string, { present: number; absent: number; pending: number }> {
  const out = new Map<string, { present: number; absent: number; pending: number }>();
  for (const r of rows) {
    const c = out.get(r.date) ?? { present: 0, absent: 0, pending: 0 };
    c[r.status]++;
    out.set(r.date, c);
  }
  return out;
}
