import { resolveWorkspaceSettingsError } from "@acme/api-contract";
import { APP_ROUTES, type PublicCopy } from "@acme/config";
import { Alert, Button } from "@acme/ui";
import { createLazyRoute } from "@tanstack/react-router";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const workspacePage = createLazyRoute(APP_ROUTES.workspace)({ component: WorkspacePage });

function SettingsRecovery({ error, copy, onRetry }: { error: unknown; copy: PublicCopy; onRetry: () => void }) {
  const safe = resolveWorkspaceSettingsError(error, {
    errorMessage: copy.settingsErrorMessage,
    fallbackMessage: copy.settingsFallbackMessage,
  });
  return (
    <Alert className="mt-6" title={safe.message} variant="destructive">
      {safe.requestId !== undefined && (
        <p className="font-mono text-xs">
          {copy.referenceLabel}: {safe.requestId}
        </p>
      )}
      <Button className="mt-4" onClick={onRetry} type="button">
        {copy.retryLabel}
      </Button>
    </Alert>
  );
}

function ArtifactCatalog({
  heading,
  emptyMessage,
  artifactTypes,
}: {
  heading: string;
  emptyMessage: string;
  artifactTypes: readonly { key: string; label: string }[];
}) {
  return (
    <section aria-labelledby="artifact-types-heading" className="mt-6">
      <h2 className="text-lg font-semibold text-foreground" id="artifact-types-heading">
        {heading}
      </h2>
      {artifactTypes.length === 0 && <output className="block">{emptyMessage}</output>}
      <ul aria-label={heading} className="mt-3 space-y-2">
        {artifactTypes.map((type) => (
          <li key={type.key} className="rounded-md border border-border bg-surface-elevated px-4 py-3">
            <span className="font-medium text-foreground">{type.label}</span>{" "}
            <span className="text-sm text-muted-foreground">({type.key})</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function WorkspacePage() {
  const { settings, content, screen } = useRuntimeShell();
  const { copy } = content;

  return (
    <WorkspaceScreen {...screen} heading={copy.workspaceHeading}>
      {settings.isError && (
        <SettingsRecovery
          copy={copy}
          error={settings.error}
          onRetry={() => {
            void settings.refetch();
          }}
        />
      )}
      {settings.isSuccess && screen.features.artifactCatalog && (
        <ArtifactCatalog
          artifactTypes={settings.data.artifactTypes}
          emptyMessage={copy.emptyArtifactsMessage}
          heading={copy.availableArtifactsHeading}
        />
      )}
      <p className="mt-6">{copy.workspaceHelpNote}</p>
    </WorkspaceScreen>
  );
}
