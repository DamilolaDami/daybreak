import type { AsoMarkets, Market } from '@daybreak/contracts';

/**
 * App Store territories and the locale most people there read. Where a
 * country has several languages, this is the one most App Store pages use.
 */
const LOCALE_OF: Record<string, string> = {
  US: 'en-US',
  GB: 'en-GB',
  CA: 'en-CA',
  AU: 'en-AU',
  NZ: 'en-AU',
  IE: 'en-GB',
  IN: 'en-GB',
  SG: 'en-GB',
  ZA: 'en-GB',
  NG: 'en-GB',
  PH: 'en-US',
  DE: 'de-DE',
  AT: 'de-DE',
  CH: 'de-DE',
  FR: 'fr-FR',
  BE: 'fr-FR',
  ES: 'es-ES',
  MX: 'es-MX',
  AR: 'es-MX',
  CO: 'es-MX',
  CL: 'es-MX',
  PE: 'es-MX',
  BR: 'pt-BR',
  PT: 'pt-PT',
  IT: 'it',
  NL: 'nl-NL',
  SE: 'sv',
  NO: 'no',
  DK: 'da',
  FI: 'fi',
  PL: 'pl',
  CZ: 'cs',
  SK: 'sk',
  HU: 'hu',
  RO: 'ro',
  HR: 'hr',
  GR: 'el',
  TR: 'tr',
  RU: 'ru',
  UA: 'uk',
  IL: 'he',
  SA: 'ar-SA',
  AE: 'ar-SA',
  EG: 'ar-SA',
  JP: 'ja',
  KR: 'ko',
  CN: 'zh-Hans',
  TW: 'zh-Hant',
  HK: 'zh-Hant',
  TH: 'th',
  VN: 'vi',
  ID: 'id',
  MY: 'ms',
};

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const languages = new Intl.DisplayNames(['en'], { type: 'language' });

/** Apple usually reports a code ("DE"), but accept a country name too. */
const CODE_OF_NAME = new Map(
  Object.keys(LOCALE_OF).map((code) => [regions.of(code)?.toLowerCase() ?? code, code]),
);
const codeOf = (territory: string) => {
  const t = territory.trim();
  return /^[A-Za-z]{2}$/.test(t) ? t.toUpperCase() : (CODE_OF_NAME.get(t.toLowerCase()) ?? null);
};

/** Chinese scripts are different languages to a reader; everything else matches on the base. */
const languageKey = (locale: string) =>
  locale.startsWith('zh') ? locale : (locale.split('-')[0] ?? locale);
const languageName = (locale: string) =>
  languages.of(locale.startsWith('zh') ? locale : languageKey(locale)) ?? locale;

/** A market is worth translating for once it brings real traffic. */
const MIN_SHARE = 0.03;
const MIN_IMPRESSIONS = 300;
/** Conversion on fewer page views than this is noise. */
const MIN_PAGE_VIEWS = 30;

/**
 * Where people see the app, by country, and which of those countries get a
 * page that isn't in their language. Locales of null means the listing
 * couldn't be read: every market is then left unflagged.
 */
export function marketsFrom(input: {
  days: number;
  territories: { territory: string; impressions: number; pageViews: number; gets: number }[];
  locales: string[] | null;
  notes?: string[];
}): AsoMarkets {
  const total = input.territories.reduce((n, t) => n + t.impressions, 0);
  const have = new Set((input.locales ?? []).map(languageKey));
  const all: Market[] = input.territories
    .filter((t) => t.impressions > 0)
    .map((t) => {
      const code = codeOf(t.territory);
      const locale = code ? (LOCALE_OF[code] ?? null) : null;
      return {
        territory: t.territory,
        code: code && regions.of(code) !== code ? code : null,
        name: (code && regions.of(code)) || t.territory,
        impressions: t.impressions,
        pageViews: t.pageViews,
        gets: t.gets,
        share: total > 0 ? t.impressions / total : 0,
        conversion: t.pageViews >= MIN_PAGE_VIEWS ? t.gets / t.pageViews : null,
        language: locale ? languageName(locale) : null,
        locale,
        localized: !locale || input.locales === null || have.has(languageKey(locale)),
      };
    })
    .sort((a, b) => b.impressions - a.impressions);

  const inLanguage = all.filter((m) => m.locale && m.localized);
  const views = inLanguage.reduce((n, m) => n + m.pageViews, 0);
  const gaps = all
    .filter((m) => !m.localized && m.share >= MIN_SHARE && m.impressions >= MIN_IMPRESSIONS)
    .slice(0, 3);
  return {
    days: input.days,
    locales: input.locales,
    markets: all.slice(0, 12),
    gaps: gaps.map((m) => m.territory),
    localizedConversion:
      views >= MIN_PAGE_VIEWS ? inLanguage.reduce((n, m) => n + m.gets, 0) / views : null,
    notes: input.notes ?? [],
  };
}
