#!/usr/bin/env node
/**
 * Captures the homepage's screenshots from the app itself (its demo desk, signed out), so they always
 * show the real product. Start the app first (cd frontend && npx vite --port 5173), then:
 *
 *   CHROMIUM_PATH=/usr/bin/chromium node scripts/capture_screens.mjs
 *
 * Writes PNGs to .screens-raw/ (not committed); scripts/build_screens.sh makes the WebP files the
 * homepage uses. A sample project plan is added to the demo desk first (in this browser only).
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../frontend/node_modules/playwright/index.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '.screens-raw'); // not published; scripts/build_screens.sh makes the WebP files
const APP = process.env.APP_URL || 'http://localhost:5173/';
mkdirSync(OUT, { recursive: true });

const PLAN = {
  id: 'item-plan-showcase',
  ideaId: 'idea-solar',
  kind: 'plan',
  title: 'Road to launch',
  x: 2400,
  y: 40,
  z: 50,
  rotation: 0,
  createdBy: 'user',
  tasks: [
    { id: 'p1', text: 'Research and sketches', start: '2027-01-04', end: '2027-01-08', progress: 100, type: 'task', parent: null },
    { id: 'p2', text: 'Prototype the panel mount', start: '2027-01-07', end: '2027-01-15', progress: 70, type: 'task', parent: null },
    { id: 'p3', text: 'Source ripstop fabric', start: '2027-01-11', end: '2027-01-19', progress: 40, type: 'task', parent: null },
    { id: 'p4', text: 'Field test with 5 hikers', start: '2027-01-20', end: '2027-01-27', progress: 0, type: 'task', parent: null },
    { id: 'p5', text: 'Price and margins', start: '2027-01-18', end: '2027-01-22', progress: 20, type: 'task', parent: null },
    { id: 'p6', text: 'Landing page and waitlist', start: '2027-01-25', end: '2027-02-02', progress: 0, type: 'task', parent: null },
    { id: 'm1', text: 'Go / no-go', start: '2027-02-03', end: '2027-02-03', progress: 0, type: 'milestone', parent: null },
  ],
  links: [
    { id: 'l1', source: 'p1', target: 'p2', type: 'e2s' },
    { id: 'l2', source: 'p2', target: 'p4', type: 'e2s' },
    { id: 'l3', source: 'p4', target: 'm1', type: 'e2s' },
    { id: 'l4', source: 'p6', target: 'm1', type: 'e2s' },
  ],
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

// Seed the demo, skip the tour, add the plan, then reload so the desk shows it.
await page.goto(APP);
await page.getByRole('region', { name: 'Desk for Solar backpack' }).waitFor();
await page.evaluate((plan) => {
  localStorage.setItem('ideaboard:v1:tour', JSON.stringify({ done: true }));
  const key = 'ideaboard:v1:items:idea-solar';
  const items = JSON.parse(localStorage.getItem(key)).filter((i) => i.id !== plan.id);
  localStorage.setItem(key, JSON.stringify([...items, plan]));
}, PLAN);
await page.reload();
await page.getByRole('region', { name: 'Desk for Solar backpack' }).waitFor();
await page.waitForTimeout(1500); // link snapshots and fonts

// 1. The whole desk.
await page.screenshot({ path: join(OUT, 'desk.png') });

// 2. The AI panel on a card: Find risks on the pitch note.
await page.getByRole('button', { name: 'Ask the assistant about Note: The pitch' }).click();
const panel = page.getByRole('dialog', { name: 'Ask about this item' });
await panel.getByRole('button', { name: 'Find risks' }).click();
await panel.getByText(/^Risks in/).waitFor();
await page.waitForTimeout(400);
const card = page.getByRole('article', { name: 'Note: The pitch', includeHidden: true }); // the panel hides the rest from queries
const a = await card.boundingBox();
const b = await panel.boundingBox();
const pad = 20;
const clip = {
  x: Math.max(0, Math.min(a.x, b.x) - pad),
  y: Math.max(0, Math.min(a.y, b.y) - pad),
};
clip.width = Math.max(a.x + a.width, b.x + b.width) + pad - clip.x;
clip.height = Math.max(a.y + a.height, b.y + b.height) + pad - clip.y;
await page.screenshot({ path: join(OUT, 'ai-panel.png'), clip });
await page.keyboard.press('Escape');

// 3. The project plan as a Gantt chart.
const planCard = page.getByRole('article', { name: /^Project plan: Road to launch/ });
await planCard.scrollIntoViewIfNeeded();
await planCard.getByRole('button', { name: 'Open plan' }).click();
const plan = page.getByRole('dialog', { name: 'Road to launch' });
await plan.locator('.wx-gantt').first().waitFor();
await page.waitForTimeout(1200);
await plan.screenshot({ path: join(OUT, 'plan.png') });
await plan.getByRole('button', { name: 'Close plan' }).click();

await browser.close();
console.log(`wrote ${OUT}/desk.png, ai-panel.png, plan.png`);
