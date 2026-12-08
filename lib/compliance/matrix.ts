import { existsSync } from "node:fs";
import path from "node:path";

// Reads docs/compliance/matrix.md and checks its shape. It never judges whether a status is right.
export const STATUSES = ["Met", "Partial", "Gap"] as const;
export const COLUMNS = ["ID", "Obligation", "Control", "System", "Evidence", "Status", "Owner", "Checked", "Ticket"] as const;

export type MatrixRow = Record<(typeof COLUMNS)[number], string>;

const ROW = /^\|\s*C-\d+\s*\|/;
const LINK = /\[[^\]]+\]\(([^)\s]+)\)/g;
const EXTERNAL = /^https:\/\/github\.com\/fjdvm\/[\w.-]+\/(blob\/main\/.+|issues\/\d+)$/;
const SECRET = /(api[_-]?key|secret|token|password)\s*[:=]\s*\S+|-----BEGIN|\bsk_\w{8,}|\bxnd_\w{8,}|\beyJ[\w-]{10,}/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(\+\d{10,}|\+\d{2}[\s-]?\d{3}[\s-]?\d{3}[\s-]?\d{4}|\b09\d{9}\b)/;

export function parseMatrix(markdown: string): MatrixRow[] {
  return markdown
    .split("\n")
    .filter((line) => ROW.test(line))
    .map((line) => {
      const cells = line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim());
      return Object.fromEntries(COLUMNS.map((name, i) => [name, cells[i] ?? ""])) as MatrixRow;
    });
}

export function linksIn(text: string): string[] {
  return [...text.matchAll(LINK)].map((match) => match[1]);
}

export function checkMatrix(markdown: string, baseDir: string): string[] {
  const problems: string[] = [];
  const rows = parseMatrix(markdown);
  if (rows.length === 0) problems.push("the matrix has no rows");
  const seen = new Set<string>();

  for (const row of rows) {
    const id = row.ID;
    if (seen.has(id)) problems.push(`${id}: duplicate ID`);
    seen.add(id);
    for (const name of COLUMNS) if (!row[name]) problems.push(`${id}: missing ${name}`);
    if (!(STATUSES as readonly string[]).includes(row.Status)) problems.push(`${id}: status "${row.Status}" is not Met, Partial or Gap`);
    if (row.Status !== "Met" && linksIn(row.Ticket).length === 0) problems.push(`${id}: ${row.Status} row has no ticket link`);
    if (row.Status === "Met" && linksIn(row.Evidence).length === 0) problems.push(`${id}: Met row has no evidence link`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.Checked)) problems.push(`${id}: Checked is not a date`);
  }

  for (const target of linksIn(markdown)) {
    if (target.startsWith("https://")) {
      if (!EXTERNAL.test(target)) problems.push(`link ${target} is not a fjdvm blob or issue link`);
    } else if (!target.startsWith("#") && !existsSync(path.resolve(baseDir, target.split("#")[0]))) {
      problems.push(`link ${target} does not resolve`);
    }
  }

  if (SECRET.test(markdown)) problems.push("looks like it contains a secret");
  if (EMAIL.test(markdown)) problems.push("contains an email address");
  if (PHONE.test(markdown)) problems.push("contains a phone number");
  return problems;
}
