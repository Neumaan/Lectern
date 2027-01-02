import { APP_ROUTES } from "@acme/config";
import { createLazyRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";
import { WorkspaceDashboard } from "./workspace-dashboard.tsx";

const SettingsRecovery = lazy(async () => ({
  default: (await import("./workspace-recovery.tsx")).SettingsRecovery,
}));
export const workspacePage = createLazyRoute(APP_ROUTES.workspace)({ component: WorkspacePage });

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
        <Suspense fallback={<p>{copy.settingsFallbackMessage}</p>}>
          <SettingsRecovery
            copy={copy}
            error={settings.error}
            onRetry={() => {
              void settings.refetch();
            }}
          />
        </Suspense>
      )}
      {settings.isSuccess && screen.features.artifactCatalog && (
        <ArtifactCatalog
          artifactTypes={settings.data.artifactTypes}
          emptyMessage={copy.emptyArtifactsMessage}
          heading={copy.availableArtifactsHeading}
        />
      )}
      {settings.isSuccess && <WorkspaceDashboard />}
      <p className="mt-6">{copy.workspaceHelpNote}</p>
    </WorkspaceScreen>
  );
}
