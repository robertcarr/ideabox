import { describe, expect, it } from 'vitest';
import { collectGarbage, deleteFiles, getFile, putFile } from './files';
import {
  addFile,
  addFolder,
  childrenOf,
  cleanName,
  moveEntry,
  moveTargets,
  pathTo,
  removeEntry,
  renameEntry,
  treeToText,
  toTreeItems,
  uniqueName,
} from './folders';
import type { FolderEntry } from './types';

/** Research/ { Competitors/, Suppliers/ { Panels/ { quote.pdf } }, notes.txt } */
function sample() {
  let entries: FolderEntry[] = [];
  const add = (parent: string | null, name: string) => {
    const r = addFolder(entries, parent, name);
    entries = r.entries;
    return r.folder.id;
  };
  const competitors = add(null, 'Competitors');
  const suppliers = add(null, 'Suppliers');
  const panels = add(suppliers, 'Panels');
  entries = addFile(entries, panels, { name: 'quote.pdf', size: 1200, mime: 'application/pdf', blobKey: 'k1' });
  entries = addFile(entries, null, { name: 'notes.txt', size: 10, mime: 'text/plain', blobKey: 'k2' });
  return { entries, competitors, suppliers, panels };
}

describe('folder tree', () => {
  it('lists folders first, then files, by name', () => {
    const { entries } = sample();
    expect(childrenOf(entries, null).map((e) => e.name)).toEqual(['Competitors', 'Suppliers', 'notes.txt']);
  });

  it('builds the breadcrumb path', () => {
    const { entries, panels } = sample();
    expect(pathTo(entries, panels).map((e) => e.name)).toEqual(['Suppliers', 'Panels']);
    expect(pathTo(entries, null)).toEqual([]);
  });

  it('keeps names unique within a folder, case-insensitively, keeping the extension', () => {
    const { entries, panels } = sample();
    expect(uniqueName(entries, panels, 'Quote.pdf')).toBe('Quote (2).pdf');
    expect(uniqueName(entries, null, 'suppliers')).toBe('suppliers (2)');
    expect(uniqueName(entries, null, 'quote.pdf')).toBe('quote.pdf'); // different folder
  });

  it('cleans names: no slashes, trimmed, length-limited', () => {
    expect(cleanName('  a/b\\c  ')).toBe('a-b-c');
    expect(cleanName('x'.repeat(300))).toHaveLength(100);
  });

  it('renames, ignoring blank names and avoiding clashes', () => {
    const { entries, competitors } = sample();
    expect(renameEntry(entries, competitors, '   ')).toBe(entries);
    const renamed = renameEntry(entries, competitors, 'Suppliers');
    expect(renamed.find((e) => e.id === competitors)?.name).toBe('Suppliers (2)');
  });

  it('never offers to move a folder into itself or its subfolders', () => {
    const { entries, suppliers } = sample();
    const labels = moveTargets(entries, suppliers).map((t) => t.label);
    expect(labels).toEqual(['Competitors']);
  });

  it('moves entries and ignores invalid moves', () => {
    const { entries, suppliers, panels, competitors } = sample();
    expect(moveEntry(entries, suppliers, panels)).toBe(entries); // into its own child
    const moved = moveEntry(entries, panels, competitors);
    expect(pathTo(moved, panels).map((e) => e.name)).toEqual(['Competitors', 'Panels']);
    const back = moveEntry(moved, panels, null);
    expect(back.find((e) => e.id === panels)?.parentId).toBeNull();
  });

  it('removes a folder with everything inside and reports the stored files', () => {
    const { entries, suppliers } = sample();
    const r = removeEntry(entries, suppliers);
    expect(r.count).toBe(3);
    expect(r.blobKeys).toEqual(['k1']);
    expect(r.entries.map((e) => e.name).sort()).toEqual(['Competitors', 'notes.txt']);
  });

  it('describes the tree as text for the assistant', () => {
    expect(treeToText(sample().entries)).toBe('Competitors/\nSuppliers/\n  Panels/\n    quote.pdf\nnotes.txt');
  });
});

describe('toTreeItems', () => {
  it('nests entries, folders first, and gives files no children', () => {
    const tree = toTreeItems(sample().entries);
    const shape = (nodes: ReturnType<typeof toTreeItems>): unknown =>
      nodes.map((n) => (n.children ? { [n.label]: shape(n.children) } : n.label));
    expect(shape(tree)).toEqual([{ Competitors: [] }, { Suppliers: [{ Panels: ['quote.pdf'] }] }, 'notes.txt']);
    expect(tree[2]).toMatchObject({ type: 'file', size: 10, mime: 'text/plain', children: undefined });
  });
});

describe('file storage (IndexedDB)', () => {
  it('stores, reads and deletes files', async () => {
    const key = await putFile(new Blob(['hello'], { type: 'text/plain' }));
    // jsdom's Blob does not survive fake-indexeddb's structured clone, so only presence is checked here;
    // real browsers store Blobs natively.
    expect(await getFile(key)).not.toBeNull();
    await deleteFiles([key]);
    expect(await getFile(key)).toBeNull();
  });

  it('sweeps up files no folder refers to', async () => {
    const keep = await putFile(new Blob(['a']));
    const orphan = await putFile(new Blob(['b']));
    await collectGarbage(new Set([keep]));
    expect(await getFile(keep)).not.toBeNull();
    expect(await getFile(orphan)).toBeNull();
  });

  it('refuses files over the size limit', async () => {
    const huge = { size: 26 * 1024 * 1024 } as Blob;
    await expect(putFile(huge)).rejects.toThrow(/up to 25 MB/);
  });
});
