import { BULK_LIMIT } from "./bulk";

type Selectable = { id: string; status: string };

/** Only a New or Seen request can be picked: the others cannot change. */
export const isSelectable = (row: Selectable) => row.status === "new" || row.status === "seen";

export const selectableIds = (rows: Selectable[]) => rows.filter(isSelectable).map((row) => row.id);

/** The header checkbox: every selectable request in the current filter, or none when they are all picked already. */
export function toggleAll(selected: ReadonlySet<string>, rows: Selectable[]): Set<string> {
  const ids = selectableIds(rows);
  return ids.every((id) => selected.has(id)) ? new Set([...selected].filter((id) => !ids.includes(id))) : new Set([...selected, ...ids]);
}

export function toggleOne(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** After a bulk create: only the skipped requests stay selected, so a retry resends only them. */
export const keepSkipped = (rows: { id: string; outcome: string }[]) => new Set(rows.filter((row) => row.outcome === "skipped").map((row) => row.id));

export const overLimit = (selected: ReadonlySet<string>) => selected.size > BULK_LIMIT;
