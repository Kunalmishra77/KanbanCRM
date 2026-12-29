// What the chat assistant may DO on the person's behalf (after they confirm): create clients and stories, change stories, comment.
// The model only proposes actions with short references (U1, C1, S1); this file checks them, describes them in plain words, and runs them.
import { storage } from "../storage.js";
import { canSeeStory, canDeleteStory, teamMatesOf, perms } from "../../shared/roles.js";
import { endOfDayIfDateOnly, istDate } from "../../shared/istDate.js";
import { personName } from "./notify.js";
import { removeStoredFiles } from "./fileStorage.js";

export type Deps = { notifyAssigned: (story: any, by: any) => Promise<void> };
export type Action =
  | { type: "create_client"; name: string; industry?: string; stage?: string; contactName?: string; contactEmail?: string; contactPhone?: string; notes?: string; expectedRevenue?: number }
  | { type: "create_story"; client: string; title: string; description?: string; assignee?: string; dueDate?: string; priority?: string; status?: string; progressPercent?: number; comment?: string }
  | { type: "update_story"; story: string; status?: string; progressPercent?: number; dueDate?: string; priority?: string; assignee?: string; title?: string }
  | { type: "update_client"; client: string; stage?: string; name?: string; contactName?: string; contactEmail?: string; contactPhone?: string; notes?: string }
  | { type: "delete_story"; story: string }
  | { type: "add_comment"; story: string; body: string };

/** What the model is allowed to point at: short references -> real rows. */
export type Refs = { users: Map<string, any>; clients: Map<string, any>; stories: Map<string, any> };

const STATUSES = ["To Do", "In Progress", "Done"], PRIORITIES = ["Low", "Medium", "High"], STAGES = ["Hot", "Warm", "Cold", "Hold", "Dropped"];
export const INDUSTRIES = ["Technology", "Finance", "Healthcare", "Retail", "Manufacturing", "Media", "Consulting", "Real Estate", "Education", "SaaS", "Logistics", "Other"];
const str = (v: any, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const ymd = (v: any) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");
const nameOf = (u: any) => personName(u);
const dueDateOf = (d: string) => endOfDayIfDateOnly(new Date(`${d}T00:00:00+05:30`));

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "");
function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return 1 - prev[n] / Math.max(m, n);
}
/** A client by reference (C3) or by name, even when the name is spelled a little differently ("agentex" -> "AGENTiX"). */
export function findClient(refs: Refs, ref: any): { client?: any; suggestions: string[] } {
  const t = str(ref, 160); if (!t) return { suggestions: [] };
  const byRef = refs.clients.get(t.toUpperCase()); if (byRef) return { client: byRef, suggestions: [] };
  const key = norm(t); if (!key) return { suggestions: [] };
  const all = Array.from(refs.clients.values());
  const exact = all.filter((c) => norm(c.name) === key); if (exact.length === 1) return { client: exact[0], suggestions: [] };
  const part = all.filter((c) => { const k = norm(c.name); return k.length >= 3 && (key.includes(k) || k.includes(key)); }); if (part.length === 1) return { client: part[0], suggestions: [] };
  const scored = all.map((c) => ({ c, sc: similarity(key, norm(c.name)) })).sort((x, y) => y.sc - x.sc);
  if (scored[0] && scored[0].sc >= 0.72 && (!scored[1] || scored[0].sc - scored[1].sc > 0.1)) return { client: scored[0].c, suggestions: [] };
  return { suggestions: (part.length ? part : scored.filter((x) => x.sc >= 0.45).map((x) => x.c)).slice(0, 3).map((c) => c.name) };
}
/** A story by reference (S3) or, failing that, by its title. */
function findStory(refs: Refs, ref: any): { story?: any; matches: string[] } {
  const t = str(ref, 200); if (!t) return { matches: [] };
  const byRef = refs.stories.get(t.toUpperCase()); if (byRef) return { story: byRef, matches: [] };
  const key = norm(t); const all = Array.from(refs.stories.values());
  const hit = all.filter((s) => norm(s.title) === key); if (hit.length === 1) return { story: hit[0], matches: [] };
  const part = all.filter((s) => key.length >= 4 && (norm(s.title).includes(key) || key.includes(norm(s.title)))); if (part.length === 1) return { story: part[0], matches: [] };
  return { matches: (part.length ? part : []).slice(0, 3).map((s) => s.title) };
}
const shortDate = (d: any) => new Date(new Date(d).getTime() + 19800000).toISOString().slice(0, 10);

