import type { App } from '@daybreak/contracts';
import { useListing } from '../../lib/ipc';

/** The public listing belongs to the app title bar, separate from its tabs. */
export function AppStoreLink({ app }: { app: Pick<App, 'id' | 'ascAppId'> }) {
  const listing = useListing(app.ascAppId ? app.id : null);
  if (!app.ascAppId || !listing.data?.live) return null;
  return (
    <a
      href={`https://apps.apple.com/app/id${app.ascAppId}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-accent hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      View on the App Store <span aria-hidden="true">↗</span>
    </a>
  );
}
