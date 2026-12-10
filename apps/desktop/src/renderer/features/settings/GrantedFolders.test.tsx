// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import type { GrantedFolder } from '@daybreak/contracts';
import { GrantedFolders } from './GrantedFolders';

afterEach(cleanup);

function setup(grant: { path: string; name: string } | { error: string }) {
  let folders: GrantedFolder[] = [];
  const invoke = vi.fn(async (channel: string, input: { path?: string }) => {
    if (channel === 'folders.list') return { ok: true, data: { folders } };
    if (channel === 'folders.grant') {
      if ('error' in grant)
        return { ok: false, error: { code: 'INVALID_INPUT', message: grant.error } };
      folders = [...folders, { ...grant, addedAt: 1 }];
      return { ok: true, data: { folders, added: grant.path } };
    }
    if (channel === 'folders.revoke') {
      folders = folders.filter((f) => f.path !== input.path);
      return { ok: true, data: { folders } };
    }
    return { ok: false, error: { code: 'NOT_FOUND', message: `no ${channel}` } };
  });
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <GrantedFolders />
    </QueryClientProvider>,
  );
  return { ...view, invoke };
}

it('adds and removes a folder by keyboard, with tooltips and no axe violations', async () => {
  const { container, invoke } = setup({ path: '/Users/me/Kiln marketing', name: 'Kiln marketing' });
  const user = userEvent.setup();
  expect(await screen.findByText('No folders yet')).toBeTruthy();

  const add = screen.getByRole('button', { name: 'Add folder' });
  add.focus();
  fireEvent.focus(add);
  const tip = screen
    .getAllByRole('tooltip', { hidden: true })
    .find((t) => t.textContent === 'Choose a folder the agent can search and read');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  expect(await screen.findByText('/Users/me/Kiln marketing')).toBeTruthy();
  expect(invoke).toHaveBeenCalledWith('folders.grant', {});
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);

  screen.getByRole('button', { name: 'Stop agents reading Kiln marketing' }).focus();
  await user.keyboard(' ');
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('folders.revoke', { path: '/Users/me/Kiln marketing' }),
  );
  expect(await screen.findByText('No folders yet')).toBeTruthy();
});

it('says why a folder was refused', async () => {
  setup({ error: 'That folder is too broad. Choose a folder inside it.' });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Add folder' }));
  expect((await screen.findByRole('alert')).textContent).toContain('too broad');
});
