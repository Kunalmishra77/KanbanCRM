import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

type Status = { ringing: boolean; slot?: "in" | "out"; snoozeUntil?: string | null };

/** A phone-call style alarm from Anant. Answer it by opening the CRM, or put it off (5 or 10 minutes). No close, no back. */
export default function Alarm() {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { data } = useQuery<Status>({ queryKey: ["/api/alarm/status"], refetchInterval: 5000, staleTime: 0 });
  const ringing = data?.ringing !== false;
  const snoozedTo = data?.snoozeUntil ? new Date(data.snoozeUntil) : null;
  const slot = data?.slot ?? "in";

  // already answered (or not an alarm time): nothing to ring for
  useEffect(() => { if (data && !data.ringing && !data.snoozeUntil) setLocation("/", { replace: true }); }, [data, setLocation]);

  // no back button: every attempt to go back lands on this page again
  useEffect(() => {
    history.pushState(null, "", location.href);
    const stay = () => history.pushState(null, "", location.href);
    window.addEventListener("popstate", stay);
    return () => window.removeEventListener("popstate", stay);
  }, []);

  // ring and buzz while it is ringing
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!ringing) return;
    const beep = () => {
      try {
        const ctx = (audio.current ??= new (window.AudioContext || (window as any).webkitAudioContext)());
        if (ctx.state === "suspended") void ctx.resume();
        for (let i = 0; i < 3; i++) {
          const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.35;
          o.type = "square"; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
          o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.3);
        }
      } catch { /* sound may need a first tap */ }
      try { navigator.vibrate?.([500, 150, 500, 150, 500]); } catch { /* not supported */ }
    };
    beep();
    const t = setInterval(beep, 2000);
    return () => clearInterval(t);
  }, [ringing]);

  const snooze = async (minutes: 5 | 10) => {
    setBusy(true);
    try { await apiRequest("POST", "/api/alarm/snooze", { minutes }); await qc.invalidateQueries({ queryKey: ["/api/alarm/status"] }); } catch { /* try again */ }
    setBusy(false);
  };
  const openCrm = async () => {
    setBusy(true);
    try {
      await apiRequest("POST", "/api/alarm/done");
      qc.setQueryData(["/api/alarm/status"], { ringing: false });
      setLocation("/", { replace: true });
    } catch { setBusy(false); /* try again */ }
  };
  const clock = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-gradient-to-b from-[#0B141A] via-[#10222b] to-[#0B141A] px-6 py-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] text-white" data-testid="alarm-screen">
      <div className="mt-6 text-center">
        <p className="text-sm tracking-widest text-white/70">{ringing ? (slot === "in" ? "OFFICE HAS STARTED" : "OFFICE IS CLOSING") : "SNOOZED"}</p>
        <h1 className="mt-2 text-3xl font-semibold" data-testid="alarm-name">Anant Sanadhya</h1>
        <p className="mt-1 text-lg text-white/80" data-testid="alarm-sub">{ringing ? "is calling…" : `will call again at ${snoozedTo ? clock(snoozedTo) : "soon"}`}</p>
      </div>
      <div className="relative flex h-64 w-64 items-center justify-center">
        {ringing && <><span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/20" /><span className="absolute inset-6 animate-ping rounded-full bg-emerald-400/20 [animation-delay:400ms]" /></>}
        <img src="/anant.png" alt="Anant Sanadhya" className="relative h-44 w-44 rounded-full border-4 border-white/30 object-cover shadow-2xl" />
      </div>
      <div className="w-full max-w-sm space-y-4">
        <p className="text-center text-base text-white/90">{slot === "in" ? "Update your work for today." : "Update your work before you leave."}</p>
        <button disabled={busy} onClick={openCrm} className="min-h-[56px] w-full rounded-2xl bg-emerald-500 text-lg font-semibold active:bg-emerald-600 disabled:opacity-50" data-testid="alarm-open">Open the CRM</button>
        {ringing && (
          <div className="grid grid-cols-2 gap-4">
            <button disabled={busy} onClick={() => snooze(5)} className="min-h-[52px] rounded-2xl bg-white/15 text-base font-medium active:bg-white/25 disabled:opacity-50" data-testid="alarm-snooze-5">Snooze 5 min</button>
            <button disabled={busy} onClick={() => snooze(10)} className="min-h-[52px] rounded-2xl bg-white/15 text-base font-medium active:bg-white/25 disabled:opacity-50" data-testid="alarm-snooze-10">Snooze 10 min</button>
          </div>
        )}
      </div>
    </div>
  );
}
