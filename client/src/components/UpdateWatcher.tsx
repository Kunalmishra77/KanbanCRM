import { useEffect, useState } from "react";

const entryOf = (html: string) => html.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null;
const loaded = () => Array.from(document.scripts).map((s) => new URL(s.src, location.href).pathname).find((p) => /\/assets\/index-[\w-]+\.js$/.test(p)) ?? null;

/**
 * Phones and tabs that stay open for days keep running the old code. This looks for a newer version every few minutes
 * (and whenever the person comes back to the app) and reloads into it: at once when they come back to the app,
 * or after a short notice if they are looking at it and not in the middle of typing.
 */
export default function UpdateWatcher() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const mine = loaded();
    if (!mine) return; // dev build
    let last = 0, stopped = false;
    const check = async (comingBack: boolean) => {
      if (stopped || Date.now() - last < (comingBack ? 5_000 : 30_000)) return;
      last = Date.now();
      try {
        const res = await fetch(`/?v=${Date.now()}`, { cache: "no-store" });
        const theirs = entryOf(await res.text());
        if (theirs && theirs !== mine) { if (comingBack) location.reload(); else setStale(true); }
      } catch { /* offline: try again later */ }
    };
    void check(false);
    const t = setInterval(() => void check(false), 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") void check(true); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => { stopped = true; clearInterval(t); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("online", onVisible); };
  }, []);
  useEffect(() => {
    if (!stale) return;
    const t = setInterval(() => {
      const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
      const typing = !!el && /^(input|textarea)$/i.test(el.tagName) && !!el.value;
      if (!typing) location.reload();
    }, 8_000);
    return () => clearInterval(t);
  }, [stale]);
  if (!stale) return null;
  return <div className="fixed bottom-3 left-1/2 z-[200] -translate-x-1/2 rounded-full bg-black/85 px-4 py-2 text-sm text-white shadow-lg" data-testid="update-banner">A new version is ready. Updating…</div>;
}
