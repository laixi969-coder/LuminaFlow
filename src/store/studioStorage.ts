import type { StateStorage } from "zustand/middleware";

export const studioStorageKey = "luminaflow-studio-v1";

// Small workspaces keep their original synchronous format. Larger snapshots are committed
// before publishing their pointer, so another tab always opens a complete revision.
const prefix = "lf-idb:";
let database: Promise<IDBDatabase> | undefined;
function openDb() {
  if (!database)
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("luminaflow-workspaces", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("snapshots");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    }).catch((error) => {
      database = undefined;
      throw error;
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
        storageFailed = false;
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
        // Retire the unpublished revision on replacement or a pointer-write failure.
        let retired: string | null = key;
        try {
          if (epoch !== latest) return;
          const previous = localStorage.getItem(name);
          localStorage.setItem(name, key);
          storageFailed = false;
          retired = previous;
        } finally {
          if (retired?.startsWith(prefix))
            db.transaction("snapshots", "readwrite").objectStore("snapshots").delete(retired);
        }
      })
      .catch(() => { if (epoch === latest) notifyFailure(); });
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
export async function flushStudioStorage() {
  let pending;
  do {
    pending = writing;
    await pending;
  } while (pending !== writing);
  if (storageFailed) throw new Error("无法保存工作区，请检查浏览器存储空间");
}
