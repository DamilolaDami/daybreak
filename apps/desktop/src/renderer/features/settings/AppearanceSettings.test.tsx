// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@daybreak/contracts';
import { useAppearance, readAppearance } from '../../lib/appearance-store';
import { useUi } from '../../lib/ui-store';
import { AppearanceSettings } from './AppearanceSettings';

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, 'daybreak', {
    configurable: true,
    value: { invoke: vi.fn(async () => ({ ok: true })) },
  });
  useUi.setState({ theme: 'system' });
  useAppearance.getState().reset();
});
afterEach(cleanup);

it('selects artwork and theme with the keyboard, describes controls, dismisses tips and passes axe', async () => {
  const user = userEvent.setup();
  const { container } = render(<AppearanceSettings />);
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First light' }));
  const tipId = document.activeElement?.getAttribute('aria-describedby');
  const tip = tipId ? document.getElementById(tipId) : null;
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.tab();
  await user.keyboard(' ');
  expect(useAppearance.getState().appearance.background).toBe('blue-hour');
  expect(screen.getByRole('button', { name: 'Blue hour' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  expect(document.documentElement.dataset.background).toBe('blue-hour');
  for (const background of ['mist-coast', 'lunar-dunes']) {
    await user.tab();
    await user.keyboard('{Enter}');
    expect(readAppearance().background).toBe(background);
    expect(document.documentElement.dataset.background).toBe(background);
    const control = document.activeElement;
    const tip = document.getElementById(control?.getAttribute('aria-describedby') ?? '');
    expect(tip?.hasAttribute('data-open')).toBe(true);
    await user.keyboard('{Escape}');
    expect(tip?.hasAttribute('data-open')).toBe(false);
  }
  await user.tab();
  await user.tab();
  await user.tab();
  await user.tab();
  await user.keyboard('{Enter}');
  expect(useUi.getState().theme).toBe('dark');
  expect(window.daybreak.invoke).toHaveBeenCalledWith('app.setTheme', { theme: 'dark' });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map(
      (v) => v.id,
    ),
  ).toEqual([]);
});

it('previews each adjustment, persists preferences and resets everything', async () => {
  const user = userEvent.setup();
  render(<AppearanceSettings />);
  for (const [label, value, property, cssValue] of [
    ['Accent color', 220, '--appearance-hue', '220'],
    ['Background intensity', 90, '--wallpaper-intensity', '90%'],
    ['Glass opacity', 92, '--glass-opacity', '92%'],
    ['Glass blur', 10, '--glass-blur', '10px'],
  ] as const) {
    const slider = screen.getByRole('slider', { name: label });
    slider.focus();
    expect(document.activeElement).toBe(slider);
    fireEvent.change(slider, { target: { value: String(value) } });
    expect(document.documentElement.style.getPropertyValue(property)).toBe(cssValue);
  }
  expect(readAppearance()).toEqual({
    ...DEFAULT_APPEARANCE,
    accentHue: 220,
    intensity: 90,
    glassOpacity: 92,
    blur: 10,
  });
  await user.click(screen.getByRole('button', { name: 'Dark' }));
  await user.click(screen.getByRole('button', { name: 'Reset appearance' }));
  expect(useUi.getState().theme).toBe('system');
  expect(readAppearance()).toEqual(DEFAULT_APPEARANCE);
});

it('rejects invalid stored settings and out of range changes', () => {
  localStorage.setItem('daybreak.appearance', '{broken');
  expect(readAppearance()).toEqual(DEFAULT_APPEARANCE);
  localStorage.setItem(
    'daybreak.appearance',
    JSON.stringify({ ...DEFAULT_APPEARANCE, background: 'https://example.com/image.jpg' }),
  );
  expect(readAppearance()).toEqual(DEFAULT_APPEARANCE);
  useAppearance.getState().update({ glassOpacity: 0 });
  expect(useAppearance.getState().appearance).toEqual(DEFAULT_APPEARANCE);
});

it('defaults the agent sidebar to plain, preserves existing appearance choices and saves a glass override', async () => {
  const { within } = await import('@testing-library/react');
  localStorage.setItem(
    'daybreak.appearance',
    JSON.stringify({
      background: 'blue-hour',
      intensity: 90,
      glassOpacity: 88,
      blur: 12,
      accentHue: 200,
    }),
  );
  expect(readAppearance()).toEqual({
    background: 'blue-hour',
    intensity: 90,
    glassOpacity: 88,
    blur: 12,
    accentHue: 200,
    agentBackground: 'plain',
  });
  const user = userEvent.setup();
  render(<AppearanceSettings />);
  const options = within(screen.getByRole('group', { name: 'Agent sidebar background' }));
  const plain = options.getByRole('button', { name: 'Plain' });
  expect(plain.getAttribute('aria-pressed')).toBe('true');
  plain.focus();
  await user.tab({ shift: true });
  const glass = options.getByRole('button', { name: 'Glass' });
  expect(document.activeElement).toBe(glass);
  const tipId = glass.getAttribute('aria-describedby');
  const tip = tipId ? document.getElementById(tipId) : null;
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  expect(readAppearance().agentBackground).toBe('glass');
  expect(document.documentElement.dataset.agentBackground).toBe('glass');
  await user.click(screen.getByRole('button', { name: 'Reset appearance' }));
  expect(readAppearance().agentBackground).toBe('plain');
  expect(document.documentElement.dataset.agentBackground).toBe('plain');
});

it('renames the old Plain setting to Glass and persists the new no-glass Plain separately', async () => {
  const { within } = await import('@testing-library/react');
  localStorage.setItem(
    'daybreak.appearance',
    JSON.stringify({ ...DEFAULT_APPEARANCE, background: 'plain' }),
  );
  expect(readAppearance().background).toBe('glass');
  const user = userEvent.setup();
  render(<AppearanceSettings />);
  const backgrounds = within(screen.getByRole('group', { name: 'Choose a background' }));
  expect(backgrounds.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'First light',
    'Blue hour',
    'Mist coast',
    'Lunar dunes',
    'Glass',
    'Plain',
  ]);
  expect(backgrounds.getByRole('button', { name: 'Glass' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  await user.click(backgrounds.getByRole('button', { name: 'Plain' }));
  expect(readAppearance().background).toBe('plain');
  expect(document.documentElement.dataset.background).toBe('plain');
  await user.click(screen.getByRole('button', { name: 'Reset appearance' }));
  expect(readAppearance().background).toBe('glass');
});
