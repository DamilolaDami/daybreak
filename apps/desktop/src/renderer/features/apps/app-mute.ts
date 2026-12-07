import { useState } from 'react';
import { useBriefRules, useSetBriefRules } from '../../lib/ipc';

const WEEK = 7 * 86_400_000;

/** Muting leaves an app out of the brief and notifications until a date. */
export function useAppMute(appId: string) {
  const rules = useBriefRules().data;
  const set = useSetBriefRules();
  // Read once per mount: a week-long mute doesn't need a ticking clock.
  const [now] = useState(() => Date.now());
  const mutedUntil =
    rules?.mutedApps.find((m) => m.appId === appId && m.until > now)?.until ?? null;
  const write = (until: number | null) =>
    set.mutate({
      mutedApps: [
        ...(rules?.mutedApps ?? []).filter((m) => m.appId !== appId && m.until > Date.now()),
        ...(until ? [{ appId, until }] : []),
      ],
    });
  return {
    ready: rules !== undefined,
    mutedUntil,
    muteForAWeek: () => write(Date.now() + WEEK),
    unmute: () => write(null),
  };
}
