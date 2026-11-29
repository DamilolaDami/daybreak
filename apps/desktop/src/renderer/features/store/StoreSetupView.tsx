import type { Catalog } from '@daybreak/contracts';
import { Button, IconButton, cn } from '@daybreak/ui';
import { RefreshIcon, SparkIcon, StoreIcon } from '../../icons';
import { useAgent } from '../../lib/agent-store';
import { AppErrorClient, useApps, useCatalog, usePlans } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';

const PERIOD: Record<string, string> = {
  ONE_WEEK: 'Weekly',
  ONE_MONTH: 'Monthly',
  TWO_MONTHS: 'Every 2 months',
  THREE_MONTHS: 'Quarterly',
  SIX_MONTHS: 'Every 6 months',
  ONE_YEAR: 'Yearly',
};
const TRIAL: Record<string, string> = {
  THREE_DAYS: '3 days',
  ONE_WEEK: '1 week',
  TWO_WEEKS: '2 weeks',
  ONE_MONTH: '1 month',
  TWO_MONTHS: '2 months',
  THREE_MONTHS: '3 months',
  SIX_MONTHS: '6 months',
  ONE_YEAR: '1 year',
};

/** Apple's subscription states, as a dot and plain words (no chips). */
const STATE: Record<string, { dot: string; label: string }> = {
  APPROVED: { dot: 'bg-success', label: 'Approved' },
  READY_TO_SUBMIT: { dot: 'bg-info', label: 'Ready to submit' },
  WAITING_FOR_REVIEW: { dot: 'bg-info', label: 'Waiting for review' },
  IN_REVIEW: { dot: 'bg-info', label: 'In review' },
  MISSING_METADATA: { dot: 'bg-accent', label: 'Missing metadata' },
  DEVELOPER_ACTION_NEEDED: { dot: 'bg-danger', label: 'Action needed' },
  REJECTED: { dot: 'bg-danger', label: 'Rejected' },
  PENDING_BINARY_APPROVAL: { dot: 'bg-info', label: 'Waiting for app version' },
  DEVELOPER_REMOVED_FROM_SALE: { dot: 'bg-fg/30', label: 'Removed from sale' },
  REMOVED_FROM_SALE: { dot: 'bg-fg/30', label: 'Removed from sale' },
};

