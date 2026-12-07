import type { ReactNode } from 'react';
import revenueCatIcon from '../../assets/brands/revenuecat.svg';
import sentryIcon from '../../assets/brands/sentry.png';

/**
 * The services' own icons, bundled with the app (downloaded once from each
 * site's favicon) so nothing is fetched at runtime and CSP stays 'self'.
 */
const ICON = { sentry: sentryIcon, revenuecat: revenueCatIcon } as const;

export function ServiceMark({
  service,
  size = 40,
}: {
  service: 'sentry' | 'revenuecat';
  size?: number;
}) {
  return (
    <img
      src={ICON[service]}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      className="service-mark"
      style={{ borderRadius: size * 0.22 }}
    />
  );
}

/** Where each service hands out the key Daybreak needs. */
export const KEY_PAGES = {
  sentry: (base = 'https://sentry.io') => `${base}/settings/account/api/auth-tokens/`,
  revenuecat: 'https://app.revenuecat.com/',
  revenuecatDocs: 'https://www.revenuecat.com/docs/projects/authentication',
  appleAds: 'https://ads.apple.com/',
  appleAdsDocs:
    'https://developer.apple.com/documentation/apple-ads-platform-api/implementing-oauth-for-the-apple-ads-platform-api',
};

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {children}
      <span aria-hidden="true"> ↗</span>
      <span className="sr-only"> (opens in your browser)</span>
    </a>
  );
}
