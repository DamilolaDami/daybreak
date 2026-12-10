// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { App } from '@daybreak/contracts';
import { useUi } from '../../lib/ui-store';
import { PushDialog } from './PushDialog';

const APP = '00000000-0000-4000-8000-0000000000a1';
const app = { id: APP, name: 'Fernly', ascAppId: '123', ascCredentialId: 'c' } as App;
const version = (editable: boolean) => ({
  id: 'v',
  localizationId: 'l',
  versionString: '2.9.0',
  state: 'PREPARE_FOR_SUBMISSION',
  editable,
  locale: 'en-US',
  description: null,
  keywords: 'plant,care,water',
  promotionalText: null,
  whatsNew: null,
  supportUrl: null,
  marketingUrl: null,
});
const listing = (editable: boolean) => ({
  name: 'Fernly',
  subtitle: 'Plant care',
  primaryCategory: null,
  secondaryCategory: null,
  privacyPolicyUrl: null,
  iconUrl: null,
  live: version(false),
  next: version(editable),
  nextInfo: {
    localizationId: 'i',
    state: 'PREPARE_FOR_SUBMISSION',
    editable: true,
    name: 'Fernly',
    subtitle: 'Plant care',
  },
  screenshots: [],
  nextScreenshots: null,
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => {
  cleanup();
  useUi.setState({ planDialogOpen: false, selectedPlanId: null });
});

function setup(editable = true) {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data: channel === 'store.listing' ? listing(editable) : { id: 'plan-p' },
  }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const onClose = vi.fn();
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <PushDialog app={app} term="houseplant" onClose={onClose} />
    </QueryClientProvider>,
  );
  return { ...view, invoke, onClose };
}

it('drafts the keyword field change as a plan by keyboard, cleaning wasted words', async () => {
  const { invoke, onClose, container } = setup();
  expect(await screen.findByText('water,houseplant')).toBeTruthy();
  expect(screen.getByText('plant, care')).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  const user = userEvent.setup();
  screen.getByRole('button', { name: 'Draft plan' }).focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('listing.propose', {
      appId: APP,
      version: 'next',
      changes: { keywords: 'water,houseplant' },
      goal: 'Rank for “houseplant”',
    }),
  );
  expect(onClose).toHaveBeenCalled();
  await waitFor(() => expect(useUi.getState().selectedPlanId).toBe('plan-p'));
});

it('drafts a subtitle the user writes, and blocks one without the term', async () => {
  const { invoke } = setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('radio', { name: /Subtitle/ }));
  const field = screen.getByLabelText('New subtitle');
  await user.clear(field);
  await user.type(field, 'Plant care daily');
  expect(screen.getByText('Add every word of “houseplant”')).toBeTruthy();
  const draft = screen.getByRole('button', { name: 'Draft plan' });
  expect(draft.getAttribute('aria-disabled')).toBe('true');
  await user.click(draft);
  expect(invoke).not.toHaveBeenCalledWith('listing.propose', expect.anything());
  await user.clear(field);
  await user.type(field, 'Houseplant care');
  // Losing its disabled reason drops the tooltip wrapper, so it's a new element.
  const ready = screen.getByRole('button', { name: 'Draft plan' });
  expect(ready.getAttribute('aria-disabled')).toBeNull();
  ready.focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('listing.propose', {
      appId: APP,
      version: 'next',
      changes: { subtitle: 'Houseplant care', keywords: 'plant,water' },
      goal: 'Rank for “houseplant”',
    }),
  );
});

it('explains that a new version is needed when none is editable', async () => {
  setup(false);
  expect(await screen.findByText(/only change with a new version/)).toBeTruthy();
});
