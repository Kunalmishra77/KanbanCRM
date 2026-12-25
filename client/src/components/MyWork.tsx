import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle, CalendarClock, CheckCircle2, Flame, Sun, Snowflake, Inbox, Send, KanbanSquare, Eye, UserCheck, TrendingUp, Trophy } from "lucide-react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { computeProgress } from "@shared/progress";
import { inBoard, isWaiting } from "@/lib/boards";
import { MentionInbox } from "@/components/MentionInbox";
import { useAuth } from "@/lib/auth";
import { isAssignedTo } from "@/lib/assignee";
import { format, startOfDay, addDays, startOfWeek, startOfMonth, endOfMonth, subMonths, subDays } from "date-fns";
import { cn } from "@/lib/utils";
import type { Client, Story } from "@shared/schema";
import { useParties } from "@/lib/parties";
import { SalesToday } from "@/components/SalesToday";
import { DeskToday } from "@/components/DeskToday";
import { perms } from "@shared/roles";

const ymd = (d: Date) => format(d, "yyyy-MM-dd");
const PRESETS: { id: string; label: string; range: () => [Date, Date] }[] = [
  { id: "today", label: "Today", range: () => [new Date(), new Date()] },
  { id: "yesterday", label: "Yesterday", range: () => { const y = subDays(new Date(), 1); return [y, y]; } },
  { id: "week", label: "This week", range: () => [startOfWeek(new Date(), { weekStartsOn: 1 }), new Date()] },
  { id: "7d", label: "Last 7 days", range: () => [subDays(new Date(), 6), new Date()] },
  { id: "month", label: "This month", range: () => [startOfMonth(new Date()), new Date()] },
  { id: "lastmonth", label: "Last month", range: () => { const m = subMonths(new Date(), 1); return [startOfMonth(m), endOfMonth(m)]; } },
];

