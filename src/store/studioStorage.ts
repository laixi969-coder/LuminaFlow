import type { StateStorage } from "zustand/middleware";

// Small workspaces keep their original synchronous format. Larger snapshots are committed
// before publishing their pointer, so another tab always opens a complete revision.
const prefix = "lf-idb:";
let database: Promise<IDBDatabase> | undefined;
function openDb() {
  if (!database)
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("luminaflow-workspaces", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("snapshots");
      req.onerror = () => {
        database = undefined;
        reject(req.error);
      };
      req.onsuccess = () => resolve(req.result);
    });
  return database;
}
async function readLarge(key: string) {
  const db = await openDb();
  return new Promise<string | null>((resolve, reject) => {
    const req = db.transaction("snapshots").objectStore("snapshots").get(key);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result ?? null);
  });
}
async function readPublishedSnapshot(
  name: string,
  pointer: string,
): Promise<string | null> {
  try {
    const snapshot = await readLarge(pointer);
    if (snapshot !== null) return snapshot;
    // Another tab may have committed and retired this revision between the two reads.
    const current = localStorage.getItem(name);
    if (current !== pointer)
      return current?.startsWith(prefix)
        ? readPublishedSnapshot(name, current)
        : current;
    throw new Error("本地工作区快照未找到");
  } catch (error) {
    notifyFailure();
    throw error;
  }
}

let latest = 0;
let writing: Promise<void> = Promise.resolve();
let storageFailed = false;
export const hasStudioStorageError = () => storageFailed;
function notifyFailure() {
  storageFailed = true;
  window.dispatchEvent(new Event("luminaflow-storage-error"));
}
export const studioStorage: StateStorage = {
  getItem(name) {
    const value = localStorage.getItem(name);
    return value?.startsWith(prefix)
      ? readPublishedSnapshot(name, value)
      : value;
  },
  setItem(name, value) {
    const epoch = ++latest;
    const before = localStorage.getItem(name);
    if (value.length < 1800000 && !before?.startsWith(prefix)) {
      try {
        localStorage.setItem(name, value);
        return;
      } catch {
        /* A full localStorage can still use IndexedDB. */
      }
    }
    writing = writing
      .catch(() => {})
      .then(async () => {
        if (epoch !== latest) return;
        const db = await openDb();
        const key = prefix + crypto.randomUUID();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("snapshots", "readwrite");
          tx.objectStore("snapshots").put(value, key);
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        });
        if (epoch !== latest) {
          db.transaction("snapshots", "readwrite")
            .objectStore("snapshots")
            .delete(key);
          return;
        }
        const previous = localStorage.getItem(name);
        localStorage.setItem(name, key);
        if (previous?.startsWith(prefix))
          db.transaction("snapshots", "readwrite")
            .objectStore("snapshots")
            .delete(previous);
      })
      .catch(notifyFailure);
    return writing;
  },
  removeItem(name) {
    ++latest;
    const old = localStorage.getItem(name);
    localStorage.removeItem(name);
    if (old?.startsWith(prefix))
      return openDb().then((db) => {
        db.transaction("snapshots", "readwrite")
          .objectStore("snapshots")
          .delete(old);
      });
  },
};
export function flushStudioStorage() {
  return writing;
}
