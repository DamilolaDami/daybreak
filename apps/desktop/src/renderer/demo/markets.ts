import type { Output } from '@daybreak/contracts';
import { FERNLY } from './apps';

type Row = [
  territory: string,
  name: string,
  language: string,
  locale: string,
  share: number,
  conv: number,
  localized: boolean,
];

// Fernly: English-only listing; Germany and France bring real traffic.
const FERNLY_ROWS: Row[] = [
  ['US', 'United States', 'English', 'en-US', 0.5, 0.44, true],
  ['GB', 'United Kingdom', 'English', 'en-GB', 0.14, 0.46, true],
  ['DE', 'Germany', 'German', 'de-DE', 0.11, 0.21, false],
  ['CA', 'Canada', 'English', 'en-CA', 0.07, 0.43, true],
  ['FR', 'France', 'French', 'fr-FR', 0.05, 0.18, false],
  ['AU', 'Australia', 'English', 'en-AU', 0.05, 0.45, true],
  ['NL', 'Netherlands', 'Dutch', 'nl-NL', 0.02, 0.3, false],
  ['IN', 'India', 'English', 'en-GB', 0.02, 0.25, true],
];
const IMPRESSIONS = 48_200;
const PAGE_RATE = 0.11;

/** Countries for the demo: Fernly has two worth translating for; other apps have none. */
export function asoMarkets(appId: string): Output<'aso.markets'> {
  const rows =
    appId === FERNLY ? FERNLY_ROWS : FERNLY_ROWS.map((r): Row => [...r.slice(0, 6), true] as Row);
  const markets = rows.map(([territory, name, language, locale, share, conv, localized]) => {
    const impressions = Math.round(IMPRESSIONS * share);
    const pageViews = Math.round(impressions * PAGE_RATE);
    return {
      territory,
      code: territory,
      name,
      language,
      locale,
      impressions,
      pageViews,
      gets: Math.round(pageViews * conv),
      share,
      conversion: conv,
      localized,
    };
  });
  return {
    days: 30,
    locales: appId === FERNLY ? ['en-US', 'en-GB'] : ['en-US', 'de-DE', 'fr-FR', 'nl-NL'],
    markets,
    gaps: markets.filter((m) => !m.localized && m.share >= 0.03).map((m) => m.territory),
    localizedConversion: 0.44,
    notes: [],
  };
}
