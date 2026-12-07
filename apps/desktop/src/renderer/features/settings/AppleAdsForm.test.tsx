// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { AppleAdsForm } from './AppleAdsForm';

afterEach(cleanup);

const CLIENT = 'SEARCHADS.aeb3ef5f-0c5a-4f2a-99c8-fca83f25a9';
const KEY = 'a273d0d3-4d9e-458c-a173-0db8619ca7d7';

function setup(connect: () => unknown) {
  const invoke = vi.fn(async (channel: string) => {
    if (channel === 'credentials.pickFile')
      return {
        ok: true,
        data: { stagingId: 'stage-1', fileName: 'private-key.pem', keyId: null, clientEmail: null },
      };
    if (channel === 'credentials.connectAppleAds') return connect();
    return { ok: true, data: [] };
  });
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const onDone = vi.fn();
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <AppleAdsForm onDone={onDone} />
    </QueryClientProvider>,
  );
  return { ...r, invoke, onDone };
}

it('takes the IDs by keyboard, picks the key in main, and verifies before saving', async () => {
  const { invoke, container } = setup(() => ({
    ok: true,
    data: {
      credential: {
        id: 'c1',
        kind: 'apple_ads',
        label: 'Apple Ads · Fernly',
        last4: 'a7d7',
        detail: 'Ad account 7 · read-only',
        addedAt: 1,
        vendorNumber: null,
        reportsBucket: null,
      },
      account: 'Fernly',
    },
  }));
  const user = userEvent.setup();
  const save = screen.getByRole('button', { name: 'Verify and save' });
  expect(save.getAttribute('aria-disabled')).toBe('true');

  await user.click(screen.getByLabelText('Client ID'));
  await user.keyboard(CLIENT);
  await user.tab();
  await user.keyboard(CLIENT);
  await user.tab();
  await user.keyboard(KEY);
  await user.tab();
  expect(document.activeElement?.textContent).toContain('Choose private key');
  await user.keyboard('{Enter}');
  expect(invoke).toHaveBeenCalledWith('credentials.pickFile', { kind: 'apple_ads_pem' });
  expect(await screen.findByText('private-key.pem')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Verify and save' }));
  expect(invoke).toHaveBeenCalledWith('credentials.connectAppleAds', {
    clientId: CLIENT,
    teamId: CLIENT,
    keyId: KEY,
    stagingId: 'stage-1',
  });
  expect(await screen.findByText(/Connected Fernly/)).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('shows Apple’s refusal and asks for the key file again', async () => {
  setup(() => ({
    ok: false,
    error: { code: 'AUTH_EXPIRED', message: 'Apple Ads rejected this key.' },
  }));
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Client ID'), CLIENT);
  await user.type(screen.getByLabelText('Team ID'), CLIENT);
  await user.type(screen.getByLabelText('Key ID'), KEY);
  await user.click(screen.getByRole('button', { name: 'Choose private key (.pem)' }));
  await screen.findByText('private-key.pem');
  await user.click(screen.getByRole('button', { name: 'Verify and save' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Apple Ads rejected this key.');
  expect(screen.queryByText('private-key.pem')).toBeNull();
});

it('says which ID is malformed', async () => {
  setup(() => ({ ok: true, data: null }));
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Key ID'), 'nope');
  expect(screen.getByText('Key ID is a UUID')).toBeTruthy();
});
