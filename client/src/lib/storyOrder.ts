import type { Story } from "@shared/schema";

const time = (v: unknown) => (v ? new Date(v as string).getTime() : Infinity);

/** What to do first is on top: soonest (or longest overdue) due date. Done shows the latest finished first. */
export function sortStories(list: Story[], status: string): Story[] {
  return [...list].sort((a, b) =>
    status === "Done" ? time(b.updatedAt) - time(a.updatedAt) : time(a.dueDate) - time(b.dueDate));
}
