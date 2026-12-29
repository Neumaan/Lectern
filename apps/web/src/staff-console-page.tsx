import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  type PublicContent,
  type PublicLocalization,
} from "@acme/config";
import { Alert, Button, Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { StaffConsoleActions, type ReverifySecondFactor } from "./staff-console-actions.tsx";
import {
  loadStaffConsole,
  type ConfigHistory,
  type ConfigHistoryResult,
  type StaffConsoleResult,
} from "./staff-console-client.ts";
import { ReverificationPrompt } from "./staff-console-feedback.tsx";
import { ActiveVersionCard, AuditLogSection, VersionHistorySection } from "./staff-console-tables.tsx";
import { reverifyStaffSecondFactor } from "./staff-reverify.ts";
import { workspaceClient } from "./workspace-client.ts";
import { RateLimitNotice, ReferenceLine, SessionExpired } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

function StaffConsoleRoute() {
  return <StaffConsolePage onReverify={reverifyStaffSecondFactor} />;
}

export const staffAdminPage = createLazyRoute(ADMIN_PATH)({ component: StaffConsoleRoute });
export const staffConfigPage = createLazyRoute(ADMIN_CONFIG_PATH)({ component: StaffConsoleRoute });

const configHistoryQueryKey = ["staff", "config", "history"] as const;

type ConsoleProps = {
  actions?: ReactNode;
  onReverify?: ReverifySecondFactor;
  createIdempotencyKey?: () => string;
};

function HistoryStatusAlert(props: {
  content: PublicContent;
  result: Exclude<ConfigHistoryResult, { readonly kind: "ok" } | { readonly kind: "not-found" }>;
  busy: boolean;
  onReverify: ReverifySecondFactor | undefined;
  onRetry: () => void;
}) {
  const { content, result, onRetry } = props;
  const { copy } = content;
  if (result.kind === "signed-out") return <SessionExpired copy={copy} />;
  if (result.kind === "rate-limited") {
    return <RateLimitNotice copy={copy} onRetry={onRetry} requestId={result.requestId} />;
  }
  if (result.kind === "reverification-required") {
    return (
      <ReverificationPrompt
        body={copy.staffConsoleReverificationBody}
        busy={props.busy}
        content={content}
        onRetry={onRetry}
        onReverify={props.onReverify}
        requestId={result.requestId}
      />
    );
  }
  return (
    <Alert className="mt-4" title={copy.staffConsoleErrorMessage} variant="destructive">
      <ReferenceLine copy={copy} requestId={result.requestId} />
      <Button className="mt-4" onClick={onRetry} type="button">
        {copy.retryLabel}
      </Button>
    </Alert>
  );
}

function ConsoleBody(
  props: ConsoleProps & {
    content: PublicContent;
    localization: PublicLocalization;
    history: ConfigHistory | undefined;
    onRetry: () => void;
  },
) {
  const { copy } = props.content;
  return (
    <div className="space-y-6">
      {props.history !== undefined && (
        <ActiveVersionCard activeVersion={props.history.activeVersion} copy={copy} />
      )}
      {props.actions !== undefined && <div className="flex flex-wrap gap-2">{props.actions}</div>}
      <StaffConsoleActions
        content={props.content}
        createIdempotencyKey={props.createIdempotencyKey}
        history={props.history}
        onHistoryInvalidated={props.onRetry}
        onReverify={props.onReverify}
      />
      {props.history !== undefined && (
        <>
          <VersionHistorySection
            activeVersion={props.history.activeVersion}
            copy={copy}
            localization={props.localization}
            versions={props.history.versions}
          />
          <AuditLogSection audit={props.history.audit} copy={copy} localization={props.localization} />
        </>
      )}
    </div>
  );
}

function ConsoleLoading({ copy }: { copy: PublicContent["copy"] }) {
  return (
    <output className="flex items-center gap-2 text-muted-foreground">
      <Spinner />
      <span>{copy.staffConsoleLoadingMessage}</span>
    </output>
  );
}

function StaffConsoleStateView(
  props: ConsoleProps & {
    content: PublicContent;
    localization: PublicLocalization;
    isPending: boolean;
    isFetching: boolean;
    isError: boolean;
    data: StaffConsoleResult | undefined;
    onRetry: () => void;
  },
) {
  const { copy } = props.content;
  if (props.isPending) return <ConsoleLoading copy={copy} />;
  if (props.isError) {
    return (
      <Alert className="mt-4" title={copy.staffConsoleErrorMessage} variant="destructive">
        <Button className="mt-4" onClick={props.onRetry} type="button">
          {copy.retryLabel}
        </Button>
      </Alert>
    );
  }
  if (props.data === undefined || props.data.kind === "not-found") return null;
  if (props.data.kind === "admitted-without-history") return <ConsoleBody {...props} history={undefined} />;
  if (props.data.kind !== "ok") {
    return (
      <HistoryStatusAlert
        busy={props.isFetching}
        content={props.content}
        onRetry={props.onRetry}
        onReverify={props.onReverify}
        result={props.data}
      />
    );
  }
  return <ConsoleBody {...props} history={props.data.data} />;
}

/**
 * Staff configuration console displaying the active version, version history, and audit log.
 * Renders config review/publish/rollback, delivery repair, and readiness actions, plus optional `actions`.
 */
export function StaffConsolePage(props: ConsoleProps = {}) {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  const history = useQuery(
    { queryKey: configHistoryQueryKey, queryFn: ({ signal }) => loadStaffConsole(signal) },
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
  return (
    <WorkspaceScreen {...screen} heading={copy.staffConsoleHeading}>
      <StaffConsoleStateView
        {...props}
        content={content}
        data={history.data}
        isError={history.isError}
        isFetching={history.isFetching}
        isPending={history.isPending}
        localization={screen.localization}
        onRetry={() => void history.refetch()}
      />
    </WorkspaceScreen>
  );
}
