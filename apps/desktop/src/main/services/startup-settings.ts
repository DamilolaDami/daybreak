import { appError } from '@daybreak/core';

/** Startup registration belongs to the installed app, never a disposable dev executable. */
export function makeStartupSettings(deps: {
  supported: boolean;
  read(): boolean;
  write(enabled: boolean): void;
}) {
  return {
    supported: deps.supported,
    read: () => deps.supported && deps.read(),
    apply(enabled: boolean) {
      if (!deps.supported)
        throw appError(
          'UNAVAILABLE',
          'Launch at login is available in the installed macOS or Windows app.',
        );
      try {
        deps.write(enabled);
        if (deps.read() !== enabled) throw new Error('Not applied');
      } catch {
        throw appError(
          'UNAVAILABLE',
          'Could not change launch at login. Check your system’s Login Items settings.',
        );
      }
    },
  };
}
