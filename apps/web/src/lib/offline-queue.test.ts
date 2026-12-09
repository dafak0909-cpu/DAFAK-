import {describe,expect,it} from "vitest";
import {isRetryableOfflineError,offlineRetryDelay} from "./offline-queue";

describe("offline transaction retry policy",()=>{
  it("retries temporary network failures only",()=>{
    expect(isRetryableOfflineError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isRetryableOfflineError(new Error("Gateway 503 unavailable"))).toBe(true);
    expect(isRetryableOfflineError(new Error("Insufficient stock"))).toBe(false);
    expect(isRetryableOfflineError(new Error("Permission denied"))).toBe(false);
  });
  it("uses bounded exponential backoff",()=>{
    expect(offlineRetryDelay(0)).toBe(60_000);
    expect(offlineRetryDelay(1)).toBe(120_000);
    expect(offlineRetryDelay(3)).toBe(480_000);
    expect(offlineRetryDelay(20)).toBe(6*60*60*1000);
  });
});
