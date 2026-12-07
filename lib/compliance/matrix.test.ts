import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { checkMatrix, parseMatrix } from "./matrix";

const dir = path.resolve(import.meta.dirname, "../../docs/compliance");
const head = "| ID | Obligation | Control | System | Evidence | Status | Owner | Checked | Ticket |\n| --- |\n";
const ticket = "[portal #1](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/1)";
const row = (over: Partial<Record<string, string>> = {}) => {
  const f = { id: "C-01", ob: "Obligation", ctl: "Control", sys: "Portal", ev: "[adr](../adr/0001-central-session-authority.md)", st: "Met", own: "Owner", chk: "2026-12-07", tk: "—", ...over };
  return `| ${f.id} | ${f.ob} | ${f.ctl} | ${f.sys} | ${f.ev} | ${f.st} | ${f.own} | ${f.chk} | ${f.tk} |\n`;
};
const check = (body: string) => checkMatrix(head + body, dir);

describe("compliance matrix", () => {
  it("passes for the real document", () => {
    const md = readFileSync(path.join(dir, "matrix.md"), "utf8");
    expect(parseMatrix(md).length).toBeGreaterThan(10);
    expect(checkMatrix(md, dir)).toEqual([]);
  });

  it("accepts a valid Met and a valid Gap row", () => {
    expect(check(row() + row({ id: "C-02", st: "Gap", ev: "Nothing to cite", tk: ticket }))).toEqual([]);
  });

  it("rejects a missing field", () => {
    expect(check(row({ own: "" }))).toContain("C-01: missing Owner");
  });

  it("rejects an unknown status", () => {
    expect(check(row({ st: "Done" })).join()).toContain("not Met, Partial or Gap");
  });

  it("rejects a Partial or Gap row without a ticket link", () => {
    expect(check(row({ st: "Partial" })).join()).toContain("no ticket link");
    expect(check(row({ st: "Gap", ev: "None" })).join()).toContain("no ticket link");
  });

  it("rejects a Met row without evidence", () => {
    expect(check(row({ ev: "trust me" })).join()).toContain("no evidence link");
  });

  it("rejects a relative link that does not resolve", () => {
    expect(check(row({ ev: "[x](../adr/9999-missing.md)" })).join()).toContain("does not resolve");
  });

  it("rejects a link outside the company repositories", () => {
    expect(check(row({ ev: "[x](https://example.com/page)" })).join()).toContain("not a fjdvm");
  });

  it("rejects a duplicate ID and a bad date", () => {
    expect(check(row() + row()).join()).toContain("duplicate ID");
    expect(check(row({ chk: "yesterday" })).join()).toContain("not a date");
  });

  it("rejects secrets, emails and phone numbers", () => {
    expect(check(row({ ctl: "password: hunter22" })).join()).toContain("secret");
    expect(check(row({ ctl: "mail someone@example.com" })).join()).toContain("email");
    expect(check(row({ ctl: "call +639171234567" })).join()).toContain("phone");
  });
});
