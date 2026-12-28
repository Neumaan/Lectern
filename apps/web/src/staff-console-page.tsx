import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  formatDateTime,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Empty,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { StaffConsoleActions, type ReverifySecondFactor } from "./staff-console-actions.tsx";
import { fetchConfigHistory, type ConfigHistory } from "./staff-console-client.ts";
import { workspaceClient } from "./workspace-client.ts";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const staffAdminPage = createLazyRoute(ADMIN_PATH)({ component: StaffConsolePage });
export const staffConfigPage = createLazyRoute(ADMIN_CONFIG_PATH)({ component: StaffConsolePage });

const configHistoryQueryKey = ["staff", "config", "history"] as const;

function ReferenceId({ copy, requestId }: { copy: PublicCopy; requestId: string | undefined }) {
  if (requestId === undefined) return null;
  return (
    <p className="font-mono text-xs">
      {copy.referenceLabel}: {requestId}
    </p>
  );
}

function ActiveVersionCard({ activeVersion, copy }: { activeVersion: number; copy: PublicCopy }) {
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

function VersionHistorySection({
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
        <div className="mt-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.staffConsoleVersionColumn}</TableHead>
                <TableHead>{copy.staffConsoleSourceColumn}</TableHead>
                <TableHead>{copy.staffConsoleActorColumn}</TableHead>
                <TableHead>{copy.staffConsoleReasonColumn}</TableHead>
                <TableHead>{copy.staffConsolePublishedAtColumn}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {versions.map((entry) => (
                <TableRow key={entry.version}>
                  <TableCell className="whitespace-nowrap">
                    <span className="font-mono font-medium">v{entry.version}</span>
                    {entry.version === activeVersion && (
                      <Badge className="ms-2" variant="secondary">
                        {copy.staffConsoleActiveBadge}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono whitespace-nowrap">
                    {entry.sourceVersion === null ? "—" : `v${entry.sourceVersion}`}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{entry.actorId}</TableCell>
                  <TableCell>{entry.reason ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDateTime(entry.publishedAt, localization)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

function AuditLogSection({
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
                <TableHead>{copy.staffConsoleSourceColumn}</TableHead>
                <TableHead>{copy.staffConsoleActorColumn}</TableHead>
                <TableHead>{copy.staffConsoleReasonColumn}</TableHead>
                <TableHead>{copy.staffConsoleCreatedAtColumn}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {audit.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap">
                    <Badge variant="outline">
                      {entry.action === "publish"
                        ? copy.staffConsolePublishAction
                        : copy.staffConsoleRollbackAction}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono whitespace-nowrap">v{entry.resultingVersion}</TableCell>
                  <TableCell className="font-mono whitespace-nowrap">
                    {entry.sourceVersion === null ? "—" : `v${entry.sourceVersion}`}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{entry.actorId}</TableCell>
                  <TableCell>{entry.reason ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDateTime(entry.createdAt, localization)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

/**
 * Staff configuration console displaying the active version, version history, and audit log.
 * Renders config review/publish/rollback, delivery repair, and readiness actions, plus optional `actions`.
 */
export function StaffConsolePage({
  actions,
  onReverify,
  createIdempotencyKey,
}: {
  actions?: ReactNode;
  onReverify?: ReverifySecondFactor;
  createIdempotencyKey?: () => string;
} = {}) {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  const history = useQuery(
    {
      queryKey: configHistoryQueryKey,
      queryFn: ({ signal }) => fetchConfigHistory(signal),
    },
    workspaceClient.queryClient,
  );

  if (history.data?.kind === "not-found") {
    return (
      <WorkspaceScreen {...screen} heading={copy.notFoundHeading}>
        <p>{copy.notFoundBody}</p>
        <Link className="mt-4 inline-block rounded-sm font-medium text-link underline" to={APP_ROUTES.workspace}>
          {copy.backToWorkspaceLabel}
        </Link>
      </WorkspaceScreen>
    );
  }

  const retry = () => {
    void history.refetch();
  };

  return (
    <WorkspaceScreen {...screen} heading={copy.staffConsoleHeading}>
      {history.isPending && (
        <output className="flex items-center gap-2 text-muted-foreground">
          <Spinner />
          <span>{copy.staffConsoleLoadingMessage}</span>
        </output>
      )}
      {history.isError && (
        <Alert className="mt-4" title={copy.staffConsoleErrorMessage} variant="destructive">
          <Button className="mt-4" onClick={retry} type="button">
            {copy.retryLabel}
          </Button>
        </Alert>
      )}
      {history.data?.kind === "signed-out" && (
        <Alert className="mt-4" title={copy.settingsFallbackMessage} variant="destructive">
          <Button
            className="mt-4"
            onClick={() => {
              window.location.assign(APP_ROUTES.signIn);
            }}
            type="button"
          >
            {content.signIn.heading}
          </Button>
        </Alert>
      )}
      {history.data?.kind === "reverification-required" && (
        <Alert className="mt-4" title={copy.staffConsoleReverificationHeading} variant="warning">
          <p>{copy.staffConsoleReverificationBody}</p>
          <ReferenceId copy={copy} requestId={history.data.requestId} />
          <Button className="mt-4" onClick={retry} type="button">
            {copy.retryLabel}
          </Button>
        </Alert>
      )}
      {history.data?.kind === "error" && (
        <Alert className="mt-4" title={copy.staffConsoleErrorMessage} variant="destructive">
          <ReferenceId copy={copy} requestId={history.data.requestId} />
          <Button className="mt-4" onClick={retry} type="button">
            {copy.retryLabel}
          </Button>
        </Alert>
      )}
      {history.data?.kind === "ok" && (
        <div className="space-y-6">
          <ActiveVersionCard activeVersion={history.data.data.activeVersion} copy={copy} />
          {actions !== undefined && <div className="flex flex-wrap gap-2">{actions}</div>}
          <StaffConsoleActions
            content={content}
            createIdempotencyKey={createIdempotencyKey}
            history={history.data.data}
            onHistoryInvalidated={retry}
            onReverify={onReverify}
          />
          <VersionHistorySection
            activeVersion={history.data.data.activeVersion}
            copy={copy}
            localization={screen.localization}
            versions={history.data.data.versions}
          />
          <AuditLogSection audit={history.data.data.audit} copy={copy} localization={screen.localization} />
        </div>
      )}
    </WorkspaceScreen>
  );
}
