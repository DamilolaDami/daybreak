import { isQuietHours, type AppSettings } from '@daybreak/contracts';
import type { Notice } from './notifier';

export function makeNotificationGate(deps: {
  settings(): Promise<AppSettings>;
  send(notice: Notice): void;
  now?(): Date;
}) {
  return async (notice: Notice) => {
    if (isQuietHours(await deps.settings(), deps.now?.() ?? new Date())) return;
    deps.send(notice);
  };
}
