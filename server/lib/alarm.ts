// Anant's alarm. Office ends at 7 pm IST. From 6:45 pm (slot "out") every person gets a push that rings
// until they open the CRM from it. They can only snooze for 5 or 10 minutes; the push comes again after that.
import type { Express } from "express";
import webpush from "web-push";
import { and, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { alarmState, pushSubscriptions } from "../../shared/schema.js";

export type Slot = "in" | "out";
const OUT_FROM = 18 * 60 + 45, DAY_END = 23 * 60 + 59, GAP_MS = 10 * 60_000;

/** IST date, minutes since midnight and weekday of a moment. */
function ist(now: Date) {
  const d = new Date(now.getTime() + 19_800_000);
  return { date: d.toISOString().slice(0, 10), mins: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay() };
}
/** Which alarm is running now, if any (no alarm on Sundays). */
export function activeSlot(now: Date): { slot: Slot; date: string } | null {
  const t = ist(now);
  if (t.dow === 0 || t.mins < OUT_FROM || t.mins > DAY_END) return null;
  return { slot: "out", date: t.date };
}

const vapidReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
let configured = false;
function configure() {
  if (configured || !vapidReady()) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://crm.aiagentixdev.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  configured = true;
}

type Sender = (sub: { endpoint: string; p256dh: string; auth: string }, payload: object) => Promise<"ok" | "gone" | "failed">;
const realSender: Sender = async (sub, payload) => {
  try {
    configure();
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 600, urgency: "high" });
    return "ok";
  } catch (e: any) { return e?.statusCode === 404 || e?.statusCode === 410 ? "gone" : "failed"; }
};

const MESSAGE: Record<Slot, string> = {
  in: "Office has started. Open the CRM and update your work.",
  out: "Office is closing. Open the CRM and update your work before you leave.",
};

async function stateOf(userId: string, date: string, slot: Slot) {
  const [r] = await db.select().from(alarmState).where(and(eq(alarmState.userId, userId), eq(alarmState.alarmDate, date), eq(alarmState.slot, slot)));
  return r;
}

/** Is this person's alarm ringing right now? (Active slot, not answered yet, not snoozed.) */
export async function ringingFor(userId: string, now = new Date()) {
  const a = activeSlot(now);
  if (!a) return { ringing: false as const };
  const st = await stateOf(userId, a.date, a.slot);
  if (st?.doneAt) return { ringing: false as const, slot: a.slot };
  const snoozed = st?.snoozeUntil && new Date(st.snoozeUntil).getTime() > now.getTime();
  return { ringing: !snoozed, slot: a.slot, snoozeUntil: snoozed ? new Date(st!.snoozeUntil!).toISOString() : null };
}

/** The person opened the CRM from the alarm: it is done for the day. */
export async function markAlarmDone(userId: string, now = new Date()) {
  const a = activeSlot(now);
  if (!a) return;
  await db.insert(alarmState).values({ userId, alarmDate: a.date, slot: a.slot, doneAt: now }).onConflictDoUpdate({ target: [alarmState.userId, alarmState.alarmDate, alarmState.slot], set: { doneAt: now, snoozeUntil: null } });
}

/** One pass of the scheduler: send the push to everyone whose alarm is due. Returns the people it rang. */
export async function alarmTick(now = new Date(), send: Sender = realSender): Promise<string[]> {
  const a = activeSlot(now);
  if (!a) return [];
  const subs = await db.select().from(pushSubscriptions);
  if (!subs.length) return [];
  const states = await db.select().from(alarmState).where(and(eq(alarmState.alarmDate, a.date), eq(alarmState.slot, a.slot)));
  const byUser = new Map(states.map((s) => [s.userId, s]));
  const rang: string[] = [];
  const perUser = new Map<string, typeof subs>();
  for (const s of subs) perUser.set(s.userId, [...(perUser.get(s.userId) ?? []), s]);
  for (const [userId, list] of Array.from(perUser)) {
    const st = byUser.get(userId);
    if (st?.doneAt) continue;
    const due = st?.snoozeUntil ? new Date(st.snoozeUntil).getTime() <= now.getTime() : !st?.lastSentAt || now.getTime() - new Date(st.lastSentAt).getTime() >= GAP_MS;
    if (!due) continue;
    const payload = { title: "Anant Sanadhya", body: MESSAGE[a.slot], slot: a.slot, tag: "anant-alarm", url: "/?alarm=open" };
    let any = false;
    for (const s of list) {
      const r = await send(s, payload);
      if (r === "ok") any = true; else if (r === "gone") await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, s.endpoint));
    }
    // even when a push could not be delivered, the person is asked again after the gap (and the app rings when it is opened)
    await db.insert(alarmState).values({ userId, alarmDate: a.date, slot: a.slot, lastSentAt: now }).onConflictDoUpdate({ target: [alarmState.userId, alarmState.alarmDate, alarmState.slot], set: { lastSentAt: now, snoozeUntil: null } });
    if (any) rang.push(userId);
  }
  return rang;
}

