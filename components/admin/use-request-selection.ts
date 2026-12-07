"use client";

import { useState } from "react";
import { isSelectable, keepSkipped, toggleAll, toggleOne } from "@/lib/account-requests/selection";

const NONE: ReadonlySet<string> = new Set();

/** Which Account requests are ticked. Only an Administrator (`enabled`) can tick any. */
export function useRequestSelection(visible: { id: string; status: string }[], enabled: boolean) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(NONE);
  const selected = enabled ? picked : NONE;
  const selectable = visible.filter(isSelectable);
  return {
    selected,
    selectableCount: selectable.length,
    allSelected: selectable.length > 0 && selectable.every((row) => selected.has(row.id)),
    toggle: (id: string) => setPicked((current) => toggleOne(current, id)),
    toggleAll: () => setPicked((current) => toggleAll(current, visible)),
    clear: () => setPicked(NONE),
    keepSkipped: (rows: { id: string; outcome: string }[]) => setPicked(keepSkipped(rows)),
  };
}