/** My work for any period: pick the days, see how much was due, how much I finished and how much is still open. Each number opens the stories behind it. */
function PeriodWork({ stories, user }: { stories: Story[]; user: any }) {
  const [, setLocation] = useLocation();
  const [preset, setPreset] = useState<string>("week");
  const init = PRESETS.find((p) => p.id === "week")!.range();
  const [from, setFrom] = useState(ymd(init[0]));
  const [to, setTo] = useState(ymd(init[1]));
  const pick = (id: string) => { const r = PRESETS.find((p) => p.id === id)!.range(); setPreset(id); setFrom(ymd(r[0])); setTo(ymd(r[1])); };
  const valid = !!from && !!to && from <= to;
  const a = valid ? startOfDay(new Date(`${from}T00:00:00`)).getTime() : 0;
  const b = valid ? addDays(startOfDay(new Date(`${to}T00:00:00`)), 1).getTime() : 0;
  const c = useMemo(() => {
    if (!valid) return { planned: 0, finished: 0, notFinished: 0, late: 0 };
    const mine = stories.filter((s) => isAssignedTo(s, user));
    const due = mine.filter((s) => { const d = s.dueDate ? new Date(s.dueDate).getTime() : NaN; return d >= a && d < b; });
    const open = due.filter((s) => s.status !== "Done");
    return {
      planned: due.length,
      finished: mine.filter((s) => { const u = new Date(s.updatedAt as any).getTime(); return s.status === "Done" && u >= a && u < b; }).length,
      notFinished: open.length,
      late: open.filter((s) => new Date(s.dueDate).getTime() < Date.now()).length,
    };
  }, [stories, user, a, b, valid]);
  const q = `from=${encodeURIComponent(new Date(a).toISOString())}&to=${encodeURIComponent(new Date(b).toISOString())}`;
  const tiles = [
    { key: "planned", label: "Due in this period", value: c.planned, to: `/global-kanban?mine=1&scope=planned&${q}`, tone: "text-foreground" },
    { key: "finished", label: "Finished in this period", value: c.finished, to: `/global-kanban?mine=1&scope=completed&${q}`, tone: c.finished ? "text-green-600 dark:text-green-300" : "text-muted-foreground" },
    { key: "notfinished", label: c.late ? `Not finished · ${c.late} late` : "Not finished", value: c.notFinished, to: `/global-kanban?mine=1&scope=planned&${q}`, tone: c.late ? "text-red-600 dark:text-red-300" : c.notFinished ? "text-amber-600 dark:text-amber-300" : "text-muted-foreground" },
  ];
  const periodPct = c.planned > 0 ? Math.min(100, Math.round((c.finished / c.planned) * 100)) : c.finished > 0 ? 100 : 0;
  const cheer = periodPct >= 100 && c.planned > 0 ? "Target smashed!" : periodPct >= 80 ? "Awesome pace, almost there!" : periodPct >= 50 ? "Great momentum, keep going!" : c.planned > 0 ? "You've got this — one story at a time." : "No stories due in this period.";
  const chip = (on: boolean) => cn("h-8 rounded-md border px-2.5 text-xs font-medium", on ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border");
  return (
    <Card className="macos-card border-none" data-testid="period-work">
      <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><CalendarClock className="h-4 w-4 text-primary" />My work in a period</CardTitle></CardHeader>
      <CardContent className="space-y-3 p-3 pt-0 sm:p-6 sm:pt-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((p) => <button key={p.id} type="button" className={chip(preset === p.id)} onClick={() => pick(p.id)} data-testid={`period-${p.id}`}>{p.label}</button>)}
          <span className="mx-1 text-xs text-muted-foreground">or pick days:</span>
          <input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPreset("custom"); }} className="h-8 rounded-md border bg-background px-2 text-sm" aria-label="From" data-testid="period-from" />
          <span className="text-xs text-muted-foreground">to</span>
          <input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPreset("custom"); }} className="h-8 rounded-md border bg-background px-2 text-sm" aria-label="To" data-testid="period-to" />
        </div>
        {valid ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              {tiles.map((t) => (
                <button key={t.key} type="button" onClick={() => setLocation(t.to)} data-testid={`period-${t.key}`} className="text-left rounded-xl border bg-white/60 dark:bg-white/[0.05] p-3 hover:shadow-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-w-0">
                  <p className={cn("text-2xl font-bold leading-none tabular-nums", t.tone)}>{t.value}</p>
                  <p className="text-xs text-muted-foreground mt-1">{t.label}</p>
                </button>
              ))}
            </div>
            {(c.planned > 0 || c.finished > 0) && (
              <div className="space-y-1.5 pt-1" data-testid="period-progress">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Trophy className={cn("h-3.5 w-3.5", periodPct >= 80 ? "text-emerald-500" : "text-primary")} />
                    {cheer}
                  </span>
                  <span className={cn("font-bold tabular-nums", periodPct >= 80 ? "text-emerald-600 dark:text-emerald-300" : periodPct >= 50 ? "text-primary" : "text-amber-600 dark:text-amber-300")}>
                    {periodPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-secondary overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-700",
                      periodPct >= 80 ? "bg-gradient-to-r from-emerald-500 to-green-400" :
                      periodPct >= 50 ? "bg-gradient-to-r from-primary to-orange-400" :
                      "bg-gradient-to-r from-amber-500 to-yellow-400"
                    )}
                    style={{ width: `${periodPct}%` }}
                  />
                </div>
              </div>
            )}
          </>
        ) : <p className="text-sm text-red-600" data-testid="period-bad">Pick a start day that is not after the end day.</p>}
        <p className="text-[11px] text-muted-foreground">Tap a number to open those stories. "Finished" counts stories marked Done in these days.</p>
      </CardContent>
    </Card>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

const TEMPS = [
  { stage: "Hot", icon: Flame, tone: "text-red-600 dark:text-red-300 bg-red-50 dark:bg-red-500/20 border-red-200 dark:border-red-500/40" },
  { stage: "Warm", icon: Sun, tone: "text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/20 border-amber-200 dark:border-amber-500/40" },
  { stage: "Cold", icon: Snowflake, tone: "text-sky-600 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/20 border-sky-200 dark:border-sky-500/40" },
] as const;

/**
 * The signed-in person's own workload: what is assigned to them, how urgent it is, and how many
 * of those stories sit on Hot / Warm / Cold clients. Shown first on the dashboard so nobody has
 * to open the global board and filter.
 */
