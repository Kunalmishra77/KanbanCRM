// Internal → Access: a founder switches what each person may do. Mocked API, made-up people.
//   npm run build, then: node e2e/access-ui.test.mjs [screenshot folder]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { P, users, installApi, serveBuild } from './role-mocks.mjs';

const SHOTS = process.argv[2];
const { base, close } = await serveBuild();
const browser = await chromium.launch({ channel: 'chrome' });
let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) pass++; else { fails.push(name); console.log('  FAIL', name, extra); } };
const sent = [];
// s1 (a salesperson without the desk) has been given a lead
const lead = { id: 'x1', name: 'Made Up Lead', phone: '9000000000', source: 'Test', status: 'New', ownerId: 's1', ownerName: 'Akruti', frequency: 0, connectedCount: 0, attemptsSinceConnect: 0 };
const people = users.map((u) => ({ ...u }));

async function open(role, width = 1366) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
  await ctx.addInitScript(() => sessionStorage.setItem('crm-landed', '1'));
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => ok(false, 'no page errors', e.message));
  await installApi(page, P[role], { writes: [], desk: { leads: [lead], acts: [] } });
  await page.route('**/api/users', (r) => r.fulfill({ json: people }));
  await page.route('**/api/users/*/access', (r) => {
    const id = r.request().url().split('/').at(-2), body = r.request().postDataJSON();
    sent.push({ id, access: body.access });
    const who = people.find((p) => p.id === id); who.access = body.access;
    return r.fulfill({ json: who });
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(base + '/internal');
  await page.waitForTimeout(800);
  return { page, ctx };
}

{
  const { page, ctx } = await open('founder');
  await page.getByTestId('tab-access').click();
  await page.getByTestId('access-warning-s1').waitFor();
  ok(/Akruti/.test(await page.getByTestId('access-warning-s1').innerText()), 'someone with leads but no desk is pointed out');
  await page.getByTestId('access-person-s1').click();
  for (const k of ['leadDeskAccess', 'assignDeskLeads', 'deleteDeskLeads', 'purgeDeskLeads', 'viewAllStories']) ok((await page.getByTestId(`access-${k}`).getAttribute('aria-checked')) === 'false', `Akruti: ${k} shows off`);
  if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, 'access.png') }); }
  await page.getByTestId('access-fix-s1').click();
  await page.getByTestId('access-warning-s1').waitFor({ state: 'detached' });
  ok(sent.at(-1).id === 's1' && sent.at(-1).access.leadDeskAccess === true, 'one press gives the desk', JSON.stringify(sent.at(-1)));

  await page.getByTestId('access-person-d1').click();
  await page.getByTestId('access-assignDeskLeads').click();
  await page.waitForTimeout(500);
  ok(sent.at(-1).id === 'd1' && sent.at(-1).access.assignDeskLeads === true && sent.at(-1).access.leadDeskAccess === true, 'giving "assign" also gives the desk it needs', JSON.stringify(sent.at(-1)));
  ok((await page.getByTestId('access-leadDeskAccess').getAttribute('aria-checked')) === 'true', 'and the switch shows it');
  await page.getByTestId('access-leadDeskAccess').click();
  await page.waitForTimeout(500);
  ok(!('leadDeskAccess' in sent.at(-1).access), 'switching back to what the role gives stores nothing for it', JSON.stringify(sent.at(-1)));
  ok((await page.getByTestId('access-assignDeskLeads').getAttribute('aria-checked')) === 'false', 'assign shows off without the desk');
  await page.getByTestId('access-reset').click();
  await page.waitForTimeout(500);
  ok(Object.keys(sent.at(-1).access).length === 0, 'back to role defaults clears everything');
  await ctx.close();
}
{
  const { page, ctx } = await open('founder', 390);
  await page.getByTestId('tab-access').click();
  await page.getByTestId('access-control').waitFor();
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'fits a phone');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'access-phone.png') });
  await ctx.close();
}
for (const role of ['chief', 'acc']) {
  const { page, ctx } = await open(role);
  await page.getByTestId('tab-team').waitFor();
  ok((await page.getByTestId('tab-access').count()) === 0, `${role}: no Access tab (founders only)`);
  await ctx.close();
}
await browser.close(); close();
console.log(fails.length ? `access: ${fails.length} FAILED` : `access: ${pass} checks passed`);
process.exit(fails.length ? 1 : 0);
