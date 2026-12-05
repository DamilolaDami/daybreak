import { contract, type SettingsView } from '@daybreak/contracts';
import type { makeStartupSettings } from '../services/startup-settings';
import type { Handlers } from './register';

export function buildSettingsHandlers(deps: {
  worker: { call(channel: 'settings.get' | 'settings.update', input: unknown): Promise<unknown> };
  startup: ReturnType<typeof makeStartupSettings>;
  onSettings?(settings: SettingsView): void;
}): Pick<Handlers, 'settings.get' | 'settings.update'> {
  return {
    'settings.get': async () => ({
      ...contract['settings.get'].output.parse(await deps.worker.call('settings.get', {})),
      launchAtLogin: deps.startup.read(),
    }),
    'settings.update': async (raw) => {
      const input = contract['settings.update'].input.parse(raw);
      const previous = input.launchAtLogin === undefined ? undefined : deps.startup.read();
      if (input.launchAtLogin !== undefined) deps.startup.apply(input.launchAtLogin);
      try {
        const next = contract['settings.update'].output.parse(
          await deps.worker.call('settings.update', input),
        );
        deps.onSettings?.(next);
        return { ...next, launchAtLogin: deps.startup.read() };
      } catch (err) {
        if (previous !== undefined) {
          try {
            deps.startup.apply(previous);
          } catch {
            console.warn('Could not restore the login item setting');
          }
        }
        throw err;
      }
    },
  };
}
