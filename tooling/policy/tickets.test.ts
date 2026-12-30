import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { checkTickets, ticketProblems } from "./tickets.ts";

const ticket = (status: string, ...boxes: string[]) => `# 01. Title\n\nStatus: ${status}\n\n${boxes.join("\n")}\n`;

test.each([
  ["done", ["- [x] Built"]],
  ["done", []],
  ["ready-for-agent", ["- [x] Built", "- [ ] Tested"]],
  ["ready-for-agent", []],
  ["ready-for-human", ["- [x] Built"]],
  ["wontfix", ["- [ ] Built"]],
])("accepts %s with boxes %j", (status, boxes) => {
  expect(ticketProblems(ticket(status, ...boxes))).toEqual([]);
});

test("refuses a done ticket with open boxes and an open ticket with none left", () => {
  expect(ticketProblems(ticket("done", "- [x] Built", "- [ ] Tested", "- [ ] Documented"))).toEqual([
    "The ticket is done but has 2 open boxes.",
  ]);
  expect(ticketProblems(ticket("ready-for-agent", "- [x] Built").replaceAll("\n", "\r\n"))).toEqual([
    "Every box is ticked. Set the status to done, or add a box for the work that is left.",
  ]);
});

test("refuses a missing or unknown status", () => {
  expect(ticketProblems("# 01. Title\n")).toEqual(['Use a Status from the triage labels in AGENTS.md, not "".']);
  expect(ticketProblems(ticket("finished"))).toEqual([
    'Use a Status from the triage labels in AGENTS.md, not "finished".',
  ]);
});

test("names each failing ticket file and leaves other documents alone", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-tickets-"));
  try {
    const issues = join(root, ".scratch/phase-1-base/issues");
    mkdirSync(issues, { recursive: true });
    writeFileSync(join(issues, "../spec.md"), "# Spec\n");
    writeFileSync(join(issues, "01-first.md"), ticket("done", "- [x] Built"));
    expect(checkTickets(root)).toBe(0);
    writeFileSync(join(issues, "02-second.md"), ticket("done", "- [ ] Built"));
    const lines: string[] = [];
    expect(checkTickets(root, (line) => lines.push(line) > 0)).toBe(1);
    expect(lines).toEqual([
      ".scratch/phase-1-base/issues/02-second.md:1: T1 error: The ticket is done but has 1 open boxes.\n",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
