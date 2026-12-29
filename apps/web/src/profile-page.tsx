import { APP_ROUTES } from "@acme/config";
import { Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { ProfileForm } from "./profile-form.tsx";
import { createWorkspaceAccountClient, profileQueryKey, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const profilePage = createLazyRoute(APP_ROUTES.profile)({ component: ProfilePage });

export function ProfilePage() {
  const { content, screen } = useRuntimeShell();
  const accountClient = useMemo(() => createWorkspaceAccountClient(), []);
  const profile = useQuery(
    { queryKey: profileQueryKey, queryFn: () => accountClient.account.profile.get({}) },
    workspaceClient.queryClient,
  );
  const { copy } = content;
  return (
    <WorkspaceScreen {...screen} heading={copy.profileHeading}>
      <p>{copy.profileIntro}</p>
      {profile.isPending && (
        <div className="mt-6">
          <Spinner />
        </div>
      )}
      {profile.isError && (
        <AccountErrorAlert
          copy={copy}
          error={profile.error}
          fallbackMessage={copy.profileLoadErrorMessage}
          onRetry={() => void profile.refetch()}
        />
      )}
      {profile.isSuccess && (
        <ProfileForm
          copy={copy}
          initialProfile={profile.data}
          onSave={(displayName) => accountClient.account.profile.update({ displayName })}
          onStartEmailChange={(email) => accountClient.account.profile.email.change({ email })}
          onVerifyEmailChange={(email, code) => accountClient.account.profile.email.verify({ email, code })}
        />
      )}
    </WorkspaceScreen>
  );
}
