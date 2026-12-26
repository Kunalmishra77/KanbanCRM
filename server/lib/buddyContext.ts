// Everything Anant is allowed to know beyond the task list, read fresh for every message and limited to what this person may see.
import { storage } from "../storage.js";
import { canSeeStory, perms } from "../../shared/roles.js";

const IST = 19800000;
const day = (d: Date | string) => new Date(new Date(d).getTime() + IST).toISOString().slice(0, 10);
const when = (d: Date | string) => new Date(new Date(d).getTime() + IST).toISOString().slice(0, 16).replace("T", " ");
const short = (s: unknown, n = 160) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };
const section = (title: string, lines: string[]) => (lines.length ? `\n\n${title}:\n${lines.join("\n")}` : "");

export type Screen = { path: string } | null;

/** Text describing the live state of the CRM for this person. A failing part is left out, never the whole chat. */
export async function liveContext(me: any, mates: any[], screen: Screen, text: string, today: string): Promise<string> {
  const part = async (label: string, run: () => Promise<string>) => { try { return await run(); } catch (e) { console.error(`Buddy context (${label}) failed:`, (e as Error).message); return ""; } };
  const [users, clients, allStories] = await Promise.all([storage.getAllUsersShared(), storage.getClientsShared(), storage.getStoriesShared()]);
  const name = new Map(users.map((u) => [u.id, `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim()]));
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const seen = allStories.filter((s) => canSeeStory(me, s, mates));
  const seenById = new Map(seen.map((s) => [s.id, s]));
  const mine = seen.filter((s) => s.assignedTo === me.id);
  const comments = await storage.getCommentsSince(new Date(Date.now() - 30 * 86400000)).catch(() => []);
  const commentsOf = (id: string, n: number) => comments.filter((c) => c.storyId === id && !c.isSystem).slice(0, n).map((c) => `${c.authorName ?? "?"} (${day(c.createdAt)}): ${short(c.body, 120)}`);
  const storyLine = (s: (typeof seen)[number]) => {
    const talk = commentsOf(s.id, 2);
    return `- "${s.title}" | ${s.clientId ? clientName.get(s.clientId) ?? "client" : "lead"} | ${s.assignedTo ? name.get(s.assignedTo) ?? "?" : "unassigned"} | ${s.status} ${s.progressPercent}% | due ${day(s.dueDate)}${s.description ? ` | ${short(s.description)}` : ""}${talk.length ? ` | comments: ${talk.join(" / ")}` : ""}`;
  };
  const low = text.toLowerCase();

  const onScreen = await part("screen", async () => {
    const path = screen?.path ?? "";
    const client = /^\/clients\/([\w-]+)$/.exec(path);
    const lead = /^\/leads\/([\w-]+)$/.exec(path);
    if (client) {
      const c = clients.find((x) => x.id === client[1]);
      if (!c) return "";
      return `\n\nBefore opening this chat the person was looking at the client "${c.name}" (${c.industry}, ${c.stage}${c.contactName ? `, contact ${c.contactName} ${c.contactPhone ?? ""}` : ""})${c.notes ? `. Notes: ${short(c.notes, 300)}` : ""}. "This client" means this one. Its stories:\n${seen.filter((s) => s.clientId === c.id).slice(0, 25).map(storyLine).join("\n") || "(none)"}`;
    }
    if (lead) {
      const l = await storage.getLead(lead[1]);
      return l ? `\n\nBefore opening this chat the person was looking at the pipeline lead "${l.name}" (${l.stage}, contact ${l.contactName ?? "-"} ${l.contactPhone ?? ""}). "This lead" means this one.` : "";
    }
    return path && path !== "/update" ? `\n\nBefore opening this chat the person was on the CRM screen "${path}".` : "";
  });

  // Stories named in the message are described in full, finished ones included
  const named = low.length > 3 ? seen.filter((s) => s.title.length > 3 && low.includes(s.title.toLowerCase())).slice(0, 6) : [];
  const namedClients = clients.filter((c) => c.name.length > 2 && low.includes(c.name.toLowerCase())).slice(0, 3);

  const detail = section("Details of the person's open tasks", mine.filter((s) => s.status !== "Done").sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate)).slice(0, 20).map(storyLine))
    + section("Tasks the person finished in the last 7 days", mine.filter((s) => s.status === "Done" && +new Date(s.updatedAt) > Date.now() - 7 * 86400000).slice(0, 20).map((s) => `- "${s.title}" (${day(s.updatedAt)})`))
    + section("Stories named in the latest message", named.map(storyLine))
    + section("Clients named in the latest message", namedClients.map((c) => `- ${c.name} | ${c.industry} | ${c.stage}${c.contactName ? ` | contact ${c.contactName} ${c.contactPhone ?? ""} ${c.contactEmail ?? ""}` : ""}${c.notes ? ` | notes: ${short(c.notes, 200)}` : ""}\n${seen.filter((s) => s.clientId === c.id).slice(0, 15).map(storyLine).join("\n")}`));

  const activity = await part("activity", async () => {
    const rows = await storage.getActivitySince(new Date(Date.now() - 3 * 86400000));
    return section("Latest activity on stories the person can see (newest first)", rows.filter((a) => a.entityType === "story" && seenById.has(a.entityId)).slice(0, 20).map((a) => `- ${when(a.createdAt)} ${name.get(a.userId) ?? "?"}: ${short(a.details, 140)} ["${seenById.get(a.entityId)!.title}"]`));
  });

  const desk = !perms.leadDeskAccess(me) ? "" : await part("lead desk", async () => {
    const all = await storage.getDeskLeads();
    const manager = perms.assignDeskLeads(me);
    const own = all.filter((l) => l.ownerId === me.id || l.demoById === me.id);
    const pool = manager ? all : own;
    const open = pool.filter((l) => !["Won", "Lost"].includes(l.status));
    const count = (rows: typeof all) => Object.entries(rows.reduce((m: Record<string, number>, l) => ((m[l.status] = (m[l.status] ?? 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
    const line = (l: (typeof all)[number]) => `- ${l.name}${l.company ? ` (${l.company})` : ""} | ${l.phone} | ${l.status}${l.temperature ? ` ${l.temperature}` : ""} | owner ${l.ownerName ?? "none"}${l.nextFollowUpAt ? ` | follow up ${when(l.nextFollowUpAt)}` : ""}${l.demoAt ? ` | demo ${when(l.demoAt)}` : ""}${l.lastOutcome ? ` | last: ${l.lastOutcome}` : ""}`;
    const due = open.filter((l) => l.nextFollowUpAt && day(l.nextFollowUpAt) <= today).sort((a, b) => +new Date(a.nextFollowUpAt!) - +new Date(b.nextFollowUpAt!));
    const demos = open.filter((l) => l.demoAt && day(l.demoAt) >= today).sort((a, b) => +new Date(a.demoAt!) - +new Date(b.demoAt!));
    const words = low.split(/[^a-z0-9]+/).filter(Boolean).join(" ");
    const hit = all.filter((l) => l.name.length > 3 && ` ${words} `.includes(` ${l.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `)).filter((l) => manager || l.ownerId === me.id || l.demoById === me.id).slice(0, 3);
    const history = await Promise.all(hit.map(async (l) => `${line(l)}\n${(await storage.getDeskActivities(l.id)).sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 5).map((a) => `    ${when(a.at)} ${a.userName} ${a.kind}${a.outcome ? ` ${a.outcome}` : ""}: ${short(a.note, 120)}`).join("\n")}`));
    return `\n\nLead Desk (${manager ? "whole team" : "the person's own leads"}): ${pool.length} leads. By stage: ${count(pool)}. The person's own: ${own.length} (${count(own)}). Follow-ups due today or overdue: ${due.length}. Upcoming demos: ${demos.length}.`
      + section(`Follow-ups due (first 15 of ${due.length})`, due.slice(0, 15).map(line))
      + section("Next demos", demos.slice(0, 10).map(line))
      + section("Leads named in the latest message", history);
  });

  return onScreen + detail + activity + desk;
}
