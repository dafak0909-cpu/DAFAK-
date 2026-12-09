type Snapshot<T> = { key: string; businessId: string; value: T; savedAt: number };
const DB_NAME = "dafak-offline-data-v1";
const STORE = "snapshots";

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
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ key: businessId + ":" + name, businessId, value, savedAt: Date.now() });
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
    request.onsuccess = () => { value = (request.result?.value as T | undefined) ?? null; };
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
