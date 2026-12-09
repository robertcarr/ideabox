/**
 * File contents for folder items, kept in the browser's IndexedDB.
 *
 * Desk items only store metadata and a `blobKey`. In production this module
 * becomes uploads to S3 (via presigned URLs) and the key becomes an S3 key.
 */
import { newId } from './api';

const DB_NAME = 'ideaboard-files';
const STORE = 'blobs';

/** Largest file a person can upload in the prototype. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('This browser cannot store files.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open file storage.'));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = work(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = () => reject(tx.error ?? new Error('File storage failed.'));
        tx.onabort = () =>
          reject(tx.error?.name === 'QuotaExceededError' ? new Error('Browser storage is full. Delete some files and try again.') : (tx.error ?? new Error('File storage failed.')));
      }),
  );
}

export async function putFile(blob: Blob): Promise<string> {
  if (blob.size > MAX_FILE_BYTES) throw new Error(`Files can be up to ${MAX_FILE_BYTES / 1024 / 1024} MB in this prototype.`);
  const key = newId('blob');
  await run('readwrite', (s) => s.put(blob, key));
  return key;
}

export async function getFile(key: string): Promise<Blob | null> {
  return ((await run<Blob>('readonly', (s) => s.get(key))) as Blob | undefined) ?? null;
}

export async function deleteFiles(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await run('readwrite', (s) => {
    keys.forEach((k) => s.delete(k));
  });
}

/** Deletes stored files that no item refers to any more (e.g. from deleted folders). */
export async function collectGarbage(keep: Set<string>): Promise<number> {
  const keys = ((await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) ?? []) as string[];
  const orphans = keys.filter((k) => !keep.has(k));
  await deleteFiles(orphans);
  return orphans.length;
}

/** Saves a blob to the person's computer under its name. */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const sizeFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${sizeFmt.format(bytes / 1024)} KB`;
  return `${sizeFmt.format(bytes / 1024 / 1024)} MB`;
}
