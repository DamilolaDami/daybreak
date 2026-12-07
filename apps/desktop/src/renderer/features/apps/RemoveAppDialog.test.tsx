// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { AppSchema, BriefRulesSchema } from '@daybreak/contracts';
import { AppsSettings } from '../settings/AppsSettings';
import { RemoveAppDialog } from './RemoveAppDialog';
import { useAppRemoval } from './remove-app-store';
import { useUi } from '../../lib/ui-store';

const app = AppSchema.parse({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Example',
  bundleId: 'com.example',
  ascAppId: '123',
  ascCredentialId: null,
  packageName: null,
  playCredentialId: null,
  repoPath: null,
  createdAt: 1,
});
const clients: QueryClient[] = [];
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
  clients.splice(0).forEach((client) => client.clear());
  useAppRemoval.getState().close();
});
function setup(fail = false) {
  let removed = false;
  const invoke = vi.fn(async (channel: string) => {
    if (channel === 'apps.remove') {
      if (fail)
        return {
          ok: false,
          error: { code: 'UNAVAILABLE', message: 'A background job is using this app.' },
        };
      removed = true;
      return { ok: true, data: { removed: true } };
    }
    return {
      ok: true,
      data: channel === 'apps.list' ? (removed ? [] : [app]) : BriefRulesSchema.parse({}),
    };
  });
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  client.setQueryData(['apps.list'], [app]);
  const view = render(
    <QueryClientProvider client={client}>
      <AppsSettings />
      <RemoveAppDialog />
    </QueryClientProvider>,
  );
  return { ...view, invoke };
}
it('requires confirmation, focuses Cancel, supports keyboard removal and refreshes the app list', async () => {
  const user = userEvent.setup();
  const { invoke, container } = setup();
  const trigger = await screen.findByRole('button', { name: 'More for Example' });
  act(() => trigger.focus());
  await user.keyboard('{Enter}');
  expect(document.activeElement?.textContent).toContain('Commands, tests and builds');
  await user.keyboard('{ArrowUp}');
  expect(document.activeElement?.textContent).toContain('Remove Example…');
  await user.keyboard('{Enter}');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  expect(invoke.mock.calls.some(([channel]) => channel === 'apps.remove')).toBe(false);
  expect(screen.getByText(/Your published app/)).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  // Native Escape emits cancel; jsdom needs that browser event dispatched explicitly.
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(trigger);
  await user.click(screen.getByRole('menuitem', { name: /Remove Example…/ }));
  await user.tab();
  const confirm = screen.getByRole('button', { name: 'Remove from Daybreak' });
  expect(document.activeElement).toBe(confirm);
  const tip = document.getElementById(confirm.getAttribute('aria-describedby') ?? '');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  useUi.setState({ selectedAppId: app.id, view: 'app' });
  await user.keyboard('{Enter}');
  await screen.findByText('No apps yet');
  expect(invoke).toHaveBeenCalledWith('apps.remove', { appId: app.id, confirmed: true });
  expect(useUi.getState()).toMatchObject({ selectedAppId: null, view: 'brief' });
});
it('keeps the confirmation and app when active work prevents removal', async () => {
  const user = userEvent.setup();
  const { invoke } = setup(true);
  await user.click(await screen.findByRole('button', { name: 'More for Example' }));
  await user.click(screen.getByRole('menuitem', { name: /Remove Example…/ }));
  await user.click(screen.getByRole('button', { name: 'Remove from Daybreak' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByText('Example')).toBeTruthy();
  expect(invoke.mock.calls.filter(([channel]) => channel === 'apps.remove')).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
