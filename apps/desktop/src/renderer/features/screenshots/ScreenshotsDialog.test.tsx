// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { ScreenshotsView } from '@daybreak/contracts';
import { useUi } from '../../lib/ui-store';
import { ScreenshotsDialog } from './ScreenshotsDialog';

const APP = '00000000-0000-4000-8000-0000000000a1';
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  useUi.setState({ screenshotsAppId: null, planDialogOpen: false, selectedPlanId: null });
});

const view: ScreenshotsView = {
  version: { id: 'v', versionString: '2.1', state: 'PREPARE_FOR_SUBMISSION', editable: true },
  localizations: [{ id: 'L1', locale: 'en-US' }],
  locale: 'en-US',
  localizationId: 'L1',
  sets: [
    {
      id: 'set1',
      displayType: 'APP_IPHONE_67',
      label: 'iPhone 6.9″',
      shots: ['a', 'b'].map((id) => ({
        id,
        fileName: `${id}.png`,
        checksum: null,
        url: null,
        state: 'COMPLETE',
      })),
    },
  ],
};

function setup() {
  const invoke = vi.fn(async (channel: string) =>
    channel === 'apps.list'
      ? { ok: true, data: [{ id: APP, name: 'EatWise', ascAppId: '1', ascCredentialId: 'c' }] }
      : channel === 'screenshots.list'
        ? { ok: true, data: view }
        : channel === 'screenshots.propose'
          ? { ok: true, data: { id: 'plan-1' } }
          : { ok: true, data: [] },
  );
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  useUi.setState({ screenshotsAppId: APP });
  const r = render(
    <QueryClientProvider client={new QueryClient()}>
      <ScreenshotsDialog />
    </QueryClientProvider>,
  );
  return { ...r, invoke };
}

it('reorders by keyboard and drafts the plan, with nothing changed until approval', async () => {
  const { container, invoke } = setup();
  const later = await screen.findByRole('button', { name: 'Move a.png later' });
  const user = userEvent.setup();
  later.focus();
  await user.keyboard('{Enter}');
  const changes = screen.getByRole('region', { name: 'Unsaved screenshot changes' });
  expect(within(changes).getByText('new order.')).toBeTruthy();
  await user.click(within(changes).getByRole('button', { name: 'Review plan' }));
  expect(invoke).toHaveBeenCalledWith('screenshots.propose', {
    appId: APP,
    locale: 'en-US',
    displayType: 'APP_IPHONE_67',
    order: [{ id: 'b' }, { id: 'a' }],
  });
  await vi.waitFor(() => expect(useUi.getState().selectedPlanId).toBe('plan-1'));
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});

it('removes one and can discard the change', async () => {
  setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Remove b.png' }));
  expect(screen.getByText('1 to remove.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Discard changes' }));
  expect(screen.queryByRole('region', { name: 'Unsaved screenshot changes' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Close screenshots' }));
  expect(useUi.getState().screenshotsAppId).toBeNull();
});
