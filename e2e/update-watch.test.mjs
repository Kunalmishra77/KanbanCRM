// A page that stays open reloads itself when a newer version is deployed.  npm run build; node e2e/update-watch.test.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve('dist/public');
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
let newer = false;
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream');
  if (p.endsWith('index.html') && newer) { res.end(fs.readFileSync(p, 'utf8').replace(/\/assets\/index-[\w-]+\.js/, '/assets/index-NEWVERSION.js')); return; }
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;
let pass = 0; const ok = (c, n) => { if (c) pass++; else console.log('FAIL', n); };
const b = await chromium.launch({ channel: 'chrome' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route('**/api/**', (route) => { const p = new URL(route.request().url()).pathname; if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' }); if (p === '/api/auth/user') return route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }); return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); });
const pg = await ctx.newPage();
let loads = 0; pg.on('load', () => loads++);
await pg.goto(BASE + '/auth'); await pg.waitForTimeout(2500);
ok(!(await pg.getByTestId('update-banner').count()), 'no banner while the version is current');
await pg.waitForTimeout(100); const before = loads;
newer = true; await pg.waitForTimeout(6000);
await pg.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
await pg.waitForTimeout(3000);
ok(loads > before, 'coming back to the app after a new deploy reloads it');
console.log(`update-watch: ${pass} passed`);
await b.close(); server.close();
