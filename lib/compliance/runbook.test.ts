import path from "node:path";

import { describe, expect, it } from "vitest";

import { checkDrill, checkRunbook, readDoc } from "./runbook";

const dir = path.resolve(import.meta.dirname, "../../docs/compliance");
const runbook = readDoc(dir, "leak-runbook.md");
const drill = readDoc(dir, "leak-drill.md");

describe("data-leak runbook and drill", () => {
  it("passes for the real documents", () => {
    expect(checkRunbook(runbook, dir)).toEqual([]);
    expect(checkDrill(drill, dir)).toEqual([]);
  });

  it("is linked from the matrix incident row", () => {
    const row = readDoc(dir, "matrix.md").split("\n").find((l) => l.startsWith("| C-21 "));
    expect(row).toContain("leak-runbook.md");
  });

  it("rejects a missing section", () => {
    expect(checkRunbook(runbook.replace("## Triage", "## Other"), dir)).toContain('runbook: missing section "Triage"');
  });

  it("rejects a not-available-yet step without a ticket link", () => {
    const bad = runbook.replace("Not available yet: [Portal #373](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/373) | Not available yet", "Not available yet | Not available yet");
    expect(checkRunbook(bad, dir).join()).toContain("without a ticket link");
  });

  it("rejects a template without blanks", () => {
    expect(checkRunbook(runbook.replace(/______/g, "Juan"), dir).join()).toContain("has no blanks");
  });

  it("rejects contacts, secrets and a broken link", () => {
    expect(checkRunbook(runbook + "\nmail a@b.co", dir).join()).toContain("email");
    expect(checkRunbook(runbook + "\ncall +639171234567", dir).join()).toContain("phone");
    expect(checkRunbook(runbook + "\ntoken: abc123", dir).join()).toContain("secret");
    expect(checkRunbook(runbook + "\n[x](nope.md)", dir).join()).toContain("does not resolve");
  });

  it("rejects a drill longer than a page or without a failure table", () => {
    expect(checkDrill(drill + "\n".repeat(60), dir).join()).toContain("longer than one page");
    expect(checkDrill(drill.replace("## What failed", "## Notes"), dir)).toContain("drill: no place to record failures and tickets");
  });
});
