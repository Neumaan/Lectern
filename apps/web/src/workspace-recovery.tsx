import {
  privateAuthorizationErrorSchema,
  resolveWorkspaceSettingsError,
  serviceErrorPayloadSchema,
} from "@acme/api-contract";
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

export function isRateLimitedError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code: unknown = Reflect.get(error, "code");
  if (Reflect.get(error, "status") === 429 || code === "RATE_LIMITED" || code === "TOO_MANY_REQUESTS") {
    return true;
  }
  const candidate: unknown = "data" in error ? (error.data ?? error) : error;
  const parsed = serviceErrorPayloadSchema.safeParse(candidate);
  return parsed.success && parsed.data.code === "RATE_LIMITED";
}

export function ReferenceLine({ copy, requestId }: { copy: PublicCopy; requestId: string | undefined }) {
  if (requestId === undefined) return null;
  return (
    <p className="mt-1 font-mono text-xs">
      {copy.referenceLabel}: {requestId}
    </p>
  );
}

export function RateLimitNotice({
  copy,
  onRetry,
  requestId,
}: {
  copy: PublicCopy;
  onRetry: () => void;
  requestId?: string | undefined;
}) {
  return (
    <Alert className="mt-6" title={copy.rateLimitedHeading} variant="destructive">
      <p>{copy.rateLimitedBody}</p>
      <ReferenceLine copy={copy} requestId={requestId} />
      <Button className="mt-4" onClick={onRetry} type="button">
        {copy.retryLabel}
      </Button>
    </Alert>
  );
}

export function SessionExpired({
  copy,
  signInHref = APP_ROUTES.signIn,
}: {
  copy: PublicCopy;
  signInHref?: string | undefined;
}) {
  return (
    <Alert className="mt-6" title={copy.sessionExpiredHeading} variant="destructive">
      <p>{copy.sessionExpiredBody}</p>
      <a className={cn(buttonVariants(), "mt-4")} href={signInHref}>
        {copy.signInAgainLabel}
      </a>
    </Alert>
  );
}

export function AccountErrorAlert({
  error,
  copy,
  fallbackMessage,
  onRetry,
  signInHref,
}: {
  error: unknown;
  copy: PublicCopy;
  fallbackMessage: string;
  onRetry?: () => void;
  /** Where an expired session signs in again, for a page that sign-in returns to. */
  signInHref?: string;
}) {
  if (isSessionExpiredError(error)) return <SessionExpired copy={copy} signInHref={signInHref} />;
  if (isRateLimitedError(error)) return <RateLimitNotice copy={copy} onRetry={onRetry ?? reloadPage} />;
  return (
    <div className="mt-6 grid max-w-md gap-4">
      <Alert title={fallbackMessage} variant="destructive" />
      {onRetry !== undefined && (
        <div>
          <Button onClick={onRetry} type="button" variant="outline">
            {copy.retryLabel}
          </Button>
        </div>
      )}
    </div>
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
      <ReferenceLine copy={copy} requestId={safe.requestId} />
      <Button className="mt-4" onClick={onRetry} type="button">
        {copy.retryLabel}
      </Button>
    </Alert>
  );
}
