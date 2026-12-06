// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { ReleaseBuilds } from './ReleaseBuilds';

const APP = '00000000-0000-4000-8000-000000000001';
const suggested = {
  store: 'google_play',
  source: 'pubspec.yaml',
  build: {
    argv: ['flutter', 'build', 'appbundle', '--release'],
    cwd: '',
    timeoutMinutes: 45,
    artifact: 'build/app/outputs/bundle/release',
    copyFiles: ['android/key.properties'],
  },
};
afterEach(cleanup);

function setup() {
  const invoke = vi.fn(async (channel: string) =>
    channel === 'apps.releaseBuilds'
      ? {
          ok: true,
          data: { builds: { app_store: null, google_play: null }, suggestions: [suggested] },
        }
      : { ok: true, data: { app_store: null, google_play: suggested.build } },
  );
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = render(
    <QueryClientProvider client={client}>
      <ReleaseBuilds appId={APP} />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('sets up a suggested build from the keyboard and passes axe', async () => {
  const { container, invoke } = setup();
  const user = userEvent.setup();
  const region = await screen.findByRole('region', { name: 'Build and upload for testers' });
  await within(region).findByText(/Not set · suggested/);
  const setUp = within(region).getAllByRole('button', { name: 'Set up' })[1];
  setUp?.focus();
  await user.keyboard('{Enter}');
  const form = within(region).getByRole('form', { name: 'Google Play build' });
  expect(
    (within(form).getByRole('textbox', { name: 'Build command' }) as HTMLInputElement).value,
  ).toBe('flutter build appbundle --release');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  await user.click(within(form).getByRole('button', { name: 'Save build' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.setReleaseBuild', {
      appId: APP,
      store: 'google_play',
      build: suggested.build,
    }),
  );
});

it('rejects an output path outside the repo', async () => {
  const { invoke } = setup();
  const user = userEvent.setup();
  const region = await screen.findByRole('region', { name: 'Build and upload for testers' });
  await user.click(
    (await within(region).findAllByRole('button', { name: 'Set up' }))[0] as HTMLElement,
  );
  const form = within(region).getByRole('form', { name: 'App Store build' });
  await user.type(
    within(form).getByRole('textbox', { name: 'Build command' }),
    'flutter build ipa',
  );
  await user.type(within(form).getByRole('textbox', { name: 'Build output' }), '../out');
  await user.click(within(form).getByRole('button', { name: 'Save build' }));
  expect(
    within(form).getByRole('textbox', { name: 'Build output' }).getAttribute('aria-invalid'),
  ).toBe('true');
  expect(invoke).not.toHaveBeenCalledWith('apps.setReleaseBuild', expect.anything());
});
