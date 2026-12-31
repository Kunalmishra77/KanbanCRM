// Lead Desk: sharing leads between people, the Bin, and "My leads" first. Made-up data, faked /api.  npm run build; node e2e/desk-bin-ui.test.mjs [outdir]
import { chromium } from 'playwright-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const out = process.argv[2] || '.';
const ROOT = path.resolve('dist/public');
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => { let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html'); res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream'); fs.createReadStream(p).pipe(res); });
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;
const iso = (d) => new Date(Date.now() + d * 3600000).toISOString();
const people = [
  { id: 'm1', firstName: 'Mia', lastName: 'Manager', email: 'm@example.com', userType: 'chief_of_staff', role: 'admin', team: null },
  { id: 'd1', firstName: 'Dina', lastName: 'Sales', email: 'd@example.com', userType: 'employee', role: 'editor', team: 'Sales', leadDeskAccess: true },
  { id: 'r1', firstName: 'Ravi', lastName: 'Sales', email: 'r@example.com', userType: 'employee', role: 'editor', team: 'Sales', leadDeskAccess: true },
  { id: 'v1', firstName: 'Vik', lastName: 'Host', email: 'v@example.com', userType: 'founder', role: 'admin', team: null },
];
const lead = (i, owner, status = 'Interested', extra = {}) => ({ id: `l${i}`, name: `Lead ${i}`, phone: `98000000${10 + i}`, phoneKey: `98000000${10 + i}`, altPhone: null, email: null, company: null, campaign: null, formAnswers: null, source: 'Meta', ownerId: owner?.id ?? null, ownerName: owner ? `${owner.firstName} ${owner.lastName}` : null, status, temperature: null, nextFollowUpAt: iso(2), nextStep: 'Call again', frequency: 1, connectedCount: 0, attemptsSinceConnect: 0, lastTouchAt: iso(-5), lastOutcome: null, demoAt: null, demoById: null, demoByName: null, demoEventLink: null, receivedOn: '2026-12-01', wonAt: null, nextAction: null, updatedAt: iso(-1), ...extra });
const leads = [1, 2, 3, 4, 5, 6].map((i) => lead(i, people[0]));
leads.push(lead(7, people[1]), lead(8, people[2], 'Demo Booked', { demoAt: iso(5), demoById: 'v1', demoByName: 'Vik Host' }));
const bin = [{ ...lead(9, people[1]), deletedAt: iso(-3), deletedByName: 'Mia Manager' }, { ...lead(10, people[2]), deletedAt: iso(-2), deletedByName: 'Mia Manager' }];
const calls = [];
let pass = 0; const fails = [];
const ok = (c, n, x = '') => { if (c) pass++; else { fails.push(n); console.log('FAIL', n, x); } };
const b = await chromium.launch({ channel: 'chrome' });
async function session(me, w, h, fn) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.route('**/api/**', (route) => {
    const req = route.request(); const u = new URL(req.url()); const p = u.pathname;
    if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' });
    if (req.method() !== 'GET') { calls.push(`${req.method()} ${p} ${req.postData() || ''}`); const body = p === '/api/desk/assign' ? { changed: 6 } : p === '/api/desk/trash' ? { moved: 2 } : p === '/api/desk/restore' ? { restored: 1 } : {}; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }); }
    const data = p === '/api/auth/user' ? me : p === '/api/users' ? people : p === '/api/desk/leads' ? leads : p === '/api/desk/bin' ? bin : p === '/api/desk/calendar' ? { connected: false } : p.startsWith('/api/notifications') ? { items: [], unread: 0 } : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
  const pg = await ctx.newPage(); pg.on('dialog', (d) => d.accept());
  await fn(pg); await ctx.close();
}
for (const [name, w, h] of [['laptop', 1366, 800], ['phone', 390, 844]]) {
  // a manager shares leads and deletes to the bin
  await session(people[0], w, h, async (pg) => {
    calls.length = 0;
    await pg.goto(BASE + '/desk?tab=all'); await pg.waitForTimeout(2200);
    const tick = async (i) => { await pg.locator(`[data-testid="pick-l${i}"]:visible`).first().check(); };
    for (const i of [1, 2, 3, 4, 5, 6]) await tick(i);
    ok(await pg.getByTestId('assign-bar').isVisible(), `${name}: the bar shows when leads are ticked`);
    await pg.getByTestId('split-toggle').click();
    await pg.getByTestId('split-person-d1').click(); await pg.getByTestId('split-person-r1').click();
    ok((await pg.getByTestId('split-count-d1').inputValue()) === '3' && (await pg.getByTestId('split-count-r1').inputValue()) === '3', `${name}: 6 leads between 2 people start as 3 and 3`);
    ok(await pg.getByTestId('split-ok').isVisible(), `${name}: it says the numbers add up`);
    await pg.getByTestId('split-count-d1').fill('5');
    ok(await pg.getByTestId('split-problem').isVisible() && await pg.getByTestId('split-go').isDisabled(), `${name}: numbers that do not add up are explained and cannot be sent`);
    await pg.getByTestId('split-count-r1').fill('1');
    ok(await pg.getByTestId('split-ok').isVisible(), `${name}: 5 and 1 adds up`);
    const sc = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(sc <= 1, `${name}: no sideways scrolling in the share box`, String(sc));
    await pg.screenshot({ path: `${out}/split-${name}.png` });
    await pg.getByTestId('split-go').click(); await pg.waitForTimeout(600);
    const post = calls.find((c) => c.startsWith('POST /api/desk/assign'));
    const body = post && JSON.parse(post.split(' ').slice(2).join(' '));
    ok(body && body.ownerIds.join() === 'd1,r1' && body.counts.join() === '5,1' && body.ids.length === 6, `${name}: sends the people, the counts and the leads`, post);
    for (const i of [1, 2]) await tick(i);
    await pg.getByTestId('trash-go').click(); await pg.waitForTimeout(600);
    ok(calls.some((c) => c.startsWith('POST /api/desk/trash') && c.includes('l1')), `${name}: Delete sends the leads to the bin (after asking)`);
    // the bin
    await pg.getByTestId('desk-tab-bin').click(); await pg.waitForTimeout(800);
    ok(await pg.getByTestId('desk-bin').isVisible() && await pg.getByTestId('bin-row-l9').isVisible(), `${name}: the Bin lists deleted leads`);
    ok((await pg.getByTestId('bin-row-l9').innerText()).includes('Mia Manager'), `${name}: and who deleted them`);
    ok((await pg.getByTestId('bin-purge').count()) === 0, `${name}: the Chief of Staff cannot delete for good`);
    await pg.getByTestId('bin-restore-l9').click(); await pg.waitForTimeout(500);
    ok(calls.some((c) => c.startsWith('POST /api/desk/restore') && c.includes('l9')), `${name}: Restore brings a lead back`);
    await pg.screenshot({ path: `${out}/bin-${name}.png` });
  });
  // a seller sees neither the bin nor the bulk tools, and starts on their own leads
  await session(people[1], w, h, async (pg) => {
    await pg.goto(BASE + '/desk?tab=calling'); await pg.waitForTimeout(2200);
    ok((await pg.getByTestId('desk-tab-bin').count()) === 0, `${name}: a seller has no Bin tab`);
    ok((await pg.getByTestId('scope-mine').getAttribute('aria-selected')) === 'true', `${name}: a seller starts on My leads`);
    await pg.getByTestId('desk-tab-all').click(); await pg.waitForTimeout(500);
    ok((await pg.getByTestId('pick-l7').count()) === 0, `${name}: a seller cannot tick leads for sharing or deleting`);
  });
  // a person who gives demos but owns no leads starts on their demos
  await session(people[3], w, h, async (pg) => {
    await pg.goto(BASE + '/desk?tab=calling'); await pg.waitForTimeout(2200);
    ok((await pg.getByTestId('scope-demos').count()) === 1 && (await pg.getByTestId('scope-demos').getAttribute('aria-selected')) === 'true', `${name}: a demo giver starts on My demos`);
    ok((await pg.getByTestId('lead-name').innerText()) === 'Lead 8', `${name}: and sees the lead whose demo they give`);
  });
}
await b.close(); server.close();
console.log(`desk bin ui: ${pass} passed${fails.length ? `, ${fails.length} FAILED` : ''}`);
process.exit(fails.length ? 1 : 0);
