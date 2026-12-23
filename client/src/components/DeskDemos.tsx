import { useMemo, useState } from "react";
import { CheckCircle2, MessageCircle, Phone, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { serverNow } from "@/lib/serverTime";
import { fmtDay, fmtTime, fmtWhen, relative, telLink, waLink, TEMP_TONE } from "@/lib/deskFormat";
import { useConfirmDemo, type DeskLead } from "@/lib/deskQueries";
import { demoBoard, type DemoCard } from "@shared/demoBoard";
import { istDate } from "@shared/istDate";

const first = (n: string) => n.trim().split(/\s+/)[0] || "there";
const wa = (phone: string, text: string) => `${waLink(phone)}?text=${encodeURIComponent(text)}`;

/** What a person (or the team) must do about demos: confirm the ones coming, log the ones that happened, and follow up after them until they buy. */
export function useDemoBoard(leads: DeskLead[], personId: string | null, now = serverNow()) {
  return useMemo(() => demoBoard(leads.filter((l) => !personId || l.ownerId === personId || (l.demoById === personId && l.status === "Demo Booked")), now), [leads, personId, now]);
}

function Card({ c, tone, showOwner, onOpen, kind }: { c: DemoCard & { demoConfirmedAt?: string | null }; tone: string; showOwner: boolean; onOpen: (id: string) => void; kind: "result" | "coming" | "convert" }) {
  const { toast } = useToast();
  const confirm = useConfirmDemo();
  const now = serverNow();
  const t = c.demoAt ? new Date(c.demoAt) : null;
  const dayWord = t ? (istDate(t) === istDate(now) ? "today" : istDate(t) === istDate(now + 86_400_000) ? "tomorrow" : fmtDay(t)) : "";
  const reminder = `Hi ${first(c.name)}, a reminder about your AGENTiX demo ${dayWord} at ${t ? fmtTime(t) : ""}. Please reply to confirm you will be available.`;
  const followUp = `Hi ${first(c.name)}, thank you for your time in the demo. Do you have any questions, or shall we go ahead and get you started?`;
  return (
    <li className={cn("rounded-xl border p-3 space-y-2", tone)} data-testid={`demo-card-${kind}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <button type="button" onClick={() => onOpen(c.id)} className="text-left min-w-0">
          <p className="font-semibold leading-tight truncate">{c.temperature && <span className={cn("inline-block h-2 w-2 rounded-full mr-1.5", TEMP_TONE[c.temperature])} />}{c.name}{c.company ? <span className="font-normal text-muted-foreground"> · {c.company}</span> : null}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {kind === "convert"
              ? <>Demo {c.daysSinceDemo === null ? "done" : c.daysSinceDemo === 0 ? "done today" : `${c.daysSinceDemo} day${c.daysSinceDemo === 1 ? "" : "s"} ago`} · {c.followUpOverdue ? <b className="text-red-600 dark:text-red-300">{c.nextFollowUpAt ? `follow-up overdue ${relative(c.nextFollowUpAt).replace(" ago", "")}` : "no follow-up set"}</b> : <>next call {fmtWhen(c.nextFollowUpAt)}</>}</>
              : <>{t ? <b className="text-foreground">{fmtWhen(t)}</b> : <b className="text-red-600">time not set</b>}{t && ` · ${relative(t)}`}{c.demoByName ? ` · given by ${c.demoByName}` : ""}</>}
            {showOwner && c.ownerName ? ` · owner ${c.ownerName}` : ""}
          </p>
        </button>
        {kind === "coming" && (c.demoConfirmedAt
          ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300" data-testid="demo-confirmed-badge"><ShieldCheck className="h-3.5 w-3.5" />Client confirmed</span>
          : <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300" data-testid="demo-unconfirmed-badge">Not confirmed yet</span>)}
      </div>
      {c.nextStep && kind !== "result" && <p className="text-xs text-muted-foreground">Next: {c.nextStep}</p>}
      <div className="flex flex-wrap gap-1.5">
        <Button asChild size="sm" className="h-9 gap-1.5"><a href={telLink(c.phone)} data-testid="demo-call"><Phone className="h-3.5 w-3.5" />Call</a></Button>
        <Button asChild size="sm" variant="outline" className="h-9 gap-1.5"><a href={wa(c.phone, kind === "convert" ? followUp : reminder)} target="_blank" rel="noreferrer" data-testid="demo-wa"><MessageCircle className="h-3.5 w-3.5" />{kind === "convert" ? "WhatsApp follow-up" : "WhatsApp reminder"}</a></Button>
        {kind === "coming" && (
          <Button size="sm" variant="outline" className="h-9 gap-1.5" disabled={confirm.isPending} data-testid="demo-confirm-btn"
            onClick={() => confirm.mutate({ id: c.id, confirmed: !c.demoConfirmedAt }, { onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }) })}>
            <CheckCircle2 className="h-3.5 w-3.5" />{c.demoConfirmedAt ? "Undo confirmed" : "Client confirmed"}
          </Button>
        )}
        <Button size="sm" variant={kind === "coming" ? "ghost" : "default"} className={cn("h-9", kind !== "coming" && "bg-primary")} onClick={() => onOpen(c.id)} data-testid="demo-open">{kind === "result" ? "Log the result" : kind === "convert" ? "Log the follow-up" : "Open"}</Button>
      </div>
    </li>
  );
}

function Section({ title, hint, tone, items, empty, ...rest }: { title: string; hint: string; tone: string; items: DemoCard[]; empty?: string; showOwner: boolean; onOpen: (id: string) => void; kind: "result" | "coming" | "convert" }) {
  if (!items.length && !empty) return null;
  return (
    <section className="space-y-2" data-testid={`demo-section-${rest.kind}-${title.replace(/\W+/g, "").toLowerCase()}`}>
      <div><h3 className="font-semibold text-sm">{title} <span className="text-muted-foreground font-normal">· {items.length}</span></h3><p className="text-xs text-muted-foreground">{hint}</p></div>
      {items.length ? <ul className="grid gap-2 lg:grid-cols-2">{items.map((c) => <Card key={c.id} c={c as any} tone={tone} {...rest} />)}</ul> : <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-3">{empty}</p>}
    </section>
  );
}

export function DeskDemos({ leads, users, isManager, onOpen }: { leads: DeskLead[]; users: any[]; isManager: boolean; onOpen: (id: string) => void }) {
  const { user } = useAuth();
  const [who, setWho] = useState<string>(isManager ? "all" : user?.id ?? "all");
  const personId = who === "all" ? null : who;
  const b = useDemoBoard(leads, personId);
  const coming = b.today.length + b.tomorrow.length + b.later.length;
  const people = useMemo(() => {
    const ids = new Map<string, string>();
    leads.forEach((l) => { if (l.ownerId && ["Demo Booked", "Demo Done"].includes(l.status)) ids.set(l.ownerId, l.ownerName || "Unnamed"); });
    return Array.from(ids.entries()).map(([id, name]) => ({ id, name, b: demoBoard(leads.filter((l) => l.ownerId === id), serverNow()) })).sort((a, z) => z.b.attention - a.b.attention || a.name.localeCompare(z.name));
  }, [leads]);
  const showOwner = who === "all";
  const common = { showOwner, onOpen };
  const stat = (label: string, value: number, tone = "") => <div className="rounded-xl border bg-white/60 dark:bg-white/[0.05] p-3 text-center"><p className={cn("text-2xl font-bold tabular-nums", tone)}>{value}</p><p className="text-[11px] text-muted-foreground leading-tight">{label}</p></div>;
  return (
    <div className="space-y-5" data-testid="desk-demos">
      <div className="rounded-xl border bg-primary/5 p-3 text-sm" data-testid="demos-how">
        <b>How this works:</b> 1) <b>Confirm</b> every coming demo with the client (call or WhatsApp). 2) The moment a demo ends, <b>log the result</b>. 3) After a demo, <b>keep following up</b> until they buy or say no. The system reminds the owner every day until it is done.
      </div>
      {isManager && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Show:</span>
          {[{ id: "all", name: "Everyone" }, ...people].map((p: any) => <button key={p.id} type="button" onClick={() => setWho(p.id)} aria-pressed={who === p.id} data-testid={`demos-who-${p.id}`} className={cn("h-9 rounded-lg border px-3 text-sm", who === p.id ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted")}>{p.name}{p.id !== "all" && p.b.attention > 0 && <span className="ml-1.5 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{p.b.attention}</span>}</button>)}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stat("demos coming", coming)}
        {stat("results not logged", b.resultPending.length, b.resultPending.length ? "text-red-600 dark:text-red-300" : "")}
        {stat("demo done: to close", b.convert.length, b.convert.some((c) => c.followUpOverdue) ? "text-amber-600 dark:text-amber-300" : "")}
        {stat("won this month", b.wonThisMonth, "text-green-600 dark:text-green-300")}
      </div>
      {isManager && who === "all" && people.length > 0 && (
        <div className="overflow-x-auto rounded-xl border" data-testid="demos-by-person">
          <table className="w-full text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="p-2 text-left">Person</th><th className="p-2">Demos coming</th><th className="p-2">Not confirmed</th><th className="p-2">Result not logged</th><th className="p-2">Done: to close</th><th className="p-2">Follow-up overdue</th><th className="p-2">Won (month)</th></tr></thead>
            <tbody>{people.map((p) => (
              <tr key={p.id} className="border-t cursor-pointer hover:bg-muted/30" onClick={() => setWho(p.id)}>
                <td className="p-2 font-medium">{p.name}</td>
                <td className="p-2 text-center tabular-nums">{p.b.today.length + p.b.tomorrow.length + p.b.later.length}</td>
                <td className={cn("p-2 text-center tabular-nums", p.b.unconfirmedSoon && "font-semibold text-amber-600")}>{p.b.unconfirmedSoon}</td>
                <td className={cn("p-2 text-center tabular-nums", p.b.resultPending.length && "font-semibold text-red-600")}>{p.b.resultPending.length}</td>
                <td className="p-2 text-center tabular-nums">{p.b.convert.length}</td>
                <td className={cn("p-2 text-center tabular-nums", p.b.convert.some((c) => c.followUpOverdue) && "font-semibold text-red-600")}>{p.b.convert.filter((c) => c.followUpOverdue).length}</td>
                <td className="p-2 text-center tabular-nums">{p.b.wonThisMonth}</td>
              </tr>))}</tbody></table>
        </div>
      )}
      <Section {...common} kind="result" title="Demo happened: log the result" hint="The demo time has passed. Did it happen? Log what they said and set the next call." tone="border-red-300 bg-red-50/60 dark:bg-red-500/10" items={b.resultPending} />
      <Section {...common} kind="coming" title="Demos today" hint="Call or WhatsApp to confirm, then tap Client confirmed." tone="border-orange-300 bg-orange-50/60 dark:bg-orange-500/10" items={b.today} empty="No demos left today." />
      <Section {...common} kind="coming" title="Demos tomorrow" hint="Confirm today so they do not forget." tone="border-border bg-white/60 dark:bg-white/[0.05]" items={b.tomorrow} />
      <Section {...common} kind="coming" title="Demos later" hint="" tone="border-border bg-white/60 dark:bg-white/[0.05]" items={b.later} />
      <Section {...common} kind="coming" title="Demo booked but no time set" hint="Open the lead and set the exact date and time." tone="border-red-300 bg-red-50/60 dark:bg-red-500/10" items={b.noTime} />
      <Section {...common} kind="convert" title="Demo done: follow up and close" hint="Keep calling until they buy or say no. Overdue ones are first." tone="border-amber-300 bg-amber-50/50 dark:bg-amber-500/10" items={b.convert} empty="No finished demos waiting to be closed." />
    </div>
  );
}
