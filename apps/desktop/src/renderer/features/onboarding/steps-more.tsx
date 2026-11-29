import { useState } from 'react';
import { Button } from '@daybreak/ui';
import { useCredentials } from '../../lib/credentials';
import { useBriefRules, useSetBriefRules } from '../../lib/ipc';
import { RevenueCatForm } from '../settings/RevenueCatForm';
import { SentryForm } from '../settings/SentryForm';
import { ExternalLink, KEY_PAGES, ServiceMark } from '../settings/ServiceMark';
import { Select, Switch } from '../settings/parts';
import { NotificationPreview } from './previews';
import { PlayReportsForm } from '../sales/PlayReportsForm';
import { VendorNumberForm } from '../sales/VendorNumberForm';
import { Title, type HeadingRef } from './steps';

export function ExtrasStep({ heading }: { heading: HeadingRef }) {
  const creds = useCredentials().data ?? [];
  const [open, setOpen] = useState<'sentry' | 'revenuecat' | null>(null);
  const has = (kind: string) => creds.some((c) => c.kind === kind);
  const rows = [
    {
      id: 'sentry' as const,
      title: 'Sentry',
      text: 'New and spiking crashes in your brief, with the release they started in.',
      link: { href: KEY_PAGES.sentry(), label: 'Get a Sentry token' },
      form: <SentryForm onDone={() => setOpen(null)} />,
    },
    {
      id: 'revenuecat' as const,
      title: 'RevenueCat',
      text: 'MRR, active subscriptions and trials next to your downloads.',
      link: { href: KEY_PAGES.revenuecat, label: 'Get a RevenueCat key' },
      form: <RevenueCatForm onDone={() => setOpen(null)} />,
    },
  ];

  return (
    <>
      <Title
        heading={heading}
        lede="Both are optional and read-only. Add them now or any time from Settings → Store keys."
      >
        Crashes and subscriptions
      </Title>
      <ul className="mt-8 flex flex-col gap-3">
        {rows.map(({ id, title, text, link, form }) => (
          <li key={id} className="card p-4">
            <div className="flex items-center gap-4">
              <ServiceMark service={id} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold">{title}</span>
                <span className="mt-0.5 block text-[13px] leading-5 text-fg-muted">{text}</span>
                {!has(id) && (
                  <span className="mt-1 block text-[12.5px]">
                    <ExternalLink href={link.href}>{link.label}</ExternalLink>
                  </span>
                )}
              </span>
              {has(id) ? (
                <span className="flex items-center gap-1.5 text-[13px] text-success">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
                  Connected
                </span>
              ) : (
                open !== id && (
                  <Button size="sm" onClick={() => setOpen(id)}>
                    Connect
                  </Button>
                )
              )}
            </div>
            {open === id && !has(id) && (
              <div className="mt-4 border-t border-border pt-4">{form}</div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function BriefStep({ heading }: { heading: HeadingRef }) {
  const rules = useBriefRules().data;
  const setRules = useSetBriefRules();
  const hours = Array.from({ length: 24 }, (_, h) => ({
    value: h,
    label: new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' }),
  }));
  return (
    <>
      <Title
        heading={heading}
        lede="Daybreak writes it once a day while the app is running and keeps it on Today. You can mute apps or short reviews later in Settings."
      >
        When should your brief be ready?
      </Title>
      <div className="card mt-8 flex flex-col divide-y divide-border">
        <label className="flex items-center gap-4 px-5 py-4">
          <span className="flex-1">
            <span className="block text-[14px] font-medium">Write the brief at</span>
            <span className="block text-[12.5px] text-fg-muted">Your local time</span>
          </span>
          <Select<number>
            label="Brief time"
            value={rules?.hour ?? 8}
            options={hours}
            disabled={!rules}
            onChange={(hour) => setRules.mutate({ hour })}
          />
        </label>
        <div className="flex items-center gap-4 px-5 py-4">
          <span className="flex-1">
            <span className="block text-[14px] font-medium">Notify me when it’s ready</span>
            <span className="block text-[12.5px] text-fg-muted">
              One notification with the headline and how many things need you
            </span>
          </span>
          <Switch
            label="Notify when the brief is ready"
            checked={rules?.notify ?? true}
            disabled={!rules}
            onChange={(notify) => setRules.mutate({ notify })}
          />
        </div>
      </div>
      <div className="mt-6">
        <NotificationPreview hour={rules?.hour ?? 8} on={rules?.notify ?? true} />
      </div>
    </>
  );
}

/**
 * Sales need one more thing than the store key: Apple's vendor number, or the
 * Cloud Storage bucket Google Play writes reports to.
 */
export function SalesStep({ heading }: { heading: HeadingRef }) {
  const creds = useCredentials().data ?? [];
  const asc = creds.filter((c) => c.kind === 'asc');
  const play = creds.filter((c) => c.kind === 'play');
  return (
    <>
      <Title
        heading={heading}
        lede="Daily downloads and proceeds go into your brief and each app’s Sales tab. Reports are read-only."
      >
        Turn on sales reports
      </Title>
      <div className="mt-8 flex flex-col gap-3">
        {asc.length + play.length === 0 && (
          <p className="card px-5 py-4 text-[13px] leading-5 text-fg-muted">
            Add an app first, then come back here, or set this up later in Settings → Store keys.
          </p>
        )}
        {asc.map((c) => (
          <section key={c.id} aria-label={c.label} className="card p-5">
            <p className="text-[14px] font-semibold">App Store · {c.label}</p>
            <p className="mt-0.5 mb-3 text-[12.5px] leading-5 text-fg-muted">
              <ExternalLink href="https://appstoreconnect.apple.com/itc/payments_and_financial_reports">
                Open Payments and Financial Reports
              </ExternalLink>
            </p>
            <VendorNumberForm credentialId={c.id} current={c.vendorNumber} />
          </section>
        ))}
        {play.map((c) => (
          <section key={c.id} aria-label={c.label} className="card p-5">
            <p className="text-[14px] font-semibold">Google Play · {c.label}</p>
            <p className="mt-0.5 mb-3 text-[12.5px] leading-5 text-fg-muted">
              In{' '}
              <ExternalLink href="https://play.google.com/console/download-reports">
                Play Console → Download reports
              </ExternalLink>
              , copy the Cloud Storage URI (it starts with gs://pubsite_prod_).
            </p>
            <PlayReportsForm credentialId={c.id} current={c.reportsBucket} />
          </section>
        ))}
      </div>
    </>
  );
}
