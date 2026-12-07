import { describe, expect, it } from "vitest";
import { isSelectable, keepSkipped, overLimit, selectableIds, toggleAll, toggleOne } from "./selection";

const rows = [{ id: "a", status: "new" }, { id: "b", status: "seen" }, { id: "c", status: "created" }, { id: "d", status: "declined" }, { id: "e", status: "cancelled" }];

describe("request selection", () => {
  it("allows only New and Seen requests", () => {
    expect(rows.map(isSelectable)).toEqual([true, true, false, false, false]);
    expect(selectableIds(rows)).toEqual(["a", "b"]);
  });
  it("selects every selectable request in the filter, then clears just those", () => {
    const all = toggleAll(new Set(["other"]), rows);
    expect([...all].sort()).toEqual(["a", "b", "other"]);
    expect([...toggleAll(all, rows)]).toEqual(["other"]);
    expect([...toggleAll(new Set(["a"]), rows)].sort()).toEqual(["a", "b"]);
  });
  it("toggles one request", () => {
    expect([...toggleOne(new Set(), "a")]).toEqual(["a"]);
    expect([...toggleOne(new Set(["a"]), "a")]).toEqual([]);
  });
  it("keeps only skipped requests selected after a bulk create", () => {
    expect([...keepSkipped([{ id: "a", outcome: "created" }, { id: "b", outcome: "skipped" }])]).toEqual(["b"]);
  });
  it("flags more than 25", () => {
    expect(overLimit(new Set(Array.from({ length: 25 }, (_, i) => String(i))))).toBe(false);
    expect(overLimit(new Set(Array.from({ length: 26 }, (_, i) => String(i))))).toBe(true);
  });
});
