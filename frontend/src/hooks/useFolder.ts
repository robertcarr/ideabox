import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteFiles, downloadBlob, getFile, putFile } from '../lib/files';
import {
  addFile,
  addFolder,
  ancestorsOf,
  moveEntry,
  moveTargets,
  pathTo,
  removeEntry,
  renameEntry,
  toTreeItems,
  type FolderTreeNode,
  type ParentId,
} from '../lib/folders';
import type { DeskItemPatch, FolderEntry, FolderItem, ID } from '../lib/types';

type OnChange = (patch: DeskItemPatch, options?: { debounce?: boolean }) => void;

export interface UseFolder {
  /** The tree, nested, for the tree component. */
  items: FolderTreeNode[];
  /** Ids of open folders (controlled by the tree component). */
  expanded: ID[];
  setExpanded: (ids: ID[]) => void;
  selected: FolderEntry | null;
  /** Where new folders and uploads go: the selected folder, a selected file's folder, or the top level. */
  target: ParentId;
  targetPath: FolderEntry[];
  /** Files still uploading. */
  uploading: number;
  error: string | null;
  clearError: () => void;
  select: (id: ID | null) => void;
  createFolder: (name: string) => FolderEntry;
  /** Uploads into `into`, or the current target. */
  upload: (files: File[], into?: ParentId) => Promise<void>;
  rename: (id: ID, name: string) => void;
  targetsFor: (id: ID) => { id: ParentId; label: string }[];
  canMove: (id: ID, to: ParentId) => boolean;
  move: (id: ID, to: ParentId) => void;
  /** Removes the entry (and its contents). Returns how many entries went. */
  remove: (id: ID) => number;
  /** How many entries removing this one would delete, for the confirmation. */
  countInside: (id: ID) => number;
  download: (entry: FolderEntry) => Promise<void>;
}

export function useFolder(item: FolderItem, onChange: OnChange): UseFolder {
  const [expanded, setExpanded] = useState<ID[]>([]);
  const [selectedId, setSelectedId] = useState<ID | null>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Uploads finish one at a time, after newer edits may have landed; always build on the latest list.
  const entriesRef = useRef(item.entries);
  useEffect(() => {
    entriesRef.current = item.entries;
  }, [item.entries]);
  const commit = useCallback(
    (entries: FolderEntry[]) => {
      entriesRef.current = entries;
      onChange({ entries });
    },
    [onChange],
  );

  const selected = item.entries.find((e) => e.id === selectedId) ?? null;
  const target: ParentId = selected ? (selected.type === 'folder' ? selected.id : selected.parentId) : null;
  const targetPath = useMemo(() => pathTo(item.entries, target), [item.entries, target]);
  const items = useMemo(() => toTreeItems(item.entries), [item.entries]);

  /** Opens every folder down to `folderId`, so whatever was just put there is visible. */
  const reveal = useCallback((folderId: ParentId) => {
    const ids = ancestorsOf(entriesRef.current, folderId);
    if (ids.length) setExpanded((s) => Array.from(new Set([...s, ...ids])));
  }, []);

  const createFolder = useCallback(
    (name: string) => {
      const { entries, folder } = addFolder(entriesRef.current, target, name);
      commit(entries);
      reveal(target);
      setSelectedId(folder.id);
      return folder;
    },
    [commit, reveal, target],
  );

  const upload = useCallback(
    async (files: File[], into?: ParentId) => {
      const dest = into === undefined ? target : into;
      setError(null);
      setUploading((n) => n + files.length);
      reveal(dest);
      const failures: string[] = [];
      for (const file of files) {
        try {
          const blobKey = await putFile(file);
          commit(addFile(entriesRef.current, dest, { name: file.name, size: file.size, mime: file.type || 'application/octet-stream', blobKey }));
        } catch (err) {
          failures.push(`${file.name}: ${err instanceof Error ? err.message : 'upload failed'}`);
        } finally {
          setUploading((n) => n - 1);
        }
      }
      if (failures.length) setError(`Could not add ${failures.length === 1 ? 'a file' : `${failures.length} files`}. ${failures.join(' ')}`);
    },
    [commit, reveal, target],
  );

  const rename = useCallback((id: ID, name: string) => commit(renameEntry(entriesRef.current, id, name)), [commit]);

  const canMove = useCallback((id: ID, to: ParentId) => moveTargets(entriesRef.current, id).some((t) => t.id === to), []);

  const move = useCallback(
    (id: ID, to: ParentId) => {
      if (!canMove(id, to)) return;
      commit(moveEntry(entriesRef.current, id, to));
      reveal(to);
      setSelectedId(id);
    },
    [canMove, commit, reveal],
  );

  const targetsFor = useCallback((id: ID) => moveTargets(item.entries, id), [item.entries]);
  const countInside = useCallback((id: ID) => removeEntry(item.entries, id).count, [item.entries]);

  const remove = useCallback(
    (id: ID) => {
      const gone = entriesRef.current.find((e) => e.id === id);
      const result = removeEntry(entriesRef.current, id);
      commit(result.entries);
      // Select the folder it was in, so the keyboard user keeps their place.
      setSelectedId(gone?.parentId ?? null);
      deleteFiles(result.blobKeys).catch(() => undefined); // leftovers are swept up at the next start
      return result.count;
    },
    [commit],
  );

  const download = useCallback(async (entry: FolderEntry) => {
    if (!entry.blobKey) return;
    try {
      const blob = await getFile(entry.blobKey);
      if (!blob) throw new Error(`“${entry.name}” is no longer stored in this browser.`);
      downloadBlob(blob, entry.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the file.');
    }
  }, []);

  return {
    items,
    expanded,
    setExpanded,
    selected,
    target,
    targetPath,
    uploading,
    error,
    clearError: useCallback(() => setError(null), []),
    select: setSelectedId,
    createFolder,
    upload,
    rename,
    targetsFor,
    canMove,
    move,
    remove,
    countInside,
    download,
  };
}
