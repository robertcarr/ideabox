/** Dragging on the desk with a real pointer: moving items, and dropping them into a desk folder. */
import { expect, test, type Locator, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Desk for Solar backpack' })).toBeVisible();
});

/** Drags from the centre of `from` by (dx, dy), or onto the centre of `to`, in small steps like a hand would. */
async function drag(page: Page, from: Locator, to: { dx: number; dy: number } | Locator) {
  const a = (await from.boundingBox())!;
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  let end: { x: number; y: number };
  if ('dx' in to) end = { x: start.x + to.dx, y: start.y + to.dy };
  else {
    const b = (await to.boundingBox())!;
    end = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
}

const position = (item: Locator) => item.evaluate((el) => {
  const { left, top } = (el as unknown as { style: { left: string; top: string } }).style;
  return { left, top };
});

test('moves a sticky by its handle, and the new place is saved', async ({ page }) => {
  const desk = page.getByRole('region', { name: 'Desk for Solar backpack' });
  const handle = desk.getByRole('button', { name: /^Move Sticky note:/ }).first();
  const label = (await handle.getAttribute('aria-label'))!.replace(/^Move /, '');
  const item = desk.getByRole('article', { name: label });
  const before = await item.boundingBox();

  await drag(page, handle, { dx: 140, dy: 90 });
  const after = await item.boundingBox();
  expect(after!.x - before!.x).toBeCloseTo(140, -1);
  expect(after!.y - before!.y).toBeCloseTo(90, -1);

  const saved = await position(item);
  await page.reload();
  await expect(page.getByRole('article', { name: label })).toBeVisible();
  expect(await position(page.getByRole('article', { name: label }))).toEqual(saved);
});

test('drops a sticky into a desk folder, which then holds it', async ({ page }) => {
  const desk = page.getByRole('region', { name: 'Desk for Solar backpack' });
  const handle = desk.getByRole('button', { name: /^Move Sticky note:/ }).first();
  const label = (await handle.getAttribute('aria-label'))!.replace(/^Move /, '');
  const folder = desk.locator('[data-collection-item]').first();

  await drag(page, handle, folder);
  await expect(page.getByText(new RegExp(`^Put ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} in `))).toBeVisible();
  await expect(desk.getByRole('article', { name: label })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('region', { name: 'Desk for Solar backpack' })).toBeVisible();
  await expect(page.getByRole('article', { name: label })).toHaveCount(0);
});