export function startAlarmScheduler() {
  if (!vapidReady()) { console.log("Alarm: VAPID keys not set, push alarm is off"); return; }
  let running = false;
  setInterval(async () => {
    if (running) return; running = true;
    try { await alarmTick(); } catch (e) { console.error("Alarm tick failed:", (e as Error).message); } finally { running = false; }
  }, 30_000).unref();
}

export function registerAlarmRoutes(app: Express, isAuthenticated: any) {
  const test = !!process.env.E2E_TEST_LOGIN;
  const nowOf = (req: any) => (test && typeof (req.query?.now ?? req.body?.now) === "string" ? new Date(req.query?.now ?? req.body?.now) : new Date());
  app.get("/api/alarm/key", isAuthenticated, (_req, res) => res.json({ key: vapidReady() ? process.env.VAPID_PUBLIC_KEY : null }));
  app.get("/api/alarm/status", isAuthenticated, async (req: any, res) => {
    try { res.json(await ringingFor(req.user.id, nowOf(req))); } catch (e) { console.error("Alarm status error:", e); res.status(500).json({ error: "Could not read the alarm" }); }
  });
  app.post("/api/alarm/done", isAuthenticated, async (req: any, res) => {
    try { await markAlarmDone(req.user.id, nowOf(req)); res.json({ ok: true }); } catch (e) { console.error("Alarm done error:", e); res.status(500).json({ error: "Could not stop the alarm" }); }
  });
  app.post("/api/alarm/snooze", isAuthenticated, async (req: any, res) => {
    try {
      const minutes = Number(req.body?.minutes);
      if (minutes !== 5 && minutes !== 10) return res.status(400).json({ error: "Snooze for 5 or 10 minutes." });
      const now = nowOf(req), a = activeSlot(now);
      if (!a) return res.json({ ok: true });
      const until = new Date(now.getTime() + minutes * 60_000);
      await db.insert(alarmState).values({ userId: req.user.id, alarmDate: a.date, slot: a.slot, snoozeUntil: until, lastSentAt: now }).onConflictDoUpdate({ target: [alarmState.userId, alarmState.alarmDate, alarmState.slot], set: { snoozeUntil: until, lastSentAt: now } });
      res.json({ ok: true, snoozeUntil: until.toISOString() });
    } catch (e) { console.error("Alarm snooze error:", e); res.status(500).json({ error: "Could not snooze" }); }
  });
  app.post("/api/alarm/subscribe", isAuthenticated, async (req: any, res) => {
    try {
      const s = req.body?.subscription, endpoint = s?.endpoint, p256dh = s?.keys?.p256dh, auth = s?.keys?.auth;
      if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string" || endpoint.length > 1000) return res.status(400).json({ error: "Not a valid subscription." });
      await db.insert(pushSubscriptions).values({ endpoint, userId: req.user.id, p256dh, auth }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: req.user.id, p256dh, auth } });
      res.json({ ok: true });
    } catch (e) { console.error("Alarm subscribe error:", e); res.status(500).json({ error: "Could not turn on the alarm" }); }
  });
  app.get("/api/alarm/subscribed", isAuthenticated, async (req: any, res) => {
    try { res.json({ count: (await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, req.user.id))).length }); } catch { res.json({ count: 0 }); }
  });
  if (test) {
    // test only: run the scheduler at a chosen time; nothing is really sent
    app.post("/api/alarm/_tick", isAuthenticated, async (req: any, res) => {
      const sent: string[] = [];
      const rang = await alarmTick(nowOf(req), async (sub) => { sent.push(sub.endpoint); return "ok"; });
      res.json({ rang, sent });
    });
  }
}
