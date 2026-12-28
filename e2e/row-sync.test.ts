// Checks the in-memory copy of a table stays equal to the database: npx tsx e2e/row-sync.test.ts
import assert from "node:assert/strict";
import { syncedTable } from "../server/lib/rowSync.js";

type Row = { id: string; name: string };
const db = new Map<string, { row: Row; v: number }>();
let version = 0;
const put = (id: string, name: string) => db.set(id, { row: { id, name }, v: ++version });
const downloaded: number[] = [];
const out = (x: { row: Row; v: number }) => ({ row: { ...x.row }, v: String(x.v) });
const load = syncedTable<Row>({
  fingerprint: async () => `${db.size}:${Array.from(db.values()).reduce((a, x) => a + x.v, 0)}`,
  versions: async () => Array.from(db.values(), (x) => ({ id: x.row.id, v: String(x.v) })),
  all: async () => { downloaded.push(db.size); return Array.from(db.values(), out); },
  byIds: async (ids) => { downloaded.push(ids.length); return ids.filter((id) => db.has(id)).map((id) => out(db.get(id)!)); },
});
const names = async () => (await load()).map((r) => `${r.id}=${r.name}`).sort().join(",");

put("a", "1"); put("b", "2"); put("c", "3");
assert.equal(await names(), "a=1,b=2,c=3");
assert.equal(await names(), "a=1,b=2,c=3");
assert.deepEqual(downloaded, [3], "unchanged data must not be downloaded again");

put("b", "changed");
assert.equal(await names(), "a=1,b=changed,c=3");
assert.deepEqual(downloaded, [3, 1], "only the changed row is downloaded");

db.delete("a"); put("d", "4");
assert.equal(await names(), "b=changed,c=3,d=4");
assert.deepEqual(downloaded, [3, 1, 1]);

db.delete("c");
assert.equal(await names(), "b=changed,d=4");
assert.deepEqual(downloaded, [3, 1, 1], "a delete downloads no rows");

// a caller that asks after a save gets the save, even while an earlier load is still running
const first = load();
await Promise.resolve(); await Promise.resolve();
put("e", "5");
const second = load();
await first;
assert.ok((await second).some((r) => r.id === "e"));

// changing a returned object does not change the held copy
(await load())[0].name = "mutated";
assert.ok(!(await names()).includes("mutated"));
console.log("row-sync: all checks passed");
