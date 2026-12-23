import { chromium } from 'playwright-core'; import path from 'node:path';
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage();
await p.goto('file:///' + path.resolve('training/lead-desk-training.html').replace(/\\/g, '/'));
await p.pdf({ path: 'training/Lead-Desk-Training-Flowchart.pdf', format: 'A4', landscape: true, printBackground: true, margin: { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' } });
await p.setViewportSize({ width: 1123, height: 794 }); await p.screenshot({ path: 'training/p1.png' }); await b.close();
