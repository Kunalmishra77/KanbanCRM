// The chat's "tell me once, confirm once" flow, with a fake model and no database. Built like the server, then run:
//   npx esbuild e2e/buddy.test.ts --bundle --platform=node --format=cjs --packages=external --outfile=dist/buddy.test.cjs && node dist/buddy.test.cjs
import assert from "node:assert/strict";
process.env.DATABASE_URL = "postgres://nobody:x@localhost:1/none"; // never connected: every storage call used is replaced below
process.env.OPENAI_API_KEY = "test";

async function main() {
const { storage } = await import("../server/storage.js");
const { registerBuddyRoutes } = await import("../server/lib/buddy.js");

const me = { id: "u1", firstName: "Vee", lastName: "Test", userType: "founder", team: null };
const clients = [{ id: "c1", name: "Agentix", stage: "Hot" }, { id: "c2", name: "Loan 11 Possible", stage: "Warm" }];
const made: any[] = [];
Object.assign(storage, {
  getStories: async () => [], getStoriesShared: async () => [], getAllUsers: async () => [me], getAllUsersShared: async () => [me], getClientsShared: async () => clients,
  createClient: async (c: any) => { const row = { id: `new-${made.length}`, ...c }; made.push(["client", row.name]); clients.push(row); return row; },
  getClient: async (id: string) => clients.find((c) => c.id === id),
  createStory: async (x: any) => { made.push(["story", x.title, x.clientId, x.priority, x.status]); return { id: `s${made.length}`, ...x }; },
  createActivityLog: async () => ({}), createComment: async () => ({ id: "cm" }),
});

let next: any = {}, verdict: any = { verdict: "ok" }; const asked: string[] = [];
globalThis.fetch = (async (_u: any, o: any) => {
  const sys = JSON.parse(o.body).messages[0].content;
  asked.push(sys);
  const out = sys.startsWith("You are a strict reviewer") ? verdict : next;
  return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(out) } }] }) } as any;
}) as any;

const routes: Record<string, any> = {};
const app: any = { get: (p: string, ...h: any[]) => (routes[`GET ${p}`] = h.at(-1)), post: (p: string, ...h: any[]) => (routes[`POST ${p}`] = h.at(-1)) };
registerBuddyRoutes(app, null, { notifyAssigned: async () => {} });
const send = async (route: string, body: any) => { let out: any; const res: any = { status: () => res, json: (x: any) => (out = x) }; await routes[`POST ${route}`]({ user: me, body }, res); return out; };
const say = (message: string, model: any = {}) => { next = model; return send("/api/buddy/chat", { message, history: [] }); };

const story = (title: string, client: string, more: any = {}) => ({ type: "create_story", client, title, ...more });
const six = [
  story("Test agents and recharge tool", "Agentix"), story("Hiring AI developers", "Agentix", { priority: "High" }), story("Build training mechanism", "Agentix", { dueDate: "2027-01-02", priority: "High" }),
  story("Demo joined, follow up", "Sandeep Rao"), { type: "create_client", name: "Sandeep Rao", industry: "Security" }, story("Shared questionnaire", "Loan 11 Possible", { status: "Done", comment: "Sent to Piyush" }),
];

// 1. the whole list in one message gives one card, with no questions
let r = await say("create all these as my stories today", { reply: "Confirm?", actions: six });
assert.equal(r.confirm.lines.length, 6, r.reply);
assert.match(r.reply, /these 6/);
assert.ok(r.confirm.lines[0].includes("due today · Medium"), r.confirm.lines[0]);
assert.equal(made.length, 0, "nothing is done before yes");

// order is kept when the second check returns a shorter list, lines are numbered, and no stage is made up
assert.ok(r.confirm.lines.every((l: string, i: number) => l.startsWith(`${i + 1}. `)));
assert.match(r.confirm.lines[4], /NEW CLIENT/);
await say("cancel"); await say("no");
verdict = { verdict: "fix", actions: six.slice(1) };
r = await say("again", { reply: "", actions: six.map((a: any) => (a.type === "create_client" ? { ...a, stage: "Hot" } : a)) });
assert.match(r.confirm.lines[0], /^1\. NEW STORY — "Test agents/);
assert.match(r.confirm.lines[4], /stage Warm/);
verdict = { verdict: "ok" };

// 2. a remark while the card waits keeps the card
r = await say("one minute", { reply: "Take your time.", actions: [] });
assert.equal(r.confirm.lines.length, 6);

// 3. a correction changes the card
r = await say("make the first one High", { reply: "Confirm?", actions: [{ ...six[0], priority: "High" }, ...six.slice(1)] });
assert.ok(r.confirm.lines[0].includes("High"));
assert.match(asked.at(-2)!, /prepared but not done yet/);

// 4. one yes does everything, the new client before its story
r = await say("yes");
assert.equal(made.filter((m) => m[0] === "story").length, 5, r.reply);
assert.equal(made.filter((m) => m[0] === "client").length, 1);
assert.ok(made.findIndex((m) => m[0] === "client") < made.findIndex((m) => m[1] === "Demo joined, follow up"));

// 5. only what cannot be guessed is asked, all together; "skip" leaves those out
made.length = 0;
r = await say("add these", { reply: "", actions: [story("A", "Agentix"), story("B", ""), story("C", "Nobody Ltd")] });
assert.equal(r.confirm, undefined);
assert.match(r.reply, /Which client is "B" for\?[\s\S]*Which client is "C" for\?/);
r = await say("skip");
assert.equal(r.confirm.lines.length, 1);

// 6. answering the question completes the list
r = await say("no");
assert.match(r.reply, /Cancelled/);
await say("add these", { reply: "", actions: [story("A", "Agentix"), story("B", "")] });
r = await say("B is for Agentix", { reply: "Confirm?", actions: [story("A", "Agentix"), story("B", "Agentix")] });
assert.equal(r.confirm.lines.length, 2, r.reply);

// 7. more than the limit is said out loud, not silently dropped
r = await say("cancel");
r = await say("many", { reply: "", actions: Array.from({ length: 33 }, (_, i) => story(`T${i}`, "Agentix")) });
assert.equal(r.confirm.lines.length, 30);
assert.match(r.reply, /other 3/);
console.log("buddy: all checks passed");
process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
