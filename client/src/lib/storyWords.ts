// The plain words My Work uses: what each tab means, and when a story is due or was finished.
import { differenceInCalendarDays, format } from "date-fns";
import { istDate } from "@shared/istDate";

/** The statuses a story can be saved with, and the columns My Work shows. */
export const STATUSES = ["To Do", "In Progress", "Blocked", "Review", "Done"] as const;
export const COLUMNS = ["Backlog", ...STATUSES] as const;
export type Column = (typeof COLUMNS)[number];

/** Never started and the due day is over (India time). Nothing is changed on the story: a new due date brings it back to To Do. */
export const isBacklog = (s: { status: string; dueDate?: unknown }) => s.status === "To Do" && !!s.dueDate && istDate(new Date(s.dueDate as string)) < istDate();
export const columnOf = (s: { status: string; dueDate?: unknown }) => (isBacklog(s) ? "Backlog" : s.status) as Column;

/** The first words of the description, so a card says what the story is about before it is opened. */
export function preview(s: { title: string; description?: string | null }): string {
  const text = (s.description || "").replace(/\s+/g, " ").trim();
  return text && text.toLowerCase() !== s.title.trim().toLowerCase() ? text.slice(0, 220) : "";
}

export const STATUS_HELP: Record<string, { means: string; next: string; empty: string }> = {
  "Backlog": { means: "The date has passed and it was never started.", next: "Start it, or open it and set a new date to move it back to To Do.", empty: "Nothing has been left behind." },
  "To Do": { means: "Not started yet.", next: "When you begin one, change it to In Progress.", empty: "Nothing waiting to be started." },
  "In Progress": { means: "Being worked on now.", next: "When it is finished, change it to Done.", empty: "Nothing is being worked on right now. Start one from To Do." },
  "Blocked": { means: "Stuck: waiting for someone or something.", next: "Open it and write in a comment what is needed.", empty: "Nothing is stuck." },
  "Review": { means: "Finished, waiting for someone to check it.", next: "Once it is checked, change it to Done.", empty: "Nothing is waiting to be checked." },
  "Done": { means: "Finished work, newest first.", next: "", empty: "Nothing finished yet." },
};

type Story = { status: string; dueDate?: unknown; updatedAt?: unknown };
export type DueTone = "late" | "soon" | "plain";

/** "Due today", "3 days late", "Finished yesterday": and the heading the story sits under. */
export function dueWords(s: Story, now = new Date()): { text: string; group: string; tone: DueTone } {
  if (s.status === "Done") {
    const at = new Date((s.updatedAt as string) || now), ago = differenceInCalendarDays(now, at);
    const day = ago <= 0 ? "today" : ago === 1 ? "yesterday" : format(at, "EEE d MMM");
    return { text: `Finished ${day}`, group: ago <= 0 ? "Finished today" : ago === 1 ? "Finished yesterday" : "Finished earlier", tone: "plain" };
  }
  if (!s.dueDate) return { text: "No due date", group: "No due date", tone: "plain" };
  const due = new Date(s.dueDate as string), days = differenceInCalendarDays(due, now);
  if (due.getTime() < now.getTime()) return { text: days >= 0 ? "Late: was due today" : days === -1 ? "Late: was due yesterday" : `${-days} days late`, group: "Late", tone: "late" };
  if (days === 0) return { text: "Due today", group: "Due today", tone: "soon" };
  if (days === 1) return { text: "Due tomorrow", group: "Due tomorrow", tone: "soon" };
  return { text: `Due ${format(due, "EEE d MMM")}`, group: "Due later", tone: "plain" };
}
