import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(Array.from(r).map((c) => c.charCodeAt(0))); };
const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isPhone = () => (navigator as any).userAgentData?.mobile ?? /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);

async function subscribe(): Promise<boolean> {
  const { key } = await (await fetch("/api/alarm/key", { credentials: "include" })).json();
  if (!key) return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }));
  await apiRequest("POST", "/api/alarm/subscribe", { subscription: sub.toJSON() });
  return true;
}

/** Does this person already have a device that gets the alarm (normally their phone)? */
async function hasDevice(): Promise<boolean> {
  try { return (await (await fetch("/api/alarm/subscribed", { credentials: "include" })).json()).count > 0; } catch { return false; }
}

/**
 * A one-tap switch for Anant's alarm. Notification permission belongs to one browser on one device, so a computer
 * that blocks it says nothing when the person's phone already gets the alarm.
 */
export default function AlarmEnable({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<"hidden" | "ask" | "blocked" | "ios">("hidden");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!supported()) { if (isIos()) setState("ios"); return; }
    let seen = "", off = false;
    // Looked at again on coming back to the app, so the banner goes once it is allowed in the settings
    const check = async () => {
      const p = Notification.permission;
      if (p === seen) return;
      seen = p;
      if (p === "granted") { setState("hidden"); subscribe().catch(() => {}); return; }
      if (p === "default") { setState("ask"); return; }
      const elsewhere = !isPhone() && (await hasDevice());
      if (!off) setState(elsewhere ? "hidden" : "blocked");
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => { off = true; window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, []);
  if (state === "hidden") return null;
  const turnOn = async () => {
    setBusy(true);
    try { if ((await Notification.requestPermission()) === "granted") { await subscribe(); setState("hidden"); } else setState("blocked"); } catch { /* try again */ }
    setBusy(false);
  };
  return (
    <div className={`mx-auto ${compact ? "mt-2 w-[94%]" : "mb-3"} flex flex-wrap items-center gap-2 rounded-lg bg-[#FFF3C4] px-3 py-2 text-[14px] text-black/80 shadow-sm`} data-testid="alarm-enable">
      <Bell className="h-4 w-4 shrink-0" />
      {state === "ask" && <><span className="flex-1">Turn on Anant's alarm so he can call you at 6:45 pm for your end of day update.</span><button disabled={busy} onClick={turnOn} className="min-h-[40px] rounded-full bg-[#075E54] px-4 font-medium text-white disabled:opacity-60" data-testid="alarm-enable-btn">Turn on</button></>}
      {state === "blocked" && <span className="flex-1">{isPhone()
        ? "This browser is blocking the alarm, even if phone notifications are on. In Chrome, tap the icon left of the web address, then Permissions, then Notifications, then Allow."
        : "This computer's browser is blocking the alarm. Click the icon left of the web address and allow Notifications."}</span>}
      {state === "ios" && <span className="flex-1">On iPhone: tap Share, then Add to Home Screen, and open the app from there to get Anant's alarm.</span>}
    </div>
  );
}
