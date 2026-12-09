import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeItem } from './analyze';
import { itemFromPastedText } from './defaults';
import { canFileIntoFolder, folderTargetAt, imageFileName } from './deskDrop';
import { domainOf, isLikelyUrl, normalizeUrl, snapshotUrl, trackingParams } from './links';
import { seedData } from './seed';
import type { DeskItem, ImageItem, LinkItem } from './types';

describe('normalizeUrl', () => {
  it.each([
    ['example.com', 'https://example.com/'],
    ['  www.example.com/a?b=1 ', 'https://www.example.com/a?b=1'],
    ['http://example.com', 'http://example.com/'],
    ['https://sub.example.co.uk/path#x', 'https://sub.example.co.uk/path#x'],
    ['http://localhost:5173/', 'http://localhost:5173/'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it.each([['javascript:alert(1)'], ['data:text/html,hi'], ['ftp://example.com'], ['not a url'], ['nodot'], ['']])('rejects %s', (input) => {
    expect(normalizeUrl(input)).toBeNull();
  });
});

describe('link helpers', () => {
  it('spots a pasted web address, but not prose that mentions one', () => {
    expect(isLikelyUrl('https://example.com/page')).toBe(true);
    expect(isLikelyUrl('www.example.com')).toBe(true);
    expect(isLikelyUrl('see https://example.com for more')).toBe(false);
    expect(isLikelyUrl('example.com')).toBe(false); // too ambiguous to steal from a sticky
  });

  it('shows the domain without www', () => {
    expect(domainOf('https://www.example.com/a')).toBe('example.com');
  });

  it('builds an encoded snapshot URL, with cache-busting on retries, or none when off', () => {
    expect(snapshotUrl('https://example.com/a?b=1', 0, 'mshots')).toBe('https://s.wordpress.com/mshots/v1/https%3A%2F%2Fexample.com%2Fa%3Fb%3D1?w=640&h=400');
    expect(snapshotUrl('https://example.com/', 2, 'mshots')).toMatch(/&r=2$/);
    expect(snapshotUrl('https://example.com/', 0, 'off')).toBeNull();
  });

  it('finds tracking parameters', () => {
    expect(trackingParams('https://example.com/?utm_source=x&id=3&fbclid=y')).toEqual(['utm_source', 'fbclid']);
  });

  it('turns a pasted address into a link item, normalized', () => {
    expect(itemFromPastedText('https://example.com/page')).toEqual({ kind: 'link', url: 'https://example.com/page', title: '' });
  });
});

describe('analysis of links', () => {
  const { ideas, items } = seedData();
  const link: LinkItem = { ...(items.find((i) => i.kind === 'link') as LinkItem) };

  it('is honest that it has not read the page, and flags http, tracking and missing titles', async () => {
    const r = await analyzeItem({ idea: ideas[0], items }, { ...link, url: 'http://example.com/?utm_campaign=x', title: '' } as DeskItem, { action: 'feedback' });
    expect(r.points[0]).toMatch(/has not read the page/);
    expect(r.points.join(' ')).toMatch(/not secure/);
    expect(r.points.join(' ')).toMatch(/utm_campaign/);
    expect(r.points.join(' ')).toMatch(/Give it a title/);
  });

  it('suggests reading it as a to-do', async () => {
    const r = await analyzeItem({ idea: ideas[0], items }, link, { action: 'todos' });
    expect(r.todos).toEqual(['Read and summarize: How solar panels work']);
  });
});

describe('filing desk images into folders', () => {
  const image = (over: Partial<ImageItem> = {}): ImageItem => ({
    id: 'img',
    ideaId: 'i',
    kind: 'image',
    x: 0,
    y: 0,
    z: 1,
    rotation: 0,
    createdBy: 'user',
    src: 'data:,',
    alt: 'Pasted image',
    caption: '',
    naturalWidth: 4,
    naturalHeight: 3,
    ...over,
  });

  afterEach(() => vi.restoreAllMocks());

  it('only images can be filed', () => {
    expect(canFileIntoFolder(image())).toBe(true);
    expect(canFileIntoFolder({ ...image(), kind: 'sticky', text: '', color: 'yellow' } as unknown as DeskItem)).toBe(false);
  });

  it('names the file from the caption, then the description, then "image"', () => {
    expect(imageFileName(image({ caption: 'Strap / v2' }), 'image/webp')).toBe('Strap - v2.webp');
    expect(imageFileName(image({ alt: 'Fabric swatch' }), 'image/jpeg')).toBe('Fabric swatch.jpg');
    expect(imageFileName(image(), 'application/octet-stream')).toBe('image.png');
  });

  it('finds the folder and subfolder under the pointer, skipping the dragged item', () => {
    document.body.innerHTML = `
      <article data-item-id="img"><span id="dragged"></span></article>
      <div data-folder-item="folder-1"><div data-folder-entry="sub-1"><span id="row"></span></div><span id="blank"></span></div>`;
    const at = (...ids: string[]) => {
      document.elementsFromPoint = () => ids.map((id) => document.getElementById(id)!);
    };
    at('dragged', 'row');
    expect(folderTargetAt(0, 0, 'img')).toEqual({ folderItemId: 'folder-1', parentId: 'sub-1' });
    at('dragged', 'blank');
    expect(folderTargetAt(0, 0, 'img')).toEqual({ folderItemId: 'folder-1', parentId: null });
    at('dragged');
    expect(folderTargetAt(0, 0, 'img')).toBeNull();
  });
});
