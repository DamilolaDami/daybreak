// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { ActionMenu } from './ActionMenu';

afterEach(cleanup);

it('opens with the keyboard, explains a disabled item, picks with Enter and closes on Escape', async () => {
  const user = userEvent.setup();
  const mute = vi.fn();
  const blocked = vi.fn();
  const { container } = render(
    <ActionMenu
      label="More for Fernly"
      actions={[
        { label: 'Commands', disabledReason: 'Link a code folder first', onSelect: blocked },
        { label: 'Mute for a week', onSelect: mute },
      ]}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'More for Fernly' });
  expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
  trigger.focus();
  await user.keyboard('{ArrowDown}');
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  const first = screen.getByRole('menuitem', { name: /Commands/ });
  expect(document.activeElement).toBe(first);
  expect(first.getAttribute('aria-disabled')).toBe('true');
  expect(first.textContent).toContain('Link a code folder first');
  await user.keyboard('{Enter}');
  expect(blocked).not.toHaveBeenCalled();
  expect(
    (
      await axe.run(container.ownerDocument.body, {
        // The menu is portalled to <body>; a bare test page has no landmarks.
        rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
      })
    ).violations,
  ).toEqual([]);

  await user.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(document.activeElement).toBe(trigger);

  await user.keyboard('{Enter}');
  await user.keyboard('{ArrowDown}{Enter}');
  expect(mute).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('menu')).toBeNull();
});
