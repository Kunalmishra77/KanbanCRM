import { queryClient } from "@/lib/queryClient";

/**
 * Remembers the biggest lists in this browser (per person), so a page opens at once with what it saw last time
 * and updates a moment later. Cleared on sign-out; another person signing in on the same browser never sees it.
 */
const PREFIX = "crm-cache-v1:";
const PATHS = ["/api/stories", "/api/users", "/api/clients", "/api/leads"];
const wanted = (key: readonly unknown[]) => (key.length === 1 && PATHS.includes(String(key[0]))) || (key.length === 2 && key[0] === "desk" && key[1] === "leads");

let started: string | null = null;
export function startPersistedCache(userId: string) {
  if (started === userId || typeof localStorage === "undefined") return;
  started = userId;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX) && k !== PREFIX + userId) localStorage.removeItem(k); }
    const saved = JSON.parse(localStorage.getItem(PREFIX + userId) || "null") as { at: number; items: { key: unknown[]; data: unknown }[] } | null;
    if (saved && Date.now() - saved.at < 7 * 86_400_000) {
      for (const it of saved.items) if (queryClient.getQueryData(it.key) === undefined) queryClient.setQueryData(it.key, it.data, { updatedAt: saved.at });
    }
  } catch { /* a broken copy is simply ignored */ }
  let timer: ReturnType<typeof setTimeout> | null = null;
  const write = () => {
    timer = null;
    try {
      const items = queryClient.getQueryCache().getAll().filter((q) => wanted(q.queryKey) && q.state.status === "success" && q.state.data !== undefined).map((q) => ({ key: q.queryKey as unknown[], data: q.state.data }));
      localStorage.setItem(PREFIX + userId, JSON.stringify({ at: Date.now(), items }));
    } catch { /* storage full or private mode: skip */ }
  };
  queryClient.getQueryCache().subscribe(() => { if (!timer) timer = setTimeout(write, 4000); });
}
export function clearPersistedCache() {
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX)) localStorage.removeItem(k); } } catch { /* ignore */ }
}
