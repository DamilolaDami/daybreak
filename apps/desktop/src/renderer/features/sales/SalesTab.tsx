import { useState, type ReactNode } from 'react';
import type { App } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { RefreshIcon } from '../../icons';
import { useSalesSummary, useSalesSyncing, useSyncSales } from '../../lib/ipc';
import { ago } from '../../lib/time';
import { useUi } from '../../lib/ui-store';
import { Segmented } from '../app/Segmented';
import { PlayReportsForm } from './PlayReportsForm';
import { SalesReport } from './SalesReport';
import { SubscriptionStrip } from './SubscriptionStrip';
import { VendorNumberForm } from './VendorNumberForm';

type Period = 7 | 30 | 90;
const PERIODS: { id: `${Period}`; label: string }[] = [
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
];

/** Downloads and estimated proceeds from Apple's daily sales reports. */
export function SalesTab({ app }: { app: App }) {
  const [days, setDays] = useState<Period>(30);
  const [store, setStore] = useState<'app_store' | 'google_play'>(
    app.ascAppId || !app.packageName ? 'app_store' : 'google_play',
  );
  const q = useSalesSummary(app.id, days, store);
  const s = q.data;
  const syncing = useSalesSyncing(s?.credentialId ?? null);
  const sync = useSyncSales();

  let body: ReactNode;
  if (!s) {
    body = q.isError ? (
      <Notice title="Couldn’t load sales" body="Something went wrong reading saved reports." />
    ) : (
      <Skeleton />
    );
  } else if (s.setup === 'no_app_store') {
    body = (
      <Notice
        title={store === 'app_store' ? 'Not on the App Store' : 'Not on Google Play'}
        body={
          store === 'app_store'
            ? 'Connect this app with an App Store Connect key to see downloads and proceeds.'
            : 'Connect this app with a Google Play service account to see installs.'
        }
      />
    );
  } else if (s.setup === 'needs_vendor' && s.credentialId) {
    body = <VendorSetup credentialId={s.credentialId} />;
  } else if (s.setup === 'needs_bucket' && s.credentialId) {
    body = (
      <section
        aria-label="Set up Google Play installs"
        className="card flex flex-col gap-4 px-6 py-6"
      >
        <div>
          <h3 className="text-[15px] font-semibold">Where Play keeps your reports</h3>
          <p className="mt-1 max-w-[62ch] text-[13px] leading-5 text-fg-muted">
            Google Play writes daily install reports to a Cloud Storage bucket in your developer
            account. Paste its URI once and Daybreak reads the last 90 days, then keeps up.
          </p>
        </div>
        <PlayReportsForm credentialId={s.credentialId} current={null} />
      </section>
    );
  } else {
    body = (
      <>
        {s.lastError && (
          <Notice tone="danger" title="The last fetch didn’t finish" body={s.lastError} />
        )}
        <SalesReport appId={app.id} s={s} days={days} syncing={!!syncing} />
      </>
    );
  }

  return (
    <div className="flex w-full max-w-[1040px] flex-col gap-6 px-8 pt-7 pb-14">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] leading-tight font-bold tracking-[-0.02em]">
            Sales &amp; downloads
          </h2>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            {syncing
              ? `Fetching reports from ${store === 'app_store' ? 'Apple' : 'Google Play'}…`
              : `From ${store === 'app_store' ? 'Apple’s daily sales reports' : 'Google Play’s install reports'}${
                  s?.lastSyncedAt ? ` · updated ${ago(s.lastSyncedAt)}` : ''
                }`}
          </p>
        </div>
        {s && s.stores.length > 1 && (
          <Segmented
            label="Store"
            value={store}
            onChange={setStore}
            options={[
              { id: 'app_store', label: 'App Store' },
              { id: 'google_play', label: 'Google Play' },
            ]}
          />
        )}
        {s?.setup === 'ready' && (
          <>
            <Segmented
              label="Period"
              value={`${days}`}
              onChange={(v) => setDays(Number(v) as Period)}
              options={PERIODS}
            />
            <Button
              variant="secondary"
              size="sm"
              loading={!!syncing || sync.isPending}
              tooltip="Fetch any reports published since the last sync"
              onClick={() => sync.mutate(app.id)}
            >
              <span aria-hidden="true" className="[&>svg]:size-3.5">
                <RefreshIcon />
              </span>
              Fetch now
            </Button>
          </>
        )}
      </header>
      {body}
      <SubscriptionStrip appId={app.id} />
    </div>
  );
}

function VendorSetup({ credentialId }: { credentialId: string }) {
  const openSettings = useUi((s) => s.openSettings);
  return (
    <section aria-label="Set up sales" className="card flex flex-col gap-4 px-6 py-6">
      <div>
        <h3 className="text-[15px] font-semibold">One number to unlock sales</h3>
        <p className="mt-1 max-w-[60ch] text-[13px] leading-5 text-fg-muted">
          Apple’s sales reports are filed under your vendor number. Add it once and Daybreak fetches
          the last 90 days, then keeps them up to date. Agents can then answer questions about
          downloads and proceeds.
        </p>
      </div>
      <VendorNumberForm credentialId={credentialId} current={null} />
      <div className="flex items-center gap-1 text-[12px] text-fg-muted">
        It’s saved with your App Store key. Change it any time in
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-[12px] text-accent"
          onClick={() => openSettings('keys')}
        >
          Settings → Store keys
        </Button>
      </div>
    </section>
  );
}

function Notice({
  title,
  body,
  tone = 'info',
}: {
  title: string;
  body: string;
  tone?: 'info' | 'danger';
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'card flex items-start gap-3 px-5 py-4',
        tone === 'danger' && 'bg-danger/[0.05]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-1.5 size-2 shrink-0 rounded-full',
          tone === 'danger' ? 'bg-danger' : 'bg-fg/30',
        )}
      />
      <div className="text-[13px] leading-5">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-fg-muted">{body}</p>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading sales" className="flex flex-col gap-6">
      <div className="h-[104px] animate-pulse rounded-2xl bg-fg/[0.05] motion-reduce:animate-none" />
      <div className="h-[280px] animate-pulse rounded-2xl bg-fg/[0.05] motion-reduce:animate-none" />
    </div>
  );
}
