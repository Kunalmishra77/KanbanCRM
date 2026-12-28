// Client name on every task, with made-up data only. Run (after npm run build): node e2e/client-tag.test.mjs <outdir>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2] || '.';
const ROOT = path.resolve('dist/public');
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;

const iso = (d) => new Date(Date.now() + d * 86400000).toISOString();
const me = { id: 'u1', firstName: 'Test', lastName: 'Person', email: 'test@example.com', userType: 'employee', role: 'editor', team: 'Marketing' };
const boss = { ...me, id: 'u2', firstName: 'Dev', lastName: 'Planner', email: 'dev@example.com' };
const client = (id, name) => ({ id, name, ownerId: 'u1', industry: 'Spa', stage: 'Hot', averageProgress: '0', expectedRevenue: '0', revenueTotal: '0', createdAt: iso(-5), updatedAt: iso(-1) });
const clients = [client('c1', 'Sample Spa'), client('c2', 'Blue Lotus Wellness'), client('c3', 'A client with a very long company name that must be cut off neatly on a phone')];
const leads = [{ id: 'l1', name: 'Northwind', stage: 'New', assignedTo: 'u1', createdAt: iso(-3), updatedAt: iso(-1) }];
const long = 'Weekly Google Business Profile post, reply to every review and update the directory listings with the new timings';
const st = (id, who, title, due, extra = {}) => ({ id, clientId: who, title, description: 'x', assignedTo: 'u1', assignedBy: 'u1', acceptedAt: iso(-1), person: '', priority: 'Medium', estimatedEffortHours: 0, actualHoursSpent: '0', dueDate: iso(due), status: 'In Progress', progressPercent: 0, tags: ['daily'], recurringTaskId: null, occurrenceDate: null, createdAt: iso(-2), updatedAt: iso(-1), ...extra });
const stories = [
  st('s1', 'c1', long, 3),
  st('s2', 'c2', long, -1, { priority: 'High', assignedBy: 'u2' }),
  st('s3', 'c3', 'GMB post', 1),
  st('s4', null, 'GMB post', 2, { leadId: 'l1' }),
  st('s5', 'c2', 'New reel for review', 2, { status: 'To Do', assignedBy: 'u2', acceptedAt: null }),
];
const api = (p) => {
  if (p === '/api/auth/user') return me;
  if (p === '/api/users') return [me, boss];
  if (p === '/api/clients') return clients;
  if (p === '/api/leads') return leads;
  if (p === '/api/stories') return stories;
  if (/^\/api\/stories\/s\d+$/.test(p)) return stories.find((s) => p.endsWith(s.id));
  if (p.startsWith('/api/notifications')) return { items: [], unread: 0 };
  return [];
};

let failed = 0;
const ok = (cond, msg) => { console.log(cond ? 'PASS' : 'FAIL', msg); if (!cond) failed++; };
const b = await chromium.launch({ channel: 'chrome' });
for (const [name, w, h] of [['laptop', 1366, 768], ['phone', 390, 844]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api(p)) });
  });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(BASE + '/global-kanban'); await pg.waitForTimeout(2000);
  const rows = pg.getByTestId('story-row');
  ok(await rows.count() === 4 && await rows.getByTestId('client-tag').count() === 4, `${name}: every list card names its client`);
  ok((await rows.first().getByTestId('client-tag').innerText()).includes('Blue Lotus'), `${name}: the overdue task is first`);
  ok((await rows.allInnerTexts()).some((t) => t.includes('Lead: Northwind')), `${name}: lead work names the lead`);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name}: no sideways scroll`);
  await pg.screenshot({ path: `${out}/list-${name}.png` });
  await rows.first().click(); await pg.waitForTimeout(1200);
  ok(await pg.locator('[role=dialog]').getByTestId('client-tag').isVisible(), `${name}: clicking a card opens it, client on top`);
  await pg.screenshot({ path: `${out}/story-${name}.png` });
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(500);
  await pg.getByRole('button', { name: 'Board', exact: true }).click(); await pg.waitForTimeout(800);
  ok((await pg.getByTestId('client-tag').filter({ hasText: 'Lead: Northwind' }).count()) > 0, `${name}: board cards name leads too`);
  await pg.screenshot({ path: `${out}/board-${name}.png` });
  await pg.evaluate(() => localStorage.setItem('crm-home', 'dashboard'));
  await pg.goto(BASE + '/'); await pg.waitForTimeout(2000);
  await pg.screenshot({ path: `${out}/dash-${name}.png`, fullPage: true });
  ok(await pg.getByTestId('my-work').getByTestId('client-tag').count() > 0, `${name}: dashboard Up next names clients`);
  ok(errors.length === 0, `${name}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}
await b.close();
server.close();
process.exit(failed ? 1 : 0);
