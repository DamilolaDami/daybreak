// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { AppSchema } from '@daybreak/contracts';
import { RepoLinkDialog } from './RepoLinkDialog';
import { useRepoLink } from './repo-link-store';

const base = AppSchema.parse({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Kiln',
  bundleId: 'com.example.kiln',
  ascAppId: '123',
  ascCredentialId: null,
  packageName: null,
  playCredentialId: null,
  repoPath: null,
  createdAt: 1,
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
  act(() => useRepoLink.getState().close());
});

function setup(repoPath: string | null, reply?: { code: string; message: string }) {
  const app = { ...base, repoPath };
  const invoke = vi.fn(async (channel: string, input?: unknown) => {
    if (channel === 'dialog.pickFolder')
      return { ok: true, data: { path: '/Users/you/code/kiln' } };
    if (channel === 'apps.setRepo') {
      if (reply) return { ok: false, error: reply };
      const next = input as { repoPath: string | null }; // test fake: the input the dialog sent
      return { ok: true, data: { ...app, repoPath: next.repoPath } };
    }
    return { ok: true, data: [app] };
  });
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke, onEvent: () => () => undefined },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['apps.list'], [app]);
  const view = render(
    <QueryClientProvider client={client}>
      <RepoLinkDialog />
    </QueryClientProvider>,
  );
  act(() => useRepoLink.getState().open(app.id));
  return { ...view, invoke };
}

it('links a folder from the native picker by keyboard, then closes', async () => {
  const { invoke, container } = setup(null);
  const dialog = await screen.findByRole('dialog', { name: 'Code folder for Kiln' });
  expect(dialog.textContent).toContain('Fix branches for crashes');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
  const user = userEvent.setup();
  screen.getByRole('button', { name: 'Choose folder' }).focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.setRepo', {
      appId: base.id,
      repoPath: '/Users/you/code/kiln',
    }),
  );
  await waitFor(() => expect(useRepoLink.getState().appId).toBeNull());
});

it('shows the current folder and unlinks it', async () => {
  const { invoke } = setup('/Users/you/code/old');
  expect(await screen.findByText('/Users/you/code/old')).toBeTruthy();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Unlink' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('apps.setRepo', { appId: base.id, repoPath: null }),
  );
});

it('keeps the dialog open and says why when the folder is not a git repository', async () => {
  setup(null, { code: 'INVALID_INPUT', message: 'That folder isn’t in a git repository.' });
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Choose folder' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'That folder isn’t in a git repository.',
  );
  expect(useRepoLink.getState().appId).toBe(base.id);
});
