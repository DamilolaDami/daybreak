// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { DEFAULT_REVIEW_PREFERENCES } from '@daybreak/contracts';
import { ReviewPreferences } from './ReviewPreferences';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(cleanup);
it('edits tone, language and automatic processing by keyboard and validates accessibility', async () => {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data:
      channel === 'reviews.preferences' ? DEFAULT_REVIEW_PREFERENCES : DEFAULT_REVIEW_PREFERENCES,
  }));
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const close = vi.fn();
  const user = userEvent.setup();
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <ReviewPreferences onClose={close} />
    </QueryClientProvider>,
  );
  const tone = await screen.findByLabelText(/Reply tone and guidance/);
  await user.clear(tone);
  await user.type(tone, 'Friendly and brief');
  const language = screen.getByLabelText(/Translate reviews into/);
  await user.clear(language);
  await user.type(language, 'French');
  const automatic = screen.getByRole('checkbox');
  automatic.focus();
  await user.keyboard(' ');
  expect(automatic).toHaveProperty('checked', false);
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map(
      (v) => v.id,
    ),
  ).toEqual([]);
  await user.click(screen.getByRole('button', { name: 'Save preferences' }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('reviews.setPreferences', {
      ...DEFAULT_REVIEW_PREFERENCES,
      tone: 'Friendly and brief',
      language: 'French',
      automatic: false,
    }),
  );
  expect(close).toHaveBeenCalled();
});
