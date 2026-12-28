import { privateAuthorizationErrorSchema, resolveWorkspaceSettingsError } from "@acme/api-contract";
import { APP_ROUTES, type PublicCopy } from "@acme/config";
import { Alert, Button, buttonVariants, cn } from "@acme/ui";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export function reloadPage() {
  window.location.reload();
}

export function isSessionExpiredError(error: unknown): boolean {
  if (privateAuthorizationErrorSchema.safeParse(error).success) return true;
  if (typeof error !== "object" || error === null) return false;
  return Reflect.get(error, "status") === 401 || Reflect.get(error, "code") === "UNAUTHORIZED";
}

export function SessionExpired({ copy }: { copy: PublicCopy }) {
  return (
    <Alert className="mt-6" title={copy.sessionExpiredHeading} variant="destructive">
      <p>{copy.sessionExpiredBody}</p>
      <a className={cn(buttonVariants(), "mt-4")} href={APP_ROUTES.signIn}>
        {copy.signInAgainLabel}
      </a>
    </Alert>
  );
}

export function WorkspaceUnavailable({ reload = reloadPage }: { reload?: () => void } = {}) {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  return (
    <WorkspaceScreen {...screen} heading={copy.unavailableHeading}>
      <p>{copy.unavailableBody}</p>
      <Button className="mt-4" onClick={reload} type="button">
        {copy.reloadLabel}
      </Button>
    </WorkspaceScreen>
  );
}

export function SettingsRecovery({
  error,
  copy,
  onRetry,
}: {
  error: unknown;
  copy: PublicCopy;
  onRetry: () => void;
}) {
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
