import type { Skip } from "@/lib/account-requests/bulk-skip";

export type ResultRow = { id: string; reference: string; personName: string } & (
  | { outcome: "created"; username: string }
  | { outcome: "declined" }
  | ({ outcome: "skipped" } & Skip)
);

const wording = (row: ResultRow) => row.outcome === "created" ? `Created · ${row.username}` : row.outcome === "declined" ? "Declined" : `Skipped · ${row.reason}`;

/** One row per request: Created, Declined or Skipped with its reason. */
export function BulkResultList({ rows }: { rows: ResultRow[] }) {
  return (
    <ul className="flex flex-col divide-y divide-table-divider text-sm">
      {rows.map((row) => (
        <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5" key={row.id}>
          <span className="font-semibold text-foreground">{row.personName}</span>
          <span className="text-xs text-on-surface-variant">{row.reference}</span>
          <span className={row.outcome === "skipped" ? "ml-auto text-badge-warning-foreground" : "ml-auto text-badge-success-foreground"}>{wording(row)}</span>
          {row.outcome === "skipped" && row.message ? <span className="basis-full text-xs text-on-surface-variant">{row.message}</span> : null}
        </li>
      ))}
    </ul>
  );
}
