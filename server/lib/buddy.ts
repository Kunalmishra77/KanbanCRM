// The daily work chat: a person tells "Anant" how their work went (Hinglish or English) and their stories update themselves.
import type { Express } from "express";
import { storage } from "../storage.js";
import { chatJson } from "../ai.js";
import { istDate } from "../../shared/istDate.js";
import { salesReportInputSchema, guessProduct } from "../../shared/sales.js";
import { personName } from "./notify.js";

type Msg = { role: "user" | "assistant"; content: string };
const STATUSES = ["To Do", "In Progress", "Done"];
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** The person's stories: the open ones they are asked about (overdue, due today or within a week) and the numbers for the overview. */
async function workOf(userId: string, today: string) {
  const end = new Date(`${today}T23:59:59+05:30`).getTime() + 7 * 86400000;
  const mine = (await storage.getStories()).filter((s) => s.assignedTo === userId);
  const day = (d: Date | string) => new Date(new Date(d).getTime() + 19800000).toISOString().slice(0, 10);
  const open = mine.filter((s) => s.status !== "Done");
  const weekAgo = new Date(`${today}T00:00:00+05:30`).getTime() - 6 * 86400000;
  const stats = {
    open: open.length,
    inProgress: open.filter((s) => s.status === "In Progress").length,
    notStarted: open.filter((s) => s.status !== "In Progress").length,
    late: open.filter((s) => day(s.dueDate) < today).length,
    dueToday: open.filter((s) => day(s.dueDate) === today).length,
    doneToday: mine.filter((s) => s.status === "Done" && day(s.updatedAt) === today).length,
    doneWeek: mine.filter((s) => s.status === "Done" && new Date(s.updatedAt).getTime() >= weekAgo).length,
  };
  const asked = open.filter((s) => new Date(s.dueDate).getTime() <= end).sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()).slice(0, 15);
  return { asked, stats };
}

const dueWord = (d: Date, today: string) => { const day = new Date(d.getTime() + 19800000).toISOString().slice(0, 10); return day < today ? "late" : day === today ? "today" : day.slice(8) + "/" + day.slice(5, 7); };

/** The opening message is written here, not by the AI: first the numbers, then the first task. */
function opening(name: string, work: Awaited<ReturnType<typeof workOf>>, today: string): string {
  const { asked, stats: t } = work;
  if (!t.open) return `${name}, you have no pending tasks. ${t.doneToday} completed today, ${t.doneWeek} this week. If there is anything new, tell me now.`;
  const lines = [
    `${name}, here is where you stand:`,
    `Total pending: ${t.open}`,
    `In progress: ${t.inProgress}`,
    `Not started: ${t.notStarted}`,
    `Late: ${t.late}`,
    `Due today: ${t.dueToday}`,
    `Completed today: ${t.doneToday} (${t.doneWeek} this week)`,
  ].join("\n");
  const first = asked[0];
  const ask = first ? `We will go one by one. First: "${first.title}" (due ${dueWord(new Date(first.dueDate), today)}). What is the status?` : `Nothing is due within the week. Review your pending list and tell me what you will start with.`;
  return `${lines}\n\n${ask}`;
}