/** Check the proposals, drop duplicates, resolve names, and describe each one in plain words (with before -> after).
 *  Everything the person did not say gets a default that shows on the card, where they can correct it. A question is
 *  asked only when something cannot be defaulted (which client, which story, a name); `unready` lists those items. */
export const MAX_ACTIONS = 30;
export function describeActions(raw: any[], refs: Refs, me: any): { actions: Action[]; lines: string[]; problems: string[]; questions: string[]; unready: number[] } {
  const actions: Action[] = [], lines: string[] = [], problems: string[] = [], questions: string[] = [], unready: number[] = [];
  let index = 0;
  const ask = (q: string) => { questions.push(q); unready.push(index); };
  const newClients = new Set<string>(), seen = new Set<string>();
  const clientName = new Map(Array.from(refs.clients.values()).map((c) => [c.id, c.name]));
  const list = raw.slice(0, MAX_ACTIONS);
  if (raw.length > list.length) problems.push(`I can do ${MAX_ACTIONS} at a time; send the other ${raw.length - list.length} after these`);
  // new clients first, so a story can name a client that comes later in the list
  for (const a of list) if (a?.type === "create_client" && str(a.name, 120)) newClients.add(str(a.name, 120).toLowerCase());
  for (index = 0; index < list.length; index++) {
    const a = list[index];
    try {
      const sig = JSON.stringify(a, Object.keys(a ?? {}).sort());
      if (seen.has(sig)) continue; seen.add(sig);
      if (a?.type === "create_client") {
        const name = str(a.name, 120); if (!name) { ask("What is the new client's name?"); continue; }
        const dup = findClient(refs, name);
        if (dup.client && norm(dup.client.name) === norm(name)) { problems.push(`"${dup.client.name}" is already a client, so it is not added again`); continue; }
        const stage = STAGES.includes(a.stage) ? a.stage : "Warm";
        const rev = Number(a.expectedRevenue);
        const act: Action = { type: "create_client", name, expectedRevenue: Number.isFinite(rev) && rev > 0 ? Math.round(rev) : undefined, industry: str(a.industry, 80) || "General", stage, contactName: str(a.contactName, 120) || undefined, contactEmail: str(a.contactEmail, 160) || undefined, contactPhone: str(a.contactPhone, 40) || undefined, notes: str(a.notes, 1000) || undefined };
        actions.push(act);
        lines.push(`NEW CLIENT — "${name}" · stage ${stage}${act.industry !== "General" ? ` · ${act.industry}` : ""}${act.contactName ? ` · contact ${act.contactName}` : ""}${act.contactPhone ? ` · ${act.contactPhone}` : ""}${(act as any).expectedRevenue ? ` · expected ₹${(act as any).expectedRevenue}` : ""}`);
      } else if (a?.type === "update_client") {
        const f = findClient(refs, a.client);
        if (!f.client) { ask(`Which client do you mean${str(a.client, 80) ? ` by "${str(a.client, 80)}"` : ""}?${f.suggestions.length ? ` Closest: ${f.suggestions.join(", ")}.` : ""}`); continue; }
        const act: any = { type: "update_client", client: f.client.id }, bits: string[] = [];
        if (STAGES.includes(a.stage) && a.stage !== f.client.stage) { act.stage = a.stage; bits.push(`stage ${f.client.stage} → ${a.stage}`); }
        if (str(a.name, 120) && str(a.name, 120) !== f.client.name) { act.name = str(a.name, 120); bits.push(`renamed to "${act.name}"`); }
        for (const k of ["contactName", "contactEmail", "contactPhone", "notes"] as const) if (str(a[k], 1000)) { act[k] = str(a[k], 1000); bits.push(`${k === "contactName" ? "contact" : k === "contactEmail" ? "email" : k === "contactPhone" ? "phone" : "notes"} ${str(a[k], 60)}`); }
        if (!bits.length) continue;
        actions.push(act); lines.push(`CHANGE CLIENT — "${f.client.name}" · ${bits.join(" · ")}`);
      } else if (a?.type === "create_story") {
        const title = str(a.title, 200); if (!title) { ask("What should the story be called?"); continue; }
        // "Agentix" said for a client that is also in this list as new: use the new one
        const said = str(a.client, 120);
        const f = said && newClients.has(said.toLowerCase()) ? { suggestions: [] as string[], client: undefined } : findClient(refs, said);
        const newName = !f.client ? said : "";
        if (!f.client && !(newName && newClients.has(newName.toLowerCase()))) { ask(`Which client is "${title}" for?${f.suggestions.length ? ` Closest: ${f.suggestions.join(", ")}.` : said ? ` I do not have a client called "${said}" (say "new client" to add it).` : ""}`); continue; }
        const cname = f.client ? f.client.name : newName;
        const who = a.assignee ? refs.users.get(str(a.assignee, 20).toUpperCase()) : null;
        const twin = f.client && Array.from(refs.stories.values()).some((x) => x.clientId === f.client.id && norm(x.title) === norm(title));
        const due = ymd(a.dueDate) || istDate();
        const priority = PRIORITIES.includes(a.priority) ? a.priority : "Medium";
        const done = a.status === "Done";
        const pctRaw = Number(a.progressPercent), pct = a.progressPercent != null && Number.isFinite(pctRaw) ? Math.max(0, Math.min(100, Math.round(pctRaw))) : undefined;
        const status = STATUSES.includes(a.status) ? a.status : pct === 100 ? "Done" : pct && pct > 0 ? "In Progress" : undefined;
        actions.push({ type: "create_story", client: f.client ? `id:${f.client.id}` : `new:${newName}`, title, description: str(a.description, 2000) || undefined, assignee: who?.id, dueDate: due, priority, status, progressPercent: pct, comment: str(a.comment, 2000) || undefined });
        lines.push(`NEW STORY — "${title}" · client ${cname} · for ${who ? nameOf(who) : "you"} · due ${due === istDate() ? "today" : due} · ${priority}${status && status !== "To Do" ? ` · ${status}${pct != null && status !== "Done" ? ` ${pct}%` : ""}` : ""}${a.comment ? ` · comment: "${str(a.comment, 80)}"` : ""}${twin ? " · ⚠️ an open story with this name already exists" : ""}`);
      } else if (a?.type === "update_story") {
        const f = findStory(refs, a.story);
        if (!f.story) { ask(`Which story do you mean${str(a.story, 80) ? ` by "${str(a.story, 80)}"` : ""}?${f.matches.length ? ` Possible: ${f.matches.join(" / ")}.` : ""}`); continue; }
        const s = f.story, bits: string[] = [], act: any = { type: "update_story", story: s.id };
        if (STATUSES.includes(a.status) && a.status !== s.status) { act.status = a.status; bits.push(`status ${s.status} → ${a.status}`); }
        const pct = Number(a.progressPercent);
        const wantPct = a.progressPercent != null && Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : a.status === "Done" ? 100 : undefined;
        if (wantPct !== undefined && wantPct !== s.progressPercent) { act.progressPercent = wantPct; bits.push(`progress ${s.progressPercent}% → ${wantPct}%`); }
        if (ymd(a.dueDate) && ymd(a.dueDate) !== shortDate(s.dueDate)) { act.dueDate = ymd(a.dueDate); bits.push(`due ${shortDate(s.dueDate)} → ${act.dueDate}`); }
        if (PRIORITIES.includes(a.priority) && a.priority !== s.priority) { act.priority = a.priority; bits.push(`priority ${s.priority} → ${a.priority}`); }
        if (a.assignee) { const w = refs.users.get(str(a.assignee, 20).toUpperCase()); if (w && w.id !== s.assignedTo) { act.assignee = w.id; bits.push(`assigned to ${nameOf(w)}`); } }
        if (str(a.title, 200) && str(a.title, 200) !== s.title) { act.title = str(a.title, 200); bits.push(`renamed to "${act.title}"`); }
        if (!bits.length) { problems.push(`"${s.title}" already has those values`); continue; }
        actions.push(act); lines.push(`CHANGE STORY — "${s.title}"${s.clientId && clientName.get(s.clientId) ? ` (${clientName.get(s.clientId)})` : ""} · ${bits.join(" · ")}`);
      } else if (a?.type === "delete_story") {
        const f = findStory(refs, a.story);
        if (!f.story) { ask(`Which story should I delete?${f.matches.length ? ` Possible: ${f.matches.join(" / ")}.` : ""}`); continue; }
        if (!canDeleteStory(me, f.story)) { problems.push(`You cannot delete "${f.story.title}" (only the person who assigned it, or a founder, can)`); continue; }
        actions.push({ type: "delete_story", story: f.story.id });
        lines.push(`DELETE STORY — "${f.story.title}"${f.story.clientId && clientName.get(f.story.clientId) ? ` (${clientName.get(f.story.clientId)})` : ""} · this cannot be undone`);
      } else if (a?.type === "add_comment") {
        const f = findStory(refs, a.story); const body = str(a.body, 2000);
        if (!f.story) { ask(`Which story should the comment go on?${f.matches.length ? ` Possible: ${f.matches.join(" / ")}.` : ""}`); continue; }
        if (!body) continue;
        actions.push({ type: "add_comment", story: f.story.id, body }); lines.push(`COMMENT — on "${f.story.title}": "${body.slice(0, 140)}"`);
      }
    } catch { /* skip a malformed proposal */ }
  }
  return { actions, lines, problems, questions, unready };
}

