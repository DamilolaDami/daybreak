// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { App, Listing } from '@daybreak/contracts';
import { Overview } from './Overview';

const app = {
  id: '00000000-0000-4000-8000-0000000000a1',
  name: 'Fernly',
  ascAppId: '123',
  ascCredentialId: 'c',
} as App;
const version = (versionString: string, state: string) => ({
  id: `v${versionString}`,
  localizationId: `l${versionString}`,
  versionString,
  state,
  editable: state === 'PREPARE_FOR_SUBMISSION',
  locale: 'en-US',
  description: null,
  keywords: null,
  promotionalText: null,
  whatsNew: null,
  supportUrl: null,
  marketingUrl: null,
});
const shots = (label: string, url: string) => [
  { displayType: 'APP_IPHONE_67', label, urls: [{ url, width: 1290, height: 2796 }] },
];
const listing: Listing = {
  name: 'Fernly',
  subtitle: 'Plant care',
  primaryCategory: null,
  secondaryCategory: null,
  privacyPolicyUrl: null,
  iconUrl: null,
  live: version('2.8.0', 'READY_FOR_SALE'),
  next: version('2.9.0', 'PREPARE_FOR_SUBMISSION'),
  nextInfo: null,
  screenshots: shots('iPhone 6.7″', 'https://cdn.example/live.png'),
  nextScreenshots: shots('iPhone 6.7″', 'https://cdn.example/new.png'),
};

afterEach(cleanup);

it('shows the screenshots of the version being viewed, so new uploads appear', async () => {
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: {
      invoke: vi.fn(async () => ({ ok: false, error: { code: 'UNKNOWN', message: 'n/a' } })),
      onEvent: () => () => undefined,
    },
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Overview app={app} listing={listing} />
    </QueryClientProvider>,
  );
  const shot = () =>
    screen.getByRole('img', { name: 'iPhone 6.7″ screenshot 1' }).getAttribute('src');
  expect(shot()).toContain(encodeURIComponent('https://cdn.example/new.png'));

  const user = userEvent.setup();
  screen.getByRole('radio', { name: 'Live 2.8.0' }).focus();
  await user.keyboard('{Enter}');
  expect(shot()).toContain(encodeURIComponent('https://cdn.example/live.png'));
});
