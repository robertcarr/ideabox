import { describe, expect, it } from 'vitest';
import { analyzeItem } from './analyze';
import { itemFromPastedText } from './defaults';
import { parseGoogleSheetsUrl } from './embed';
import { seedData } from './seed';
import type { DeskItem } from './types';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-';

describe('parseGoogleSheetsUrl', () => {
  it('turns an edit link into a minimal embed, keeping the tab', () => {
    const e = parseGoogleSheetsUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing#gid=42`);
    expect(e).toEqual({
      embedUrl: `https://docs.google.com/spreadsheets/d/${ID}/edit?rm=minimal#gid=42`,
      openUrl: `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=42`,
      published: false,
    });
  });

  it('handles published-to-web links', () => {
    const e = parseGoogleSheetsUrl(`https://docs.google.com/spreadsheets/d/e/2PACX-${ID}/pubhtml`);
    expect(e?.published).toBe(true);
    expect(e?.embedUrl).toBe(`https://docs.google.com/spreadsheets/d/e/2PACX-${ID}/pubhtml?widget=true&headers=false`);
  });

  it.each([
    ['not a url'],
    [`http://docs.google.com/spreadsheets/d/${ID}/edit`],
    [`https://evil.example.com/spreadsheets/d/${ID}/edit`],
    [`https://docs.google.com.evil.example/spreadsheets/d/${ID}/edit`],
    [`https://docs.google.com/document/d/${ID}/edit`],
    ['https://docs.google.com/spreadsheets/d/short/edit'],
    ['javascript:alert(1)'],
  ])('rejects %s', (url) => {
    expect(parseGoogleSheetsUrl(url)).toBeNull();
  });

  it('never passes extra parts of a pasted link into the iframe', () => {
    const e = parseGoogleSheetsUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?x="><script>`);
    expect(e?.embedUrl).toBe(`https://docs.google.com/spreadsheets/d/${ID}/edit?rm=minimal`);
  });
});

describe('itemFromPastedText', () => {
  it('makes an embed from a Google Sheets link', () => {
    expect(itemFromPastedText(` https://docs.google.com/spreadsheets/d/${ID}/edit `)).toMatchObject({ kind: 'embed' });
  });

  it('makes a sheet from cells copied out of a spreadsheet', () => {
    expect(itemFromPastedText('Part\tCost\nPanel\t64\n')).toMatchObject({
      kind: 'sheet',
      cells: [
        ['Part', 'Cost'],
        ['Panel', '64'],
      ],
    });
  });

  it('makes a sticky from anything else', () => {
    expect(itemFromPastedText('remember the strap')).toMatchObject({ kind: 'sticky', text: 'remember the strap' });
  });
});

describe('analysis of sheets and embeds', () => {
  const { ideas, items } = seedData();
  const ctx = { idea: ideas[0], items };
  const budget = items.find((i) => i.id === 'item-budget')!;

  it('praises a working sheet and flags broken formulas', async () => {
    const ok = await analyzeItem(ctx, budget, { action: 'feedback' });
    expect(ok.points.join(' ')).toMatch(/formulas work/);

    const broken = { ...budget, cells: [['Total', '=Z9'], ['', '=1/0']] } as DeskItem;
    const r = await analyzeItem(ctx, broken, { action: 'feedback' });
    expect(r.points[0]).toMatch(/2 cells show an error: B1 \(#REF!\), B2 \(#DIV\/0!\)/);
    const todos = await analyzeItem(ctx, broken, { action: 'todos' });
    expect(todos.todos).toEqual(['Fix the formula in B1 (#REF!)', 'Fix the formula in B2 (#DIV/0!)']);
  });

  it('suggests a total when numbers are not calculated', async () => {
    const plain = { ...budget, cells: [['Item', 'Cost'], ['a', '3'], ['b', '4']] } as DeskItem;
    expect((await analyzeItem(ctx, plain, { action: 'feedback' })).points.join(' ')).toMatch(/=SUM/);
  });

  it('is honest that it cannot see inside an embedded Google Sheet', async () => {
    const embed = { ...budget, kind: 'embed', title: 'Forecast', url: '' } as unknown as DeskItem;
    const r = await analyzeItem(ctx, embed, { action: 'risks' });
    expect(r.points).toHaveLength(1);
    expect(r.points[0]).toMatch(/cannot read embedded Google Sheets/);
  });
});
