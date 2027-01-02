import type { PrivateAccountClient } from "@acme/api-contract";
import {
  APP_ROUTES,
  defaultCreationCopy,
  defaultProductSettings,
  formatCopy,
  formatNumber,
  marketingSettingsFor,
  type CreationCopy,
  type PublicContent,
  type PublicCopy,
} from "@acme/config";
import { Alert, Button, Label, Spinner, Textarea } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import { useUnfinishedBrief, type RecoveredBrief } from "./use-unfinished-brief.ts";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const creationPage = createLazyRoute(APP_ROUTES.create)({ component: CreationPage });
type BriefClient = PrivateAccountClient["account"]["brief"];

function useGuidanceToggle(initial: boolean, client: BriefClient) {
  const [dismissed, setDismissed] = useState(initial);
  const [error, setError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  async function change() {
    setSaving(true);
    setError(undefined);
    try {
      setDismissed((await client.guidance({ dismissed: !dismissed })).dismissed);
    } catch (failure) {
      setError(failure);
    } finally {
      setSaving(false);
    }
  }
  return { dismissed, error, saving, change };
}

function GuidanceHints({ heading, hints }: { heading: string; hints: { heading: string; body: string }[] }) {
  return (
    <>
      <h2 className="font-semibold text-foreground">{heading}</h2>
      <ul className="space-y-2">
        {hints.map((hint) => (
          <li key={hint.heading}>
            <h3 className="font-medium text-foreground">{hint.heading}</h3>
            <p>{hint.body}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

function Guidance({
  initial,
  client,
  copy,
  publicCopy,
  hints,
}: {
  initial: boolean;
  client: BriefClient;
  copy: CreationCopy;
  publicCopy: PublicCopy;
  hints: { heading: string; body: string }[];
}) {
  const { dismissed, error, saving, change } = useGuidanceToggle(initial, client);
  if (hints.length === 0) return null;
  return (
    <section className="mt-8 space-y-3" aria-label={copy.guidanceHeading}>
      {!dismissed && <GuidanceHints heading={copy.guidanceHeading} hints={hints} />}
      <Button disabled={saving} onClick={() => void change()} type="button" variant="outline">
        {dismissed ? copy.reopenGuidance : copy.dismissGuidance}
      </Button>
      {error !== undefined && (
        <AccountErrorAlert
          copy={publicCopy}
          error={error}
          fallbackMessage={copy.saveError}
          onRetry={() => void change()}
        />
      )}
    </section>
  );
}

type BriefState = ReturnType<typeof useUnfinishedBrief>;

function BriefFeedback({
  id,
  brief,
  copy,
  publicCopy,
}: {
  id: string;
  brief: BriefState;
  copy: CreationCopy;
  publicCopy: PublicCopy;
}) {
  return (
    <>
      <output aria-live="polite" className="block" id={`${id}-status`}>
        {brief.saving ? copy.saving : brief.dirty ? copy.unsaved : copy.saved}
      </output>
      {brief.conflict !== undefined && (
        <Alert title={copy.conflict} variant="destructive">
          <div className="mt-3 flex flex-wrap gap-3">
            <Button disabled={brief.saving} onClick={brief.useSaved} type="button" variant="outline">
              {copy.useSaved}
            </Button>
            <Button disabled={brief.saving} onClick={brief.keepMine} type="button">
              {copy.keepMine}
            </Button>
          </div>
        </Alert>
      )}
      {brief.error !== undefined && (
        <AccountErrorAlert
          copy={publicCopy}
          error={brief.error}
          fallbackMessage={copy.saveError}
          onRetry={brief.retry}
        />
      )}
    </>
  );
}

function BriefExamples({ copy, onSelect }: { copy: CreationCopy; onSelect: (brief: string) => void }) {
  if (copy.examples.length === 0) return null;
  return (
    <section className="mt-6 space-y-3" aria-label={copy.examplesHeading}>
      <h2 className="font-medium text-foreground">{copy.examplesHeading}</h2>
      <div className="flex flex-wrap gap-3">
        {copy.examples.map((example) => (
          <Button key={example.label} onClick={() => onSelect(example.brief)} type="button" variant="outline">
            {example.label}
          </Button>
        ))}
      </div>
    </section>
  );
}

type BriefEditorProps = {
  initial: RecoveredBrief;
  client: BriefClient;
  copy: CreationCopy;
  publicCopy: PublicCopy;
  hints: { heading: string; body: string }[];
};

function BriefEditor({ initial, client, copy, publicCopy, hints }: BriefEditorProps) {
  const brief = useUnfinishedBrief(initial, client);
  const id = useId();
  return (
    <>
      <div className="mt-6 space-y-3">
        <Label htmlFor={id}>{copy.briefLabel}</Label>
        <p id={`${id}-help`}>{copy.briefDescription}</p>
        <Textarea
          aria-describedby={`${id}-help ${id}-status`}
          className="min-h-48 w-full"
          id={id}
          maxLength={initial.policy.briefMaxLength}
          onChange={(event) => brief.edit(event.target.value)}
          value={brief.text}
        />
        <BriefFeedback id={id} brief={brief} copy={copy} publicCopy={publicCopy} />
      </div>
      <BriefExamples copy={copy} onSelect={brief.edit} />
      <div className="mt-6 space-y-3">
        <Button aria-describedby={`${id}-submit`} disabled focusableWhenDisabled type="button">
          {copy.submitLabel}
        </Button>
        <p id={`${id}-submit`}>{copy.submitExplanation}</p>
      </div>
      <Guidance
        initial={initial.guidanceDismissed}
        client={client}
        copy={copy}
        publicCopy={publicCopy}
        hints={hints}
      />
    </>
  );
}

function RecoveredBriefSection({
  client,
  copy,
  content,
  credits,
}: {
  client: BriefClient;
  copy: CreationCopy;
  content: PublicContent;
  credits: number;
}) {
  const recovered = useQuery(
    { queryKey: ["account", "brief"], queryFn: ({ signal }) => client.get({}, { signal }) },
    workspaceClient.queryClient,
  );
  const { screen } = useRuntimeShell();
  if (recovered.isPending) return <Spinner />;
  if (recovered.isError)
    return (
      <AccountErrorAlert
        copy={content.copy}
        error={recovered.error}
        fallbackMessage={copy.loadError}
        onRetry={() => void recovered.refetch()}
      />
    );
  const hints =
    content.marketing?.onboardingGuidance ?? marketingSettingsFor(defaultProductSettings).onboardingGuidance;
  return (
    <>
      <p>{formatCopy(copy.credits, { credits: formatNumber(credits, screen.localization) })}</p>
      <BriefEditor initial={recovered.data} client={client} copy={copy} publicCopy={content.copy} hints={hints} />
    </>
  );
}

function PaidRequiredNotice({ copy }: { copy: CreationCopy }) {
  return (
    <div className="mt-6 space-y-4">
      <p>{copy.paidRequired}</p>
      <a className="text-link underline" href={APP_ROUTES.billing}>
        {copy.choosePlan}
      </a>
    </div>
  );
}

function CreationBody({
  client,
  copy,
  content,
}: {
  client: PrivateAccountClient;
  copy: CreationCopy;
  content: PublicContent;
}) {
  const overview = useQuery(
    { queryKey: billingOverviewQueryKey, queryFn: ({ signal }) => client.billing.overview({}, { signal }) },
    workspaceClient.queryClient,
  );
  if (overview.isPending) return <Spinner />;
  if (overview.isError)
    return (
      <AccountErrorAlert
        copy={content.copy}
        error={overview.error}
        fallbackMessage={copy.loadError}
        onRetry={() => void overview.refetch()}
      />
    );
  if (overview.data.subscription?.paidAccess !== true) return <PaidRequiredNotice copy={copy} />;
  return (
    <RecoveredBriefSection
      client={client.account.brief}
      copy={copy}
      content={content}
      credits={overview.data.credits?.available ?? 0}
    />
  );
}

export function CreationPage() {
  const { content, screen } = useRuntimeShell();
  const copy = content.creation ?? defaultCreationCopy;
  const client = useMemo(() => createWorkspaceAccountClient(), []);
  return (
    <WorkspaceScreen {...screen} heading={copy.heading}>
      <CreationBody client={client} copy={copy} content={content} />
    </WorkspaceScreen>
  );
}
