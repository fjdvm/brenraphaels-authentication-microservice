import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { linksIn } from "./matrix";

export const RUNBOOK_SECTIONS = ["Roles", "The 72-hour clock", "Triage", "Containment", "Evidence", "Notification", "Recovery and review"] as const;
const NOT_LEGAL = /not legal advice/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(\+\d{10,}|\+\d{2}[\s-]?\d{3}[\s-]?\d{3}[\s-]?\d{4}|\b09\d{9}\b)/;
const SECRET = /(api[_-]?key|secret|token|password)\s*[:=]\s*\S+|-----BEGIN|\bsk_\w{8,}|\beyJ[\w-]{10,}/i;
const EXTERNAL = /^https:\/\/github\.com\/fjdvm\/[\w.-]+\/(blob\/main\/.+|issues\/\d+)$/;
const DRILL_MAX_LINES = 60;

function commonProblems(name: string, text: string, baseDir: string): string[] {
  const problems: string[] = [];
  if (!NOT_LEGAL.test(text)) problems.push(`${name}: does not say it is not legal advice`);
  if (EMAIL.test(text)) problems.push(`${name}: contains an email address`);
  if (PHONE.test(text)) problems.push(`${name}: contains a phone number`);
  if (SECRET.test(text)) problems.push(`${name}: looks like it contains a secret`);
  for (const target of linksIn(text)) {
    if (target.startsWith("https://")) {
      if (!EXTERNAL.test(target)) problems.push(`${name}: link ${target} is not a fjdvm blob or issue link`);
    } else if (!target.startsWith("#") && !existsSync(path.resolve(baseDir, target.split("#")[0]))) {
      problems.push(`${name}: link ${target} does not resolve`);
    }
  }
  return problems;
}

export function checkRunbook(text: string, baseDir: string): string[] {
  const problems = commonProblems("runbook", text, baseDir);
  for (const section of RUNBOOK_SECTIONS) {
    if (!new RegExp(`^## ${section}\\s*$`, "m").test(text)) problems.push(`runbook: missing section "${section}"`);
  }
  for (const title of ["Template: report to the Commission", "Template: notice to affected people"]) {
    const match = text.match(new RegExp(`^### ${title}\\s*$([\\s\\S]*?)(?=^#{1,3} |$(?![\\s\\S]))`, "m"));
    if (!match) problems.push(`runbook: missing "${title}"`);
    else if (!/_{3,}/.test(match[1])) problems.push(`runbook: "${title}" has no blanks`);
  }
  text.split("\n").forEach((line, i) => {
    if (/not available yet/i.test(line) && !/\]\(https:\/\/github\.com\/fjdvm\/[\w.-]+\/issues\/\d+\)/.test(line)) {
      problems.push(`runbook: line ${i + 1} is "not available yet" without a ticket link`);
    }
  });
  return problems;
}

export function checkDrill(text: string, baseDir: string): string[] {
  const problems = commonProblems("drill", text, baseDir);
  if (text.split("\n").length > DRILL_MAX_LINES) problems.push("drill: longer than one page");
  if (!/^## What failed\s*$/m.test(text) || !/\|\s*Ticket\s*\|/.test(text)) problems.push("drill: no place to record failures and tickets");
  if (!/^## The first hour\s*$/m.test(text)) problems.push('drill: missing "The first hour"');
  if (!/^## Notification\s*$/m.test(text)) problems.push('drill: missing "Notification"');
  return problems;
}

export function readDoc(dir: string, name: string): string {
  return readFileSync(path.join(dir, name), "utf8");
}
