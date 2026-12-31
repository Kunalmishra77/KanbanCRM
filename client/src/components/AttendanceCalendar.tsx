import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAttendance, useMarkAttendance } from "@/lib/attendanceQueries";
import { useUsers } from "@/lib/queries";
import { fullName } from "@/lib/assignee";
import { istDate } from "@shared/istDate";
import { dayCounts, type AttRow, type AttStatus } from "@shared/attendance";

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SECTIONS: { status: AttStatus; title: string; tone: string }[] = [
  { status: "absent", title: "Absent: did not update", tone: "text-red-600 dark:text-red-300" },
  { status: "pending", title: "Not updated yet", tone: "text-amber-600 dark:text-amber-300" },
  { status: "present", title: "Present: updated", tone: "text-emerald-600 dark:text-emerald-300" },
];

/**
 * Month calendar of who updated their daily stories or commented on a story. A day shows how many were present / absent; tapping a day lists the people,
 * with who did not update. Absent and present can be set by hand (and taken off again) by the team lead, founders and the Chief of Staff.
 */
export function AttendanceCalendar({ mineOnly = false, myId }: { mineOnly?: boolean; myId?: string }) {
  const { toast } = useToast();
  const today = istDate();
  const [ym, setYm] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState<string | null>(null);
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const from = `${ym}-01`, to = `${ym}-${pad(last)}`;
  const { data, isLoading, isError } = useAttendance(from, to);
  const mark = useMarkAttendance();
  const { data: users = [] } = useUsers();

  const rows = useMemo(() => (data?.rows ?? []).filter((r) => !mineOnly || r.userId === myId), [data, mineOnly, myId]);
  const counts = useMemo(() => dayCounts(rows), [rows]);
  const totals = useMemo(() => { let present = 0, absent = 0; counts.forEach((c) => { present += c.present; absent += c.absent; }); return { present, absent }; }, [counts]);
  const canMark = new Set(data?.canMarkIds ?? []);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: last }, (_, i) => `${ym}-${pad(i + 1)}`)];
  const shift = (d: number) => { const t = new Date(y, m - 1 + d, 1); setYm(`${t.getFullYear()}-${pad(t.getMonth() + 1)}`); setPicked(null); };
  const dayRows = picked ? rows.filter((r) => r.date === picked) : [];
  // People I may mark who have no entry that day (no daily story), so they can still be marked absent or present
  const unlisted = picked && picked <= today
    ? (users as any[]).filter((u) => canMark.has(u.id) && (!mineOnly || u.id === myId) && !dayRows.some((r) => r.userId === u.id))
    : [];
  const setMark = (r: Pick<AttRow, "userId" | "date">, next: "absent" | "present" | null) =>
    mark.mutate({ userId: r.userId, date: r.date, mark: next }, { onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }) });

  return (
    <Card data-testid="attendance-card">
      <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{mineOnly ? "My attendance" : "Present / absent"}</CardTitle>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Previous month" onClick={() => shift(-1)} data-testid="att-prev"><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-[8.5rem] text-center text-sm font-medium" data-testid="att-month">{MONTHS[m - 1]} {y}</span>
            <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Next month" onClick={() => shift(1)} disabled={ym >= today.slice(0, 7)} data-testid="att-next"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Tap a day to see who was present and absent.</p>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        {isLoading ? <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          : isError ? <p className="text-sm text-red-600">Could not load attendance.</p> : (
          <>
            <div className="mb-2 flex flex-wrap gap-2" data-testid="att-summary">
              <span className="rounded-full bg-emerald-500/15 px-4 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">Present: {totals.present}</span>
              <span className="rounded-full bg-red-500/15 px-4 py-1 text-xs font-medium text-red-700 dark:text-red-300">Absent: {totals.absent}</span>
              <span className="text-xs text-muted-foreground self-center">{mineOnly ? "days in " : "person-days in "}{MONTHS[m - 1]}</span>
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-xs font-medium text-muted-foreground mb-1">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}</div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2" data-testid="att-grid">
              {cells.map((d, i) => {
                if (!d) return <div key={`b${i}`} />;
                const c = counts.get(d);
                const future = d > today;
                const tone = !c || future ? "bg-muted/20 border-border/50" : c.absent > 0 ? "bg-red-500/10 border-red-300/60 dark:border-red-500/40" : c.pending > 0 ? "bg-amber-500/10 border-amber-300/60 dark:border-amber-500/40" : c.present > 0 ? "bg-emerald-500/10 border-emerald-300/60 dark:border-emerald-500/40" : "bg-muted/20 border-border/50";
                return (
                  <button key={d} type="button" onClick={() => setPicked(picked === d ? null : d)} data-testid={`att-day-${d}`} aria-pressed={picked === d}
                    className={cn("min-w-0 overflow-hidden min-h-10 sm:min-h-12 rounded-lg border p-1 sm:p-2 text-center sm:text-left transition-colors hover:brightness-95", tone, picked === d && "ring-2 ring-primary", d === today && "outline outline-2 -outline-offset-2 outline-foreground/50", future && "opacity-50")}>
                    <div className="text-sm font-semibold">{+d.slice(8)}{d === today && <span className="ml-1 hidden text-xs font-medium sm:inline">today</span>}</div>
                    {c && !future ? (
                      // Phones show the counts only (✗ 2); the words stay for screen readers and wider screens
                      <div className="mt-1 space-y-1 text-xs leading-tight whitespace-nowrap">
                        {c.absent > 0 && <div className="font-semibold text-red-600 dark:text-red-300" data-testid={`att-absent-${d}`}>✗ {c.absent}<span className="sr-only sm:not-sr-only"> absent</span></div>}
                        {c.present > 0 && <div className="text-emerald-700 dark:text-emerald-300" data-testid={`att-present-${d}`}>✓ {c.present}<span className="sr-only sm:not-sr-only"> present</span></div>}
                        {c.pending > 0 && <div className="text-amber-700 dark:text-amber-300">… {c.pending}<span className="sr-only sm:not-sr-only"> not yet</span></div>}
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-emerald-500/30" /><span className="font-medium text-emerald-700 dark:text-emerald-300">✓ present</span> (updated or commented on a story that day)</span>
              <span className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-red-500/30" /><span className="font-medium text-red-700 dark:text-red-300">✗ absent</span> (had work and updated nothing; counted for all stories from 1 Jan)</span>
              <span className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-amber-500/30" /><span className="font-medium text-amber-700 dark:text-amber-300">… not yet</span> (today, still time)</span>
            </div>
            {picked && (
              <div className="mt-4 space-y-4" data-testid="att-detail">
                <h4 className="text-sm font-semibold">{new Date(picked + "T12:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</h4>
                {dayRows.length === 0 && <p className="text-sm text-muted-foreground">No daily stories were due on this day.</p>}
                {SECTIONS.map((s) => {
                  const list = dayRows.filter((r) => r.status === s.status);
                  if (!list.length) return null;
                  return (
                    <div key={s.status} data-testid={`att-section-${s.status}`}>
                      <p className={cn("text-xs font-semibold mb-1", s.tone)}>{s.title} ({list.length})</p>
                      <ul className="space-y-1">
                        {list.map((r) => (
                          <li key={r.userId} className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 px-2 py-2 text-sm" data-testid={`att-person-${r.userId}`}>
                            <span className="font-medium">{r.userName}</span>
                            {r.team && <span className="text-xs text-muted-foreground">{r.team}</span>}
                            <span className="text-xs text-muted-foreground">{r.stories ? `${r.updated} of ${r.stories} daily ${r.stories === 1 ? "story" : "stories"} updated` : r.commented ? "commented on a story" : r.acted ? "updated a story" : "no story updated"}{r.stories && !r.updated && r.commented ? " · commented on another story" : ""}</span>
                            {r.mark && (r.markedByName?.startsWith("Office check-in")
                              ? <span className="rounded bg-emerald-500/15 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-300" data-testid={`att-auto-${r.userId}`}>{r.markedByName}</span>
                              : <span className="rounded bg-muted px-2 py-1 text-xs" data-testid={`att-manual-${r.userId}`}>marked {r.mark} by hand{r.markedByName ? ` · ${r.markedByName}` : ""}</span>)}
                            {canMark.has(r.userId) && (
                              <span className="ml-auto flex gap-1">
                                {r.mark ? (
                                  <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, null)} data-testid={`att-clear-${r.userId}`}>Remove mark</Button>
                                ) : r.status === "present" ? (
                                  <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, "absent")} data-testid={`att-absent-btn-${r.userId}`}>Mark absent</Button>
                                ) : (
                                  <>
                                    {r.status === "pending" && <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, "absent")} data-testid={`att-absent-btn-${r.userId}`}>Mark absent</Button>}
                                    <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark(r, "present")} data-testid={`att-present-btn-${r.userId}`}>Mark present</Button>
                                  </>
                                )}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
                {unlisted.length > 0 && (
                  <details data-testid="att-unlisted">
                    <summary className="cursor-pointer text-xs font-semibold text-muted-foreground min-h-[32px]">Not counted this day ({unlisted.length})</summary>
                    <ul className="mt-1 space-y-1">
                      {unlisted.map((u) => (
                        <li key={u.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 px-2 py-2 text-sm">
                          <span className="font-medium">{fullName(u)}</span>
                          <span className="ml-auto flex gap-1">
                            <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark({ userId: u.id, date: picked }, "absent")} data-testid={`att-absent-btn-${u.id}`}>Mark absent</Button>
                            <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => setMark({ userId: u.id, date: picked }, "present")} data-testid={`att-present-btn-${u.id}`}>Mark present</Button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** In a daily story: whether its owner counts as present or absent that day, with the hand mark for those who may set it. */
export function StoryAttendance({ userId, date }: { userId: string | null | undefined; date: string | null | undefined }) {
  const { toast } = useToast();
  const { data } = useAttendance(date || "1970-01-01", date || "1970-01-01");
  const mark = useMarkAttendance();
  if (!userId || !date || !data) return null;
  const r = (data.rows ?? []).find((x) => x.userId === userId && x.date === date);
  if (!r) return null;
  const can = (data.canMarkIds ?? []).includes(userId);
  const label = r.status === "present" ? "Present" : r.status === "absent" ? "Absent" : "Not updated yet";
  const tone = r.status === "present" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : r.status === "absent" ? "bg-red-500/15 text-red-700 dark:text-red-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300";
  const set = (next: "absent" | "present" | null) => mark.mutate({ userId, date, mark: next }, { onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }) });
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="story-attendance">
      <span className={cn("rounded-full px-2 py-1 font-medium", tone)} data-testid="story-attendance-status">{label}{r.mark ? " (marked by hand)" : ""}</span>
      {can && (r.mark
        ? <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => set(null)} data-testid="story-attendance-clear">Remove mark</Button>
        : r.status === "absent"
          ? <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => set("present")} data-testid="story-attendance-present">Mark present</Button>
          : <Button size="sm" variant="outline" className="h-8" disabled={mark.isPending} onClick={() => set("absent")} data-testid="story-attendance-absent">Mark absent</Button>)}
    </div>
  );
}
