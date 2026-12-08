import type { CredentialSummary } from '@daybreak/contracts';
import { Fragment, useState } from 'react';
import { Button } from '@daybreak/ui';
import { KeyIcon } from '../../icons';
import { useCredentials } from '../../lib/credentials';
import { useApps } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { VendorNumberForm } from '../sales/VendorNumberForm';
import { PlayReportsForm } from '../sales/PlayReportsForm';
import { RevenueCatForm } from './RevenueCatForm';
import { SentryForm } from './SentryForm';
import { AppleAdsForm } from './AppleAdsForm';
import { Group, Mono, Page, Row, Status } from './parts';

const KIND: Record<CredentialSummary['kind'], string> = {
  asc: 'App Store Connect',
  play: 'Google Play',
  sentry: 'Sentry',
  revenuecat: 'RevenueCat',
  github: 'GitHub',
  llm: 'Model API',
  apple_ads: 'Apple Ads',
};

const date = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function KeysSettings() {
  const keys = useCredentials();
  const apps = useApps().data ?? [];
  const openAddApp = useUi((s) => s.openAddApp);
  const usedBy = (id: string) =>
    apps.filter((a) => a.ascCredentialId === id || a.playCredentialId === id).map((a) => a.name);

  const add = (
    <Button size="sm" variant="secondary" onClick={() => openAddApp()}>
      Add a key
    </Button>
  );

  return (
    <Page
      title="Store keys"
      description="API keys Daybreak uses to talk to App Store Connect and Google Play. They’re encrypted by macOS and never shown to the app’s screens or to agents."
    >
      <Group
        title="Saved keys"
        action={add}
        footer="Keys are added through the Add app flow, which checks each one with the store before saving it."
      >
        {keys.isPending && <Row label="Loading…" />}
        {keys.data?.length === 0 && (
          <Row
            label="No keys yet"
            description="Add an App Store Connect (.p8) or Google Play (.json) key to connect your apps."
          />
        )}
        {keys.data?.map((k) => {
          const users = usedBy(k.id);
          return (
            <Fragment key={k.id}>
              <Row
                icon={
                  <span
                    aria-hidden="true"
                    className="flex size-8 items-center justify-center rounded-lg bg-fg/[0.05] text-fg-muted [&>svg]:size-4"
                  >
                    <KeyIcon />
                  </span>
                }
                label={k.label}
                description={
                  <>
                    {KIND[k.kind]} · <Mono>•••• {k.last4}</Mono>
                    <span className="block">{k.detail}</span>
                    <span className="block">
                      {k.kind === 'apple_ads'
                        ? 'Used for search popularity on every app'
                        : users.length
                          ? `Used by ${users.join(', ')}`
                          : 'Not used by any app yet'}
                    </span>
                  </>
                }
              >
                <span className="text-[12px] text-fg-muted">Added {date(k.addedAt)}</span>
              </Row>
              {k.kind === 'asc' && <VendorRow credentialId={k.id} current={k.vendorNumber} />}
              {k.kind === 'play' && (
                <PlayReportsRow credentialId={k.id} current={k.reportsBucket} />
              )}
            </Fragment>
          );
        })}
      </Group>
      <RevenueCatGroup />
      <SentryGroup />
      <AppleAdsGroup />
    </Page>
  );
}

/** Sales reports need Apple's vendor number; it lives with the key that reads them. */
function VendorRow({ credentialId, current }: { credentialId: string; current: string | null }) {
  const [editing, setEditing] = useState(false);
  return (
    <Row
      className="bg-fg/[0.015] pl-16"
      label={
        <span className="flex items-center gap-3">
          Sales reports
          {current ? (
            <Status tone="ok">Vendor {current}</Status>
          ) : (
            <Status tone="off">Not set up</Status>
          )}
        </span>
      }
      description={
        editing || !current ? (
          <span className="mt-2 block">
            <VendorNumberForm
              credentialId={credentialId}
              current={current}
              onDone={() => setEditing(false)}
            />
          </span>
        ) : (
          'Daybreak fetches daily downloads and proceeds for the apps on this key.'
        )
      }
    >
      {current && !editing && (
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          Change
        </Button>
      )}
    </Row>
  );
}

function RevenueCatGroup() {
  const [adding, setAdding] = useState(false);
  return (
    <Group
      title="Subscriptions"
      footer="RevenueCat adds MRR, active subscriptions and trials to each app’s Sales tab."
    >
      {adding ? (
        <div className="px-4 py-4">
          <RevenueCatForm onDone={() => setAdding(false)} />
        </div>
      ) : (
        <Row
          label="RevenueCat"
          description="Connect a project with a secret API key. One key per project."
        >
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            Add RevenueCat key
          </Button>
        </Row>
      )}
    </Group>
  );
}

function SentryGroup() {
  const [adding, setAdding] = useState(false);
  return (
    <Group
      title="Crashes"
      footer="Sentry adds new and spiking crashes to each app’s Crashes tab and your morning brief."
    >
      {adding ? (
        <div className="px-4 py-4">
          <SentryForm onDone={() => setAdding(false)} />
        </div>
      ) : (
        <Row
          label="Sentry"
          description="Connect with a read-only auth token. One per organization."
        >
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            Add Sentry token
          </Button>
        </Row>
      )}
    </Group>
  );
}

function AppleAdsGroup() {
  const [adding, setAdding] = useState(false);
  return (
    <Group
      title="Search popularity"
      footer="Optional. Apple Ads shows how often each tracked keyword is searched, from Apple’s own data. Daybreak only reads it."
    >
      {adding ? (
        <div className="px-4 py-4">
          <AppleAdsForm onDone={() => setAdding(false)} />
        </div>
      ) : (
        <Row
          label="Apple Ads"
          description="Connect an Apple Ads API user with its private key (.pem)."
        >
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            Add Apple Ads key
          </Button>
        </Row>
      )}
    </Group>
  );
}

/** Play installs come from a Cloud Storage bucket; its name lives with the Play key. */
function PlayReportsRow({
  credentialId,
  current,
}: {
  credentialId: string;
  current: string | null;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <Row
      className="bg-fg/[0.015] pl-16"
      label={
        <span className="flex items-center gap-3">
          Install reports
          {current ? <Status tone="ok">Connected</Status> : <Status tone="off">Not set up</Status>}
        </span>
      }
      description={
        editing || !current ? (
          <span className="mt-2 block">
            <PlayReportsForm
              credentialId={credentialId}
              current={current}
              onDone={() => setEditing(false)}
            />
          </span>
        ) : (
          <>
            Daybreak reads daily installs from <Mono>gs://{current}</Mono>.
          </>
        )
      }
    >
      {current && !editing && (
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          Change
        </Button>
      )}
    </Row>
  );
}
