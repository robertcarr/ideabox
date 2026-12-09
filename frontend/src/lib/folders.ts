/**
 * The folder tree inside a folder item, stored as a flat list of entries.
 * All functions are pure: they return a new list and never touch storage.
 */
import { newId } from './api';
import type { FolderEntry, ID } from './types';

export const MAX_NAME = 100;

/** null is the folder item's top level. */
export type ParentId = ID | null;

export function childrenOf(entries: FolderEntry[], parentId: ParentId): FolderEntry[] {
  return entries
    .filter((e) => e.parentId === parentId)
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.type === 'folder' ? -1 : 1));
}

/** Folders from the top level down to `folderId`, for the breadcrumb. */
export function pathTo(entries: FolderEntry[], folderId: ParentId): FolderEntry[] {
  const path: FolderEntry[] = [];
  let id = folderId;
  const seen = new Set<ID>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const folder = entries.find((e) => e.id === id);
    if (!folder) break;
    path.unshift(folder);
    id = folder.parentId;
  }
  return path;
}

/** The entry and everything inside it. */
export function descendantsOf(entries: FolderEntry[], id: ID): FolderEntry[] {
  const out: FolderEntry[] = [];
  const walk = (parent: ID) => {
    for (const e of entries.filter((x) => x.parentId === parent)) {
      out.push(e);
      if (e.type === 'folder') walk(e.id);
    }
  };
  const self = entries.find((e) => e.id === id);
  if (self) {
    out.push(self);
    if (self.type === 'folder') walk(id);
  }
  return out;
}

export function cleanName(raw: string): string {
  return raw.replace(/[/\\]/g, '-').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

/** "Report.pdf" -> "Report (2).pdf" when the name is taken in that folder. */
export function uniqueName(entries: FolderEntry[], parentId: ParentId, name: string, ignoreId?: ID): string {
  const taken = new Set(
    entries.filter((e) => e.parentId === parentId && e.id !== ignoreId).map((e) => e.name.toLowerCase()),
  );
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

export function addFolder(entries: FolderEntry[], parentId: ParentId, rawName: string): { entries: FolderEntry[]; folder: FolderEntry } {
  const name = uniqueName(entries, parentId, cleanName(rawName) || 'New folder');
  const folder: FolderEntry = { id: newId('folder'), parentId, type: 'folder', name, createdAt: new Date().toISOString() };
  return { entries: [...entries, folder], folder };
}

export function addFile(
  entries: FolderEntry[],
  parentId: ParentId,
  file: { name: string; size: number; mime: string; blobKey: string },
): FolderEntry[] {
  const entry: FolderEntry = {
    id: newId('file'),
    parentId,
    type: 'file',
    name: uniqueName(entries, parentId, cleanName(file.name) || 'Untitled file'),
    size: file.size,
    mime: file.mime,
    blobKey: file.blobKey,
    createdAt: new Date().toISOString(),
  };
  return [...entries, entry];
}

export function renameEntry(entries: FolderEntry[], id: ID, rawName: string): FolderEntry[] {
  const entry = entries.find((e) => e.id === id);
  const name = cleanName(rawName);
  if (!entry || !name) return entries;
  const unique = uniqueName(entries, entry.parentId, name, id);
  return entries.map((e) => (e.id === id ? { ...e, name: unique } : e));
}

/** Folders an entry may move into: not itself, not inside itself, not where it already is. */
export function moveTargets(entries: FolderEntry[], id: ID): { id: ParentId; label: string }[] {
  const entry = entries.find((e) => e.id === id);
  if (!entry) return [];
  const blocked = new Set(entry.type === 'folder' ? descendantsOf(entries, id).map((e) => e.id) : []);
  const targets: { id: ParentId; label: string }[] = entry.parentId === null ? [] : [{ id: null, label: 'Top level' }];
  for (const f of entries.filter((e) => e.type === 'folder' && !blocked.has(e.id) && e.id !== entry.parentId)) {
    targets.push({ id: f.id, label: pathTo(entries, f.id).map((p) => p.name).join(' / ') });
  }
  return targets.sort((a, b) => (a.id === null ? -1 : b.id === null ? 1 : a.label.localeCompare(b.label)));
}

export function moveEntry(entries: FolderEntry[], id: ID, target: ParentId): FolderEntry[] {
  if (!moveTargets(entries, id).some((t) => t.id === target)) return entries;
  const entry = entries.find((e) => e.id === id)!;
  const name = uniqueName(entries, target, entry.name, id);
  return entries.map((e) => (e.id === id ? { ...e, parentId: target, name } : e));
}

/** Removes an entry and everything inside it, returning the stored files to delete. */
export function removeEntry(entries: FolderEntry[], id: ID): { entries: FolderEntry[]; blobKeys: string[]; count: number } {
  const gone = descendantsOf(entries, id);
  const ids = new Set(gone.map((e) => e.id));
  return {
    entries: entries.filter((e) => !ids.has(e.id)),
    blobKeys: gone.flatMap((e) => (e.blobKey ? [e.blobKey] : [])),
    count: gone.length,
  };
}

/** The tree as indented text, for the assistant. */
export function treeToText(entries: FolderEntry[], parentId: ParentId = null, depth = 0): string {
  return childrenOf(entries, parentId)
    .map((e) => `${'  '.repeat(depth)}${e.type === 'folder' ? `${e.name}/` : e.name}${e.type === 'folder' ? `\n${treeToText(entries, e.id, depth + 1)}` : ''}`)
    .join('\n')
    .replace(/\n+$/g, '')
    .replace(/\n{2,}/g, '\n');
}

/** A node in the shape tree components (MUI X RichTreeView) expect. */
export interface FolderTreeNode {
  id: ID;
  label: string;
  type: FolderEntry['type'];
  size?: number;
  mime?: string;
  /** Folders only; empty for an empty folder. */
  children?: FolderTreeNode[];
}

/** The flat entry list as a nested tree, folders first, sorted by name at every level. */
export function toTreeItems(entries: FolderEntry[], parentId: ParentId = null): FolderTreeNode[] {
  return childrenOf(entries, parentId).map((e) => ({
    id: e.id,
    label: e.name,
    type: e.type,
    size: e.size,
    mime: e.mime,
    children: e.type === 'folder' ? toTreeItems(entries, e.id) : undefined,
  }));
}

/** Folder ids from the top down to (and including) `folderId`, to expand so it shows. */
export function ancestorsOf(entries: FolderEntry[], folderId: ParentId): ID[] {
  return pathTo(entries, folderId).map((f) => f.id);
}
