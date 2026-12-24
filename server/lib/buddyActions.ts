// What the chat assistant may DO on the person's behalf (after they confirm): create clients and stories, change stories, comment.
// The model only proposes actions with short references (U1, C1, S1); this file checks them, describes them in plain words, and runs them.
import { storage } from "../storage.js";
import { canSeeStory, teamMatesOf, perms } from "../../shared/roles.js";
import { endOfDayIfDateOnly, istDate } from "../../shared/istDate.js";
import { personName } from "./notify.js";

export type Deps = { notifyAssigned: (story: any, by: any) => Promise<void> };
export type Action =
  | { type: "create_client"; name: string; industry?: string; stage?: string; contactName?: string; contactEmail?: string; contactPhone?: string; notes?: string }
  | { type: "create_story"; client: string; title: string; description?: string; assignee?: string; dueDate?: string; priority?: string; status?: string }
  | { type: "update_story"; story: string; status?: string; progressPercent?: number; dueDate?: string; priority?: string; assignee?: string; title?: string }
  | { type: "add_comment"; story: string; body: string };

/** What the model is allowed to point at: short references -> real rows. */
export type Refs = { users: Map<string, any>; clients: Map<string, any>; stories: Map<string, any> };

const STATUSES = ["To Do", "In Progress", "Done"], PRIORITIES = ["Low", "Medium", "High"], STAGES = ["Cold", "Warm", "Hot"];
const str = (v: any, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const ymd = (v: any) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");
const nameOf = (u: any) => personName(u);
const dueDateOf = (d: string) => endOfDayIfDateOnly(new Date(`${d}T00:00:00+05:30`));

/** Check the proposals and turn them into plain sentences. Anything that does not check out is dropped with a reason. */
export function describeActions(raw: any[], refs: Refs, me: any): { actions: Action[]; lines: string[]; problems: string[] } {
  const actions: Action[] = [], lines: string[] = [], problems: string[] = [];
  const newClients = new Set<string>();
  for (const a of raw.slice(0, 8)) {
    try {
      if (a?.type === "create_client") {
        const name = str(a.name, 120); if (!name) { problems.push("a client needs a name"); continue; }
        const stage = STAGES.includes(a.stage) ? a.stage : "Warm";
        const act: Action = { type: "create_client", name, industry: str(a.industry, 80) || "General", stage, contactName: str(a.contactName, 120) || undefined, contactEmail: str(a.contactEmail, 160) || undefined, contactPhone: str(a.contactPhone, 40) || undefined, notes: str(a.notes, 1000) || undefined };
        actions.push(act); newClients.add(name.toLowerCase());
        lines.push(`Create client "${name}" (${act.industry}, ${stage})${act.contactName ? `, contact ${act.contactName}` : ""}`);
      } else if (a?.type === "create_story") {
        const title = str(a.title, 200); if (!title) { problems.push("a story needs a title"); continue; }
        const c = refs.clients.get(str(a.client, 20).toUpperCase());
        const newName = !c ? str(a.client, 120) : "";
        if (!c && !(newName && newClients.has(newName.toLowerCase()))) { problems.push(`I could not find the client for "${title}"`); continue; }
        const who = a.assignee ? refs.users.get(str(a.assignee, 20).toUpperCase()) : null;
        const due = ymd(a.dueDate) || istDate();
        const priority = PRIORITIES.includes(a.priority) ? a.priority : "Medium";
        actions.push({ type: "create_story", client: c ? `id:${c.id}` : `new:${newName}`, title, description: str(a.description, 2000) || undefined, assignee: who?.id, dueDate: due, priority, status: STATUSES.includes(a.status) ? a.status : undefined });
        lines.push(`Create story "${title}" for ${c ? c.name : newName}, assigned to ${who ? nameOf(who) : "you"}, due ${due}, ${priority} priority${a.status === "Done" ? ", already done" : ""}`);
      } else if (a?.type === "update_story") {
        const s = refs.stories.get(str(a.story, 20).toUpperCase()); if (!s) { problems.push("I could not find that story"); continue; }
        const bits: string[] = [], act: any = { type: "update_story", story: s.id };
        if (STATUSES.includes(a.status)) { act.status = a.status; bits.push(`status ${a.status}`); }
        const pct = Number(a.progressPercent); if (a.progressPercent != null && Number.isFinite(pct)) { act.progressPercent = Math.max(0, Math.min(100, Math.round(pct))); bits.push(`progress ${act.progressPercent}%`); }
        if (ymd(a.dueDate)) { act.dueDate = ymd(a.dueDate); bits.push(`due ${act.dueDate}`); }
        if (PRIORITIES.includes(a.priority)) { act.priority = a.priority; bits.push(`${a.priority} priority`); }
        if (a.assignee) { const w = refs.users.get(str(a.assignee, 20).toUpperCase()); if (w) { act.assignee = w.id; bits.push(`assigned to ${nameOf(w)}`); } }
        if (str(a.title, 200)) { act.title = str(a.title, 200); bits.push(`renamed to "${act.title}"`); }
        if (!bits.length) { problems.push(`nothing to change on "${s.title}"`); continue; }
        actions.push(act); lines.push(`Story "${s.title}": ${bits.join(", ")}`);
      } else if (a?.type === "add_comment") {
        const s = refs.stories.get(str(a.story, 20).toUpperCase()); const body = str(a.body, 2000);
        if (!s || !body) { problems.push("a comment needs a story and text"); continue; }
        actions.push({ type: "add_comment", story: s.id, body }); lines.push(`Comment on "${s.title}": "${body.slice(0, 120)}"`);
      }
    } catch { /* skip a malformed proposal */ }
  }
  return { actions, lines, problems };
}

/** Run confirmed actions in order. Returns one line per action. Re-checks what the person may touch. */
export async function runActions(actions: Action[], me: any, deps: Deps, mates: any[]): Promise<string[]> {
  const out: string[] = [];
  const madeClients = new Map<string, string>(); // lower-case name -> id
  for (const a of actions) {
    try {
      if (a.type === "create_client") {
        const c = await storage.createClient({ name: a.name, industry: a.industry || "General", stage: a.stage || "Warm", contactName: a.contactName ?? null, contactEmail: a.contactEmail ?? null, contactPhone: a.contactPhone ?? null, notes: a.notes ?? null, ownerId: me.id } as any);
        madeClients.set(a.name.toLowerCase(), c.id);
        await storage.createActivityLog({ entityType: "client", entityId: c.id, action: "created", userId: me.id, details: `Created client: ${c.name} (by chat)` });
        out.push(`Client "${c.name}" created.`);
      } else if (a.type === "create_story") {
        const clientId = a.client.startsWith("id:") ? a.client.slice(3) : madeClients.get(a.client.slice(4).toLowerCase());
        if (!clientId || !(await storage.getClient(clientId))) { out.push(`Could not create "${a.title}": client not found.`); continue; }
        const assignedTo = a.assignee || me.id;
        const s = await storage.createStory({
          clientId, title: a.title, description: a.description ?? "", assignedTo, assignedBy: me.id, acceptedAt: assignedTo === me.id ? new Date() : null,
          priority: a.priority || "Medium", dueDate: dueDateOf(a.dueDate || istDate()), status: a.status || "To Do", progressPercent: a.status === "Done" ? 100 : 0, person: "", estimatedEffortHours: 0, tags: [],
        } as any);
        await deps.notifyAssigned(s, me);
        await storage.createActivityLog({ entityType: "story", entityId: s.id, action: "created", userId: me.id, details: `Created story: ${s.title} (by chat)` });
        out.push(`Story "${s.title}" created.`);
      } else if (a.type === "update_story") {
        const s = await storage.getStory(a.story);
        if (!s || !canSeeStory(me, s, mates)) { out.push("Could not change a story: not allowed."); continue; }
        const patch: any = {};
        if (a.title) patch.title = a.title;
        if (a.priority) patch.priority = a.priority;
        if (a.dueDate) patch.dueDate = dueDateOf(a.dueDate);
        let status = a.status, pct = a.progressPercent;
        if (status === "Done") pct = 100; else if (pct !== undefined && pct >= 100) { status = "Done"; pct = 100; }
        else if (pct !== undefined && pct > 0 && !status && s.status === "To Do") status = "In Progress";
        else if (pct !== undefined && pct < 100 && !status && s.status === "Done") status = pct > 0 ? "In Progress" : "To Do";
        if (status) patch.status = status;
        if (pct !== undefined) patch.progressPercent = pct;
        let reassigned = false;
        if (a.assignee && a.assignee !== s.assignedTo) { reassigned = true; patch.assignedTo = a.assignee; patch.assignedBy = me.id; patch.acceptedAt = a.assignee === me.id ? new Date() : null; }
        else if (!s.acceptedAt && s.assignedTo === me.id) patch.acceptedAt = new Date();
        const row = await storage.updateStory(s.id, patch);
        if (row) {
          if (reassigned) await deps.notifyAssigned(row, me);
          await storage.createActivityLog({ entityType: "story", entityId: s.id, action: "updated", userId: me.id, details: `Updated story: ${row.title} (by chat)` });
          out.push(`Story "${row.title}" updated.`);
        }
      } else if (a.type === "add_comment") {
        const s = await storage.getStory(a.story);
        if (!s || !canSeeStory(me, s, mates)) { out.push("Could not comment: not allowed."); continue; }
        const c = await storage.createComment({ storyId: s.id, authorId: me.id, authorName: personName(me), body: a.body, isSystem: false } as any);
        await storage.createActivityLog({ entityType: "comment", entityId: c.id, action: "created", userId: me.id, details: "Added comment to story (by chat)" });
        out.push(`Comment added on "${s.title}".`);
      }
    } catch (e) { console.error("Chat action failed:", (e as Error).message); out.push("One step failed. Nothing else was changed after it."); break; }
  }
  return out;
}

export const canManageEverything = (me: any) => perms.viewAllStories(me);
export { teamMatesOf };
