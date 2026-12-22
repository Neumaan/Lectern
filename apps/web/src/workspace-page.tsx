import { resolveWorkspaceSettingsError } from "@acme/api-contract";
import { Alert, Button } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { workspaceClient } from "./workspace-client.ts";
import { WorkspaceScreen } from "./workspace-screen.tsx";

export const workspacePage = createLazyRoute("/app")({ component: WorkspacePage });

function SettingsRecovery({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const safe = resolveWorkspaceSettingsError(error);
  return (
    <Alert className="mt-6" title={safe.message} variant="destructive">
      {safe.requestId !== undefined && <p className="font-mono text-xs">Reference: {safe.requestId}</p>}
      <Button className="mt-4" onClick={onRetry} type="button">
        Retry
      </Button>
    </Alert>
  );
}

export function WorkspacePage() {
  const settings = useQuery(workspaceClient.orpc.workspace.bootstrap.queryOptions());
  const appName = settings.data?.appName;
  const screenProps = appName === undefined ? { heading: "Workspace" } : { heading: "Workspace", appName };

  return (
    <WorkspaceScreen {...screenProps}>
      {settings.isError && (
        <SettingsRecovery
          error={settings.error}
          onRetry={() => {
            void settings.refetch();
          }}
        />
      )}
      {settings.isSuccess && (
        <section aria-labelledby="artifact-types-heading" className="mt-6">
          <h2 className="text-lg font-semibold text-foreground" id="artifact-types-heading">
            Available artifact types
          </h2>
          <ul aria-label="Available artifact types" className="mt-3 space-y-2">
            {settings.data.artifactTypes.map((type) => (
              <li key={type.key} className="rounded-md border border-border bg-surface-elevated px-4 py-3">
                <span className="font-medium text-foreground">{type.label}</span>{" "}
                <span className="text-sm text-muted-foreground">({type.key})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-6">Visit the Help center for documentation.</p>
    </WorkspaceScreen>
  );
}
