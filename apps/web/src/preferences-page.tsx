import { APP_ROUTES, themeModeSchema, type PublicCopy, type ThemeMode } from "@acme/config";
import { Alert, Button, FieldLegend, FieldSet, Label, RadioGroup, RadioGroupItem, Spinner } from "@acme/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useState, useMemo, type SubmitEvent } from "react";
import { applyThemePreference } from "./theme-preference.ts";
import { createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const preferencesPage = createLazyRoute(APP_ROUTES.preferences)({ component: PreferencesPage });

const preferencesQueryKey = ["account", "preferences"] as const;

const themeOptions = [
  { value: "system", labelKey: "themeSystemLabel" },
  { value: "light", labelKey: "themeLightLabel" },
  { value: "dark", labelKey: "themeDarkLabel" },
] as const satisfies readonly { value: ThemeMode; labelKey: keyof PublicCopy }[];

type SaveState = "idle" | "saved" | "failed";

function ThemeForm({
  copy,
  initialTheme,
  onSave,
}: {
  copy: PublicCopy;
  initialTheme: ThemeMode;
  onSave: (theme: ThemeMode) => Promise<ThemeMode>;
}) {
  const [selected, setSelected] = useState<ThemeMode>(initialTheme);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const save = useMutation(
    {
      mutationFn: onSave,
      onSuccess: (stored) => {
        setSelected(stored);
        workspaceClient.queryClient.setQueryData(preferencesQueryKey, { theme: stored });
        applyThemePreference(stored);
        setSaveState("saved");
      },
      onError: () => {
        setSaveState("failed");
      },
    },
    workspaceClient.queryClient,
  );

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    setSaveState("idle");
    save.mutate(selected);
  };

  return (
    <form aria-busy={save.isPending} className="mt-6 grid max-w-md gap-6" onSubmit={handleSubmit}>
      {saveState === "saved" && <Alert title={copy.preferencesSavedMessage} variant="success" />}
      {saveState === "failed" && <Alert title={copy.preferencesSaveErrorMessage} variant="destructive" />}
      <FieldSet>
        <FieldLegend>{copy.themeLabel}</FieldLegend>
        <p className="text-sm font-normal leading-normal text-muted-foreground" id="theme-mode-description">
          {copy.themeDescription}
        </p>
        <RadioGroup
          aria-describedby="theme-mode-description"
          className="mt-1 gap-3"
          disabled={save.isPending}
          onValueChange={(value) => {
            const parsed = themeModeSchema.safeParse(value, { jitless: true });
            if (!parsed.success) return;
            setSelected(parsed.data);
            setSaveState("idle");
          }}
          value={selected}
        >
          {themeOptions.map((option) => {
            const id = `theme-mode-${option.value}`;
            const labelId = `${id}-label`;
            return (
              <div key={option.value} className="flex items-center gap-3">
                <RadioGroupItem aria-labelledby={labelId} id={id} value={option.value} />
                <Label htmlFor={id} id={labelId}>
                  {copy[option.labelKey]}
                </Label>
              </div>
            );
          })}
        </RadioGroup>
      </FieldSet>
      <div>
        <Button disabled={save.isPending} type="submit">
          {save.isPending ? copy.savingPreferencesLabel : copy.savePreferencesLabel}
        </Button>
      </div>
    </form>
  );
}

export function PreferencesPage() {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  const accountClient = useMemo(() => createWorkspaceAccountClient(), []);
  const preferences = useQuery(
    {
      queryKey: preferencesQueryKey,
      queryFn: async () => {
        const stored = await accountClient.account.preferences.get({});
        applyThemePreference(stored.theme);
        return stored;
      },
    },
    workspaceClient.queryClient,
  );

  return (
    <WorkspaceScreen {...screen} heading={copy.preferencesHeading}>
      <p>{copy.preferencesIntro}</p>
      {preferences.isPending && (
        <div className="mt-6">
          <Spinner />
        </div>
      )}
      {preferences.isError && (
        <div className="mt-6 grid max-w-md gap-4">
          <Alert title={copy.preferencesLoadErrorMessage} variant="destructive" />
          <div>
            <Button
              onClick={() => {
                void preferences.refetch();
              }}
              type="button"
              variant="outline"
            >
              {copy.retryLabel}
            </Button>
          </div>
        </div>
      )}
      {preferences.isSuccess && (
        <ThemeForm
          copy={copy}
          initialTheme={preferences.data.theme}
          onSave={async (theme) => (await accountClient.account.preferences.update({ theme })).theme}
        />
      )}
    </WorkspaceScreen>
  );
}
