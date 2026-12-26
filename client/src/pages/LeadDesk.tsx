import { useCallback, useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { ArrowLeft, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { useUsers } from "@/lib/queries";
import { useDeskLeads } from "@/lib/deskQueries";
import { RestrictedNotice } from "@/components/RestrictedNotice";
import { DeskCalling } from "@/components/DeskCalling";
import { DeskAllLeads } from "@/components/DeskAllLeads";
import { DeskOverview } from "@/components/DeskOverview";
import { DeskAdd } from "@/components/DeskAdd";
import { DeskTeam } from "@/components/DeskTeam";
import { DeskBin } from "@/components/DeskBin";
import { DeskDemos, useDemoBoard } from "@/components/DeskDemos";
import { perms } from "@shared/roles";

const TABS = [["calling", "Calling"], ["demos", "Demos"], ["all", "All leads"], ["overview", "Overview"], ["team", "Team"], ["add", "Add leads"], ["bin", "Bin"]] as const;
// Managers start with the big picture; callers start with the lead in front of them
const ORDER_MANAGER = ["overview", "team", "calling", "demos", "all", "add", "bin"];
const ORDER_CALLER = ["calling", "demos", "all", "add", "overview", "team", "bin"];
type Tab = (typeof TABS)[number][0];

/** The Sales team's calling workspace: one lead at a time, a dated history for every touch, and a bird's-eye view for managers. */
export default function LeadDesk() {
  const { user } = useAuth();
  const allowed = perms.leadDeskAccess(user as any);
  const [, setLocation] = useLocation();
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const isManager = perms.assignDeskLeads(user as any);
  const home: Tab = isManager ? "overview" : "calling";
  const tab = (TABS.some(([t]) => t === params.get("tab")) ? params.get("tab") : home) as Tab;
  const leadId = params.get("lead");
  const ownerFilter = params.get("owner");
  const fromTab = (["all", "demos", "overview", "team"].includes(params.get("from") ?? "") ? params.get("from") : null) as Tab | null;
  const { data: leads = [], isLoading } = useDeskLeads(allowed);
  const { data: users = [] } = useUsers();
  const mine = useDemoBoard(leads, (user as any)?.id ?? null);

  // The address holds the tab and the lead, so a refresh or a shared link lands in the same place
  const go = useCallback((next: { tab?: Tab; lead?: string | null; owner?: string | null; from?: Tab | null }) => {
    const q = new URLSearchParams();
    const t = next.tab ?? tab;
    if (t !== home) q.set("tab", t);
    const l = next.lead === undefined ? leadId : next.lead;
    if (l && t === "calling") q.set("lead", l);
    if (next.owner && t === "all") q.set("owner", next.owner);
    // remember the list a lead was opened from, so Back returns there
    const f = next.from === undefined ? fromTab : next.from;
    if (f && t === "calling" && l) q.set("from", f);
    // a new screen is a new step in the browser history (so the browser's Back works); moving between leads on the same screen is not
    setLocation(`/desk${q.toString() ? `?${q}` : ""}`, { replace: t === tab && !!next.lead === !!leadId });
  }, [tab, leadId, fromTab, setLocation]);
  const openFrom = useCallback((id: string) => go({ tab: "calling", lead: id, from: tab === "calling" ? null : tab }), [go, tab]);

  if (!allowed) return <RestrictedNotice message="The Lead Desk is for the Sales team, the Chief of Staff and founders. Ask a founder to switch it on for you." />;
  if (isLoading) return <div className="flex items-center justify-center h-[50vh]"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-4 animate-in fade-in duration-500" data-testid="lead-desk">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Lead Desk</h1>
        <p className="text-muted-foreground">Call, log what happened, set the next follow-up. Every touch is stamped with the time and counted.</p>
      </div>
      {mine.attention > 0 && tab !== "demos" && (
        <button type="button" onClick={() => go({ tab: "demos" })} className="w-full text-left rounded-xl border border-red-300 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm hover:brightness-95" data-testid="demo-strip">
          <b className="text-red-700 dark:text-red-300">Needs you now:</b>{" "}
          {[mine.resultPending.length && `${mine.resultPending.length} demo result${mine.resultPending.length === 1 ? "" : "s"} not logged`, mine.unconfirmedSoon && `${mine.unconfirmedSoon} coming demo${mine.unconfirmedSoon === 1 ? "" : "s"} not confirmed`, mine.noTime.length && `${mine.noTime.length} demo without a time`, mine.convert.filter((c) => c.followUpOverdue).length && `${mine.convert.filter((c) => c.followUpOverdue).length} post-demo follow-up${mine.convert.filter((c) => c.followUpOverdue).length === 1 ? "" : "s"} overdue`].filter(Boolean).join(" · ")}
          <span className="ml-2 text-primary underline">Open Demos</span>
        </button>
      )}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1 w-full sm:w-fit" role="tablist" aria-label="Lead Desk" data-testid="desk-tabs">
        {(isManager ? ORDER_MANAGER : ORDER_CALLER).map((id) => TABS.find(([t]) => t === id)!).filter(([id]) => id !== "bin" || perms.deleteDeskLeads(user as any)).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => go({ tab: id })} data-testid={`desk-tab-${id}`}
            className={cn("shrink-0 rounded-lg px-4 h-10 text-sm transition-colors", tab === id ? "bg-background shadow font-medium" : "text-muted-foreground hover:text-foreground")}>
            {label}{id === "all" && <span className="ml-1.5 text-xs text-muted-foreground">{leads.length}</span>}{id === "demos" && mine.attention > 0 && <span className="ml-1.5 rounded-full bg-red-500 px-1.5 text-[10px] text-white" data-testid="demos-badge">{mine.attention}</span>}
          </button>
        ))}
      </div>
      {tab === "calling" && leadId && fromTab && (
        <button type="button" onClick={() => go({ tab: fromTab, lead: null, from: null })} className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 h-10 text-sm font-medium hover:bg-muted" data-testid="back-to-list">
          <ArrowLeft className="h-4 w-4" />Back to {({ all: "All leads", demos: "Demos", overview: "Overview", team: "Team" } as Record<string, string>)[fromTab]}
        </button>
      )}
      {tab === "calling" && <DeskCalling leads={leads} users={users as any[]} selectedId={leadId} onSelect={(id) => go({ lead: id })} />}
      {tab === "demos" && <DeskDemos leads={leads} users={users as any[]} isManager={perms.assignDeskLeads(user as any)} onOpen={openFrom} />}
      {tab === "all" && <DeskAllLeads key={ownerFilter ?? "all"} leads={leads} users={users as any[]} canAssign={perms.assignDeskLeads(user as any)} canDelete={perms.deleteDeskLeads(user as any)} initialOwnerId={ownerFilter} onOpen={openFrom} />}
      {tab === "overview" && <DeskOverview leads={leads} onOpen={openFrom} />}
      {tab === "team" && <DeskTeam leads={leads} users={users as any[]} canAssign={perms.assignDeskLeads(user as any)} onOpenOwner={(id) => go({ tab: "all", owner: id })} onOpen={openFrom} />}
      {tab === "bin" && perms.deleteDeskLeads(user as any) && <DeskBin canPurge={perms.purgeDeskLeads(user as any)} />}
      {tab === "add" && <DeskAdd users={users as any[]} onOpen={openFrom} onStart={() => go({ tab: "calling", lead: null })} />}
    </div>
  );
}
