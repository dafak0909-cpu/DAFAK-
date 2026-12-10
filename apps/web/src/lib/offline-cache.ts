type Snapshot<T> = { key: string; businessId: string; value: T; savedAt: number };
const DB_NAME = "dafak-offline-data-v1";
const STORE = "snapshots";
const MAX_SNAPSHOT_BYTES = 1024 * 1024;
const MAX_SNAPSHOTS = 12;
const SNAPSHOT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function isOfflineSnapshotFresh(savedAt: number, now = Date.now()): boolean {
  return Number.isFinite(savedAt) && Number.isFinite(now) && savedAt <= now && savedAt >= now - SNAPSHOT_TTL_MS;
}

export function isOfflineSnapshotWithinSizeLimit(serialized: string): boolean {
  return new TextEncoder().encode(serialized).byteLength <= MAX_SNAPSHOT_BYTES;
}

export function selectOfflineSnapshotsToKeep<T extends { key: string; savedAt: number }>(
  snapshots: T[],
  currentKey: string,
  now = Date.now(),
): T[] {
  return snapshots
    .filter(item => item.key !== currentKey && isOfflineSnapshotFresh(item.savedAt, now))
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_SNAPSHOTS - 1);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function saveOfflineSnapshot<T>(businessId: string, name: string, value: T): Promise<void> {
  const serialized = JSON.stringify(value);
  if (serialized === undefined || !isOfflineSnapshotWithinSizeLimit(serialized)) return;
  const now = Date.now();
  const key = businessId + ":" + name;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const all = store.getAll();
    all.onsuccess = () => {
      const snapshots = selectOfflineSnapshotsToKeep(all.result as Snapshot<unknown>[], key, now);
      const keep = snapshots;
      for (const stale of (all.result as Snapshot<unknown>[])) {
        if (stale.key !== key && !keep.some(item => item.key === stale.key)) store.delete(stale.key);
      }
      store.put({ key, businessId, value, savedAt: now } satisfies Snapshot<T>);
    };
    all.onerror = () => { db.close(); reject(all.error); };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Offline snapshot transaction aborted")); };
  });
}
export async function readOfflineSnapshot<T>(businessId: string, name: string): Promise<T | null> {
  const db = await openDb();
  return new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(businessId + ":" + name);
    let value: T | null = null;
    request.onsuccess = () => {
      const snapshot = request.result as Snapshot<T> | undefined;
      value = snapshot && isOfflineSnapshotFresh(snapshot.savedAt) ? snapshot.value : null;
    };
    request.onerror = () => { db.close(); reject(request.error); };
    tx.oncomplete = () => { db.close(); resolve(value); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Offline snapshot read aborted")); };
  });
}


export async function fetchWithOfflineSnapshot<T>(
  businessId: string,
  name: string,
  fetcher: () => Promise<T>,
): Promise<{ data: T; fromCache: boolean }> {
  let data: T;
  try {
    data = await fetcher();
  } catch (error) {
    const cached = await readOfflineSnapshot<T>(businessId, name).catch(() => null);
    if (cached !== null) return { data: cached, fromCache: true };
    throw error;
  }
  await saveOfflineSnapshot(businessId, name, data).catch(() => undefined);
  return { data, fromCache: false };
}


export async function fetchBusinessIdWithOfflineFallback(
  userId: string,
  fetcher: () => Promise<string | null>,
): Promise<{ businessId: string | null; fromCache: boolean }> {
  try {
    const businessId = await fetcher();
    await saveOfflineSnapshot(userId, "business-membership", businessId).catch(() => undefined);
    return { businessId, fromCache: false };
  } catch (error) {
    const cached = await readOfflineSnapshot<string | null>(userId, "business-membership").catch(() => null);
    if (cached !== null) return { businessId: cached, fromCache: true };
    throw error;
  }
}