/** The Subscriptions tab of an app's page. */
export function SubscriptionsTab({ appId }: { appId: string }) {
  const app = (useApps().data ?? []).find((a) => a.id === appId) ?? null;
  const linked = Boolean(app?.ascCredentialId && app.ascAppId);
  const catalog = useCatalog(linked ? appId : null);
  const drafts = (usePlans(appId).data ?? []).filter((p) => p.status === 'draft');
  const openPlan = useUi((s) => s.openPlan);

  if (!app || !linked) {
    return (
      <Centered
        title="Not connected to App Store Connect"
        body="Subscriptions are managed through App Store Connect. Connect this app with an API key to see and set them up."
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Auto-renewable subscriptions</h2>
        <IconButton
          label="Refresh from App Store Connect"
          size="sm"
          tipAlign="end"
          onClick={() => void catalog.refetch()}
        >
          <span
            className={cn(
              'inline-flex',
              catalog.isFetching && 'animate-spin motion-reduce:animate-none',
            )}
          >
            <RefreshIcon />
          </span>
        </IconButton>
      </div>

      <AskAgent appName={app.name} />

      {drafts.length > 0 && (
        <div className="card flex items-center gap-4 px-5 py-4">
          <span aria-hidden="true" className="mt-0.5 size-2 shrink-0 rounded-full bg-accent" />
          <p className="min-w-0 flex-1 text-[13.5px]">
            <span className="font-medium">
              {drafts.length} plan{drafts.length === 1 ? '' : 's'} waiting for your review
            </span>
            <span className="text-fg-muted"> · {drafts[0]?.title}</span>
          </p>
          <Button size="sm" variant="primary" onClick={() => drafts[0] && openPlan(drafts[0].id)}>
            Review
          </Button>
        </div>
      )}

      {catalog.isPending ? (
        <p className="py-10 text-center text-[13px] text-fg-muted">
          Reading subscriptions from App Store Connect…
        </p>
      ) : catalog.isError ? (
        <div role="alert" className="card px-5 py-4 text-[13px] leading-5">
          <p className="font-medium">Couldn’t read subscriptions</p>
          <p className="mt-0.5 text-fg-muted">
            {catalog.error instanceof AppErrorClient
              ? catalog.error.message
              : 'Something went wrong.'}
          </p>
        </div>
      ) : catalog.data.groups.length === 0 ? (
        <Centered
          title={`${app.name} has no subscriptions yet`}
          body="Ask the agent above: it reads your paywall code, proposes groups, prices and trials, and you approve a plan before anything is created."
        />
      ) : (
        catalog.data.groups.map((g) => <GroupCard key={g.id} group={g} />)
      )}
    </div>
  );
}

function AskAgent({ appName }: { appName: string }) {
  const { open, toggle, send, pending } = useAgent();
  const go = useUi((s) => s.view);
  return (
    <section className="card flex items-center gap-4 px-5 py-4">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent [&>svg]:size-[18px]"
      >
        <SparkIcon />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium">Let the agent set up subscriptions</p>
        <p className="mt-0.5 text-[13px] leading-5 text-fg-muted">
          It reads your paywall code and current catalog, then drafts a plan: groups, prices for
          every territory and free trials. You approve each step.
        </p>
      </div>
      <Button
        variant="primary"
        {...(pending ? { disabledReason: 'The agent is busy with another reply' } : {})}
        onClick={() => {
          if (!open) toggle();
          void send(
            `Set up subscriptions for ${appName}. Read my paywall code and the current App Store catalog first, suggest a sensible group, tiers, US prices and free trials, then draft the plan.`,
            { view: go, appName },
          );
        }}
      >
        Ask the agent
      </Button>
    </section>
  );
}

function GroupCard({ group: g }: { group: Catalog[number] }) {
  return (
    <section
      className="card overflow-hidden"
      aria-label={`Group ${g.displayName ?? g.referenceName}`}
    >
      <header className="flex items-baseline gap-2 border-b border-border px-5 py-3.5">
        <h2 className="text-[15px] font-semibold">{g.displayName ?? g.referenceName}</h2>
        {g.displayName && (
          <span className="text-[12.5px] text-fg-muted">Reference: {g.referenceName}</span>
        )}
        <span className="ml-auto text-[12.5px] text-fg-muted">
          {g.subscriptions.length} subscription{g.subscriptions.length === 1 ? '' : 's'}
        </span>
      </header>
      <table className="w-full text-left text-[13px]">
        <thead className="text-[11.5px] tracking-wide text-fg-muted uppercase">
          <tr>
            <th scope="col" className="px-5 py-2 font-medium">
              Subscription
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Renews
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              US price
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Free trial
            </th>
            <th scope="col" className="px-5 py-2 font-medium">
              Status
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">
          {g.subscriptions.map((s) => {
            const st = STATE[s.state] ?? {
              dot: 'bg-fg/30',
              label: s.state.replaceAll('_', ' ').toLowerCase(),
            };
            return (
              <tr key={s.id}>
                <td className="px-5 py-3">
                  <p className="font-medium">{s.name}</p>
                  <p className="mt-0.5 font-mono text-[11.5px] text-fg-muted">{s.productId}</p>
                </td>
                <td className="px-3 py-3">{s.period ? (PERIOD[s.period] ?? s.period) : '–'}</td>
                <td className="px-3 py-3 tabular-nums">
                  {s.usdPrice ? `$${s.usdPrice}` : <span className="text-fg-muted">Not set</span>}
                </td>
                <td className="px-3 py-3">
                  {s.introOffer ? (
                    s.introOffer.mode === 'FREE_TRIAL' ? (
                      (TRIAL[s.introOffer.duration] ?? s.introOffer.duration)
                    ) : (
                      'Intro price'
                    )
                  ) : (
                    <span className="text-fg-muted">None</span>
                  )}
                </td>
                <td className="px-5 py-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={cn('size-1.5 rounded-full', st.dot)} />
                    {st.label}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Centered({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center">
      <span
        aria-hidden="true"
        className="mb-4 flex size-11 items-center justify-center rounded-xl bg-accent/12 text-accent [&>svg]:size-5"
      >
        <StoreIcon />
      </span>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-1 max-w-md text-[13px] leading-5 text-fg-muted">{body}</p>
    </div>
  );
}
