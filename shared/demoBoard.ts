import { endOfIstDay, type DeskLeadRow } from "./leadDesk";
import { istDate } from "./istDate";

const t = (d: string | Date | null | undefined) => (d ? new Date(d).getTime() : NaN);
const DAY = 86_400_000;

export type DemoCard = DeskLeadRow & { daysSinceDemo: number | null; followUpOverdue: boolean };
export type DemoBoard = {
  /** The demo time has passed and nobody logged the result. */
  resultPending: DemoCard[];
  today: DemoCard[]; tomorrow: DemoCard[]; later: DemoCard[]; noTime: DemoCard[];
  /** Demo done: now they must be followed up until they buy. Overdue first. */
  convert: DemoCard[];
  wonThisMonth: number;
  /** Demos today or tomorrow the client has not confirmed. */
  unconfirmedSoon: number;
  /** Everything that needs a push right now. */
  attention: number;
};

/** Where every demo stands: coming up, waiting for its result, and done but not yet won. */
export function demoBoard(leads: DeskLeadRow[], now = Date.now()): DemoBoard {
  const card = (l: DeskLeadRow): DemoCard => {
    const base = Number.isFinite(t(l.demoAt)) ? t(l.demoAt) : t(l.lastTouchAt);
    const f = t(l.nextFollowUpAt);
    return { ...l, daysSinceDemo: Number.isFinite(base) ? Math.max(0, Math.floor((now - base) / DAY)) : null, followUpOverdue: !Number.isFinite(f) || f <= now };
  };
  const booked = leads.filter((l) => l.status === "Demo Booked").map(card);
  const when = (l: DemoCard) => t(l.demoAt);
  const byTime = (a: DemoCard, b: DemoCard) => when(a) - when(b);
  const todayEnd = endOfIstDay(now), tomorrowEnd = endOfIstDay(now + DAY);
  const resultPending = booked.filter((l) => Number.isFinite(when(l)) && when(l) <= now).sort(byTime);
  const upcoming = booked.filter((l) => Number.isFinite(when(l)) && when(l) > now);
  const today = upcoming.filter((l) => when(l) <= todayEnd).sort(byTime);
  const tomorrow = upcoming.filter((l) => when(l) > todayEnd && when(l) <= tomorrowEnd).sort(byTime);
  const later = upcoming.filter((l) => when(l) > tomorrowEnd).sort(byTime);
  const noTime = booked.filter((l) => !Number.isFinite(when(l)));
  const convert = leads.filter((l) => l.status === "Demo Done").map(card)
    .sort((a, b) => Number(b.followUpOverdue) - Number(a.followUpOverdue) || (b.daysSinceDemo ?? 0) - (a.daysSinceDemo ?? 0) || a.name.localeCompare(b.name));
  const monthStart = new Date(`${istDate(now).slice(0, 7)}-01T00:00:00+05:30`).getTime();
  const wonThisMonth = leads.filter((l) => l.status === "Won" && Number.isFinite(t(l.wonAt)) && t(l.wonAt) >= monthStart).length;
  const unconfirmedSoon = [...today, ...tomorrow].filter((l) => !l.demoConfirmedAt).length;
  const attention = resultPending.length + unconfirmedSoon + noTime.length + convert.filter((l) => l.followUpOverdue).length;
  return { resultPending, today, tomorrow, later, noTime, convert, wonThisMonth, unconfirmedSoon, attention };
}
