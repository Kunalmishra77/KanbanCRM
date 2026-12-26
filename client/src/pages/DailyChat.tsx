import AlarmEnable from "@/components/AlarmEnable";
import { lastScreen } from "@/lib/lastScreen";
import { useEffect, useRef, useState } from "react";
import { Send, Undo2, Check, CheckCheck, ArrowLeft } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { istDate } from "@shared/istDate";

type Msg = { role: "user" | "assistant"; content: string };
type Applied = { storyId: string; title: string; before: { status: string; progressPercent: number }; after: { status: string; progressPercent: number } };
type Item = Msg & { applied?: Applied[]; undone?: boolean; at: string; confirm?: { id: string; lines: string[] }; choices?: string[]; settled?: boolean; read?: boolean };

// One tap instead of typing
const QUICK = [
  { label: "✅ Done", text: "Done" },
  { label: "🔄 In progress", text: "In progress, 50% done" },
  { label: "⏳ Not started", text: "Not started yet" },
  { label: "🚫 Stuck", text: "I am stuck, " },
];
const clock = () => new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** The part of the screen that is really visible: it shrinks when the phone keyboard opens (fixed boxes alone do not follow it on every phone). */
function useVisibleArea() {
  const read = () => { const v = window.visualViewport; return { w: v?.width ?? window.innerWidth, h: v?.height ?? window.innerHeight, top: v?.offsetTop ?? 0, left: v?.offsetLeft ?? 0 }; };
  const [box, setBox] = useState(read);
  useEffect(() => {
    const vv = window.visualViewport;
    const on = () => { setBox(read()); window.scrollTo(0, 0); };
    // The chat fills exactly the visible screen: no page scrolling, and no accidental pinch zoom while it is open
    const meta = document.querySelector('meta[name="viewport"]');
    const oldMeta = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", `${oldMeta ?? "width=device-width, initial-scale=1"}, maximum-scale=1`);
    const prevHtml = document.documentElement.style.overflow, prevBody = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden"; document.body.style.overflow = "hidden";
    vv?.addEventListener("resize", on); vv?.addEventListener("scroll", on); window.addEventListener("resize", on); on();
    return () => {
      vv?.removeEventListener("resize", on); vv?.removeEventListener("scroll", on); window.removeEventListener("resize", on);
      if (oldMeta !== null) meta?.setAttribute("content", oldMeta);
      document.documentElement.style.overflow = prevHtml; document.body.style.overflow = prevBody;
    };
  }, []);
  return box;
}