/** Run confirmed actions in order. Returns one line per action. Re-checks what the person may touch. */
export async function runActions(actions: Action[], me: any, deps: Deps, mates: any[]): Promise<string[]> {
  const out: string[] = [];
  const madeClients = new Map<string, string>(); // lower-case name -> id
  // new clients first: a story may belong to one listed after it
  for (const a of [...actions].sort((x, y) => Number(x.type !== "create_client") - Number(y.type !== "create_client"))) {
    try {
      if (a.type === "create_client") {
        const c = await storage.createClient({ name: a.name, industry: a.industry || "General", stage: a.stage || "Warm", expectedRevenue: a.expectedRevenue ? String(a.expectedRevenue) : "0", contactName: a.contactName ?? null, contactEmail: a.contactEmail ?? null, contactPhone: a.contactPhone ?? null, notes: a.notes ?? null, ownerId: me.id } as any);
        madeClients.set(a.name.toLowerCase(), c.id);
        await storage.createActivityLog({ entityType: "client", entityId: c.id, action: "created", userId: me.id, details: `Created client: ${c.name} (by chat)` });
        out.push(`Client "${c.name}" created.`);
      } else if (a.type === "create_story") {
        const clientId = a.client.startsWith("id:") ? a.client.slice(3) : madeClients.get(a.client.slice(4).toLowerCase());
        if (!clientId || !(await storage.getClient(clientId))) { out.push(`Could not create "${a.title}": client not found.`); continue; }
        const assignedTo = a.assignee || me.id;
        const s = await storage.createStory({
          clientId, title: a.title, description: a.description ?? "", assignedTo, assignedBy: me.id, acceptedAt: assignedTo === me.id ? new Date() : null,
          priority: a.priority || "Medium", dueDate: dueDateOf(a.dueDate || istDate()), status: a.status || "To Do", progressPercent: a.status === "Done" ? 100 : (a.progressPercent ?? 0), person: "", estimatedEffortHours: 0, tags: [],
        } as any);
        await deps.notifyAssigned(s, me);
        await storage.createActivityLog({ entityType: "story", entityId: s.id, action: "created", userId: me.id, details: `Created story: ${s.title} (by chat)` });
        if (a.comment) { const cm = await storage.createComment({ storyId: s.id, authorId: me.id, authorName: personName(me), body: a.comment, isSystem: false } as any); await storage.createActivityLog({ entityType: "comment", entityId: cm.id, action: "created", userId: me.id, details: "Added comment to story (by chat)" }); }
        out.push(`Story "${s.title}" created${a.comment ? " with your comment" : ""}.`);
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
      } else if (a.type === "update_client") {
        const c = await storage.getClient(a.client);
        if (!c) { out.push("Could not change a client: not found."); continue; }
        const patch: any = {};
        for (const k of ["stage", "name", "contactName", "contactEmail", "contactPhone", "notes"] as const) if ((a as any)[k] !== undefined) patch[k] = (a as any)[k];
        const row = await storage.updateClient(c.id, patch);
        if (row) { await storage.createActivityLog({ entityType: "client", entityId: c.id, action: "updated", userId: me.id, details: `Updated client: ${row.name} (by chat)` }); out.push(`Client "${row.name}" updated.`); }
      } else if (a.type === "delete_story") {
        const s = await storage.getStory(a.story);
        if (!s || !canSeeStory(me, s, mates) || !canDeleteStory(me, s)) { out.push("Could not delete a story: not allowed."); continue; }
        const cs = await storage.getCommentsByStory(s.id);
        if (s.recurringTaskId && s.assignedTo && s.occurrenceDate && (await storage.listRecurringTasks()).some((r) => r.id === s.recurringTaskId)) await storage.addRecurringSkip(s.recurringTaskId, s.assignedTo, s.occurrenceDate, me.id);
        if (await storage.deleteStory(s.id)) {
          await removeStoredFiles(cs.map((c) => c.attachmentData));
          await storage.createActivityLog({ entityType: "story", entityId: s.id, action: "deleted", userId: me.id, details: `Deleted story: ${s.title} (by chat)` });
          out.push(`Story "${s.title}" deleted.`);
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
