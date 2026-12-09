import { createClient } from "./supabase/client";

export type OfflineOperation =
  | { kind: "sales_invoice"; businessId: string; customerId: string | null; invoiceNumber: string; items: Array<{ product_id: string; description: string; quantity: number; unit_price: number }>; paidAmount: number; notes: string | null }
  | { kind: "expense"; businessId: string; title: string; amount: number; notes: string | null }
  | { kind: "purchase"; businessId: string; supplierId: string; purchaseNumber: string; items: Array<{ product_id: string; quantity: number; unit_cost: number }>; paidAmount: number; notes: string | null }
  | { kind: "invoice_payment"; businessId: string; invoiceId: string; amount: number; method: string; reference: string | null }
  | { kind: "supplier_payment"; businessId: string; purchaseId: string; amount: number; method: string; reference: string | null };

export type QueuedOperation = {
  id: string;
  requestId: string;
  userId: string;
  operation: OfflineOperation;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  status: "pending" | "syncing" | "failed";
  lastError: string | null;
};

const DB_NAME = "dafak-offline-outbox-v2";
const STORE = "operations";
const MAX_ATTEMPTS = 8;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
        store.createIndex("status", "status");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    let result: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => { db.close(); reject(request.error); };
    tx.oncomplete = () => { db.close(); resolve(result!); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Offline queue transaction aborted")); };
  }));
}

export async function enqueueOfflineOperation(operation: OfflineOperation): Promise<QueuedOperation> {
  const auth = await createClient().auth.getSession();
  if (auth.error) throw auth.error;
  if (!auth.data.session?.user) throw new Error("سجّل الدخول قبل حفظ عملية للعمل دون اتصال.");
  const now = Date.now();
  const row: QueuedOperation = {
    id: crypto.randomUUID(), requestId: crypto.randomUUID(), userId: auth.data.session.user.id, operation,
    createdAt: now, attempts: 0, nextAttemptAt: now, status: "pending", lastError: null,
  };
  await transact("readwrite", store => store.add(row));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("dafak:queue-change"));
  return row;
}

export async function listOfflineOperations(userId?: string): Promise<QueuedOperation[]> {
  const rows = await transact<QueuedOperation[]>("readonly", store => store.getAll());
  return rows.filter(row => !userId || row.userId === userId).sort((a, b) => a.createdAt - b.createdAt);
}

async function updateRow(row: QueuedOperation): Promise<void> {
  await transact("readwrite", store => store.put(row));
}
async function deleteRow(id: string): Promise<void> {
  await transact("readwrite", store => store.delete(id));
}
export function isRetryableOfflineError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /network|fetch|timeout|temporar|connection|offline|502|503|504/i.test(message);
}

export function offlineRetryDelay(attempt: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, Math.floor(attempt)), 6 * 60 * 60 * 1000);
}

async function execute(operation: OfflineOperation, requestId: string): Promise<void> {
  const db = createClient();
  let result: { error: { message: string } | null } = { error: null };
  switch (operation.kind) {
    case "sales_invoice":
      result = await db.rpc("create_sales_invoice_idempotent", {
        p_request_id: requestId, p_business_id: operation.businessId, p_customer_id: operation.customerId,
        p_invoice_number: operation.invoiceNumber, p_items: operation.items,
        p_paid_amount: operation.paidAmount, p_notes: operation.notes,
      });
      break;
    case "expense":
      result = await db.rpc("register_expense_idempotent", {
        p_request_id: requestId, p_business_id: operation.businessId, p_title: operation.title,
        p_amount: operation.amount, p_notes: operation.notes,
      });
      break;
    case "purchase":
      result = await db.rpc("create_purchase_idempotent", {
        p_request_id: requestId, p_business_id: operation.businessId, p_supplier_id: operation.supplierId,
        p_purchase_number: operation.purchaseNumber, p_items: operation.items,
        p_paid_amount: operation.paidAmount, p_notes: operation.notes,
      });
      break;
    case "invoice_payment":
      result = await db.rpc("record_invoice_payment_idempotent", {
        p_request_id: requestId, p_business_id: operation.businessId, p_invoice_id: operation.invoiceId,
        p_amount: operation.amount, p_method: operation.method, p_reference: operation.reference,
      });
      break;
    case "supplier_payment":
      result = await db.rpc("record_supplier_payment_idempotent", {
        p_request_id: requestId, p_business_id: operation.businessId, p_purchase_id: operation.purchaseId,
        p_amount: operation.amount, p_method: operation.method, p_reference: operation.reference,
      });
      break;
  }
  if (result.error) throw new Error(result.error.message);
}

let flushing: Promise<{ synced: number; failed: number }> | null = null;
export function flushOfflineOperations(): Promise<{ synced: number; failed: number }> {
  if (flushing) return flushing;
  flushing = (async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return { synced: 0, failed: 0 };
    const auth = await createClient().auth.getSession();
    const userId = auth.data.session?.user.id;
    if (auth.error || !userId) return { synced: 0, failed: 0 };
    let synced = 0, failed = 0;
    for (const original of await listOfflineOperations(userId)) {
      if (original.status === "failed" || original.nextAttemptAt > Date.now()) continue;
      const row = { ...original, status: "syncing" as const };
      await updateRow(row);
      try {
        await execute(row.operation, row.requestId);
        await deleteRow(row.id);
        synced++;
      } catch (error) {
        const message = error instanceof Error ? error.message : "تعذرت مزامنة العملية";
        const attempts = row.attempts + 1;
        const retry = isRetryableOfflineError(error) && attempts < MAX_ATTEMPTS;
        await updateRow({ ...row, status: retry ? "pending" : "failed", attempts,
          nextAttemptAt: Date.now() + offlineRetryDelay(attempts), lastError: message });
        if (!retry) failed++;
      }
    }
    if (typeof window !== "undefined") window.dispatchEvent(new Event("dafak:queue-change"));
    return { synced, failed };
  })().finally(() => { flushing = null; });
  return flushing;
}
export async function retryFailedOfflineOperation(id: string): Promise<void> {
  const row = (await listOfflineOperations()).find(item => item.id === id);
  if (row) await updateRow({ ...row, status: "pending", attempts: 0, nextAttemptAt: Date.now(), lastError: null });
}
export async function recoverInterruptedOfflineOperations(): Promise<void> {
  for (const row of await listOfflineOperations()) {
    if (row.status === "syncing") await updateRow({ ...row, status: "pending", nextAttemptAt: Date.now() });
  }
}
