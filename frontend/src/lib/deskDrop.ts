/**
 * Dropping desk items into folder items.
 *
 * Folder widgets mark themselves with data-folder-item="<item id>", and each
 * row of their tree with data-folder-entry="<folder id>" (a file row names its
 * parent folder; "" means the top level).
 */
import { cleanName, type ParentId } from './folders';
import type { DeskItem, ID, ImageItem } from './types';

export interface FolderDropTarget {
  folderItemId: ID;
  parentId: ParentId;
}

/** Which kinds of desk item can be dropped into a folder. */
export function canFileIntoFolder(item: DeskItem): item is ImageItem {
  return item.kind === 'image';
}

/** The folder (and subfolder) under a point, ignoring the item being dragged. */
export function folderTargetAt(x: number, y: number, draggedItemId: ID): FolderDropTarget | null {
  if (typeof document.elementsFromPoint !== 'function') return null;
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.closest(`[data-item-id="${CSS.escape(draggedItemId)}"]`)) continue;
    const folderEl = el.closest<HTMLElement>('[data-folder-item]');
    if (!folderEl) continue;
    const entry = el.closest<HTMLElement>('[data-folder-entry]');
    const parent = entry && folderEl.contains(entry) ? entry.dataset.folderEntry || null : null;
    return { folderItemId: folderEl.dataset.folderItem!, parentId: parent };
  }
  return null;
}

const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

/** A file name for an image item: its caption, else its description, else "image". */
export function imageFileName(item: ImageItem, mime: string): string {
  const described = item.alt && item.alt !== 'Pasted image' ? item.alt : '';
  const base = cleanName(item.caption || described || 'image').replace(/\.+$/, '') || 'image';
  return `${base}.${EXTENSIONS[mime] ?? 'png'}`;
}

// ---- Dragging files out of folders onto the desk ---------------------------------

/** Drag-and-drop type for a file row dragged out of a folder widget. */
export const FILE_DRAG_TYPE = 'application/x-ideaboard-file';

export interface FileDragPayload {
  folderItemId: ID;
  entryId: ID;
}

export function isFileDrag(types: readonly string[]): boolean {
  return types.includes(FILE_DRAG_TYPE);
}

export function readFileDrag(data: DataTransfer | null): FileDragPayload | null {
  const raw = data?.getData(FILE_DRAG_TYPE);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<FileDragPayload>;
    return typeof p.folderItemId === 'string' && typeof p.entryId === 'string' ? { folderItemId: p.folderItemId, entryId: p.entryId } : null;
  } catch {
    return null;
  }
}

/** Which folder files can become desk items. */
export function canPlaceOnDesk(entry: { type: string; mime?: string }): boolean {
  return entry.type === 'file' && Boolean(entry.mime?.startsWith('image/'));
}

/** "Strap sketch.webp" -> "Strap sketch", for the image's caption and description. */
export function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

// ---- Desk folders (collection items) ------------------------------------------------

/** Drag-and-drop type for a desk item dragged out of an open desk folder. */
export const DESK_ITEM_DRAG_TYPE = 'application/x-ideaboard-desk-item';

/** Where a desk item being dragged by its handle would land. */
export type DeskDropTarget = ({ kind: 'folder' } & FolderDropTarget) | { kind: 'collection'; collectionId: ID };

/** Anything but a desk folder (no nesting) or a pending suggestion can go in a desk folder. */
export function canGoInCollection(item: DeskItem): boolean {
  return item.kind !== 'collection' && !item.pending;
}

/** The desk folder or file folder under a point, ignoring the item being dragged. */
export function deskDropTargetAt(x: number, y: number, dragged: DeskItem): DeskDropTarget | null {
  if (typeof document.elementsFromPoint !== 'function') return null;
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.closest(`[data-item-id="${CSS.escape(dragged.id)}"]`)) continue;
    const collection = el.closest<HTMLElement>('[data-collection-item]');
    if (collection) return canGoInCollection(dragged) ? { kind: 'collection', collectionId: collection.dataset.collectionItem! } : null;
    if (el.closest('[data-folder-item]')) {
      if (!canFileIntoFolder(dragged)) return null;
      const t = folderTargetAt(x, y, dragged.id);
      return t ? { kind: 'folder', ...t } : null;
    }
  }
  return null;
}

export function readDeskItemDrag(data: DataTransfer | null): ID | null {
  const raw = data?.getData(DESK_ITEM_DRAG_TYPE);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as { itemId?: unknown };
    return typeof p.itemId === 'string' ? p.itemId : null;
  } catch {
    return null;
  }
}

/** Items on the desk itself: not tucked into a desk folder that still exists. */
export function onDesk(items: DeskItem[]): DeskItem[] {
  const collections = new Set(items.filter((i) => i.kind === 'collection').map((i) => i.id));
  return items.filter((i) => !i.containerId || !collections.has(i.containerId));
}

export function contentsOf(items: DeskItem[], collectionId: ID): DeskItem[] {
  return items.filter((i) => i.containerId === collectionId).sort((a, b) => a.z - b.z);
}
