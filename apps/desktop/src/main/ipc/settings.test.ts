import { expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, contract } from '@daybreak/contracts';
import { makeStartupSettings } from '../services/startup-settings';
import { buildSettingsHandlers } from './settings';

it('reads native startup state, validates patches and rolls back login registration on persistence failure', async () => {
  let enabled = false;
  const view = { ...DEFAULT_SETTINGS, spentMicros: 0, monthStart: 0 };
  const worker = { call: vi.fn(async () => view) };
  const startup = makeStartupSettings({
    supported: true,
    read: () => enabled,
    write: (v) => {
      enabled = v;
    },
  });
  const onSettings = vi.fn();
  const handlers = buildSettingsHandlers({ worker, startup, onSettings });
  const result = await handlers['settings.update']({ launchAtLogin: true });
  expect(result.launchAtLogin).toBe(true);
  expect(
    contract['settings.get'].output.parse(
      JSON.parse(JSON.stringify(await handlers['settings.get']({}))),
    ),
  ).toEqual({ ...view, launchAtLogin: true });
  expect(worker.call).toHaveBeenCalledWith('settings.update', { launchAtLogin: true });
  worker.call.mockRejectedValueOnce(new Error('DB unavailable'));
  await expect(handlers['settings.update']({ launchAtLogin: false })).rejects.toThrow(
    'DB unavailable',
  );
  expect(enabled).toBe(true);
  expect(onSettings).toHaveBeenCalledOnce();
});
