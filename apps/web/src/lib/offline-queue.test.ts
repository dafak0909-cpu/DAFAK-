import {describe,expect,it} from "vitest";
import {isRetryableOfflineError,offlineRetryDelay,validateOfflineOperation,validateOfflineQueueCapacity,MAX_QUEUED_OPERATIONS,MAX_OFFLINE_OPERATION_BYTES,MAX_OFFLINE_QUEUE_BYTES,type OfflineOperation} from "./offline-queue";

describe("offline transaction retry policy",()=>{
  it("retries temporary network failures only",()=>{
    expect(isRetryableOfflineError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isRetryableOfflineError(new Error("Gateway 503 unavailable"))).toBe(true);
    expect(isRetryableOfflineError(new Error("Server returned 500"))).toBe(true);
    expect(isRetryableOfflineError(new Error("Rate limited: 429"))).toBe(true);
    expect(isRetryableOfflineError({ status: 408, message: "Request timeout" })).toBe(true);
    expect(isRetryableOfflineError({ status: 429, message: "Too many requests" })).toBe(true);
    expect(isRetryableOfflineError({ status: 503, message: "Unavailable" })).toBe(true);
    expect(isRetryableOfflineError({ status: "503", message: "Unavailable" })).toBe(true);
    expect(isRetryableOfflineError(new Error("Invoice number 5000 is invalid"))).toBe(false);
    expect(isRetryableOfflineError({ status: 400, message: "Bad request" })).toBe(false);
    expect(isRetryableOfflineError(new Error("Load failed"))).toBe(true);
    expect(isRetryableOfflineError(new Error("Network request failed"))).toBe(true);
    expect(isRetryableOfflineError(new Error("Insufficient stock"))).toBe(false);
    expect(isRetryableOfflineError(new Error("Permission denied"))).toBe(false);
  });
  it("uses bounded exponential backoff",()=>{
    expect(offlineRetryDelay(0)).toBe(60_000);
    expect(offlineRetryDelay(1)).toBe(120_000);
    expect(offlineRetryDelay(3)).toBe(480_000);
    expect(offlineRetryDelay(20)).toBe(6*60*60*1000);
    expect(offlineRetryDelay(-4)).toBe(60_000);
    expect(offlineRetryDelay(Number.NaN)).toBe(60_000);
    expect(offlineRetryDelay(Number.POSITIVE_INFINITY)).toBe(60_000);
  });
});

describe("offline operation validation", () => {
  const validSale: Extract<OfflineOperation, { kind: "sales_invoice" }> = {
    kind: "sales_invoice", businessId: "business-1", customerId: null, invoiceNumber: "INV-1",
    items: [{ product_id: "product-1", description: "Item", quantity: 2, unit_price: 5 }],
    paidAmount: 5, notes: null,
  };
  it("accepts a valid partially paid sales invoice", () => {
    expect(() => validateOfflineOperation(validSale)).not.toThrow();
  });
  it("rejects empty or invalid invoice lines and overpayment", () => {
    expect(() => validateOfflineOperation({ ...validSale, items: [] })).toThrow();
    expect(() => validateOfflineOperation({ ...validSale, items: [{ ...validSale.items[0], quantity: 0 }] })).toThrow();
    expect(() => validateOfflineOperation({ ...validSale, paidAmount: 11 })).toThrow();
  });
  it("rejects malformed expenses and payments", () => {
    expect(() => validateOfflineOperation({ kind: "expense", businessId: "b", title: " ", amount: 3, notes: null })).toThrow();
    expect(() => validateOfflineOperation({ kind: "invoice_payment", businessId: "b", invoiceId: "i", amount: 0, method: "cash", reference: null })).toThrow();
    expect(() => validateOfflineOperation({ kind: "invoice_payment", businessId: "b", invoiceId: "i", amount: 2, method: " ", reference: null })).toThrow();
    expect(() => validateOfflineOperation({ kind: "supplier_payment", businessId: "b", purchaseId: "p", amount: 2, method: "", reference: null })).toThrow();
  });
  it("rejects non-finite amounts and totals that overflow", () => {
    expect(() => validateOfflineOperation({ ...validSale, paidAmount: Number.NaN })).toThrow();
    expect(() => validateOfflineOperation({ ...validSale, items: [{ ...validSale.items[0], unit_price: Number.POSITIVE_INFINITY }] })).toThrow();
    expect(() => validateOfflineOperation({ ...validSale, items: [{ ...validSale.items[0], quantity: Number.MAX_VALUE, unit_price: 2 }] })).toThrow();
    expect(() => validateOfflineOperation({ kind: "expense", businessId: "b", title: "Rent", amount: Number.POSITIVE_INFINITY, notes: null })).toThrow();
  });
  it("rejects whitespace-only business and transaction identifiers", () => {
    expect(() => validateOfflineOperation({ ...validSale, businessId: "  " })).toThrow();
    expect(() => validateOfflineOperation({ ...validSale, invoiceNumber: "  " })).toThrow();
    expect(() => validateOfflineOperation({ kind: "purchase", businessId: "b", supplierId: " ", purchaseNumber: "P-1",
      items: [{ product_id: "p", quantity: 1, unit_cost: 2 }], paidAmount: 0, notes: null })).toThrow();
  });
  it("validates purchase totals and supplier identity", () => {
    const purchase: OfflineOperation = { kind: "purchase", businessId: "b", supplierId: "s", purchaseNumber: "P-1",
      items: [{ product_id: "p", quantity: 2, unit_cost: 4 }], paidAmount: 8, notes: null };
    expect(() => validateOfflineOperation(purchase)).not.toThrow();
    expect(() => validateOfflineOperation({ ...purchase, paidAmount: 9 })).toThrow();
    expect(() => validateOfflineOperation({ ...purchase, supplierId: "" })).toThrow();
  });
});

describe("offline storage limits", () => {
  const operation: OfflineOperation = {
    kind: "expense", businessId: "business-1", title: "Rent", amount: 20, notes: null,
  };
  it("accepts operations below the queue and payload limits", () => {
    expect(() => validateOfflineQueueCapacity(MAX_QUEUED_OPERATIONS - 1, operation)).not.toThrow();
  });
  it("refuses new financial operations rather than deleting unsynced work when the queue is full", () => {
    expect(() => validateOfflineQueueCapacity(MAX_QUEUED_OPERATIONS, operation)).toThrow(/100/);
  });
  it("rejects an oversized offline operation", () => {
    const oversized: OfflineOperation = { ...operation, notes: "x".repeat(MAX_OFFLINE_OPERATION_BYTES) };
    expect(() => validateOfflineQueueCapacity(0, oversized)).toThrow(/كبير/);
  });
  it("enforces the total outbox byte budget", () => {
    expect(() => validateOfflineQueueCapacity(1, operation, MAX_OFFLINE_QUEUE_BYTES)).toThrow(/10 ميجابايت/);
  });
});
