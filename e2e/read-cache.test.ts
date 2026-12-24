// The short memory for big lists: a repeat read is answered from memory, each person has their own, and any write clears it.
//   npx tsx e2e/read-cache.test.ts
import express from "express";
import http from "node:http";
import { readCache } from "../server/lib/readCache";

let pass = 0; const fails: string[] = [];
const ok = (c: unknown, name: string, extra = "") => { if (c) pass++; else { fails.push(name); console.log("  FAIL", name, extra); } };
const app = express(); app.use(express.json());
let n = 0, who = "a";
app.use((req: any, _res, next) => { req.user = { id: who }; next(); });
app.use("/api", readCache);
app.get("/api/stories", (_req, res) => res.json({ n: ++n }));
app.get("/api/auth/user", (_req, res) => res.json({ n: ++n }));
app.post("/api/stories", (_req, res) => res.json({ saved: true }));
const server = http.createServer(app); await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as any).port}`;
const get = async (p: string) => (await fetch(base + p)).json() as Promise<any>;

const first = await get("/api/stories"), again = await get("/api/stories");
ok(first.n === again.n, "a repeat read is answered from memory", JSON.stringify([first, again]));
who = "b"; const other = await get("/api/stories");
ok(other.n !== first.n, "another person never gets someone else's list");
who = "a"; ok((await get("/api/stories")).n === first.n, "and the first person still has theirs");
await fetch(base + "/api/stories", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const after = await get("/api/stories");
ok(after.n !== first.n, "a save clears the memory for everyone", JSON.stringify(after));
const u1 = await get("/api/auth/user"), u2 = await get("/api/auth/user");
ok(u1.n !== u2.n, "lists that are not on the list are never remembered");
console.log(`read cache: ${pass} checks passed${fails.length ? `, ${fails.length} FAILED` : ""}`);
server.close(); process.exit(fails.length ? 1 : 0);
