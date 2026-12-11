import { createClient } from "./supabase/client";

export type OfflineOperation =
  | { kind: "sales_invoice"; businessId: string; customerId: string | null; invoiceNumber: string; items: Array<{ product_id: string; description: string; quantity: number; unit_price: number }>; paidAmount: number; notes: string | null }
  | { kind: "expense"; businessId: string; title: string; amount: number; notes: string | null }
  | { kind: "purchase"; businessId: string; supplierId: string; purchaseNumber: string; items: Array<{ product_id: string; quantity: number; unit_cost: number }>; paidAmount: number; notes: string | null }
  | { kind: "invoice_payment"; businessId: string; invoiceId: string; amount: number; method: string; reference: string | null }
  | { kind: "supplier_payment"; businessId: string; purchaseId: string; amount: number; method: string; reference: string | null };


export function validateOfflineOperation(operation: OfflineOperation): void {
  const nonBlank = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
  const positive = (value: number) => Number.isFinite(value) && value > 0;
  const nonNegative = (value: number) => Number.isFinite(value) && value >= 0;
  const validLines = <T extends { product_id: string; quantity: number }>(
    items: T[],
    unitValue: (item: T) => number,
  ): number => {
    if (!Array.isArray(items) || items.length === 0) throw new Error("At least one valid item is required.");
    let total = 0;
    for (const item of items) {
      if (!item || !nonBlank(item.product_id) || !positive(item.quantity)) {
        throw new Error("Transaction items contain invalid product, quantity, or price values.");
      }
      const value = unitValue(item);
      if (!nonNegative(value)) throw new Error("Transaction items contain invalid product, quantity, or price values.");
      const lineTotal = item.quantity * value;
      if (!Number.isFinite(lineTotal) || !Number.isFinite(total + lineTotal)) {
        throw new Error("Transaction total is outside the supported numeric range.");
      }
      total += lineTotal;
    }
    return total;
  };
  if (!operation || !nonBlank(operation.businessId)) throw new Error("Business is required for an offline operation.");
  if (operation.kind === "expense") {
    if (!nonBlank(operation.title) || !positive(operation.amount)) throw new Error("Expense title and a positive amount are required.");
    return;
  }
  if (operation.kind === "sales_invoice") {
    if (!nonBlank(operation.invoiceNumber)) throw new Error("Invoice number is required.");
    const total = validLines(operation.items, item => item.unit_price);
    if (!nonNegative(operation.paidAmount) || operation.paidAmount > total) throw new Error("The paid amount must be between zero and the invoice total.");
    return;
  }
  if (operation.kind === "purchase") {
    if (!nonBlank(operation.supplierId) || !nonBlank(operation.purchaseNumber)) throw new Error("Supplier and purchase number are required.");
    const total = validLines(operation.items, item => item.unit_cost);
    if (!nonNegative(operation.paidAmount) || operation.paidAmount > total) throw new Error("The paid amount must be between zero and the purchase total.");
    return;
  }
  if (!positive(operation.amount)) throw new Error("Payment amount must be a positive number.");
  if (!nonBlank(operation.method)) throw new Error("Payment method is required.");
  if (operation.kind === "invoice_payment" && !nonBlank(operation.invoiceId)) throw new Error("Invoice is required.");
  if (operation.kind === "supplier_payment" && !nonBlank(operation.purchaseId)) throw new Error("Purchase is required.");
  if (operation.kind !== "invoice_payment" && operation.kind !== "supplier_payment") {
    throw new Error("Unsupported offline operation.");
  }
}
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
export const MAX_QUEUED_OPERATIONS = 100;
export const MAX_OFFLINE_OPERATION_BYTES = 512 * 1024;
export const MAX_OFFLINE_QUEUE_BYTES = 10 * 1024 * 1024;

