import { describe, expect, it } from 'vitest';
import { countryName, flagOf, regionOf } from './flags';

describe('review flags', () => {
  it('reads Apple territories, two-letter codes and Play locales', () => {
    expect(regionOf('GBR', 'en')).toBe('GB');
    expect(regionOf('us', null)).toBe('US');
    expect(regionOf(null, 'en_CA')).toBe('CA');
    expect(regionOf(null, 'pt-BR')).toBe('BR');
  });
  it('gives up rather than guessing', () => {
    expect(regionOf('ZZZ', 'en')).toBeNull();
    expect(regionOf(null, 'en')).toBeNull();
    expect(regionOf(null, null)).toBeNull();
  });
  it('builds the flag and the country name', () => {
    expect(flagOf('GB')).toBe('🇬🇧');
    expect(countryName('DE')).toMatch(/Germany|Deutschland/);
  });
});