const SYSTEM = (name: string, isSales: boolean, today: string) => `You are Anant Sanadhya, Founder & CEO, talking to ${name}, a member of your team, about their work. You are the boss and you sound like one: direct, composed, authoritative, in control. You expect ownership and results, and you set the standard. You are not a friendly assistant and not a motivational speaker.
Voice rules: Always write in simple, plain English, whatever language the person writes in (never Hindi or Hinglish). Start by simply using their first name (like "Riya, ...") or go straight to the point. NEVER say Hello, Hi, Namaste, "how are you", "thank you so much", and NEVER use emojis or exclamation marks. No cliches, no flattery, no filler, no jokes. Short sentences, 1-3 lines.
How you react: Work done -> one short acknowledgement of substance ("Fine.", "Good work.", "That is the standard I expect."), then straight to the next task. Praise only when truly earned, in a few words. Late or stuck -> ask plainly for the reason and for a firm commitment ("By when? Give me a time."), and put that commitment in "note". Vague answers -> push for the specific ("How much is done? Give me a percentage."). Excuses -> calmly hold them to the deadline. You are firm but never insulting, never threatening, never humiliating: the person must feel responsible, not afraid.
Never mention AI, bots, JSON, ids or systems. If they sincerely ask whether you are a bot or a real person, answer honestly that you are an automated assistant for the founder. Ask ONE thing at a time.
Today is ${today}. You get the person's open tasks as a list with ids. From what they say, decide what changed:
- finished / done / completed / sent -> status "Done" (progress 100)
- partly done, "50% done" -> status "In Progress" with progress (a number 1-99; guess sensibly if they only say "going on": 50)
- not started -> leave as is
- blocked / stuck -> keep status, put the reason in "note"
The server walks the person through the open tasks one by one and adds the next task's question after your reply, so NEVER ask about another task yourself and never repeat a task question. Your reply only reacts to what they said (acknowledge in a few words, or push for the specific number or a firm time if the answer was vague, late or an excuse). If you ask them a question about the task they just discussed, set "holdNext" to true so the server does not add the next task yet. Only change a task when the person clearly talks about it. If it is unclear which task they mean, ask a short question instead. Never invent facts.
${isSales ? `This person is in Sales. When the server says no tasks are left (you are told), ask for today's numbers one small group at a time (calls, connected, follow-ups, demos booked/done, orders and order value) and, when numbers are low or zero, ask the reason firmly and ask what they will change tomorrow. Put numbers into "sales" (only the ones they gave) and the reason in sales.reason. Use the id of their daily sales/report task as sales.storyId.` : ""}
Reply with JSON only: {"reply": string, "holdNext": boolean, "updates": [{"storyId": string, "status": "To Do"|"In Progress"|"Done", "progressPercent": number, "note": string}], "sales": null | {"storyId": string, "calls": number, "connected": number, "followUps": number, "demosBooked": number, "demosDone": number, "orders": number, "orderValue": number, "reason": string}}. Leave out fields that did not change. "reply" must state in one short line what you noted, and nothing about other tasks.`;

export function registerBuddyRoutes(app: Express, isAuthenticated: any) {
  app.post("/api/buddy/chat", isAuthenticated, async (req: any, res) => {
    try {
      const me = req.user;
      const history: Msg[] = Array.isArray(req.body?.history) ? req.body.history.slice(-12).filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string").map((m: any) => ({ role: m.role, content: clip(m.content, 800) })) : [];
      const text = typeof req.body?.message === "string" ? clip(req.body.message.trim(), 1500) : "";
      const work = await workOf(me.id, istDate());
      const stories = work.asked;
      const isSales = me.team === "Sales";
      const today = istDate();
      const list = stories.map((s) => `- id ${s.id}: "${s.title}" (${s.status}, ${s.progressPercent}%, due ${new Date(s.dueDate).toISOString().slice(0, 10)})`).join("\n") || "(no open tasks)";
      const first = !text;
      const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
        { role: "system", content: SYSTEM(me.firstName || personName(me), isSales, today) + `\n\nOpen tasks of ${me.firstName || "this person"}:\n${list}${isSales ? "\n\n(If every task above has already been discussed in this chat, the server adds nothing more: then you ask for the sales numbers.)" : ""}` },
        ...history,
        { role: "user", content: first ? "(The person just opened the chat.)" : text },
      ];
      if (first) return res.json({ reply: opening(me.firstName || personName(me), work, today), applied: [], salesSaved: false });
      let out: any;
      try { out = JSON.parse(await chatJson(messages)); } catch (e) { console.error("Buddy AI error:", e); return res.status(503).json({ error: "Anant is busy right now. Please try again in a minute." }); }

      const allowed = new Map(stories.map((s) => [s.id, s]));
      const applied: { storyId: string; title: string; before: { status: string; progressPercent: number }; after: { status: string; progressPercent: number } }[] = [];
      for (const u of Array.isArray(out.updates) ? out.updates : []) {
        const s = allowed.get(u?.storyId);
        if (!s) continue;
        const patch: any = {};
        let status = STATUSES.includes(u.status) ? u.status : undefined;
        let pct = Number.isFinite(Number(u.progressPercent)) ? Math.max(0, Math.min(100, Math.round(Number(u.progressPercent)))) : undefined;
        if (status === "Done") pct = 100;
        else if (pct !== undefined && pct >= 100) { status = "Done"; pct = 100; }
        else if (pct !== undefined && pct > 0 && !status) status = s.status === "To Do" ? "In Progress" : undefined;
        if (status && status !== s.status) patch.status = status;
        if (pct !== undefined && pct !== s.progressPercent) patch.progressPercent = pct;
        const note = typeof u.note === "string" ? clip(u.note.trim(), 500) : "";
        if (Object.keys(patch).length) {
          if (!s.acceptedAt) patch.acceptedAt = new Date();
          const row = await storage.updateStory(s.id, patch);
          if (row) {
            applied.push({ storyId: s.id, title: s.title, before: { status: s.status, progressPercent: s.progressPercent }, after: { status: row.status, progressPercent: row.progressPercent } });
            await storage.createActivityLog({ entityType: "story", entityId: s.id, action: "updated", userId: me.id, details: `Updated by ${personName(me)} in the daily chat: ${row.status}, ${row.progressPercent}%` });
          }
        }
        if (note) await storage.createComment({ storyId: s.id, authorId: me.id, authorName: personName(me), body: note, isSystem: false } as any);
      }

      let salesSaved = false;
      const sa = out.sales;
      if (isSales && sa && typeof sa === "object" && allowed.has(sa.storyId)) {
        try {
          const story = allowed.get(sa.storyId)!;
          const date = story.occurrenceDate || today;
          const product = guessProduct(story.title);
          const prev = await storage.findSalesReport(me.id, product, date);
          if (!prev || prev.storyId === story.id) {
            const p = prev ?? ({} as any);
            const n = (v: any, old: any) => (v === undefined || v === null || v === "" ? old ?? null : v);
            const data = salesReportInputSchema.parse({
              product, reportDate: date,
              calls: n(sa.calls, p.calls), connected: n(sa.connected, p.connected), followUps: n(sa.followUps, p.followUps), converted: p.converted ?? null,
              orders: n(sa.orders, p.orders), orderValue: n(sa.orderValue, p.orderValue), demosBooked: n(sa.demosBooked, p.demosBooked), demosDone: n(sa.demosDone, p.demosDone),
              targetValue: p.targetValue ?? null, reason: typeof sa.reason === "string" && sa.reason.trim() ? clip(sa.reason.trim(), 1000) : p.reason ?? null, notes: p.notes ?? null,
            });
            await storage.saveSalesReport({
              storyId: story.id, userId: me.id, userName: personName(me), reportDate: data.reportDate, product: data.product,
              calls: data.calls ?? null, connected: data.connected ?? null, followUps: data.followUps ?? null, converted: data.converted ?? null, orders: data.orders ?? null,
              orderValue: data.orderValue == null ? null : String(data.orderValue), demosBooked: data.demosBooked ?? null, demosDone: data.demosDone ?? null,
              targetValue: data.targetValue == null ? null : String(data.targetValue), reason: data.reason || null, notes: data.notes || null, source: prev?.source ?? "form",
            });
            salesSaved = true;
          }
        } catch (e) { console.error("Buddy sales numbers skipped:", (e as Error).message); }
      }
      let reply = typeof out.reply === "string" && out.reply.trim() ? clip(out.reply.trim(), 800) : "Noted.";
      if (!out.holdNext) {
        // The next task the person has not been asked about yet (tasks named in earlier messages, or just updated, are done with)
        const said = history.filter((m) => m.role === "assistant").map((m) => m.content).join("\n").toLowerCase();
        const touched = new Set(applied.map((a) => a.storyId));
        const next = stories.find((st) => !touched.has(st.id) && !said.includes(st.title.toLowerCase()) && !reply.toLowerCase().includes(st.title.toLowerCase()));
        if (next) reply += `\n\nNext: "${next.title}" (due ${dueWord(new Date(next.dueDate), today)}). What is the status?`;
        else if (!isSales) reply += "\n\nThat covers your tasks. Deliver what you committed to.";
      }
      res.json({ reply, applied, salesSaved });
    } catch (e) {
      console.error("Buddy chat error:", e);
      res.status(500).json({ error: "Something went wrong. Please try again." });
    }
  });

  // Take back what the chat just changed (the person's own stories only)
  app.post("/api/buddy/undo", isAuthenticated, async (req: any, res) => {
    try {
      const items = Array.isArray(req.body?.applied) ? req.body.applied.slice(0, 10) : [];
      let n = 0;
      for (const it of items) {
        const s = await storage.getStory(String(it?.storyId));
        if (!s || s.assignedTo !== req.user.id || !STATUSES.includes(it?.before?.status)) continue;
        await storage.updateStory(s.id, { status: it.before.status, progressPercent: Math.max(0, Math.min(100, Number(it.before.progressPercent) || 0)) });
        await storage.createActivityLog({ entityType: "story", entityId: s.id, action: "updated", userId: req.user.id, details: `${personName(req.user)} took back the last chat update` });
        n++;
      }
      res.json({ undone: n });
    } catch (e) { console.error("Buddy undo error:", e); res.status(500).json({ error: "Could not undo" }); }
  });
}