/** The daily work chat. Looks and works like WhatsApp: big writing, one question at a time, tap-to-answer buttons. */
export default function DailyChat() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const storeKey = `crm-chat:${user?.id}:${istDate()}`;
  // The day's conversation survives a reload or closing the app
  const [items, setItems] = useState<Item[]>(() => { try { return JSON.parse(localStorage.getItem(storeKey) || "[]"); } catch { return []; } });
  const [undoing, setUndoing] = useState(false);
  const retryWith = useRef<{ message: string; history: Msg[] } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [home, setHome] = useState(() => localStorage.getItem("crm-home") || "");
  const area = useVisibleArea();
  const [typing, setTyping] = useState(false); // keyboard open: make room for the messages
  const end = useRef<HTMLDivElement>(null);
  const inputEl = useRef<HTMLTextAreaElement>(null);
  const started = useRef(false);
  const flip = () => { const next = home === "chat" ? "dashboard" : "chat"; localStorage.setItem("crm-home", next); setHome(next); };

  const ask = async (message: string, history: Msg[]) => {
    retryWith.current = { message, history };
    setBusy(true); setError("");
    try {
      const res = await apiRequest("POST", "/api/buddy/chat", { message, history, screen: lastScreen() });
      const d = await res.json();
      setItems((prev) => [...prev.map((x) => (x.role === "user" && x.read === false ? { ...x, read: true } : x)), { role: "assistant", content: d.reply, applied: d.applied?.length ? d.applied : undefined, confirm: d.confirm, choices: d.choices?.length ? d.choices : undefined, at: clock() }]);
      if (d.applied?.length || d.salesSaved) queryClient.invalidateQueries();
    } catch (e: any) {
      setError("Could not reach Anant. Check your internet and try again.");
    } finally { setBusy(false); }
  };

  useEffect(() => { if (!started.current) { started.current = true; if (items.length === 0) ask("", []); } }, []);
  useEffect(() => { try { localStorage.setItem(storeKey, JSON.stringify(items.slice(-60))); } catch { /* storage full: fine */ } }, [items, storeKey]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "auto" }); }, [items, busy, area.h]);

  // Live sync: when the task Anant is asking about is changed elsewhere in the CRM, move on. The app's live-update stream refetches this.
  const lastMsg = items[items.length - 1];
  const asking = lastMsg?.role === "assistant" && !lastMsg.confirm && !lastMsg.choices ? /(?:First|Next): "(.+?)" \(due/.exec(lastMsg.content)?.[1] ?? "" : "";
  const sync = useQuery<{ reply: string | null }>({
    queryKey: ["buddy-sync", asking], enabled: !!asking && !busy, staleTime: 0, refetchInterval: 30_000, refetchOnMount: "always",
    queryFn: async () => (await apiRequest("GET", `/api/buddy/sync?title=${encodeURIComponent(asking)}`)).json(),
  });
  useEffect(() => {
    const reply = sync.data?.reply;
    if (!reply || busy || !asking) return;
    setItems((prev) => (prev[prev.length - 1]?.content === reply ? prev : [...prev, { role: "assistant", content: reply, at: clock() }]));
  }, [sync.data, asking, busy]);

  const send = (override?: string) => {
    const m = (override ?? text).trim();
    if (!m || busy) return;
    // Anant must also remember what it proposed and what was changed, not only the words
    const history = items.map((x) => ({ role: x.role, content: [x.content,
      x.confirm ? `[Proposed for confirmation: ${x.confirm.lines.join("; ")}${x.settled ? " (answered)" : " (waiting)"}]` : "",
      x.applied ? `[${x.undone ? "Changed then undone" : "Changed"}: ${x.applied.map((a) => `"${a.title}" to ${a.after.status} ${a.after.progressPercent}%`).join("; ")}]` : "",
    ].filter(Boolean).join("\n") }));
    setItems((prev) => [...prev.map((x) => (x.confirm ? { ...x, settled: true } : x)), { role: "user", content: m, at: clock(), read: false }]);
    setText("");
    if (inputEl.current) inputEl.current.style.height = "auto";
    ask(m, history);
  };

  const decide = async (i: number, yes: boolean) => {
    const it = items[i];
    if (!it.confirm || it.settled || busy) return;
    setItems((prev) => prev.map((x, k) => (k === i ? { ...x, settled: true } : x)));
    setBusy(true); setError("");
    try {
      const res = await apiRequest("POST", "/api/buddy/confirm", { id: it.confirm.id, yes });
      const d = await res.json();
      setItems((prev) => [...prev, { role: "assistant", content: d.reply, at: clock() }]);
      if (yes) queryClient.invalidateQueries();
    } catch { setError("Could not do that. Please try again."); setItems((prev) => prev.map((x, k) => (k === i ? { ...x, settled: false } : x))); }
    finally { setBusy(false); }
  };

  const undo = async (i: number) => {
    const it = items[i];
    if (!it.applied || undoing) return;
    setUndoing(true);
    try {
      await apiRequest("POST", "/api/buddy/undo", { applied: it.applied });
      setItems((prev) => prev.map((x, k) => (k === i ? { ...x, undone: true } : x)));
      setError("");
      queryClient.invalidateQueries();
    } catch { setError("Could not undo. Please try again."); } finally { setUndoing(false); }
  };

  const last = items[items.length - 1];
  const showQuick = !typing && !busy && !error && last?.role === "assistant" && !(last.confirm && !last.settled);

  return (
    <div className="fixed z-50 flex flex-col overflow-hidden bg-[#ECE5DD] dark:bg-[#0B141A]" style={{ top: area.top, left: area.left, width: area.w, height: area.h }} data-testid="daily-chat">
      {/* WhatsApp-style top bar */}
      <header className={`flex shrink-0 items-center gap-2 bg-[#075E54] px-2 ${typing ? "py-1" : "py-2 pt-[max(0.5rem,env(safe-area-inset-top))]"} text-white dark:bg-[#202C33]`}>
        <button onClick={() => setLocation("/global-kanban")} className="rounded-full p-2 active:bg-white/20" aria-label="My tasks" data-testid="chat-back"><ArrowLeft className="h-6 w-6" /></button>
        <img src="/anant.png" alt="Anant Sanadhya" className={`${typing ? "h-8 w-8" : "h-11 w-11"} rounded-full object-cover`} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[17px] font-semibold leading-tight">Anant Sanadhya</div>
          <div className="text-[13px] leading-tight text-white/80">{busy ? "typing…" : "online"}</div>
        </div>
        <button onClick={() => { sessionStorage.setItem("crm-landed", "1"); setLocation("/"); }} className="min-h-[44px] rounded-full bg-white/15 px-4 py-2 text-[14px] font-medium active:bg-white/30" data-testid="chat-full-app">Full app</button>
      </header>

      {!typing && <AlarmEnable compact />}


      {/* Messages */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden px-3 py-3">
        {items.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className="max-w-[85%]">
              <div className={`relative min-w-[5.5rem] whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-2xl px-3.5 pb-5 pt-2 text-[17px] leading-snug shadow-sm ${m.role === "user" ? "rounded-tr-sm bg-[#D9FDD3] text-black dark:bg-[#005C4B] dark:text-white" : "rounded-tl-sm bg-white text-black dark:bg-[#202C33] dark:text-white"}`}>
                {m.content}
                <span className="absolute bottom-1 right-2.5 flex items-center gap-0.5 text-[11px] text-black/60 dark:text-white/70">{m.at}{m.role === "user" && (m.read !== false ? <CheckCheck className="h-4 w-4 text-sky-500" data-testid="tick-read" /> : <Check className="h-4 w-4 text-black/45" data-testid="tick-sent" />)}</span>
              </div>
              {m.confirm && (
                <div className="mt-1.5 rounded-xl bg-white px-3 py-2.5 text-[15px] shadow-sm dark:bg-[#202C33] dark:text-white" data-testid="chat-confirm">
                  <div className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-[#075E54] dark:text-emerald-300">Please confirm</div>
                  <ul className="space-y-2">{m.confirm.lines.map((l, k) => <li key={k} className="break-words [overflow-wrap:anywhere]">{(() => { const [label, ...rest] = l.split(" — "); return rest.length ? <><span className="mr-1.5 inline-block rounded bg-[#D9FDD3] px-1.5 py-0.5 text-[12px] font-bold tracking-wide text-[#075E54] dark:bg-[#005C4B] dark:text-white">{label}</span><span>{rest.join(" — ")}</span></> : l; })()}</li>)}</ul>
                  {m.settled ? <div className="mt-1.5 text-[13px] text-black/60 dark:text-white/60">Answered.</div> : (
                    <div className="mt-2 flex gap-2">
                      <button onPointerDown={(e) => e.preventDefault()} onClick={() => decide(i, true)} disabled={busy} className="min-h-[44px] flex-1 rounded-full bg-[#00A884] px-4 text-[16px] font-semibold text-white active:opacity-80 disabled:opacity-60" data-testid="chat-confirm-yes">Yes, do it</button>
                      <button onPointerDown={(e) => e.preventDefault()} onClick={() => decide(i, false)} disabled={busy} className="min-h-[44px] flex-1 rounded-full border border-[#075E54] px-4 text-[16px] font-medium text-[#075E54] active:bg-[#075E54]/10 disabled:opacity-60 dark:border-white/60 dark:text-white" data-testid="chat-confirm-no">Cancel</button>
                    </div>
                  )}
                </div>
              )}
              {m.applied && (
                <div className="mt-1.5 space-y-1 rounded-xl bg-white/80 px-3 py-2 text-[15px] shadow-sm dark:bg-[#202C33]/90 dark:text-white">
                  {m.applied.map((a) => (
                    <div key={a.storyId} className="flex items-start gap-1.5 break-words [overflow-wrap:anywhere]"><Check className="mt-1 h-4 w-4 shrink-0 text-green-600" /><span>{a.title} → <b>{a.after.status === "Done" ? "Done ✅" : `${a.after.progressPercent}%`}</b></span></div>
                  ))}
                  {m.undone
                    ? <div className="text-black/60 dark:text-white/60">Reverted.</div>
                    : <button onClick={() => undo(i)} className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#075E54] px-3 py-1.5 text-[14px] font-medium text-[#075E54] active:bg-[#075E54]/10 dark:border-white/60 dark:text-white" data-testid="chat-undo"><Undo2 className="h-4 w-4" />Wrong? Undo</button>}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="flex"><div className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-[17px] text-black/50 shadow-sm dark:bg-[#202C33] dark:text-white/60">● ● ●</div></div>}
        {error && (
          <div className="mx-auto w-fit max-w-full rounded-lg bg-white px-3 py-2 text-center text-[14px] text-red-600 shadow-sm">
            <div className="break-words">{error}</div>
            {retryWith.current && <button onClick={() => retryWith.current && ask(retryWith.current.message, retryWith.current.history)} className="mt-1.5 min-h-[44px] rounded-full bg-[#075E54] px-5 text-[15px] font-medium text-white active:opacity-80" data-testid="chat-retry">Try again</button>}
          </div>
        )}
        <div ref={end} />
      </div>

      {/* Tap-to-answer buttons */}
      {showQuick && (
        <div className="flex shrink-0 flex-wrap gap-2 px-3 pb-2" data-testid="chat-quick">
          {(last?.choices?.length ? last.choices.map((c) => ({ label: c, text: c })) : QUICK).map((q) => (
            <button key={q.label} onPointerDown={(e) => e.preventDefault()} onClick={() => (q.text.endsWith(", ") ? setText(q.text) : send(q.text))} className="shrink-0 rounded-full bg-white px-4 py-2.5 text-[16px] font-medium text-[#075E54] shadow-sm active:bg-[#D9FDD3] dark:bg-[#202C33] dark:text-white">{q.label}</button>
          ))}
        </div>
      )}

      {/* Input bar */}
      <div className="flex shrink-0 items-end gap-2 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1">
        <textarea
          ref={inputEl} value={text} onChange={(e) => { setText(e.target.value); const el = e.target; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 128)}px`; }} rows={1} placeholder="Type a message"
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          className="max-h-[min(8rem,30vh)] min-h-[3rem] min-w-0 flex-1 resize-none rounded-3xl border-0 bg-white px-4 py-3 text-[17px] text-black shadow-sm outline-none placeholder:text-black/60 dark:bg-[#2A3942] dark:text-white dark:placeholder:text-white/60" data-testid="chat-input"
        />
        <button onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => send()} disabled={busy || !text.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#00A884] text-white shadow-sm active:scale-95 disabled:bg-[#00A884]/60 disabled:opacity-100" aria-label="Send" data-testid="chat-send"><Send className="h-5 w-5" /></button>
      </div>
      {!typing && <button onClick={flip} className="min-h-[44px] shrink-0 px-3 text-center text-[13px] text-black/65 underline dark:text-white/65" data-testid="chat-home-pref">
        {home === "chat" ? "Open the dashboard when I open the app" : "Open this chat when I open the app"}
      </button>}
    </div>
  );
}
