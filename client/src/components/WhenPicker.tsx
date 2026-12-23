import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { istDate } from "@shared/istDate";
import { serverNow } from "@/lib/serverTime";

/**
 * A small date + time picker for India time. One tight row: day shortcuts, a date box and a time list (every 15 minutes).
 * `value` is "YYYY-MM-DDTHH:mm" (the same shape the old datetime-local box used).
 */
const slots = (() => { const out: string[] = []; for (let m = 7 * 60; m <= 22 * 60; m += 15) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`); return out; })();
const label12 = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

export function WhenPicker({ value, onChange, id, className }: { value: string; onChange: (v: string) => void; id: string; className?: string }) {
  const [date, time] = value ? value.split("T") : ["", ""];
  const today = istDate(serverNow()), tomorrow = istDate(serverNow() + 86_400_000);
  const options = useMemo(() => (time && !slots.includes(time) ? [...slots, time].sort() : slots), [time]);
  const set = (d: string, t: string) => onChange(d ? `${d}T${t || "11:00"}` : "");
  const chip = (on: boolean) => cn("h-8 rounded-md border px-2.5 text-xs font-medium", on ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border");
  const field = "h-8 rounded-md border bg-background px-2 text-sm";
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} data-testid={id}>
      <button type="button" className={chip(date === today)} onClick={() => set(today, time)} data-testid={`${id}-today`}>Today</button>
      <button type="button" className={chip(date === tomorrow)} onClick={() => set(tomorrow, time)} data-testid={`${id}-tomorrow`}>Tomorrow</button>
      <input type="date" value={date} min={today} onChange={(e) => set(e.target.value, time)} className={cn(field, "w-[9.5rem]")} aria-label="Date" data-testid={`${id}-date`} />
      <select value={time} onChange={(e) => set(date || today, e.target.value)} className={cn(field, "w-[6.5rem]")} aria-label="Time" data-testid={`${id}-time`}>
        {!time && <option value="">Time</option>}
        {options.map((t) => <option key={t} value={t}>{label12(t)}</option>)}
      </select>
    </div>
  );
}
