import { formatDateTime, type PublicCopy, type PublicLocalization } from "@acme/config";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Empty,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui";
import type { ConfigHistory } from "./staff-console-client.ts";

export function ActiveVersionCard({ activeVersion, copy }: { activeVersion: number; copy: PublicCopy }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.staffConsoleActiveVersionLabel}</CardTitle>
        <CardDescription>{copy.staffConsoleDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        {activeVersion > 0 ? (
          <Badge variant="default">v{activeVersion}</Badge>
        ) : (
          <p className="text-muted-foreground">{copy.staffConsoleNoActiveVersion}</p>
        )}
      </CardContent>
    </Card>
  );
}

function SharedEntryCells(props: {
  sourceVersion: number | null;
  actorId: string;
  reason: string | null;
  timestamp: string;
  localization: PublicLocalization;
}) {
  return (
    <>
      <TableCell className="font-mono whitespace-nowrap">
        {props.sourceVersion === null ? "—" : `v${props.sourceVersion}`}
      </TableCell>
      <TableCell className="font-mono text-xs">{props.actorId}</TableCell>
      <TableCell>{props.reason ?? "—"}</TableCell>
      <TableCell className="whitespace-nowrap">{formatDateTime(props.timestamp, props.localization)}</TableCell>
    </>
  );
}

function SharedColumnHeads({ copy, timeLabel }: { copy: PublicCopy; timeLabel: string }) {
  return (
    <>
      <TableHead>{copy.staffConsoleSourceColumn}</TableHead>
      <TableHead>{copy.staffConsoleActorColumn}</TableHead>
      <TableHead>{copy.staffConsoleReasonColumn}</TableHead>
      <TableHead>{timeLabel}</TableHead>
    </>
  );
}

function VersionRow({
  entry,
  activeVersion,
  copy,
  localization,
}: {
  entry: ConfigHistory["versions"][number];
  activeVersion: number;
  copy: PublicCopy;
  localization: PublicLocalization;
}) {
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap">
        <span className="font-mono font-medium">v{entry.version}</span>
        {entry.version === activeVersion && (
          <Badge className="ms-2" variant="secondary">
            {copy.staffConsoleActiveBadge}
          </Badge>
        )}
      </TableCell>
      <SharedEntryCells
        actorId={entry.actorId}
        localization={localization}
        reason={entry.reason}
        sourceVersion={entry.sourceVersion}
        timestamp={entry.publishedAt}
      />
    </TableRow>
  );
}

function AuditRow({
  entry,
  copy,
  localization,
}: {
  entry: ConfigHistory["audit"][number];
  copy: PublicCopy;
  localization: PublicLocalization;
}) {
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap">
        <Badge variant="outline">
          {entry.action === "publish" ? copy.staffConsolePublishAction : copy.staffConsoleRollbackAction}
        </Badge>
      </TableCell>
      <TableCell className="font-mono whitespace-nowrap">v{entry.resultingVersion}</TableCell>
      <SharedEntryCells
        actorId={entry.actorId}
        localization={localization}
        reason={entry.reason}
        sourceVersion={entry.sourceVersion}
        timestamp={entry.createdAt}
      />
    </TableRow>
  );
}

function VersionHistoryTable({
  activeVersion,
  versions,
  copy,
  localization,
}: {
  activeVersion: number;
  versions: ConfigHistory["versions"];
  copy: PublicCopy;
  localization: PublicLocalization;
}) {
  return (
    <div className="mt-3">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{copy.staffConsoleVersionColumn}</TableHead>
            <SharedColumnHeads copy={copy} timeLabel={copy.staffConsolePublishedAtColumn} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {versions.map((entry) => (
            <VersionRow
              activeVersion={activeVersion}
              copy={copy}
              entry={entry}
              key={entry.version}
              localization={localization}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function VersionHistorySection({
  activeVersion,
  versions,
  copy,
  localization,
}: {
  activeVersion: number;
  versions: ConfigHistory["versions"];
  copy: PublicCopy;
  localization: PublicLocalization;
}) {
  return (
    <section aria-labelledby="staff-versions-heading" className="mt-8">
      <h2 className="text-lg font-semibold text-foreground" id="staff-versions-heading">
        {copy.staffConsoleVersionsHeading}
      </h2>
      {versions.length === 0 ? (
        <Empty
          className="mt-3"
          description={copy.staffConsoleEmptyVersions}
          title={copy.staffConsoleVersionsHeading}
        />
      ) : (
        <VersionHistoryTable
          activeVersion={activeVersion}
          copy={copy}
          localization={localization}
          versions={versions}
        />
      )}
    </section>
  );
}

export function AuditLogSection({
  audit,
  copy,
  localization,
}: {
  audit: ConfigHistory["audit"];
  copy: PublicCopy;
  localization: PublicLocalization;
}) {
  return (
    <section aria-labelledby="staff-audit-heading" className="mt-8">
      <h2 className="text-lg font-semibold text-foreground" id="staff-audit-heading">
        {copy.staffConsoleAuditHeading}
      </h2>
      {audit.length === 0 ? (
        <Empty className="mt-3" description={copy.staffConsoleEmptyAudit} title={copy.staffConsoleAuditHeading} />
      ) : (
        <div className="mt-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.staffConsoleActionColumn}</TableHead>
                <TableHead>{copy.staffConsoleVersionColumn}</TableHead>
                <SharedColumnHeads copy={copy} timeLabel={copy.staffConsoleCreatedAtColumn} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {audit.map((entry) => (
                <AuditRow copy={copy} entry={entry} key={entry.id} localization={localization} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
