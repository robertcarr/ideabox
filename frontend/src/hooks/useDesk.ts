import { useCallback, useEffect, useRef, useState } from 'react';
import { prepareImage } from '../lib/images';
import { canFileIntoFolder, canGoInCollection, canPlaceOnDesk, contentsOf, imageFileName, stripExtension, type FolderDropTarget } from '../lib/deskDrop';
import { deleteFiles, getFile, putFile } from '../lib/files';
import { addFile, removeEntry } from '../lib/folders';
import { itemLabel } from '../lib/labels';
import { findKind, widthOf } from '../plugins/registry';
import type { AssistantMove } from '../lib/assistant';
import type { DeskItem, DeskItemPatch, ID, LoadStatus, NewDeskItem } from '../lib/types';
import { desk } from '../theme/tokens';
import { ApiRequestError } from '../lib/http';
import { useDataApi } from './dataApi';

/** Delay before typing in an item is saved. */
const SAVE_DELAY = 300;

export interface Point {
  x: number;
  y: number;
}

export interface UseDesk {
  status: LoadStatus;
  items: DeskItem[];
  /** Load failure (status is 'error'). */
  error: string | null;
  /** Last save failure; the desk stays usable. */
  saveError: string | null;
  clearSaveError: () => void;
  /** The most recently deleted item, until it is restored or another is deleted. */
  lastRemoved: DeskItem | null;
  reload: () => void;
  addItem: (input: NewDeskItem, at?: Point) => Promise<DeskItem | null>;
  updateItem: (id: ID, patch: DeskItemPatch, options?: { debounce?: boolean }) => void;
  moveItem: (id: ID, x: number, y: number) => void;
  bringToFront: (id: ID) => void;
  removeItem: (id: ID) => void;
  undoRemove: () => void;
  keepItem: (id: ID) => void;
  discardItem: (id: ID) => void;
  addSuggestions: (inputs: NewDeskItem[], at: Point) => Promise<void>;
  /** Brings items the server added (the AI's suggestions) onto the desk, leaving everything else as it is. */
  fetchAdded: (ids: ID[]) => Promise<void>;
  /** Scales an image down, then adds it to the desk. */
  addImage: (file: Blob, at: Point) => Promise<DeskItem | null>;
  applyMoves: (moves: AssistantMove[]) => void;
  /** Files a desk item (an image) into a folder item, removing it from the desk. */
  moveIntoFolder: (itemId: ID, target: FolderDropTarget) => Promise<boolean>;
  /**
   * Takes an image file out of a folder item and puts it on the desk, at `at`
   * or beside the folder. Other files stay put, with a notice saying why.
   */
  moveOutOfFolder: (folderItemId: ID, entryId: ID, at?: Point) => Promise<boolean>;
  /** Tucks a desk item into a desk folder (collection item). */
  moveIntoCollection: (itemId: ID, collectionId: ID) => boolean;
  /** Puts an item from a desk folder back on the desk, at `at` or beside the desk folder. */
  takeOutOfCollection: (itemId: ID, at?: Point) => void;
  /** A short confirmation to show, e.g. after filing an image. */
  notice: string | null;
  clearNotice: () => void;
}

/** Keeps an item on the desk, and clear of the toolbar along the desk's left edge. */
export function clampToDesk(item: Pick<DeskItem, 'kind'>, x: number, y: number): Point {
  const width = widthOf(item);
  return {
    x: Math.round(Math.min(Math.max(desk.toolbarGutter, x), desk.width - width)),
    y: Math.round(Math.min(Math.max(0, y), desk.height - 80)),
  };
}

/** The nearest grid point (the desk's dots) to a position. */
export function snapToGrid(p: Point): Point {
  const s = desk.dotSpacing;
  const snap = (n: number) => Math.round((n - s / 2) / s) * s + s / 2;
  return { x: snap(p.x), y: snap(p.y) };
}

