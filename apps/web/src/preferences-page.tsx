import {
  APP_ROUTES,
  localeTagSchema,
  timeZoneSchema,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { PreferencesForm, type AccountPreferences, type AccountPreferencesUpdate } from "./preferences-form.tsx";
import { applyThemePreference } from "./theme-preference.ts";
import { createWorkspaceAccountClient, preferencesQueryKey, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const preferencesPage = createLazyRoute(APP_ROUTES.preferences)({ component: PreferencesPage });

function readBrowserDefaults(locale: string) {
  const rawLanguage = typeof navigator === "undefined" ? undefined : navigator.language;
  const language = localeTagSchema.safeParse(rawLanguage, { jitless: true });
  const rawTimeZone =
    typeof Intl === "undefined" ? undefined : Intl.DateTimeFormat(locale).resolvedOptions().timeZone;
  const timeZone = timeZoneSchema.safeParse(rawTimeZone, { jitless: true });
  return {
    ...(language.success ? { browserLanguage: language.data, browserLocale: language.data } : {}),
    ...(timeZone.success ? { browserTimeZone: timeZone.data } : {}),
  };
}

function PreferencesBody(props: {
  copy: PublicCopy;
  localization: PublicLocalization;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  data: AccountPreferences | undefined;
  onRetry: () => void;
  onSave: (update: AccountPreferencesUpdate) => Promise<AccountPreferences>;
}) {
  if (props.isPending) {
    return (
      <div className="mt-6">
        <Spinner />
      </div>
    );
  }
  if (props.isError) {
    return (
      <AccountErrorAlert
        copy={props.copy}
        error={props.error}
        fallbackMessage={props.copy.preferencesLoadErrorMessage}
        onRetry={props.onRetry}
      />
    );
  }
  if (props.data === undefined) return null;
  return (
    <PreferencesForm
      copy={props.copy}
      initialPreferences={props.data}
      localization={props.localization}
      onSave={props.onSave}
    />
  );
}

export function PreferencesPage() {
  const { content, screen } = useRuntimeShell();
  const accountClient = useMemo(() => createWorkspaceAccountClient(), []);
  const preferences = useQuery(
    {
      queryKey: preferencesQueryKey,
      queryFn: async () => {
        const stored = await accountClient.account.preferences.get(
          readBrowserDefaults(screen.localization.locale),
        );
        applyThemePreference(stored.theme);
        return stored;
      },
    },
    workspaceClient.queryClient,
  );
  return (
    <WorkspaceScreen {...screen} heading={content.copy.preferencesHeading}>
      <p>{content.copy.preferencesIntro}</p>
      <PreferencesBody
        copy={content.copy}
        data={preferences.data}
        error={preferences.error}
        isError={preferences.isError}
        isPending={preferences.isPending}
        localization={screen.localization}
        onRetry={() => void preferences.refetch()}
        onSave={(update) =>
          accountClient.account.preferences.update({
            ...readBrowserDefaults(screen.localization.locale),
            ...update,
          })
        }
      />
    </WorkspaceScreen>
  );
}
