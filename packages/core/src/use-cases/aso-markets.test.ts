import { describe, expect, it } from 'vitest';
import { marketsFrom } from './aso-markets';

const t = (territory: string, impressions: number, pageViews = 0, gets = 0) => ({
  territory,
  impressions,
  pageViews,
  gets,
});

describe('markets', () => {
  it('flags countries with real traffic that see a page not in their language', () => {
    const m = marketsFrom({
      days: 30,
      territories: [t('US', 6000, 500, 100), t('DE', 2000, 200, 18), t('JP', 100), t('GB', 1900)],
      locales: ['en-US'],
    });
    expect(m.markets.map((x) => [x.name, x.language, x.localized])).toEqual([
      ['United States', 'English', true],
      ['Germany', 'German', false],
      ['United Kingdom', 'English', true],
      ['Japan', 'Japanese', false],
    ]);
    // Japan has too little traffic to be worth a translation yet.
    expect(m.gaps).toEqual(['DE']);
    expect(m.markets[1]?.share).toBeCloseTo(0.2);
    expect(m.markets[1]?.conversion).toBeCloseTo(0.09);
    expect(m.localizedConversion).toBeCloseTo(0.2);
  });

  it('matches on language, keeps Chinese scripts apart and reads country names', () => {
    const m = marketsFrom({
      days: 30,
      territories: [t('Austria', 900), t('TW', 900), t('Atlantis', 50)],
      locales: ['de-DE', 'zh-Hans'],
    });
    expect(m.markets.map((x) => [x.territory, x.name, x.locale, x.localized])).toEqual([
      ['Austria', 'Austria', 'de-DE', true],
      ['TW', 'Taiwan', 'zh-Hant', false],
      ['Atlantis', 'Atlantis', null, true],
    ]);
    expect(m.gaps).toEqual(['TW']);
    expect(m.markets.map((x) => x.code)).toEqual(['AT', 'TW', null]);
  });

  it('flags nothing when the listing’s languages couldn’t be read', () => {
    const m = marketsFrom({ days: 30, territories: [t('DE', 900)], locales: null, notes: ['x'] });
    expect(m.gaps).toEqual([]);
    expect(m.notes).toEqual(['x']);
  });
});
