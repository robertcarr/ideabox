#!/usr/bin/env node
/**
 * Renders PNG sizes of the logo set (made by scripts/build_logos.py) for places that need bitmaps:
 * favicons, the iOS home screen icon, app manifests, and social link previews.
 *
 *   CHROMIUM_PATH=/usr/bin/chromium node scripts/render_logo_pngs.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../frontend/node_modules/playwright/index.mjs';

const BRAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'frontend', 'public', 'brand');

// [source SVG, output PNG, width, height]
const OUTPUTS = [
  ['favicon.svg', 'favicon-32.png', 32, 32],
  ['icon-square.svg', 'apple-touch-icon.png', 180, 180],
  ['icon.svg', 'icon-192.png', 192, 192],
  ['icon.svg', 'icon-512.png', 512, 512],
  ['logo-horizontal.svg', 'logo-horizontal.png', 1280, 320],
  ['logo-horizontal-on-dark.svg', 'logo-horizontal-on-dark.png', 1280, 320],
  ['logo-stacked.svg', 'logo-stacked.png', 640, 800],
  ['social-card.svg', 'social-card.png', 1200, 630],
  ['cover-16x9.svg', 'cover-16x9.png', 1920, 1080],
];

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  for (const [source, out, width, height] of OUTPUTS) {
    const page = await browser.newPage({ viewport: { width, height } });
    const svg = readFileSync(join(BRAND, source), 'utf8').replace(/width="[^"]+" height="[^"]+"/, `width="${width}" height="${height}"`);
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
    await page.screenshot({ path: join(BRAND, out), omitBackground: true, clip: { x: 0, y: 0, width, height } });
    await page.close();
    console.log(`wrote frontend/public/brand/${out} (${width} × ${height})`);
  }
} finally {
  await browser.close();
}
