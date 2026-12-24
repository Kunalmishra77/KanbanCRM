import { useEffect, useRef, useState } from "react";
import { Send, Undo2, Check, ArrowLeft } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";

type Msg = { role: "user" | "assistant"; content: string };
type Applied = { storyId: string; title: string; before: { status: string; progressPercent: number }; after: { status: string; progressPercent: number } };
type Item = Msg & { applied?: Applied[]; undone?: boolean; at: string };

// One tap instead of typing
const QUICK = [
  { label: "✅ Done", text: "Done" },
  { label: "🔄 In progress", text: "In progress, 50% done" },
  { label: "⏳ Not started", text: "Not started yet" },
  { label: "🚫 Stuck", text: "I am stuck, " },
];
const clock = () => new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** The daily work chat. Looks and works like WhatsApp: big writing, one question at a time, tap-to-answer buttons. */
export default function DailyChat() {
  const [, setLocation] = useLocation();
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [home, setHome] = useState(() => localStorage.getItem("crm-home") || "");
  const { data: checkin } = useQuery<{ at: string; atOffice: boolean | null; distanceM: number | null; status: string } | null>({ queryKey: ["/api/checkin/today"] });
  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const flip = () => { const next = home === "chat" ? "dashboard" : "chat"; localStorage.setItem("crm-home", next); setHome(next); };

  const ask = async (message: string, history: Msg[]) => {
    setBusy(true); setError("");
    try {
      const res = await apiRequest("POST", "/api/buddy/chat", { message, history });
      const d = await res.json();
      setItems((prev) => [...prev, { role: "assistant", content: d.reply, applied: d.applied?.length ? d.applied : undefined, at: clock() }]);
      if (d.applied?.length || d.salesSaved) queryClient.invalidateQueries();
    } catch (e: any) {
      setError(String(e?.message || "").replace(/^\d+:\s*/, "").replace(/[{}"]|error:/g, "") || "Please try again.");
    } finally { setBusy(false); }
  };

  useEffect(() => { if (!started.current) { started.current = true; ask("", []); } }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [items, busy]);

  const send = (override?: string) => {
    const m = (override ?? text).trim();
    if (!m || busy) return;
    const history = items.map(({ role, content }) => ({ role, content }));
    setItems((prev) => [...prev, { role: "user", content: m, at: clock() }]);
    setText("");
    ask(m, history);
  };

  const undo = async (i: number) => {
    const it = items[i];
    if (!it.applied) return;
    try {
      await apiRequest("POST", "/api/buddy/undo", { applied: it.applied });
      setItems((prev) => prev.map((x, k) => (k === i ? { ...x, undone: true } : x)));
      queryClient.invalidateQueries();
    } catch { setError("Could not undo. Please try again."); }
  };

  const last = items[items.length - 1];
  const showQuick = !busy && last?.role === "assistant" && !!last.applied === false;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#ECE5DD] dark:bg-[#0B141A]" data-testid="daily-chat">
      {/* WhatsApp-style top bar */}
      <header className="flex items-center gap-2 bg-[#075E54] px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white dark:bg-[#202C33]">
        <button onClick={() => setLocation("/global-kanban")} className="rounded-full p-2 active:bg-white/20" aria-label="My tasks" data-testid="chat-back"><ArrowLeft className="h-6 w-6" /></button>
        <img src="/anant.png" alt="Anant Sanadhya" className="h-11 w-11 rounded-full object-cover" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[17px] font-semibold leading-tight">Anant Sanadhya</div>
          <div className="text-[13px] leading-tight text-white/80">{busy ? "typing…" : "online"}</div>
        </div>
        <button onClick={() => { sessionStorage.setItem("crm-landed", "1"); setLocation("/"); }} className="rounded-full bg-white/15 px-3 py-2 text-[14px] font-medium active:bg-white/30" data-testid="chat-full-app">Full app</button>
      </header>

      {checkin && (
        <div className="mx-auto mt-2 w-fit max-w-[92%] rounded-lg bg-[#FFF3C4] px-3 py-1.5 text-center text-[13px] text-black/70 shadow-sm" data-testid="chat-checkin">
          {checkin.status !== "ok"
            ? "Location not received. Allow location on your phone to mark attendance."
            : `Checked in ${new Date(checkin.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })} · ${checkin.atOffice ? "In the office, attendance marked" : `${checkin.distanceM != null && checkin.distanceM >= 1000 ? `${(checkin.distanceM / 1000).toFixed(1)} km` : `${checkin.distanceM ?? "?"} m`} from the office`}`}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {items.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className="max-w-[85%]">
              <div className={`relative whitespace-pre-wrap rounded-2xl px-3.5 pb-5 pt-2 text-[17px] leading-snug shadow-sm ${m.role === "user" ? "rounded-tr-sm bg-[#D9FDD3] text-black dark:bg-[#005C4B] dark:text-white" : "rounded-tl-sm bg-white text-black dark:bg-[#202C33] dark:text-white"}`}>
                {m.content}
                <span className="absolute bottom-1 right-2.5 flex items-center gap-0.5 text-[11px] text-black/45 dark:text-white/50">{m.at}{m.role === "user" && <Check className="h-3 w-3 text-sky-500" />}</span>
              </div>
              {m.applied && (
                <div className="mt-1.5 space-y-1 rounded-xl bg-white/80 px-3 py-2 text-[15px] shadow-sm dark:bg-[#202C33]/90 dark:text-white">
                  {m.applied.map((a) => (
                    <div key={a.storyId} className="flex items-start gap-1.5"><Check className="mt-1 h-4 w-4 shrink-0 text-green-600" /><span>{a.title} → <b>{a.after.status === "Done" ? "Done ✅" : `${a.after.progressPercent}%`}</b></span></div>
                  ))}
                  {m.undone
                    ? <div className="text-black/60 dark:text-white/60">Reverted.</div>
                    : <button onClick={() => undo(i)} className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-[#075E54] px-3 py-1.5 text-[14px] font-medium text-[#075E54] active:bg-[#075E54]/10 dark:border-white/60 dark:text-white" data-testid="chat-undo"><Undo2 className="h-4 w-4" />Wrong? Undo</button>}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="flex"><div className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-[17px] text-black/50 shadow-sm dark:bg-[#202C33] dark:text-white/60">● ● ●</div></div>}
        {error && <div className="mx-auto w-fit rounded-lg bg-white px-3 py-1.5 text-center text-[14px] text-red-600 shadow-sm">{error}</div>}
        <div ref={end} />
      </div>

      {/* Tap-to-answer buttons */}
      {showQuick && (
        <div className="flex gap-2 overflow-x-auto px-3 pb-2" data-testid="chat-quick">
          {QUICK.map((q) => (
            <button key={q.label} onClick={() => (q.text.endsWith(", ") ? setText(q.text) : send(q.text))} className="shrink-0 rounded-full bg-white px-4 py-2.5 text-[16px] font-medium text-[#075E54] shadow-sm active:bg-[#D9FDD3] dark:bg-[#202C33] dark:text-white">{q.label}</button>
          ))}
        </div>
      )}

      {/* Input bar */}
      <div className="flex items-end gap-2 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1">
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Type a message or tap 🎤"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          className="max-h-32 min-h-[3rem] flex-1 resize-none rounded-3xl border-0 bg-white px-4 py-3 text-[17px] text-black shadow-sm outline-none dark:bg-[#2A3942] dark:text-white" data-testid="chat-input"
        />
        <button onClick={() => send()} disabled={busy || !text.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-white shadow-sm active:scale-95 disabled:opacity-50" aria-label="Send" data-testid="chat-send"><Send className="h-5 w-5" /></button>
      </div>
      <button onClick={flip} className="pb-1 text-center text-[12px] text-black/45 underline dark:text-white/45" data-testid="chat-home-pref">
        {home === "chat" ? "Open the dashboard when I open the app" : "Open this chat when I open the app"}
      </button>
    </div>
  );
}