/** Where an item lands: snapped to the grid when that is on, then kept on the desk. */
export function placeOnDesk(item: Pick<DeskItem, 'kind'>, x: number, y: number, snap: boolean): Point {
  const p = snap ? snapToGrid({ x, y }) : { x, y };
  return clampToDesk(item, p.x, p.y);
}

/** A small random tilt for stickies and images, so the desk does not look like a grid. */
export function tiltFor(kind: DeskItem['kind']): number {
  if (kind !== 'sticky' && kind !== 'image') return 0;
  return Math.round((Math.random() * 4 - 2) * 10) / 10;
}

export function useDesk(ideaId: ID): UseDesk {
  const api = useDataApi();
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [items, setItems] = useState<DeskItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastRemoved, setLastRemoved] = useState<DeskItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Latest items, for callbacks that must not re-create on every change.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const timers = useRef(new Map<ID, ReturnType<typeof setTimeout>>());
  const pendingPatches = useRef(new Map<ID, DeskItemPatch>());

  const reload = useCallback(() => {
    let cancelled = false;
    setStatus('loading');
    setError(null);
    api
      .listItems(ideaId)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setStatus('ready');
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [api, ideaId]);

  useEffect(() => {
    setLastRemoved(null);
    return reload();
  }, [reload]);

  // Save anything still waiting when the desk closes.
  useEffect(() => {
    const t = timers.current;
    const patches = pendingPatches.current;
    return () => {
      t.forEach(clearTimeout);
      patches.forEach((patch, id) => void api.updateItem(ideaId, id, patch).catch(() => undefined));
      t.clear();
      patches.clear();
    };
  }, [api, ideaId]);

  const fail = useCallback(
    (err: unknown) => {
      if (err instanceof ApiRequestError && err.code === 'conflict') {
        // Someone (or another tab) changed it first: show what is saved now rather than overwrite it.
        setSaveError('Something on this desk was changed elsewhere, so the latest version is shown. Please redo your last change.');
        reload();
        return;
      }
      setSaveError(err instanceof Error ? err.message : 'Could not save your change.');
    },
    [reload],
  );

  const persist = useCallback(
    (id: ID) => {
      const patch = pendingPatches.current.get(id);
      pendingPatches.current.delete(id);
      timers.current.delete(id);
      if (patch) api.updateItem(ideaId, id, patch).catch(fail);
    },
    [api, ideaId, fail],
  );

  const updateItem = useCallback(
    (id: ID, patch: DeskItemPatch, options?: { debounce?: boolean }) => {
      setItems((list) => list.map((i) => (i.id === id ? ({ ...i, ...patch } as DeskItem) : i)));
      pendingPatches.current.set(id, { ...pendingPatches.current.get(id), ...patch } as DeskItemPatch);
      const existing = timers.current.get(id);
      if (existing) clearTimeout(existing);
      if (options?.debounce) {
        timers.current.set(
          id,
          setTimeout(() => persist(id), SAVE_DELAY),
        );
      } else {
        persist(id);
      }
    },
    [persist],
  );

  const addItem = useCallback(
    async (input: NewDeskItem, at?: Point) => {
      const pos = clampToDesk(input, at?.x ?? input.x ?? 120, at?.y ?? input.y ?? 120);
      try {
        const item = await api.createItem(ideaId, { rotation: tiltFor(input.kind), ...input, ...pos });
        setItems((list) => [...list, item]);
        return item;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    [api, ideaId, fail],
  );

  const moveItem = useCallback(
    (id: ID, x: number, y: number) => {
      const item = itemsRef.current.find((i) => i.id === id);
      if (!item) return;
      updateItem(id, clampToDesk(item, x, y));
    },
    [updateItem],
  );

  const bringToFront = useCallback(
    (id: ID) => {
      const list = itemsRef.current;
      const top = list.reduce((max, i) => Math.max(max, i.z), 0);
      const item = list.find((i) => i.id === id);
      if (item && item.z < top) updateItem(id, { z: top + 1 });
    },
    [updateItem],
  );

  const removeItem = useCallback(
    (id: ID) => {
      const item = itemsRef.current.find((i) => i.id === id);
      if (!item) return;
      const t = timers.current.get(id);
      if (t) clearTimeout(t);
      timers.current.delete(id);
      pendingPatches.current.delete(id);
      // A deleted desk folder puts what it held back on the desk, fanned out where it stood.
      if (item.kind === 'collection') {
        const moves = contentsOf(itemsRef.current, id).map((c, n) => ({ id: c.id, ...clampToDesk(c, item.x + n * 32, item.y + n * 32) }));
        const byId = new Map(moves.map((m) => [m.id, m]));
        setItems((list) => list.map((i) => (byId.has(i.id) ? ({ ...i, ...byId.get(i.id)!, containerId: undefined } as DeskItem) : i)));
        for (const m of moves) api.updateItem(ideaId, m.id, { x: m.x, y: m.y, containerId: undefined }).catch(fail);
      }
      setItems((list) => list.filter((i) => i.id !== id));
      setLastRemoved(item);
      api.deleteItem(ideaId, id).catch(fail);
    },
    [api, ideaId, fail],
  );

  const undoRemove = useCallback(() => {
    if (!lastRemoved) return;
    const item = lastRemoved;
    setLastRemoved(null);
    setItems((list) => [...list, item]);
    api.restoreItem(item).catch(fail);
  }, [api, lastRemoved, fail]);

  const keepItem = useCallback((id: ID) => updateItem(id, { pending: false, reason: undefined }), [updateItem]);

  const discardItem = useCallback(
    (id: ID) => {
      setItems((list) => list.filter((i) => i.id !== id));
      api.deleteItem(ideaId, id).catch(fail);
    },
    [api, ideaId, fail],
  );

  const fetchAdded = useCallback(
    async (ids: ID[]) => {
      if (!ids.length) return;
      const wanted = new Set(ids);
      const fresh = (await api.listItems(ideaId)).filter((i) => wanted.has(i.id));
      setItems((current) => {
        const have = new Set(current.map((i) => i.id));
        const added = fresh.filter((i) => !have.has(i.id));
        return added.length ? [...current, ...added] : current;
      });
    },
    [api, ideaId],
  );

  const addSuggestions = useCallback(
    async (inputs: NewDeskItem[], at: Point) => {
      let offset = 0;
      for (const input of inputs) {
        await addItem(
          { ...input, createdBy: 'assistant', pending: true },
          { x: at.x + offset, y: at.y + offset },
        );
        offset += 32;
      }
    },
    [addItem],
  );

  const addImage = useCallback(
    async (file: Blob, at: Point) => {
      try {
        const image = await prepareImage(file);
        return await addItem({ kind: 'image', ...image, alt: 'Pasted image', caption: '' }, at);
      } catch (err) {
        fail(err);
        return null;
      }
    },
    [addItem, fail],
  );

  const applyMoves = useCallback(
    (moves: AssistantMove[]) => {
      const byId = new Map(moves.map((m) => [m.id, m]));
      setItems((list) => list.map((i) => (byId.has(i.id) ? { ...i, x: byId.get(i.id)!.x, y: byId.get(i.id)!.y } : i)));
      api.moveItems(ideaId, moves).catch(fail);
    },
    [api, ideaId, fail],
  );

  const moveIntoFolder = useCallback(
    async (itemId: ID, target: FolderDropTarget) => {
      const item = itemsRef.current.find((i) => i.id === itemId);
      const folder = itemsRef.current.find((i) => i.id === target.folderItemId);
      if (!item || !canFileIntoFolder(item) || folder?.kind !== 'folder') return false;
      try {
        const blob = await (await fetch(item.src)).blob();
        const blobKey = await putFile(blob);
        const name = imageFileName(item, blob.type);
        // Build on the folder as it is now: it may have changed while the file was being stored.
        const latest = itemsRef.current.find((i) => i.id === folder.id);
        if (latest?.kind !== 'folder') return false;
        const parentId = target.parentId && latest.entries.some((e) => e.id === target.parentId && e.type === 'folder') ? target.parentId : null;
        updateItem(folder.id, { entries: addFile(latest.entries, parentId, { name, size: blob.size, mime: blob.type, blobKey }) });
        setItems((list) => list.filter((i) => i.id !== itemId));
        await api.deleteItem(ideaId, itemId);
        const where = parentId ? latest.entries.find((e) => e.id === parentId)?.name : latest.title || 'the folder';
        setNotice(`Moved ${name} into ${where}.`);
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
    [api, ideaId, updateItem, fail],
  );

  const moveOutOfFolder = useCallback(
    async (folderItemId: ID, entryId: ID, at?: Point) => {
      const folder = itemsRef.current.find((i) => i.id === folderItemId);
      if (folder?.kind !== 'folder') return false;
      const entry = folder.entries.find((e) => e.id === entryId);
      if (!entry || entry.type !== 'file') return false;
      if (!canPlaceOnDesk(entry) || !entry.blobKey) {
        setNotice(`Only images can go on the desk for now. Download “${entry.name}” instead.`);
        return false;
      }
      try {
        const blob = await getFile(entry.blobKey);
        if (!blob) throw new Error(`“${entry.name}” is no longer stored in this browser.`);
        const image = await prepareImage(blob);
        const label = stripExtension(entry.name);
        const spot = at ?? { x: folder.x + widthOf(folder) + 24, y: folder.y };
        const added = await addItem({ kind: 'image', ...image, alt: label, caption: label }, spot);
        if (!added) return false;
        // Take it out of the folder as it is now, which may have changed meanwhile.
        const latest = itemsRef.current.find((i) => i.id === folderItemId);
        if (latest?.kind === 'folder') {
          updateItem(folderItemId, { entries: removeEntry(latest.entries, entryId).entries });
        }
        deleteFiles([entry.blobKey]).catch(() => undefined);
        setNotice(`Moved ${entry.name} onto the desk.`);
        return true;
      } catch (err) {
        fail(err);
        return false;
      }
    },
    [addItem, updateItem, fail],
  );

  const moveIntoCollection = useCallback(
    (itemId: ID, collectionId: ID) => {
      const item = itemsRef.current.find((i) => i.id === itemId);
      const collection = itemsRef.current.find((i) => i.id === collectionId);
      if (!item || collection?.kind !== 'collection' || item.id === collectionId || !canGoInCollection(item)) return false;
      if (item.containerId === collectionId) return true;
      const top = itemsRef.current.reduce((max, i) => Math.max(max, i.z), 0);
      updateItem(itemId, { containerId: collectionId, z: top + 1 });
      setNotice(`Put ${itemLabel(item)} in ${collection.title || 'the desk folder'}.`);
      return true;
    },
    [updateItem],
  );

  const takeOutOfCollection = useCallback(
    (itemId: ID, at?: Point) => {
      const item = itemsRef.current.find((i) => i.id === itemId);
      if (!item?.containerId) return;
      const collection = itemsRef.current.find((i) => i.id === item.containerId);
      const width = collection ? (findKind(collection.kind)?.frame?.(collection as never)?.width ?? widthOf(collection)) : 0;
      const spot = at ?? (collection ? { x: collection.x + width + 24, y: collection.y } : { x: item.x, y: item.y });
      const top = itemsRef.current.reduce((max, i) => Math.max(max, i.z), 0);
      updateItem(itemId, { containerId: undefined, ...clampToDesk(item, spot.x, spot.y), z: top + 1 });
    },
    [updateItem],
  );

  return {
    status,
    items,
    error,
    saveError,
    clearSaveError: useCallback(() => setSaveError(null), []),
    lastRemoved,
    reload,
    fetchAdded,
    addItem,
    updateItem,
    moveItem,
    bringToFront,
    removeItem,
    undoRemove,
    keepItem,
    discardItem,
    addSuggestions,
    addImage,
    applyMoves,
    moveIntoFolder,
    moveOutOfFolder,
    moveIntoCollection,
    takeOutOfCollection,
    notice,
    clearNotice: useCallback(() => setNotice(null), []),
  };
}
