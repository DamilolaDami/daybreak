import type { ActivityData } from '@daybreak/contracts';

export type Connection = ActivityData['connections'][number];

/** How each kind of sync reads in a sentence. */
export const SOURCE_LABEL: Record<Connection['source'], string> = {
  reviews: 'Reviews',
  sales: 'Sales',
  crashes: 'Crashes',
  analytics: 'App Store analytics',
  keywords: 'Keyword ranks',
  store: 'App Store status',
};

/** A problem the user can do something about: errors and unfinished setup. */
export const needsYou = (c: Connection) => c.status === 'error' || c.status === 'setup';

/**
 * The one action that actually fixes a connection. A rejected or wrong key is
 * fixed in Store keys, not by retrying; only temporary failures get "Try again".
 */
export type Fix = { kind: 'keys' | 'check'; label: string; hint: string };
export function fixFor(c: Connection): Fix {
  if (c.status === 'setup')
    return { kind: 'keys', label: 'Set up', hint: `Finish setting up ${c.label} in Store keys` };
  switch (c.errorCode) {
    case 'AUTH_EXPIRED':
    case 'FORBIDDEN':
    case 'INVALID_INPUT':
    case 'NOT_FOUND':
      return {
        kind: 'keys',
        label: 'Fix in Store keys',
        hint: `Open Store keys to fix ${c.label}`,
      };
    default:
      return c.canCheck && c.source !== 'store'
        ? { kind: 'check', label: 'Try again', hint: `Check ${c.label} again now` }
        : { kind: 'keys', label: 'Open Store keys', hint: `Review ${c.label} in Store keys` };
  }
}

/** A short, plain sentence for what went wrong. */
export function problemText(c: Connection): string {
  if (c.status === 'setup') return c.detail;
  switch (c.errorCode) {
    case 'AUTH_EXPIRED':
      return 'The store rejected Daybreak’s key, so nothing new is coming in.';
    case 'FORBIDDEN':
      return 'The key doesn’t have permission for this app.';
    case 'RATE_LIMITED':
      return 'The store asked Daybreak to slow down. It will try again soon.';
    case 'UNAVAILABLE':
      return 'The store couldn’t be reached.';
    case 'NOT_FOUND':
      return 'The app or report couldn’t be found with this key.';
    case 'INVALID_INPUT':
      return 'Setup isn’t finished for this connection.';
    default:
      return 'The last sync didn’t finish.';
  }
}
