import { storage } from "../storage.js";
import { demoBoard } from "../../shared/demoBoard.js";
import { istDate } from "../../shared/istDate.js";
import { roleOf } from "../../shared/roles.js";

const IST = "Asia/Kolkata";
const hourIst = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", hour12: false }).format(d)) % 24;
const at = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
const WINDOW_MS = 20 * 3_600_000;

/**
 * Keeps booked demos and finished demos from slipping. During working hours (10 am to 7 pm India) it pushes the OWNER of a lead:
 * confirm a demo that is today or tomorrow, log the result of a demo that has happened, and keep following up after a demo until they buy.
 * Each lead is nudged at most once every 20 hours. Founders and the Chief of Staff get one summary a day, per person.
 * Safe to run any number of times: a nudge is claimed in the database first.
 */
export async function runDemoFollowThrough(now = new Date()): Promise<{ nudges: number; digests: number }> {
  const hour = hourIst(now);
  if (!process.env.DEMO_NUDGE_ANY_HOUR && (hour < 10 || hour >= 19)) return { nudges: 0, digests: 0 };
  const rows = await storage.getDemoFollowThrough();
  const board = demoBoard(rows as any, now.getTime());
  const byId = new Map(rows.map((r) => [r.id, r]));
  const since = new Date(now.getTime() - WINDOW_MS);
  const note = (l: any, title: string, message: string, extraUser?: string | null) => {
    const to = [l.ownerId, ...(extraUser && extraUser !== l.ownerId ? [extraUser] : [])].filter(Boolean) as string[];
    return to.map((userId) => ({ userId, type: "demo_nudge", entityType: "sales_lead", entityId: l.id, link: `/desk?lead=${l.id}`, title, message }));
  };
  const out: any[] = [];
  const nudge = async (id: string, title: string, message: string, host = false) => {
    const l = byId.get(id)!;
    if (!(await storage.claimNudge(id, since))) return;
    out.push(...note(l, title, message, host ? l.demoById : null));
  };
  for (const c of board.resultPending) await nudge(c.id, `Log the demo result: ${c.name}`, `The demo with ${c.name} was at ${at(new Date(c.demoAt!))}. Did it happen? Log the result and the next follow-up now.`, true);
  for (const c of [...board.today, ...board.tomorrow]) {
    if (c.demoConfirmedAt) continue;
    const day = istDate(new Date(c.demoAt!)) === istDate(now) ? "today" : "tomorrow";
    if (day === "tomorrow" && hour < 16 && !process.env.DEMO_NUDGE_ANY_HOUR) continue;
    await nudge(c.id, `Confirm the demo ${day}: ${c.name}`, `Demo ${day} at ${at(new Date(c.demoAt!))}. Call or WhatsApp ${c.name} and ask them to confirm, then tap "Client confirmed".`);
  }
  for (const c of board.noTime) await nudge(c.id, `Demo time missing: ${c.name}`, `${c.name} is marked Demo Booked but has no demo time. Set the exact time.`);
  for (const c of board.convert.filter((x) => x.followUpOverdue)) {
    const d = c.daysSinceDemo ?? 0;
    await nudge(c.id, `Follow up after the demo: ${c.name}`, `${d ? `The demo was ${d} day${d === 1 ? "" : "s"} ago.` : "The demo is done."} Call ${c.name} to close: ask for a decision and set the next call.`);
  }
  if (out.length) await storage.createNotifications(out);

  // One summary a day for the people who watch the team
  let digests = 0;
  const people = new Map<string, { name: string; result: number; unconfirmed: number; overdue: number; noTime: number }>();
  const row = (id: string | null | undefined, name: string | null | undefined) => { const k = id || "none"; if (!people.has(k)) people.set(k, { name: name || "Nobody", result: 0, unconfirmed: 0, overdue: 0, noTime: 0 }); return people.get(k)!; };
  for (const c of board.resultPending) row(c.ownerId, c.ownerName).result++;
  for (const c of [...board.today, ...board.tomorrow]) if (!c.demoConfirmedAt) row(c.ownerId, c.ownerName).unconfirmed++;
  for (const c of board.noTime) row(c.ownerId, c.ownerName).noTime++;
  for (const c of board.convert) if (c.followUpOverdue) row(c.ownerId, c.ownerName).overdue++;
  const lines = Array.from(people.values()).filter((p) => p.result + p.unconfirmed + p.overdue + p.noTime > 0)
    .map((p) => `${p.name}: ${[p.result && `${p.result} demo result${p.result === 1 ? "" : "s"} not logged`, p.unconfirmed && `${p.unconfirmed} demo${p.unconfirmed === 1 ? "" : "s"} not confirmed`, p.noTime && `${p.noTime} without a time`, p.overdue && `${p.overdue} post-demo follow-up${p.overdue === 1 ? "" : "s"} overdue`].filter(Boolean).join(", ")}`);
  if (lines.length) {
    const startOfDay = new Date(`${istDate(now)}T00:00:00+05:30`);
    const managers = (await storage.getAllUsers()).filter((u: any) => ["founder", "chief_of_staff"].includes(roleOf(u)));
    for (const m of managers) {
      if (await storage.hasNotificationSince(m.id, "demo_digest", startOfDay)) continue;
      await storage.createNotifications([{ userId: m.id, type: "demo_digest", entityType: "desk", entityId: "demos", link: "/desk?tab=demos", title: `Demos and follow-ups: ${board.attention} need a push`, message: lines.join(" · ") }] as any);
      digests++;
    }
  }
  return { nudges: out.length, digests };
}

export function startDemoFollowThrough() {
  const tick = async () => { try { const r = await runDemoFollowThrough(); if (r.nudges || r.digests) console.log(`Demo follow-through: ${r.nudges} nudges, ${r.digests} summaries`); } catch (e) { console.error("Demo follow-through failed", e); } };
  setInterval(tick, 30 * 60_000).unref();
  setTimeout(tick, 60_000).unref();
}
