import type { Request, Response, NextFunction } from "express";

/**
 * A short memory for the big read-only lists (stories, leads, users, the activity log ...). Every database trip is slow from this server,
 * so the same list asked for again within a few seconds is answered from memory. It is kept per person (what each person may see differs)
 * and thrown away completely the moment anyone saves anything.
 */
const TTL_MS = 12_000;
const MAX_ENTRIES = 400;
const CACHEABLE = [/^\/api\/(stories|users|clients|leads|activity|overview|attendance)$/, /^\/api\/desk\/leads$/, /^\/api\/desk\/leads\/[0-9a-f-]{36}$/i];
const cache = new Map<string, { at: number; body: unknown }>();

// ---- Shared list memory: the raw rows of the big tables, one database trip for everyone ----
// Without it every open tab asked the database for the same 800 KB of stories again after any change by anyone.
const MEMO_TTL_MS = 15_000;
let version = 0; // bumped by every write, so a read that began before a write can never be stored after it
const memoStore = new Map<string, { at: number; rows: unknown; ver: number }>();
const inflight = new Map<string, Promise<unknown>>();
export function memo<T>(key: string, load: () => Promise<T[]>): Promise<T[]> {
  const hit = memoStore.get(key);
  if (hit && hit.ver === version && Date.now() - hit.at < MEMO_TTL_MS) return Promise.resolve([...(hit.rows as T[])]);
  const flightKey = `${key}#${version}`;
  let p = inflight.get(flightKey) as Promise<T[]> | undefined;
  if (!p) {
    const ver = version;
    p = load().then((rows) => { if (ver === version) memoStore.set(key, { at: Date.now(), rows, ver }); return rows; }).finally(() => inflight.delete(flightKey));
    inflight.set(flightKey, p);
  }
  return p.then((rows) => [...rows]);
}
export function clearMemo() { version++; memoStore.clear(); }
let onUserWrite: () => void = () => {};
export const setUserWriteHook = (fn: () => void) => { onUserWrite = fn; };

export function readCache(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    cache.clear(); clearMemo();
    const touchesUsers = /^\/api\/users/.test(req.originalUrl);
    if (touchesUsers) onUserWrite();
    res.on("finish", () => { cache.clear(); clearMemo(); if (touchesUsers) onUserWrite(); }); // again once the write is done, so nobody can be handed a list from before it
    return next();
  }
  const userId = (req as any).user?.id as string | undefined;
  if (req.method !== "GET" || !userId || !CACHEABLE.some((re) => re.test(req.originalUrl.split("?")[0]))) return next();
  const key = `${userId} ${req.originalUrl}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) { res.setHeader("X-Cache", "hit"); return res.json(hit.body); }
  const original = res.json.bind(res);
  res.json = (body: unknown) => {
    if (res.statusCode === 200) { if (cache.size >= MAX_ENTRIES) cache.clear(); cache.set(key, { at: Date.now(), body }); }
    return original(body);
  };
  next();
}
export const clearReadCache = () => { cache.clear(); clearMemo(); };
