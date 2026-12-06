// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatCardSchema } from '@daybreak/contracts';
import { ChatCard } from './ChatCard';

afterEach(cleanup);

it('copies the reply from the keyboard, says so, and passes axe', async () => {
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke: vi.fn(async () => ({ ok: true, data: [] })) },
  });
  const card = ChatCardSchema.parse({
    id: 'rejection',
    title: 'App Review reply for Tally',
    blocks: [
      {
        kind: 'copyable',
        title: 'Reply to App Review',
        text: 'Hello App Review,\n\nWe added a demo account.',
        hint: 'Paste it under App Review in App Store Connect.',
      },
    ],
  });
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatCard card={card} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  // After setup: user-event installs its own clipboard stub.
  const writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const copy = screen.getByRole('button', { name: 'Copy' });
  copy.focus();
  await user.keyboard('{Enter}');
  expect(writeText).toHaveBeenCalledWith('Hello App Review,\n\nWe added a demo account.');
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  expect(screen.getByText('Paste it under App Review in App Store Connect.')).toBeTruthy();
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
