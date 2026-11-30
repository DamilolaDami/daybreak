import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@daybreak/contracts';
import { makeStartupSettings } from './startup-settings';
import { handleWindowClose } from './window-close';
import { makeNotificationGate } from './notification-gate';

describe('native app preferences', () => {
  it('registers login items only in supported builds and verifies the actual OS state', () => {
    let enabled = false;
    const write = vi.fn((next: boolean) => {
      enabled = next;
    });
    const startup = makeStartupSettings({ supported: true, read: () => enabled, write });
    startup.apply(true);
    expect(startup.read()).toBe(true);
    startup.apply(false);
    expect(startup.read()).toBe(false);
    expect(() =>
      makeStartupSettings({ supported: false, read: () => false, write }).apply(true),
    ).toThrow('installed');
    expect(write).toHaveBeenCalledTimes(2);
    expect(() =>
      makeStartupSettings({ supported: true, read: () => false, write: vi.fn() }).apply(true),
    ).toThrow('Could not change');
  });
  it('hides, minimizes or quits on close, but never blocks an actual quit', () => {
    const ports = { preventDefault: vi.fn(), hide: vi.fn(), minimize: vi.fn(), quit: vi.fn() };
    for (const behavior of ['background', 'minimize', 'quit'] as const)
      handleWindowClose({ ...ports, behavior, quitting: false });
    expect(ports.preventDefault).toHaveBeenCalledTimes(3);
    expect(ports.hide).toHaveBeenCalledOnce();
    expect(ports.minimize).toHaveBeenCalledOnce();
    expect(ports.quit).toHaveBeenCalledOnce();
    handleWindowClose({ ...ports, behavior: 'background', quitting: true });
    expect(ports.preventDefault).toHaveBeenCalledTimes(3);
  });
  it('silences every native notice in quiet hours and resumes immediately at the end', async () => {
    let now = new Date(2026, 10, 30, 23);
    const send = vi.fn();
    const notify = makeNotificationGate({
      send,
      now: () => now,
      settings: async () => ({ ...DEFAULT_SETTINGS, quietHoursEnabled: true }),
    });
    const notice = {
      title: 'Ready',
      body: 'Done',
      open: { type: 'ui.navigate', view: 'brief' },
    } as const;
    await notify(notice);
    expect(send).not.toHaveBeenCalled();
    now = new Date(2026, 11, 1, 8);
    await notify(notice);
    expect(send).toHaveBeenCalledWith(notice);
  });
});
