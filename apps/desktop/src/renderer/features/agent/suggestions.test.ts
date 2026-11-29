import { describe, expect, it } from 'vitest';
import { suggestionsFor } from './suggestions';

describe('chat suggestions', () => {
  it('follow the app and tab on screen', () => {
    const builds = suggestionsFor({ view: 'App', appName: 'Curio', tab: 'builds' });
    expect(builds.every((s) => s.includes('Curio'))).toBe(true);
    expect(builds.join(' ')).toMatch(/TestFlight/);
    expect(suggestionsFor({ view: 'App', appName: 'Curio', tab: 'reviews' }).join(' ')).toMatch(
      /repl/i,
    );
    expect(suggestionsFor({ view: 'App', appName: 'Curio', tab: 'overview' }).join(' ')).toMatch(
      /App Review/,
    );
  });

  it('never name an app when none is on screen', () => {
    for (const view of ['Today', 'Reviews', 'Plans', 'Settings']) {
      expect(suggestionsFor({ view, appName: null }).join(' ')).not.toMatch(/Curio|RestDay/);
    }
  });
});

it('offers release-analysis questions on the impact tab', () => {
  const suggestions = suggestionsFor({ view: 'App', appName: 'Curio', tab: 'impact' });
  expect(suggestions.every((suggestion) => suggestion.includes('Curio'))).toBe(true);
  expect(suggestions.join(' ')).toContain('release');
  expect(suggestions.join(' ')).toContain('evidence');
});
