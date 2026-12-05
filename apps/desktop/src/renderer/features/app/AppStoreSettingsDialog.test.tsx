// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { AppStoreSettings } from '@daybreak/contracts';
import { AppStoreSettingsDialog } from './AppStoreSettingsDialog';
import { useAppStoreSettingsDialog } from './app-store-settings-state';
import { useUi } from '../../lib/ui-store';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  useAppStoreSettingsDialog.getState().close();
  useUi.setState({ planDialogOpen: false, selectedPlanId: null });
});
const APP = '11111111-1111-4111-8111-111111111111';
const current: AppStoreSettings = {
  infoId: 'info',
  state: 'PREPARE_FOR_SUBMISSION',
  editable: true,
  primaryCategory: 'UTILITIES',
  secondaryCategory: null,
  categories: [
    { id: 'UTILITIES', name: 'Utilities' },
    { id: 'PRODUCTIVITY', name: 'Productivity' },
  ],
  ageRating: null,
  declarationId: 'age',
  answers: { gambling: false },
};
function setup(section: 'categories' | 'ageRating', data = current) {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data: channel === 'store.appInfo' ? data : { id: 'plan' },
  }));
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  useAppStoreSettingsDialog.getState().open(APP, section);
  const result = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AppStoreSettingsDialog />
    </QueryClientProvider>,
  );
  return { ...result, invoke };
}
it('selects categories by keyboard and opens an approval plan without store writes', async () => {
  const { container, invoke } = setup('categories');
  const user = userEvent.setup();
  const primary = await screen.findByRole('combobox', { name: 'Primary category' });
  primary.focus();
  await user.selectOptions(primary, 'PRODUCTIVITY');
  const review = screen.getByRole('button', { name: 'Review plan' });
  review.focus();
  await user.keyboard('{Enter}');
  await vi.waitFor(() => expect(useUi.getState().selectedPlanId).toBe('plan'));
  expect(invoke).toHaveBeenCalledWith('appInfo.propose', {
    appId: APP,
    changes: { categories: { primaryCategory: 'PRODUCTIVITY', secondaryCategory: null } },
  });
  expect(
    invoke.mock.calls.every(([channel]) => ['store.appInfo', 'appInfo.propose'].includes(channel)),
  ).toBe(true);
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it('keeps unknown answers unset, saves only edited answers and passes accessibility checks', async () => {
  const { container, invoke } = setup('ageRating');
  const user = userEvent.setup();
  const advertising = await screen.findByRole('radiogroup', { name: 'Advertising' });
  // Unknown stays unknown: neither Yes nor No is chosen.
  expect(
    within(advertising)
      .getAllByRole('radio')
      .map((r) => r.getAttribute('aria-checked')),
  ).toEqual(['false', 'false']);
  expect(screen.getByText(/of \d+ answered/)).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  await user.click(within(advertising).getByRole('radio', { name: 'No' }));
  expect(screen.getByText(/1 change/)).toBeTruthy();
  // One group per step: Next until the last step, where Review plan appears.
  expect(screen.queryByRole('button', { name: 'Review plan' })).toBeNull();
  for (let i = 0; i < 4; i++) {
    await user.click(screen.getByRole('button', { name: 'Next' }));
    // Step 3 holds gambling; a saved No still shows as chosen.
    if (i === 1) {
      const gambling = screen.getByRole('radiogroup', { name: 'Gambling' });
      expect(within(gambling).getByRole('radio', { name: 'No' }).getAttribute('aria-checked')).toBe(
        'true',
      );
    }
  }
  await vi.waitFor(() =>
    expect(document.activeElement?.textContent).toBe('Overrides and regional ratings'),
  );
  await user.click(screen.getByRole('button', { name: 'Review plan' }));
  expect(invoke).toHaveBeenCalledWith('appInfo.propose', {
    appId: APP,
    changes: { answers: { advertising: false } },
  });
});
it('closes on Escape and exposes the close-button tooltip on keyboard focus', async () => {
  const { container } = setup('ageRating');
  await screen.findByRole('radiogroup', { name: 'Advertising' });
  const user = userEvent.setup();
  const close = screen.getByRole('button', { name: 'Close age-rating questionnaire' });
  close.focus();
  fireEvent.focus(close);
  expect(
    screen
      .getAllByRole('tooltip', { hidden: true })
      .find((tip) => tip.textContent === 'Close age-rating questionnaire')
      ?.hasAttribute('data-open'),
  ).toBe(true);
  await user.keyboard('{Escape}');
  expect(
    screen
      .getAllByRole('tooltip', { hidden: true })
      .find((tip) => tip.textContent === 'Close age-rating questionnaire')
      ?.hasAttribute('data-open'),
  ).toBe(false);
  // Native dialog cancel is what Escape dispatches in Electron.
  const dialog = container.querySelector('dialog');
  if (!dialog) throw new Error('Missing dialog');
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
  expect(useAppStoreSettingsDialog.getState().target).toBeNull();
  await user.keyboard('{Escape}');
});
it('shows a read-only questionnaire when Apple locks app information', async () => {
  const { invoke } = setup('ageRating', { ...current, editable: false, state: 'IN_REVIEW' });
  const group = await screen.findByRole('radiogroup', { name: 'Advertising' });
  const no = within(group).getByRole('radio', { name: 'No' });
  expect(no.getAttribute('aria-disabled')).toBe('true');
  await userEvent.click(no);
  expect(no.getAttribute('aria-checked')).toBe('false');
  await userEvent.click(screen.getByRole('button', { name: /Overrides/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Review plan' }));
  expect(invoke).not.toHaveBeenCalledWith('appInfo.propose', expect.anything());
});
it('keeps the secondary category from repeating the primary', async () => {
  setup('categories', { ...current, secondaryCategory: 'PRODUCTIVITY' });
  const user = userEvent.setup();
  const primary = await screen.findByRole('combobox', { name: 'Primary category' });
  const secondary = screen.getByRole('combobox', { name: 'Secondary category' });
  expect(within(secondary).queryByRole('option', { name: 'Utilities' })).toBeNull();
  await user.selectOptions(primary, 'PRODUCTIVITY');
  expect(secondary).toHaveProperty('value', '');
});
