import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveDashboardDateRange } from "./date-range";

describe("resolveDashboardDateRange", () => {
  const now = new Date("2026-03-18T18:42:00.000Z");

  it("resolves all preset ranges using UTC calendar boundaries", () => {
    assert.deepEqual(
      [resolveDashboardDateRange("today", null, null, now).fromDate, resolveDashboardDateRange("today", null, null, now).toDate],
      ["2026-03-18", "2026-03-18"],
    );
    assert.deepEqual(
      [resolveDashboardDateRange("week", null, null, now).fromDate, resolveDashboardDateRange("week", null, null, now).toDate],
      ["2026-03-16", "2026-03-18"],
    );
    assert.deepEqual(
      [resolveDashboardDateRange("month", null, null, now).fromDate, resolveDashboardDateRange("month", null, null, now).toDate],
      ["2026-03-01", "2026-03-18"],
    );
    assert.deepEqual(
      [resolveDashboardDateRange("year", null, null, now).fromDate, resolveDashboardDateRange("year", null, null, now).toDate],
      ["2026-01-01", "2026-03-18"],
    );
  });

  it("includes both endpoints for a custom date range", () => {
    const range = resolveDashboardDateRange("custom", "2026-03-02", "2026-03-09", now);
    assert.deepEqual([range.fromDate, range.toDate], ["2026-03-02", "2026-03-09"]);
    assert.equal(range.toExclusive.toISOString(), "2026-03-10T00:00:00.000Z");
  });

  it("rejects invalid calendar dates and reversed ranges", () => {
    assert.throws(() => resolveDashboardDateRange("custom", "2026-02-30", "2026-03-09", now), RangeError);
    assert.throws(() => resolveDashboardDateRange("custom", "2026-03-10", "2026-03-09", now), RangeError);
  });

  it("parses calendar years below 100 without applying JavaScript's 1900 offset", () => {
    const range = resolveDashboardDateRange("custom", "0099-02-28", "0099-03-01", now);
    assert.deepEqual([range.fromDate, range.toDate], ["0099-02-28", "0099-03-01"]);
  });
});
