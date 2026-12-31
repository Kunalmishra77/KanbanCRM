import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search, SlidersHorizontal, Trash2,UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { MultiPicker } from "@/components/MultiPicker";
import { hasDesk, noDesk } from "@/lib/deskPeople";
import { serverNow } from "@/lib/serverTime";
import { useToast } from "@/hooks/use-toast";
import { followUpState, fmtDay, fmtWhen, relative, TONE, STATUS_TONE, TEMP_TONE } from "@/lib/deskFormat";
import { useAssignLeads, useTrashLeads, type DeskLead } from "@/lib/deskQueries";
import { addDays, istDate } from "@shared/istDate";
import { DESK_STATUSES, DESK_TEMPS, isClosed, queueRank, RANK, splitCounts } from "@shared/leadDesk";

const KEY = "desk-all-filters", SCROLL = "desk-all-scroll";
/** Which date the date filter and "Leads per day" go by: first put into the CRM, or last given to its owner. */
type DateBy = "added" | "assigned";
type SortKey = "" | "touches_asc" | "touches_desc" | "owner_asc" | "owner_desc" | "last_touch_desc" | "last_touch_asc" | "added_desc" | "added_asc" | "assigned_desc" | "assigned_asc" | "name_asc" | "name_desc";
type Saved = { q: string; status: string[]; temp: string[]; owner: string[]; source: string[]; when: string[]; from: string; to: string; sort: SortKey; addedBy: string[]; dateBy: DateBy };
const readSaved = (): Partial<Saved> => { try { return JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { return {}; } };
const dayOf = (l: DeskLead, by: DateBy) => { const at = by === "added" ? l.createdAt : l.assignedAt; return at ? istDate(new Date(at)) : null; };

/** A saved filter from before several could be ticked was a single word. */
const asList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []);
const WHEN = [["open", "Open only"], ["overdue", "Overdue"], ["today", "Due today"], ["never", "Never contacted"], ["notlifting", "Not lifting"], ["nodemo", "Demo time missing"]] as const;
const opts = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

const FILTER = "h-10 w-full justify-between sm:w-auto";
const sel = "h-10 rounded-lg border border-border bg-background px-2 text-sm cursor-pointer";

