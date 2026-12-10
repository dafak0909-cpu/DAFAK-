import { describe, expect, it } from "vitest";
import {
  isOfflineSnapshotFresh,
  isOfflineSnapshotWithinSizeLimit,
  selectOfflineSnapshotsToKeep,
} from "./offline-cache";

describe("offline snapshot retention policy", () => {
  const now = 2_000_000_000_000;
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;

  it("accepts fresh snapshots and rejects expired, future, or invalid timestamps", () => {
    expect(isOfflineSnapshotFresh(now, now)).toBe(true);
    expect(isOfflineSnapshotFresh(now - thirtyDays, now)).toBe(true);
    expect(isOfflineSnapshotFresh(now - thirtyDays - 1, now)).toBe(false);
    expect(isOfflineSnapshotFresh(now + 1, now)).toBe(false);
    expect(isOfflineSnapshotFresh(Number.NaN, now)).toBe(false);
  });

  it("keeps only the 11 newest fresh snapshots besides the snapshot being replaced", () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({
      key: `business:snapshot-${i}`,
      savedAt: now - i * 1000,
    }));
    rows.push({ key: "business:expired", savedAt: now - thirtyDays - 1 });
    rows.push({ key: "business:current", savedAt: now });
    const kept = selectOfflineSnapshotsToKeep(rows, "business:current", now);
    expect(kept).toHaveLength(11);
    expect(kept[0].key).toBe("business:snapshot-0");
    expect(kept.some(row => row.key === "business:expired")).toBe(false);
    expect(kept.some(row => row.key === "business:current")).toBe(false);
  });

  it("measures snapshot size in UTF-8 bytes, not JavaScript characters", () => {
    expect(isOfflineSnapshotWithinSizeLimit("ع")).toBe(true);
    expect(isOfflineSnapshotWithinSizeLimit("x".repeat(1024 * 1024))).toBe(true);
    expect(isOfflineSnapshotWithinSizeLimit("x".repeat(1024 * 1024 + 1))).toBe(false);
  });
});
