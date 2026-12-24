// The daily chat on a phone (built client + faked /api).  npm run build; node e2e/chat-ui.test.mjs [outdir]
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
const me = { id: 'e1', firstName: 'Riya', lastName: 'Test', email: 'r@example.com', userType: 'employee', role: 'editor', team: 'Sales' };
let pass = 0; const fails = [];
const ok = (c, n, x = '') => { if (c) pass++; else { fails.push(n); console.log('FAIL', n, x); } };
const sent = [];
const b = await chromium.launch({ channel: 'chrome' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await ctx.route('**/api/**', (route) => {
  const req = route.request(); const p = new URL(req.url()).pathname;
  if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' });
  if (p === '/api/buddy/chat') {
    const d = JSON.parse(req.postData()); sent.push(d.message);
    const body = d.message ? { reply: 'Fine. Next task: Agentix demo. What is the status?', applied: [{ storyId: 's1', title: 'Prepare invoice for Sharma', before: { status: 'To Do', progressPercent: 0 }, after: { status: 'Done', progressPercent: 100 } }] } : { reply: 'Riya, what is the status of "Prepare invoice for Sharma"?', applied: [] };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  }
  if (p === '/api/auth/user') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) });
  if (p.startsWith('/api/notifications')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], unread: 0 }) });
  return route.fulfill({ status: 200, contentType: 'application/json', body: req.method() === 'GET' ? '[]' : '{}' });
});
const pg = await ctx.newPage();
pg.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300)));
await pg.goto(BASE + '/'); await pg.waitForTimeout(2500);
ok(pg.url().endsWith('/update'), 'an employee opens on the chat', pg.url());
ok(await pg.getByTestId('chat-quick').isVisible(), 'tap-to-answer buttons show after a question');
const fs1 = await pg.getByTestId('chat-input').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
ok(fs1 >= 16, 'the writing box is at least 16px', String(fs1));
await pg.screenshot({ path: `${out}/chat-1.png` });
await pg.getByText('✅ Done').click(); await pg.waitForTimeout(800);
ok(sent.includes('Done'), 'one tap sends the answer');
ok(await pg.getByText('Prepare invoice for Sharma → Done').count() > 0 || await pg.getByText('Done ✅').count() > 0, 'what was changed is shown');
await pg.screenshot({ path: `${out}/chat-2.png` });
await pg.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;left:0;top:0;width:900px;height:10px'; document.body.appendChild(d); });
await pg.goto(BASE + '/update'); await pg.waitForTimeout(1500);
await pg.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;left:0;top:0;width:900px;height:10px'; document.body.appendChild(d); window.dispatchEvent(new Event('resize')); });
await pg.waitForTimeout(300);
const wbox = await pg.getByTestId('daily-chat').boundingBox();
ok(wbox && wbox.width <= 391 && wbox.x >= 0, 'the chat never gets wider than the screen even if the page is', JSON.stringify(wbox));
const sendBox = await pg.getByTestId('chat-send').boundingBox();
ok(sendBox && sendBox.x + sendBox.width <= 391, 'the send button is on screen', JSON.stringify(sendBox));
await pg.getByTestId('chat-full-app').click(); await pg.waitForTimeout(1500);
ok(!pg.url().endsWith('/update'), '"Full app" leaves the chat');
await pg.screenshot({ path: `${out}/chat-3-app.png` });
console.log(`chat-ui: ${pass} passed${fails.length ? `, ${fails.length} FAILED` : ''}`);
await b.close(); server.close();
