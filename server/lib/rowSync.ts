/**
 * Keeps a whole table in memory and downloads only what changed. Downloading all stories on every page
 * load used several GB of Supabase egress a week (Dec 2026).
 *
 * Every call still asks the database, so the answer is never stale: first for a one-row fingerprint,
 * then, only if that differs, for each row's id and version (Postgres xmin, which changes on every
 * update, whoever made it), and finally for the new and changed rows themselves.
 */
export interface RowSource<T> {
  fingerprint(): Promise<string>;
  versions(): Promise<{ id: string; v: string }[]>;
  all(): Promise<{ row: T; v: string }[]>;
  byIds(ids: string[]): Promise<{ row: T; v: string }[]>;
}

export function syncedTable<T extends { id: string }>(source: RowSource<T>) {
  const held = new Map<string, { row: T; v: string }>();
  let seen: string | null = null;

  async function sync(): Promise<T[]> {
    // Read the fingerprint first: a save that lands while we load makes the next call look again
    const now = await source.fingerprint();
    if (now !== seen) {
      if (held.size === 0) {
        for (const x of await source.all()) held.set(x.row.id, x);
      } else {
        const versions = await source.versions();
        const alive = new Set(versions.map((x) => x.id));
        Array.from(held.keys()).forEach((id) => { if (!alive.has(id)) held.delete(id); });
        const changed = versions.filter((x) => held.get(x.id)?.v !== x.v).map((x) => x.id);
        if (changed.length) for (const x of await source.byIds(changed)) held.set(x.row.id, x);
      }
      seen = now;
    }
    return Array.from(held.values(), (x) => ({ ...x.row }));
  }

  // One sync at a time. Callers share a sync only if it has not started yet, so nobody is handed
  // a list read before their own save.
  let queued: Promise<T[]> | null = null;
  let last: Promise<unknown> = Promise.resolve();
  return function load(): Promise<T[]> {
    if (!queued) {
      queued = last.then(() => { queued = null; return sync(); });
      last = queued.catch(() => {});
    }
    return queued.then((rows) => [...rows]);
  };
}