/** Every lead in one list with filters; click one to work on it. Managers can download what they see. */
export function DeskAllLeads({ leads, users = [], canAssign = false, canDelete = false, initialOwnerId = null, onOpen }: { leads: DeskLead[]; users?: any[]; canAssign?: boolean; canDelete?: boolean; initialOwnerId?: string | null; onOpen: (id: string) => void }) {
  const { toast } = useToast();
  const assign = useAssignLeads();
  const trash = useTrashLeads();
  const [splitOpen, setSplitOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assignTo, setAssignTo] = useState("");
  // Filters survive opening a lead and coming back (kept for this browser tab)
  const saved = useMemo(() => (initialOwnerId ? {} : readSaved()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState(saved.q ?? "");
  const [status, setStatus] = useState(() => asList(saved.status));
  const [temp, setTemp] = useState(() => asList(saved.temp));
  const [owner, setOwner] = useState(() => (initialOwnerId ? asList(leads.find((l) => l.ownerId === initialOwnerId)?.ownerName) : asList(saved.owner)));
  const [source, setSource] = useState(() => asList(saved.source));
  const [when, setWhen] = useState(() => asList(saved.when));
  const [from, setFrom] = useState(saved.from ?? "");
  const [to, setTo] = useState(saved.to ?? "");
  const [sort, setSort] = useState<SortKey>(saved.sort ?? "");
  const [addedBy, setAddedBy] = useState(() => asList(saved.addedBy));
  const [dateBy, setDateBy] = useState<DateBy>(saved.dateBy === "assigned" ? "assigned" : "added");
  const [perDay, setPerDay] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false); // phones only: the filters fold away
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify({ q, status, temp, owner, source, when, from, to, sort, addedBy, dateBy })); } catch { /* private mode */ } }, [q, status, temp, owner, source, when, from, to, sort, addedBy, dateBy]);
  useEffect(() => { const y = Number(sessionStorage.getItem(SCROLL) || 0); if (y) requestAnimationFrame(() => { (document.scrollingElement || document.documentElement).scrollTop = y; document.querySelectorAll("main").forEach((m) => { (m as HTMLElement).scrollTop = y; }); }); }, []);
  const open = (id: string) => { try { sessionStorage.setItem(SCROLL, String(Math.max((document.scrollingElement || document.documentElement).scrollTop, ...Array.from(document.querySelectorAll("main")).map((m) => (m as HTMLElement).scrollTop)))); } catch { /* ignore */ } onOpen(id); };
  const now = serverNow();
  const today = istDate(now);
  const owners = useMemo(() => Array.from(new Set(leads.map((l) => l.ownerName || "Unassigned"))).sort(), [leads]);
  const sources = useMemo(() => Array.from(new Set(leads.map((l) => l.source))).sort(), [leads]);

  const userName = useMemo(() => new Map<string, string>(users.map((u) => [u.id, `${u.firstName || ""} ${u.lastName || ""}`.trim()])), [users]);
  const addedByName = (l: DeskLead) => userName.get(l.createdBy ?? "") || "Unknown";
  const adders = useMemo(() => Array.from(new Set(leads.map(addedByName))).sort(), [leads, userName]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = useMemo(() => {
    const s = q.trim().toLowerCase();
    return leads.filter((l) => {
      if (s && !`${l.name} ${l.phone} ${l.company ?? ""} ${l.email ?? ""}`.toLowerCase().includes(s)) return false;
      // Within one filter any ticked value matches; different filters all have to match
      if (status.length && !status.includes(l.status)) return false;
      if (temp.length && !temp.includes(l.temperature ?? "")) return false;
      if (owner.length && !owner.includes(l.ownerName || "Unassigned")) return false;
      if (source.length && !source.includes(l.source)) return false;
      if (addedBy.length && !addedBy.includes(addedByName(l))) return false;
      if (when.length) {
        const r = queueRank(l, now);
        const is: Record<string, () => boolean> = {
          open: () => !isClosed(l.status),
          overdue: () => r === RANK.DEMO_RESULT || r === RANK.OVERDUE,
          today: () => r === RANK.DEMO_TODAY || r === RANK.LATER_TODAY,
          never: () => !isClosed(l.status) && !l.frequency,
          notlifting: () => !isClosed(l.status) && (l.attemptsSinceConnect ?? 0) >= 2,
          nodemo: () => l.status === "Demo Booked" && !l.demoAt,
        };
        if (!when.some((w) => is[w]?.())) return false;
      }
      return true;
    });
  }, [leads, q, status, temp, owner, source, when, addedBy, userName, now]);
  const rows = useMemo(() => {
    const filtered = base.filter((l) => { if (!from && !to) return true; const d = dayOf(l, dateBy); return !!d && (!from || d >= from) && (!to || d <= to); });
    if (!sort) return filtered;
    const ms = (v: string | null | undefined) => (v ? new Date(v).getTime() : 0);
    const own = (l: DeskLead) => (l.ownerName || "Unassigned").toLowerCase();
    return [...filtered].sort((a, b) => {
      switch (sort) {
        case "touches_asc": return (a.frequency ?? 0) - (b.frequency ?? 0) || a.name.localeCompare(b.name);
        case "touches_desc": return (b.frequency ?? 0) - (a.frequency ?? 0) || a.name.localeCompare(b.name);
        case "owner_asc": return own(a).localeCompare(own(b)) || a.name.localeCompare(b.name);
        case "owner_desc": return own(b).localeCompare(own(a)) || a.name.localeCompare(b.name);
        case "last_touch_asc": return (ms(a.lastTouchAt) || Infinity) - (ms(b.lastTouchAt) || Infinity) || a.name.localeCompare(b.name);
        case "last_touch_desc": return ms(b.lastTouchAt) - ms(a.lastTouchAt) || a.name.localeCompare(b.name);
        case "added_asc": return ms(a.createdAt) - ms(b.createdAt) || a.name.localeCompare(b.name);
        case "added_desc": return ms(b.createdAt) - ms(a.createdAt) || a.name.localeCompare(b.name);
        case "assigned_asc": return (ms(a.assignedAt) || Infinity) - (ms(b.assignedAt) || Infinity) || a.name.localeCompare(b.name);
        case "assigned_desc": return ms(b.assignedAt) - ms(a.assignedAt) || a.name.localeCompare(b.name);
        case "name_asc": return a.name.localeCompare(b.name);
        case "name_desc": return b.name.localeCompare(a.name);
        default: return 0;
      }
    });
  }, [base, from, to, sort, dateBy]);
  const toggleSort = (asc: SortKey, desc: SortKey, defaultFirst: "asc" | "desc" = "desc") => {
    setSort((cur) => (cur === (defaultFirst === "desc" ? desc : asc) ? (defaultFirst === "desc" ? asc : desc) : cur === (defaultFirst === "desc" ? asc : desc) ? "" : (defaultFirst === "desc" ? desc : asc)));
  };
  const sortIcon = (asc: SortKey, desc: SortKey) =>
    sort === asc ? <ArrowUp className="h-4 w-4 text-primary" /> : sort === desc ? <ArrowDown className="h-4 w-4 text-primary" /> : <ArrowUpDown className="h-4 w-4 opacity-50" />;
  // How many leads were added (or given out) on each day (other filters applied): the last 14 days, or the picked range
  const days = useMemo(() => {
    const count = new Map<string, number>();
    base.forEach((l) => { const d = dayOf(l, dateBy); if (d) count.set(d, (count.get(d) ?? 0) + 1); });
    const end = today, start = from && from < addDays(end, -13) ? from : addDays(end, -13);
    const out: { day: string; n: number }[] = [];
    for (let d = end, i = 0; d >= start && i < 62; d = addDays(d, -1), i++) out.push({ day: d, n: count.get(d) ?? 0 });
    return out;
  }, [base, from, today, dateBy]);
  const setRange = (a: string, b: string) => { setFrom(a); setTo(b); };
  const clearAll = () => { setQ(""); setStatus([]); setTemp([]); setOwner([]); setSource([]); setWhen([]); setAddedBy([]); setFrom(""); setTo(""); setSort(""); };
  const anyFilter = !!(q || status.length || temp.length || owner.length || source.length || when.length || addedBy.length || from || to || sort);

  const shown = rows.slice(0, 500);
  const cardRows = rows.slice(0, 200);
  const allCardsOn = cardRows.length > 0 && cardRows.every((l) => selected.has(l.id));
  const filterCount = [status.length, temp.length, owner.length, source.length, when.length, addedBy.length, sort, from || to].filter(Boolean).length;
  const allOn = shown.length > 0 && shown.every((l) => selected.has(l.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const people = useMemo(() => users.filter((u) => u.team === "Sales" || hasDesk(u) || leads.some((l) => l.ownerId === u.id)), [users, leads]);
  const doAssign = () => assign.mutate({ ids: Array.from(selected), ownerId: assignTo === "none" ? null : assignTo }, {
    onSuccess: ({ changed }) => { toast({ title: changed ? `${changed} lead${changed === 1 ? "" : "s"} assigned` : "Nothing changed" }); setSelected(new Set()); setAssignTo(""); },
    onError: (e: Error) => toast({ title: "Could not assign", description: e.message, variant: "destructive" }),
  });
  const nameOf = (u: any) => `${u.firstName || ""} ${u.lastName || ""}`.trim();
  const togglePerson = (id: string) => { setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); setTyped({}); };
  const plan = splitCounts(selected.size, picked.length || 1, Object.keys(typed).length ? picked.map((id) => Number(typed[id] ?? 0)) : null);
  const evenPlan = splitCounts(selected.size, picked.length || 1, null);
  const shownCount = (i: number, id: string) => (typed[id] !== undefined ? typed[id] : String("counts" in evenPlan ? evenPlan.counts[i] : 0));
  const doSplit = () => {
    const counts = picked.map((id, i) => Number(shownCount(i, id)));
    assign.mutate({ ids: Array.from(selected), ownerIds: picked, counts }, {
      onSuccess: ({ changed }) => { toast({ title: `${changed} lead${changed === 1 ? "" : "s"} shared out` }); setSelected(new Set()); setPicked([]); setTyped({}); setSplitOpen(false); },
      onError: (e: Error) => toast({ title: "Could not assign", description: e.message, variant: "destructive" }),
    });
  };
  const doTrash = () => {
    if (!window.confirm(`Move ${selected.size} lead${selected.size === 1 ? "" : "s"} to the Bin? You can bring them back from the Bin.`)) return;
    trash.mutate(Array.from(selected), { onSuccess: ({ moved }) => { toast({ title: `${moved} moved to the Bin` }); setSelected(new Set()); }, onError: (e: Error) => toast({ title: "Could not delete", description: e.message, variant: "destructive" }) });
  };
  const box = (id: string, name: string) => <input type="checkbox" className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))] cursor-pointer" checked={selected.has(id)} onChange={() => toggle(id)} onClick={(e) => e.stopPropagation()} aria-label={`Select ${name}`} data-testid={`pick-${id}`} />;

  const download = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Name", "Phone", "Company", "Source", "Owner", "Added on", "Added by", "Assigned on", "Status", "Temperature", "Touches", "Connected", "Last touch", "Next follow-up"];
    const body = rows.map((l) => [l.name, l.phone, l.company, l.source, l.ownerName, l.createdAt ? istDate(new Date(l.createdAt)) : "", addedByName(l), l.assignedAt ? istDate(new Date(l.assignedAt)) : "", l.status, l.temperature, l.frequency, l.connectedCount, l.lastTouchAt, l.nextFollowUpAt].map(esc).join(","));
    const url = URL.createObjectURL(new Blob([[head.map(esc).join(","), ...body].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "lead-desk.csv"; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4" data-testid="desk-all">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, company, email" className="pl-10 h-10" data-testid="all-search" /></div>
        <Button variant="outline" className="h-10 gap-2 sm:hidden" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} data-testid="filters-toggle"><SlidersHorizontal className="h-4 w-4" />Filters{filterCount > 0 && ` (${filterCount})`}</Button>
        <div className={cn(filtersOpen ? "grid w-full grid-cols-2 gap-2 [&>*]:min-w-0" : "hidden", "sm:contents")}>
        <MultiPicker allLabel="Any status" noun="status" plural="statuses" options={opts(DESK_STATUSES)} selected={status} onChange={setStatus} testId="f-status" className={FILTER} />
        <MultiPicker allLabel="Any temperature" noun="temperature" plural="temperatures" options={opts(DESK_TEMPS)} selected={temp} onChange={setTemp} testId="f-temp" className={FILTER} />
        <MultiPicker allLabel="Everyone" noun="person" plural="people" options={opts(owners)} selected={owner} onChange={setOwner} testId="f-owner" className={FILTER} />
        <MultiPicker allLabel="Any source" noun="source" plural="sources" options={opts(sources)} selected={source} onChange={setSource} testId="f-source" className={FILTER} />
        <MultiPicker allLabel="Any follow-up" noun="follow-up" plural="follow-ups" options={WHEN.map(([value, label]) => ({ value, label }))} selected={when} onChange={setWhen} testId="f-when" className={FILTER} />
        <MultiPicker allLabel="Added by anyone" noun="adder" plural="adders" options={opts(adders)} selected={addedBy} onChange={setAddedBy} testId="f-addedby" className={FILTER} />
        <select className={cn(sel, sort && "border-primary text-primary font-medium")} value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort leads" data-testid="f-sort">
          <option value="">Sort: Default</option>
          <option value="touches_asc">Touches: Low → High</option>
          <option value="touches_desc">Touches: High → Low</option>
          <option value="owner_asc">Owner: A → Z</option>
          <option value="owner_desc">Owner: Z → A</option>
          <option value="last_touch_desc">Last touch: Newest</option>
          <option value="last_touch_asc">Last touch: Oldest</option>
          <option value="added_desc">Added: Newest</option>
          <option value="added_asc">Added: Oldest</option>
          <option value="assigned_desc">Assigned: Newest</option>
          <option value="assigned_asc">Assigned: Oldest</option>
          <option value="name_asc">Name: A → Z</option>
          <option value="name_desc">Name: Z → A</option>
        </select>
        </div>
        <Button variant="outline" className="h-10 gap-2" onClick={download} data-testid="download"><Download className="h-4 w-4" /><span className="hidden sm:inline">Download</span></Button>
      </div>
      <div className={cn("flex-wrap items-center gap-2", filtersOpen ? "flex" : "hidden sm:flex")} data-testid="date-filter">
        <div className="mr-1 inline-flex rounded-md border p-1" role="group" aria-label="Which date">
          {([["added", "Added on"], ["assigned", "Assigned on"]] as const).map(([v, l]) => (
            <button key={v} type="button" onClick={() => setDateBy(v)} aria-pressed={dateBy === v} data-testid={`by-${v}`} className={cn("h-8 rounded px-2 text-xs font-medium", dateBy === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{l}</button>
          ))}
        </div>
        {([["Today", today, today], ["Yesterday", addDays(today, -1), addDays(today, -1)], ["Last 7 days", addDays(today, -6), today], ["This month", `${today.slice(0, 7)}-01`, today]] as const).map(([l, a, b]) => (
          <button key={l} type="button" onClick={() => setRange(a, b)} aria-pressed={from === a && to === b} data-testid={`as-${l.replace(/\s/g, "")}`} className={cn("h-8 rounded-md border px-2 text-xs font-medium", from === a && to === b ? "bg-foreground text-background border-foreground" : "bg-background hover:bg-muted")}>{l}</button>
        ))}
        <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm" aria-label={dateBy === "added" ? "Added from" : "Assigned from"} data-testid="as-from" />
        <span className="text-xs text-muted-foreground">to</span>
        <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm" aria-label={dateBy === "added" ? "Added up to" : "Assigned up to"} data-testid="as-to" />
        <button type="button" onClick={() => setPerDay((v) => !v)} aria-expanded={perDay} className="h-8 rounded-md px-2 text-xs text-primary underline" data-testid="per-day-toggle">{perDay ? "Hide leads per day" : "Leads per day"}</button>
        {anyFilter && <button type="button" onClick={clearAll} className="h-8 rounded-md px-2 text-xs text-primary underline" data-testid="clear-filters">Clear all filters</button>}
      </div>
      {perDay && (
        <div className="flex flex-wrap gap-2 rounded-xl border p-2" data-testid="per-day">
          <p className="w-full text-xs text-muted-foreground">{dateBy === "added" ? "Leads first put into the CRM on each day" : "Leads by the day they were last given to their owner"}{addedBy.length ? `, added by ${addedBy.join(", ")}` : ""}. Tap a day to see them.</p>
          {days.map(({ day, n }) => (
            <button key={day} type="button" onClick={() => (from === day && to === day ? setRange("", "") : setRange(day, day))} aria-pressed={from === day && to === day} className={cn("rounded-lg border px-2 py-2 text-xs text-left min-w-[5.5rem]", from === day && to === day ? "border-primary bg-primary/10" : "hover:bg-muted/50", n === 0 && "opacity-50")} data-testid={`day-${day}`}>
              <span className="block text-muted-foreground">{fmtDay(`${day}T12:00:00+05:30`)}</span><b className="text-sm tabular-nums">{n}</b> <span className="text-muted-foreground">lead{n === 1 ? "" : "s"}</span>
            </button>
          ))}
        </div>
      )}
      <p className="text-sm text-muted-foreground" data-testid="all-count">{rows.length} of {leads.length} leads</p>
      {(canAssign || canDelete) && selected.size > 0 && (
        <div className="sticky top-0 z-10 max-h-[60dvh] overflow-y-auto space-y-2 rounded-xl border bg-background/95 backdrop-blur p-2 shadow" data-testid="assign-bar">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{selected.size} selected</span>
            {canAssign && !splitOpen && <>
              <select className={sel} value={assignTo} onChange={(e) => setAssignTo(e.target.value)} aria-label="Assign to" data-testid="assign-to"><option value="">Give all to…</option>{people.map((u) => <option key={u.id} value={u.id}>{nameOf(u)}{noDesk(u) ? " (no Lead Desk access)" : ""}</option>)}<option value="none">Nobody (unassign)</option></select>
              <Button className="min-h-[40px] gap-2" disabled={!assignTo || assign.isPending} onClick={doAssign} data-testid="assign-go"><UserPlus className="h-4 w-4" />Assign</Button>
            </>}
            {canAssign && <Button variant={splitOpen ? "default" : "outline"} className="min-h-[40px] gap-2" onClick={() => setSplitOpen((v) => !v)} aria-expanded={splitOpen} data-testid="split-toggle"><Users className="h-4 w-4" />Share between people</Button>}
            {canDelete && <Button variant="outline" className="min-h-[40px] gap-2 text-red-600" disabled={trash.isPending} onClick={doTrash} data-testid="trash-go"><Trash2 className="h-4 w-4" />Delete (to Bin)</Button>}
            <Button variant="ghost" className="min-h-[40px]" onClick={() => { setSelected(new Set()); setSplitOpen(false); setPicked([]); setTyped({}); }}>Clear</Button>
          </div>
          {canAssign && splitOpen && (
            <div className="space-y-2" data-testid="split-box">
              <p className="text-xs text-muted-foreground">Tick the people. The {selected.size} leads are shared out evenly; change a number to give someone more or fewer.</p>
              <div className="flex flex-wrap gap-2">
                {people.map((u) => <button key={u.id} type="button" aria-pressed={picked.includes(u.id)} onClick={() => togglePerson(u.id)} className={cn("min-h-[40px] rounded-lg border px-4 text-sm font-medium", picked.includes(u.id) ? "bg-foreground text-background border-foreground" : "bg-background hover:bg-muted")} data-testid={`split-person-${u.id}`}>{nameOf(u)}{noDesk(u) ? " (no Lead Desk access)" : ""}</button>)}
              </div>
              {picked.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {picked.map((id, i) => { const u = people.find((p) => p.id === id); return (
                    <label key={id} className="flex items-center gap-2 rounded-lg border px-2 py-1 text-sm">{u ? nameOf(u) : id}
                      <Input inputMode="numeric" className="h-10 w-16 text-center" value={shownCount(i, id)} onChange={(e) => setTyped({ ...Object.fromEntries(picked.map((p, j) => [p, shownCount(j, p)])), [id]: e.target.value.replace(/\D/g, "") })} aria-label={`Leads for ${u ? nameOf(u) : id}`} data-testid={`split-count-${id}`} /></label>); })}
                  {"error" in plan ? <span className="text-xs font-medium text-red-600" data-testid="split-problem">{plan.error}</span> : <span className="text-xs text-emerald-700" data-testid="split-ok">Adds up to {selected.size}</span>}
                  <Button className="min-h-[40px] gap-2" disabled={"error" in plan || assign.isPending} onClick={doSplit} data-testid="split-go"><UserPlus className="h-4 w-4" />Share out</Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Up to xl (the sidebar takes width): cards. Wide screens: a table. */}
      {(canAssign || canDelete) && cardRows.length > 0 && (
        <label className="flex min-h-[40px] items-center gap-2 pl-1 text-sm xl:hidden"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))] cursor-pointer" checked={allCardsOn} onChange={() => setSelected(allCardsOn ? new Set() : new Set(cardRows.map((l) => l.id)))} data-testid="pick-all-cards" />Select all shown</label>
      )}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:hidden" data-testid="all-cards">
        {cardRows.map((l) => { const fu = followUpState(l, now); return (
          <div key={l.id} className="flex items-start gap-2">{(canAssign || canDelete) && <span className="pt-4 pl-1">{box(l.id, l.name)}</span>}
          <button type="button" onClick={() => open(l.id)} className="flex-1 min-w-0 text-left rounded-xl border bg-card p-4 min-h-[64px]" data-testid={`all-row-${l.id}`}>
            <div className="flex items-center gap-2">{l.temperature && <span className={cn("h-2 w-2 rounded-full", TEMP_TONE[l.temperature])} />}<span className="font-semibold truncate">{l.name}</span><span className="ml-auto text-xs text-muted-foreground">×{l.frequency}</span></div>
            <div className="flex flex-wrap items-center gap-2 mt-2"><span className={cn("rounded-full px-2 py-1 text-xs", STATUS_TONE[l.status])}>{l.status}</span><span className={cn("rounded-full border px-2 py-1 text-xs", TONE[fu.tone])}>{fu.label}</span><span className="text-xs text-muted-foreground">{l.ownerName || "Unassigned"}</span>{(l.attemptsSinceConnect ?? 0) >= 2 && !isClosed(l.status) && <span className="rounded-full bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300 px-2 py-1 text-xs">Not lifting ×{l.attemptsSinceConnect}</span>}</div>{l.nextStep && !isClosed(l.status) && <p className="text-xs text-muted-foreground mt-1">{l.nextStep}</p>}
            {l.createdAt && <p className="mt-1 text-xs text-muted-foreground" data-testid="added-line">Added {fmtDay(l.createdAt)} by {addedByName(l)}</p>}
            {l.assignedAt && <p className="text-xs text-muted-foreground">Assigned {fmtDay(l.assignedAt)} · {relative(l.assignedAt)}</p>}
          </button></div>); })}
      </div>
      <div className="hidden xl:block rounded-xl border overflow-x-auto bg-card">
        <table className="w-full text-sm" data-testid="all-table">
          <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground"><tr>
            {(canAssign || canDelete) && <th className="px-4 py-2 w-8"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))] cursor-pointer" checked={allOn} onChange={() => setSelected(allOn ? new Set() : new Set(shown.map((l) => l.id)))} aria-label="Select all shown" data-testid="pick-all" /></th>}
            <th className="text-left px-4 py-2"><button type="button" onClick={() => toggleSort("name_asc", "name_desc", "asc")} className="inline-flex items-center gap-1 uppercase hover:text-foreground transition-colors" data-testid="sort-col-name">Lead {sortIcon("name_asc", "name_desc")}</button></th>
            <th className="text-left px-4 py-2">Status</th>
            <th className="text-left px-4 py-2"><button type="button" onClick={() => toggleSort("owner_asc", "owner_desc", "asc")} className="inline-flex items-center gap-1 uppercase hover:text-foreground transition-colors" data-testid="sort-col-owner">Owner {sortIcon("owner_asc", "owner_desc")}</button></th>
            <th className="text-left px-4 py-2"><button type="button" onClick={() => toggleSort("added_asc", "added_desc", "desc")} className="inline-flex items-center gap-1 uppercase hover:text-foreground transition-colors" data-testid="sort-col-added">Added {sortIcon("added_asc", "added_desc")}</button></th>
            <th className="text-left px-4 py-2"><button type="button" onClick={() => toggleSort("assigned_asc", "assigned_desc", "desc")} className="inline-flex items-center gap-1 uppercase hover:text-foreground transition-colors" data-testid="sort-col-assigned">Assigned {sortIcon("assigned_asc", "assigned_desc")}</button></th>
            <th className="text-right px-4 py-2"><button type="button" onClick={() => toggleSort("touches_asc", "touches_desc", "desc")} className="inline-flex items-center justify-end gap-1 uppercase hover:text-foreground transition-colors ml-auto" data-testid="sort-col-touches">Touches {sortIcon("touches_asc", "touches_desc")}</button></th>
            <th className="text-left px-4 py-2"><button type="button" onClick={() => toggleSort("last_touch_asc", "last_touch_desc", "desc")} className="inline-flex items-center gap-1 uppercase hover:text-foreground transition-colors" data-testid="sort-col-last-touch">Last touch {sortIcon("last_touch_asc", "last_touch_desc")}</button></th>
            <th className="text-left px-4 py-2">Next follow-up</th></tr></thead>
          <tbody>
            {rows.slice(0, 500).map((l) => { const fu = followUpState(l, now); return (
              <tr key={l.id} onClick={() => open(l.id)} className="border-t cursor-pointer hover:bg-muted/40" data-testid={`all-row-${l.id}`}>
                {(canAssign || canDelete) && <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}>{box(l.id, l.name)}</td>}
                <td className="px-4 py-2"><div className="flex items-center gap-2">{l.temperature && <span className={cn("h-2 w-2 rounded-full shrink-0", TEMP_TONE[l.temperature])} />}<div className="min-w-0"><p className="font-medium truncate max-w-[260px]">{l.name}</p><p className="text-xs text-muted-foreground break-words max-w-[260px]">{l.phone}{l.company ? ` · ${l.company}` : ""}</p></div></div></td>
                <td className="px-4 py-2"><Badge className={cn("text-xs hover:opacity-100", STATUS_TONE[l.status])}>{l.status}</Badge>{(l.attemptsSinceConnect ?? 0) >= 2 && !isClosed(l.status) && <p className="text-xs text-red-600 dark:text-red-300 mt-1">Not lifting ×{l.attemptsSinceConnect}</p>}</td>
                <td className="px-4 py-2 text-muted-foreground">{l.ownerName || "Unassigned"}</td>
                <td className="px-4 py-2 text-xs text-muted-foreground whitespace-nowrap" data-testid="added-cell">{l.createdAt ? <><span className="text-foreground">{fmtDay(l.createdAt)}</span><br />by {addedByName(l)}</> : "–"}</td>
                <td className="px-4 py-2 text-xs text-muted-foreground whitespace-nowrap" data-testid="assigned-cell">{l.assignedAt ? <>{fmtDay(l.assignedAt)}<br />{relative(l.assignedAt)}</> : "–"}</td>
                <td className="px-4 py-2 text-right tabular-nums font-semibold">{l.frequency}</td>
                <td className="px-4 py-2 text-xs text-muted-foreground">{l.lastTouchAt ? <>{relative(l.lastTouchAt)}<br />{fmtWhen(l.lastTouchAt)}</> : "never"}</td>
                <td className="px-4 py-2"><span className={cn("inline-block whitespace-nowrap rounded-full border px-2 py-1 text-xs font-medium", TONE[fu.tone])}>{fu.label}</span>{l.nextStep && !isClosed(l.status) && <p className="text-xs text-muted-foreground mt-1 max-w-[220px]">{l.nextStep}</p>}</td>
              </tr>); })}
          </tbody>
        </table>
      </div>
      {rows.length > 200 && <p className="text-xs text-muted-foreground xl:hidden" data-testid="cards-capped">Showing the first 200 of {rows.length}. Filter to narrow down.</p>}
      {rows.length > 500 && <p className="hidden text-xs text-muted-foreground xl:block" data-testid="table-capped">Showing the first 500 of {rows.length}. Filter to narrow down.</p>}
    </div>
  );
}
