import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Search } from "lucide-react";
import { ACCESS_ITEMS, perms, roleOf, ROLE_LABELS, type AccessKey } from "@shared/roles";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useDeskLeads } from "@/lib/deskQueries";
import { userFullName, cn } from "@/lib/utils";

type Person = any;
type Overrides = Record<string, boolean>;
const GROUPS = Array.from(new Set(ACCESS_ITEMS.map((i) => i.group)));
const can = (u: Person, key: AccessKey) => (perms[key] as (x: Person) => boolean)(u);
const needsOf = (key: AccessKey) => (ACCESS_ITEMS.find((i) => i.key === key) as { needs?: AccessKey }).needs;

/** The switches to store after turning one on or off. Anything that matches the role is not stored, so a later role change still applies. */
function nextAccess(member: Person, key: AccessKey, on: boolean): Overrides {
  const access: Overrides = { ...(member.access ?? {}) };
  const set = (k: AccessKey, v: boolean) => {
    delete access[k];
    if (can({ ...member, access }, k) !== v) access[k] = v;
  };
  // Turning something on also turns on what it needs
  if (on) { for (let need = needsOf(key); need; need = needsOf(need)) set(need, true); }
  set(key, on);
  return access;
}

/** Internal → Access: what each person may open and do. Founders only. */
export function AccessControl({ users }: { users: Person[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [pickedId, setPickedId] = useState("");
  const [q, setQ] = useState("");
  const { data: leads = [] } = useDeskLeads();
  const people = users.filter((u) => roleOf(u) !== "founder");
  const leadsOf = (id: string) => leads.filter((l) => l.ownerId === id).length;
  const locked = (u: Person) => leadsOf(u.id) > 0 && !perms.leadDeskAccess(u);
  const stuck = people.filter(locked);
  const shown = people.filter((u) => `${userFullName(u)} ${u.team ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const member = people.find((u) => u.id === pickedId) ?? people[0];

  const save = useMutation({
    mutationFn: async ({ id, access }: { id: string; access: Overrides }) => (await apiRequest("PUT", `/api/users/${id}/access`, { access })).json(),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["users"] }); await qc.invalidateQueries({ queryKey: ["/api/users"] }); toast({ title: "Access saved" }); },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const flip = (u: Person, key: AccessKey, on: boolean) => save.mutate({ id: u.id, access: nextAccess(u, key, on) });

  if (!member) return <p className="text-sm text-muted-foreground">No team members yet.</p>;
  const changed = Object.keys(member.access ?? {}).length;

  return (
    <div className="space-y-4" data-testid="access-control">
      <p className="text-sm text-muted-foreground">Choose a person, then switch on what they may open and do. It applies straight away. Switches you leave alone follow their role. Founders always have everything.</p>

      {stuck.map((u) => (
        <div key={u.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid={`access-warning-${u.id}`}>
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span className="flex-1 min-w-[12rem]"><b>{userFullName(u)}</b> has {leadsOf(u.id)} lead{leadsOf(u.id) === 1 ? "" : "s"} but cannot open the Lead Desk.</span>
          <Button size="sm" disabled={save.isPending} onClick={() => flip(u, "leadDeskAccess", true)} data-testid={`access-fix-${u.id}`}>Give Lead Desk access</Button>
        </div>
      ))}

      <div className="grid gap-4 md:grid-cols-[17rem_1fr] items-start">
        <div className="rounded-xl border bg-card p-2 space-y-2">
          <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person or team" className="pl-9 h-10" data-testid="access-search" /></div>
          <ul className="max-h-56 md:max-h-[34rem] overflow-y-auto visible-scrollbar space-y-1">
            {shown.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => setPickedId(u.id)} aria-pressed={u.id === member.id} className={cn("w-full rounded-lg px-3 py-2 text-left", u.id === member.id ? "bg-primary/10 text-primary" : "hover:bg-muted/60")} data-testid={`access-person-${u.id}`}>
                  <span className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{userFullName(u)}</span>{locked(u) && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />}</span>
                  <span className="block text-xs text-muted-foreground">{u.team || ROLE_LABELS[roleOf(u)]}{Object.keys(u.access ?? {}).length > 0 && ` · ${Object.keys(u.access).length} changed`}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div key={member.id} className="space-y-3" data-testid="access-switches">
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-auto">
              <h3 className="text-base font-semibold">{userFullName(member)}</h3>
              <p className="text-xs text-muted-foreground">{ROLE_LABELS[roleOf(member)]}{member.team ? ` · ${member.team} team` : ""} · {member.email || "no sign-in email"}</p>
            </div>
            {changed > 0 && <Button variant="outline" size="sm" disabled={save.isPending} onClick={() => save.mutate({ id: member.id, access: {} })} data-testid="access-reset">Back to role defaults</Button>}
          </div>
          {GROUPS.map((group) => (
            <section key={group} className="rounded-xl border bg-card">
              <h4 className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group}</h4>
              <ul className="divide-y">
                {ACCESS_ITEMS.filter((i) => i.group === group).map((i) => (
                  <li key={i.key}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5">
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">{i.label}{member.access?.[i.key] !== undefined && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">changed</span>}</span>
                        <span className="block text-xs text-muted-foreground">{i.help}</span>
                      </span>
                      <Switch checked={can(member, i.key) && (!needsOf(i.key) || can(member, needsOf(i.key)!))} disabled={save.isPending} onCheckedChange={(on) => flip(member, i.key, on)} aria-label={i.label} data-testid={`access-${i.key}`} />
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-xs text-muted-foreground">Everyone can always use: Daily update, Dashboard, My Work, Clients, Leads, Employee Services, Announcements and Settings.</p>
        </div>
      </div>
    </div>
  );
}
