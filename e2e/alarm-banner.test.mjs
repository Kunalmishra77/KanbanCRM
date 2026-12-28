// The "alarm is blocked" banner, with made-up data only. Run after npm run build: node e2e/alarm-banner.test.mjs
import { chromium, devices } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('dist/public');
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;
const me = { id: 'u1', firstName: 'Test', lastName: 'Person', email: 'test@example.com', userType: 'employee', role: 'editor' };

let failed = 0;
const b = await chromium.launch({ channel: 'chrome' });
for (const [name, device, registered, shown] of [
  ['computer, phone already registered', { viewport: { width: 1366, height: 768 } }, 1, false],
  ['computer, no device registered', { viewport: { width: 1366, height: 768 } }, 0, true],
  ['phone that blocks it', devices['Pixel 7'], 1, true],
]) {
  const ctx = await b.newContext(device);
  await ctx.addInitScript(() => { window.__perm = 'denied'; Object.defineProperty(Notification, 'permission', { get: () => window.__perm }); });
  await ctx.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    const body = p === '/api/auth/user' ? me : p === '/api/alarm/subscribed' ? { count: registered } : p === '/api/alarm/key' ? { key: null } : p.startsWith('/api/notifications') ? { items: [], unread: 0 } : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const pg = await ctx.newPage();
  await pg.goto(BASE + '/global-kanban'); await pg.waitForTimeout(2000);
  const seen = await pg.getByTestId('alarm-enable').isVisible();
  let gone = true;
  if (seen) {
    await pg.evaluate(() => { window.__perm = 'granted'; window.dispatchEvent(new Event('focus')); });
    await pg.waitForTimeout(500);
    gone = !(await pg.getByTestId('alarm-enable').isVisible());
  }
  const pass = seen === shown && gone;
  if (!pass) failed++;
  console.log(pass ? 'PASS' : 'FAIL', `${name}: banner ${seen ? 'shown, and goes once allowed: ' + gone : 'hidden'}`);
  await ctx.close();
}
await b.close();
server.close();
process.exit(failed ? 1 : 0);