export function validateOfflineQueueCapacity(currentCount: number, operation: OfflineOperation, currentBytes = 0): void {
  if (!Number.isInteger(currentCount) || currentCount < 0 || !Number.isFinite(currentBytes) || currentBytes < 0) throw new Error("Invalid offline queue size.");
  const size = new TextEncoder().encode(JSON.stringify(operation)).byteLength;
  if (size > MAX_OFFLINE_OPERATION_BYTES) {
    throw new Error("حجم العملية كبير جداً للحفظ دون اتصال. قلّل عدد الأصناف أو الملاحظات.");
  }
  if (currentCount >= MAX_QUEUED_OPERATIONS) {
    throw new Error("وصلت قائمة العمليات دون اتصال إلى 100 عملية. اتصل بالإنترنت لمزامنتها قبل إضافة عمليات جديدة.");
  }
  if (currentBytes + size > MAX_OFFLINE_QUEUE_BYTES) {
    throw new Error("وصلت مساحة العمليات غير المتصلة إلى 10 ميجابايت. اتصل بالإنترنت لمزامنتها قبل إضافة عمليات جديدة.");
  }
}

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
  validateOfflineOperation(operation);
  const auth = await createClient().auth.getSession();
  if (auth.error) throw auth.error;
  if (!auth.data.session?.user) throw new Error("سجّل الدخول قبل حفظ عملية للعمل دون اتصال.");
  const now = Date.now();
  const row: QueuedOperation = {
    id: crypto.randomUUID(), requestId: crypto.randomUUID(), userId: auth.data.session.user.id, operation,
    createdAt: now, attempts: 0, nextAttemptAt: now, status: "pending", lastError: null,
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    let validationError: Error | null = null;
    const existing = store.getAll();
    existing.onsuccess = () => {
      try {
        const rows = existing.result as QueuedOperation[];
        const encoder = new TextEncoder();
        const currentBytes = rows.reduce((total, item) => total + encoder.encode(JSON.stringify(item.operation)).byteLength, 0);
        validateOfflineQueueCapacity(rows.length, operation, currentBytes);
        store.add(row);
      } catch (error) {
        validationError = error instanceof Error ? error : new Error("تعذر حفظ العملية دون اتصال");
      }
    };
    existing.onerror = () => { validationError = existing.error instanceof Error ? existing.error : new Error("تعذر فحص قائمة العمليات"); };
    tx.oncomplete = () => { db.close(); validationError ? reject(validationError) : resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error ?? validationError ?? new Error("Offline queue transaction failed")); };
    tx.onabort = () => { db.close(); reject(tx.error ?? validationError ?? new Error("Offline queue transaction aborted")); };
  });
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
  const status = error && typeof error === "object" && "status" in error
    ? Number((error as { status?: unknown }).status)
    : Number.NaN;
  return (Number.isInteger(status) && (status === 408 || status === 425 || status === 429 || status >= 500 && status <= 599))
    || /network|fetch|load failed|timeout|temporar|connection|offline|\\b(?:408|425|429|5[0-9]{2})\\b|econnreset|dns/i.test(message);
}

export function offlineRetryDelay(attempt: number): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  return Math.min(60_000 * 2 ** safeAttempt, 6 * 60 * 60 * 1000);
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
          nextAttemptAt: Date.now() + offlineRetryDelay(attempts - 1), lastError: message });
        if (!retry) failed++;
      }
    }
    if (typeof window !== "undefined") window.dispatchEvent(new Event("dafak:queue-change"));
    return { synced, failed };
  })().finally(() => { flushing = null; });
  return flushing;
}
export async function retryFailedOfflineOperation(id: string): Promise<void> {
  const auth = await createClient().auth.getSession();
  if (auth.error) throw auth.error;
  const userId = auth.data.session?.user.id;
  if (!userId) throw new Error("سجّل الدخول لإعادة محاولة العملية.");
  const row = (await listOfflineOperations(userId)).find(item => item.id === id);
  if (row?.status === "failed") {
    await updateRow({ ...row, status: "pending", attempts: 0, nextAttemptAt: Date.now(), lastError: null });
    if (typeof window !== "undefined") window.dispatchEvent(new Event("dafak:queue-change"));
  }
}
export async function recoverInterruptedOfflineOperations(userId: string): Promise<void> {
  if (!userId.trim()) return;
  for (const row of await listOfflineOperations(userId)) {
    if (row.status === "syncing") await updateRow({ ...row, status: "pending", nextAttemptAt: Date.now() });
  }
}