export function MyWork({ stories, clients }: { stories: Story[]; clients: Client[] }) {
  const { user } = useAuth();
  const [, setLocation] = useLocation();

  const stats = useMemo(() => {
    const mine = stories.filter((s) => isAssignedTo(s, user));
    const open = mine.filter((s) => s.status !== "Done");
    const stageOf = new Map(clients.map((c) => [c.id, c.stage]));
    const now = Date.now();

    const overdue = open.filter((s) => new Date(s.dueDate).getTime() < now);
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = dayStart.getTime() + DAY_MS;
    const dueToday = open.filter((s) => { const d = new Date(s.dueDate).getTime(); return d >= now && d < dayEnd; });
    const doneToday = mine.filter((s) => s.status === "Done" && new Date(s.updatedAt as any).getTime() >= dayStart.getTime());
    const waiting = stories.filter((s) => isWaiting(s, user as any));
    const openIn = (b: "mine" | "assigned" | "given") => stories.filter((s) => inBoard(s, b, user as any) && s.status !== "Done");
    const boards = {
      mine: openIn("mine").length,
      assigned: openIn("assigned").length,
      given: openIn("given").length,
      givenNotAccepted: stories.filter((s) => inBoard(s, "given", user as any) && !(s as any).acceptedAt).length,
    };
    // Work I gave to others: how it is going
    const given = stories.filter((s) => inBoard(s, "given", user as any));
    const givenOpen = given.filter((s) => s.status !== "Done");
    const delegated = {
      open: givenOpen.length,
      notAccepted: givenOpen.filter((s) => !(s as any).acceptedAt).length,
      late: givenOpen.filter((s) => !s.recurringTaskId && new Date(s.dueDate).getTime() < now).length,
      missed: givenOpen.filter((s) => !!s.recurringTaskId && new Date(s.dueDate).getTime() < now).length,
      review: givenOpen.filter((s) => s.status === "Review").length,
      doneToday: given.filter((s) => s.status === "Done" && new Date(s.updatedAt as any).getTime() >= dayStart.getTime()).length,
    };
    const byTemp = Object.fromEntries(
      TEMPS.map(({ stage }) => [stage, open.filter((s) => stageOf.get(s.clientId ?? "") === stage).length]),
    );
    const upNext = [...open]
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
      .slice(0, 6);
    const myClients = clients.filter((c) => c.ownerId === user?.id);
    const clientsByTemp = Object.fromEntries(
      TEMPS.map(({ stage }) => [stage, myClients.filter((c) => c.stage === stage).length]),
    );
    const overallProgress = computeProgress(mine);
    const statusChart = [
      { name: "To Do", count: overallProgress.counts.todo, fill: "#94a3b8" },
      { name: "In Prog", count: overallProgress.counts.inProgress, fill: "#3b82f6" },
      { name: "Blocked", count: overallProgress.counts.blocked, fill: "#ef4444" },
      { name: "Review", count: overallProgress.counts.review, fill: "#8b5cf6" },
      { name: "Done", count: overallProgress.counts.done, fill: "#22c55e" },
    ];
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = subDays(new Date(), 6 - i);
      const dayA = startOfDay(d).getTime();
      const dayB = addDays(startOfDay(d), 1).getTime();
      const done = mine.filter((s) => {
        if (s.status !== "Done") return false;
        const u = new Date(s.updatedAt as any).getTime();
        return u >= dayA && u < dayB;
      }).length;
      return { day: format(d, "EEE"), full: format(d, "d MMM"), done };
    });

    return { delegated, overdue: overdue.length, dueToday: dueToday.length, doneToday: doneToday.length, waiting: waiting.length, boards, byTemp, upNext, stageOf, clientsByTemp, myClients: myClients.length, dayStart: dayStart.toISOString(), overallProgress, statusChart, last7Days };
  }, [stories, clients, user]);

  const { labelOf } = useParties();

  // Every number opens the stories behind it on the Global Board (mine=1: always the person's own)
  const mineBoard = (q = "") => `/global-kanban?mine=1${q ? "&" + q : ""}`;
  // Today: the four things to look at first. Each opens exactly those stories.
  const tiles = [
    { key: "waiting", label: "Waiting for you", value: stats.waiting, sub: stats.waiting ? "accept when ready" : "nothing new", icon: Inbox, tone: "bg-primary/10 text-primary", to: "/global-kanban?board=assigned" },
    { key: "today", label: "Due today", value: stats.dueToday, sub: "finish today", icon: CalendarClock, tone: "bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300", to: mineBoard("due=today") },
    { key: "overdue", label: "Overdue", value: stats.overdue, sub: stats.overdue ? "need attention" : "all on time", icon: AlertTriangle, tone: "bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-300", to: mineBoard("scope=overdue") },
    { key: "done", label: "Done today", value: stats.doneToday, sub: "well done", icon: CheckCircle2, tone: "bg-green-100 dark:bg-green-500/20 text-green-600 dark:text-green-300", to: mineBoard(`scope=completed&from=${encodeURIComponent(stats.dayStart)}`) },
  ];
  // My three boards, with how much is open on each
  const boardTiles = [
    { key: "board-mine", label: "Mine", value: stats.boards.mine, sub: "open · everything I committed to", icon: KanbanSquare, to: "/global-kanban?board=mine" },
    { key: "board-assigned", label: "Assigned to me", value: stats.waiting, sub: stats.waiting ? "new · accept or decline" : "nothing new", icon: Inbox, to: "/global-kanban?board=assigned" },
    { key: "board-given", label: "Assigned by me", value: stats.boards.given, sub: stats.boards.givenNotAccepted ? `open · ${stats.boards.givenNotAccepted} not accepted yet` : "open · I gave to others", icon: Send, to: "/global-kanban?board=given" },
  ];

  // People who mostly hand out work (founders, managers) see "Work I gave out" first
  const d = stats.delegated;
  const delegatesMost = d.open > 0 && d.open >= stats.boards.mine + stats.boards.assigned;
  const givenBoard = (q: string) => `/global-kanban?board=given${q ? "&" + q : ""}`;
  const delegatedBlock = d.open + d.doneToday > 0 && (
    <Card className="macos-card border-none" data-testid="work-given-out">
      <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Send className="h-4 w-4 text-primary" />Work I gave out</CardTitle></CardHeader>
      <CardContent className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 p-3 pt-0 sm:p-6 sm:pt-0">
        {[
          { key: "open", label: "open", value: d.open, to: givenBoard(""), tone: "text-foreground", icon: KanbanSquare },
          { key: "unaccepted", label: "not accepted yet", value: d.notAccepted, to: givenBoard("scope=unaccepted"), tone: d.notAccepted ? "text-amber-600 dark:text-amber-300" : "text-muted-foreground", icon: UserCheck },
          { key: "late", label: "late", value: d.late, to: givenBoard("scope=late"), tone: d.late ? "text-red-600 dark:text-red-300" : "text-muted-foreground", icon: AlertTriangle },
          { key: "missed", label: "routines missed", value: d.missed, to: givenBoard("scope=missed"), tone: d.missed ? "text-orange-600 dark:text-orange-300" : "text-muted-foreground", icon: AlertTriangle },
          { key: "review", label: "for my review", value: d.review, to: givenBoard("scope=review"), tone: d.review ? "text-violet-600 dark:text-violet-300" : "text-muted-foreground", icon: Eye },
          { key: "done", label: "done today", value: d.doneToday, to: givenBoard(`scope=completed&from=${encodeURIComponent(stats.dayStart)}`), tone: d.doneToday ? "text-green-600 dark:text-green-300" : "text-muted-foreground", icon: CheckCircle2 },
        ].map((t) => (
          <button key={t.key} type="button" onClick={() => setLocation(t.to)} data-testid={`given-${t.key}`}
            className="text-left rounded-xl border bg-white/60 dark:bg-white/[0.05] p-3 hover:shadow-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-w-0">
            <p className={cn("text-2xl font-bold leading-none tabular-nums", t.tone)}>{t.value}</p>
            <p className="text-xs text-muted-foreground mt-1 truncate">{t.label}</p>
          </button>
        ))}
      </CardContent>
    </Card>
  );

  return (
    <section className="space-y-3" data-testid="my-work">
      <h2 className="text-lg font-semibold tracking-tight">My day</h2>

      {perms.leadDeskAccess(user as any) && <DeskToday />}
      {(user as any)?.team === "Sales" && <SalesToday />}

      {delegatesMost && delegatedBlock}


      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        {tiles.map((t) => (
          <button key={t.label} type="button" onClick={() => setLocation(t.to)} data-testid={`mywork-${t.key}`} title={`Show: ${t.label}`}
            className="text-left rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <Card className="macos-card border-none h-full transition-shadow hover:shadow-md cursor-pointer">
            <CardContent className="p-3 sm:p-4 flex items-center gap-3">
              <div className={cn("p-2.5 rounded-xl shrink-0", t.tone)}>
                <t.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold leading-none">{t.value}</p>
                <p className="text-xs font-medium mt-1 leading-tight">{t.label}</p>
                <p className="text-[11px] text-muted-foreground leading-tight">{t.sub}</p>
              </div>
            </CardContent>
          </Card>
          </button>
        ))}
      </div>

      <PeriodWork stories={stories} user={user} />

      {/* Individual Progress Visualization */}
      {stats.overallProgress.total > 0 && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 [&>*]:min-w-0" data-testid="my-progress-charts">
          <Card className="macos-card border-none">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  My Story Progress
                </CardTitle>
                <span className={cn(
                  "text-lg font-bold tabular-nums",
                  stats.overallProgress.percent >= 80 ? "text-emerald-600 dark:text-emerald-300" :
                  stats.overallProgress.percent >= 50 ? "text-primary" : "text-amber-600 dark:text-amber-300"
                )} data-testid="my-overall-progress-pct">
                  {stats.overallProgress.percent}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-secondary overflow-hidden mt-1.5 flex">
                {stats.overallProgress.counts.done > 0 && <div className="h-full bg-emerald-500 transition-all duration-700" style={{ width: `${(stats.overallProgress.counts.done / stats.overallProgress.total) * 100}%` }} />}
                {stats.overallProgress.counts.review > 0 && <div className="h-full bg-violet-500 transition-all duration-700" style={{ width: `${(stats.overallProgress.counts.review / stats.overallProgress.total) * 100}%` }} />}
                {stats.overallProgress.counts.inProgress > 0 && <div className="h-full bg-blue-500 transition-all duration-700" style={{ width: `${(stats.overallProgress.counts.inProgress / stats.overallProgress.total) * 100}%` }} />}
                {stats.overallProgress.counts.blocked > 0 && <div className="h-full bg-red-500 transition-all duration-700" style={{ width: `${(stats.overallProgress.counts.blocked / stats.overallProgress.total) * 100}%` }} />}
              </div>
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div className="h-[160px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.statusChart} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} stroke="#888" />
                    <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} stroke="#888" />
                    <Tooltip
                      cursor={{ fill: "hsl(var(--muted-foreground) / 0.1)" }}
                      contentStyle={{ borderRadius: "10px", background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", border: "1px solid hsl(var(--border))", fontSize: "12px" }}
                      formatter={(value: number) => [`${value} stories`, "Count"]}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={36}>
                      {stats.statusChart.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="macos-card border-none">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-emerald-500" />
                  Last 7 Days Completed
                </CardTitle>
                <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-300 tabular-nums">
                  {stats.last7Days.reduce((a, d) => a + d.done, 0)} done
                </span>
              </div>
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div className="h-[168px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.last7Days} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <XAxis dataKey="day" fontSize={11} tickLine={false} axisLine={false} stroke="#888" />
                    <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} stroke="#888" />
                    <Tooltip
                      cursor={{ fill: "hsl(var(--muted-foreground) / 0.1)" }}
                      contentStyle={{ borderRadius: "10px", background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", border: "1px solid hsl(var(--border))", fontSize: "12px" }}
                      labelFormatter={(_label, payload) => payload?.[0]?.payload?.full ?? _label}
                      formatter={(value: number) => [`${value} completed`, "Done"]}
                    />
                    <Bar dataKey="done" fill="#22c55e" radius={[6, 6, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 [&>*]:min-w-0" data-testid="my-boards">
        {boardTiles.map((t) => (
          <button key={t.key} type="button" onClick={() => setLocation(t.to)} data-testid={`mywork-${t.key}`} title={`Open ${t.label}`}
            className="text-left rounded-2xl border bg-white/70 dark:bg-white/[0.08] p-3 sm:p-4 flex items-center gap-3 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-w-0">
            <t.icon className="h-5 w-5 text-muted-foreground shrink-0" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{t.label} <span className="text-primary">{t.value}</span></span>
              <span className="block text-xs text-muted-foreground truncate">{t.sub}</span>
            </span>
          </button>
        ))}
      </div>

      <MentionInbox />

      {!delegatesMost && delegatedBlock}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="macos-card border-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">My open stories by client temperature</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 p-3 pt-0 sm:p-6 sm:pt-0">
            {TEMPS.map(({ stage, icon: Icon, tone }) => (
              <button key={stage} type="button" onClick={() => setLocation(mineBoard(`scope=open&stage=${stage}`))} title={`Show my open stories for ${stage} clients`} className={cn("rounded-xl border p-2 sm:p-3 text-center min-w-0 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", tone)} data-testid={`my-temp-${stage}`}>
                <Icon className="h-4 w-4 mx-auto mb-1" />
                <p className="text-2xl font-bold leading-none">{stats.byTemp[stage]}</p>
                <p className="text-xs mt-1">{stage}</p>
                <p className="text-[10px] opacity-70 leading-tight">{stats.clientsByTemp[stage]} my client{stats.clientsByTemp[stage] === 1 ? "" : "s"}</p>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card className="macos-card border-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Up next</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            {stats.upNext.length === 0 && <p className="text-sm text-muted-foreground">Nothing open. You're all caught up.</p>}
            {stats.upNext.map((s) => {
              const late = new Date(s.dueDate).getTime() < Date.now();
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setLocation(`/global-kanban?story=${s.id}`)}
                  className="w-full min-w-0 flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/10 min-h-[44px]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium truncate">{s.title}</span>
                    <span className="block text-xs text-muted-foreground truncate">{labelOf(s)}</span>
                  </span>
                  <span className={cn("text-xs shrink-0", late ? "text-red-600 dark:text-red-300 font-semibold" : "text-muted-foreground")}>
                    {format(new Date(s.dueDate), "d MMM")}
                  </span>
                </button>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
