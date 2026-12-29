// @vitest-environment jsdom
import { defaultLocalization, defaultPublicContent, formatDateTime } from "@acme/config";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { ConfigHistory } from "./staff-console-client.ts";
import { ActiveVersionCard, AuditLogSection, VersionHistorySection } from "./staff-console-tables.tsx";
import { twoVersionHistory } from "./tests/staff-fixtures.ts";

const { copy } = defaultPublicContent;
const actorId = "0199f0c0-0000-7000-8000-000000000044";

afterEach(cleanup);

function rowTexts(region: HTMLElement) {
  return within(region)
    .getAllByRole("row")
    .map((row) => Array.from(row.querySelectorAll("th, td"), (cell) => cell.textContent));
}

const auditEntries: ConfigHistory["audit"] = [
  {
    id: "0199f0c0-0000-7000-8000-000000000031",
    action: "rollback",
    actorId,
    previousVersion: 3,
    resultingVersion: 4,
    sourceVersion: 2,
    reason: null,
    createdAt: "2026-12-28T12:30:00.000Z",
  },
  {
    id: "0199f0c0-0000-7000-8000-000000000030",
    action: "publish",
    actorId,
    previousVersion: 2,
    resultingVersion: 3,
    sourceVersion: null,
    reason: "Seasonal banner",
    createdAt: "2026-12-28T12:00:00.000Z",
  },
];

test("active version card shows the version badge or the unpublished message", () => {
  const { rerender } = render(<ActiveVersionCard activeVersion={7} copy={copy} />);
  expect(screen.getByText("v7").textContent).toBe("v7");
  expect(screen.queryByText(copy.staffConsoleNoActiveVersion)).toBeNull();
  rerender(<ActiveVersionCard activeVersion={0} copy={copy} />);
  expect(screen.getByText(copy.staffConsoleNoActiveVersion).textContent).toBe(copy.staffConsoleNoActiveVersion);
  expect(screen.queryByText("v0")).toBeNull();
});

test("version history marks only the active row and renders dashes for missing source and reason", () => {
  const history = twoVersionHistory(1);
  const [newest, oldest] = history.versions;
  if (newest === undefined || oldest === undefined) throw new Error("Fixture needs two versions.");
  const versions = [{ ...newest, sourceVersion: 1, reason: null }, oldest];
  render(
    <VersionHistorySection activeVersion={1} copy={copy} localization={defaultLocalization} versions={versions} />,
  );
  const region = screen.getByRole("region", { name: copy.staffConsoleVersionsHeading });
  expect(rowTexts(region)).toEqual([
    [
      copy.staffConsoleVersionColumn,
      copy.staffConsoleSourceColumn,
      copy.staffConsoleActorColumn,
      copy.staffConsoleReasonColumn,
      copy.staffConsolePublishedAtColumn,
    ],
    ["v2", "v1", newest.actorId, "—", formatDateTime(newest.publishedAt, defaultLocalization)],
    [
      `v1${copy.staffConsoleActiveBadge}`,
      "—",
      oldest.actorId,
      "Initial publish",
      formatDateTime(oldest.publishedAt, defaultLocalization),
    ],
  ]);
});

test("version history shows the empty state when nothing is published", () => {
  render(<VersionHistorySection activeVersion={0} copy={copy} localization={defaultLocalization} versions={[]} />);
  const region = screen.getByRole("region", { name: copy.staffConsoleVersionsHeading });
  expect(within(region).queryByRole("table")).toBeNull();
  expect(within(region).getByText(copy.staffConsoleEmptyVersions).textContent).toBe(
    copy.staffConsoleEmptyVersions,
  );
});

test("audit log labels each action and lists the resulting version before shared cells", () => {
  render(<AuditLogSection audit={auditEntries} copy={copy} localization={defaultLocalization} />);
  const region = screen.getByRole("region", { name: copy.staffConsoleAuditHeading });
  const [header, rollbackRow, publishRow] = rowTexts(region);
  expect(header).toEqual([
    copy.staffConsoleActionColumn,
    copy.staffConsoleVersionColumn,
    copy.staffConsoleSourceColumn,
    copy.staffConsoleActorColumn,
    copy.staffConsoleReasonColumn,
    copy.staffConsoleCreatedAtColumn,
  ]);
  expect(rollbackRow).toEqual([
    copy.staffConsoleRollbackAction,
    "v4",
    "v2",
    actorId,
    "—",
    formatDateTime("2026-12-28T12:30:00.000Z", defaultLocalization),
  ]);
  expect(publishRow?.slice(0, 5)).toEqual([copy.staffConsolePublishAction, "v3", "—", actorId, "Seasonal banner"]);
});

test("audit log shows the empty state when no change is recorded", () => {
  render(<AuditLogSection audit={[]} copy={copy} localization={defaultLocalization} />);
  const region = screen.getByRole("region", { name: copy.staffConsoleAuditHeading });
  expect(within(region).queryByRole("table")).toBeNull();
  expect(within(region).getByText(copy.staffConsoleEmptyAudit).textContent).toBe(copy.staffConsoleEmptyAudit);
});
