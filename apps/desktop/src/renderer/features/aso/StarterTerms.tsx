import { useState } from 'react';
import type { App } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { useAsoInsights } from '../../lib/ipc';

const STARTER_SOURCE: [RegExp, string][] = [
  [/app’s name/, 'Your brand'],
  [/after your brand/, 'From your name'],
  [/subtitle/, 'From your subtitle'],
  [/keyword field/, 'In your keywords'],
];

/** First run: the terms the listing already aims at, ticked, one button to track them. */
export function Starter({
  app,
  pending,
  onTrack,
}: {
  app: App;
  pending: boolean;
  onTrack: (terms: string[]) => void;
}) {
  const ideas = (useAsoInsights(app.id).data?.ideas ?? []).filter((i) => i.source === 'starter');
  const [off, setOff] = useState<Set<string>>(new Set());
  const picked = ideas.filter((i) => !off.has(i.term)).map((i) => i.term);
  if (ideas.length === 0)
    return (
      <p className="mt-5 text-[13px] text-fg-muted">
        No search terms yet. Add the words someone would type to find an app like {app.name}.
      </p>
    );
  return (
    <fieldset className="mt-5 rounded-xl border border-border bg-surface-1/60 px-4 py-4">
      <legend className="sr-only">Suggested search terms</legend>
      <p className="text-[14px] font-semibold">Start with what your listing aims at</p>
      <p className="mt-0.5 text-[12.5px] text-fg-muted">
        Tomorrow you’ll see where each one ranks, and ideas for better terms.
      </p>
      <ul className="mt-3 grid gap-x-6 gap-y-1 @xl:grid-cols-2">
        {ideas.map((i) => {
          const from = STARTER_SOURCE.find(([re]) => re.test(i.why))?.[1] ?? 'From your listing';
          return (
            <li key={i.term}>
              <label className="flex cursor-pointer items-baseline gap-2.5 rounded-lg px-1 py-1.5 text-[13.5px] hover:bg-fg/[0.04]">
                <input
                  type="checkbox"
                  checked={!off.has(i.term)}
                  onChange={() =>
                    setOff((s) => {
                      const n = new Set(s);
                      if (n.has(i.term)) n.delete(i.term);
                      else n.add(i.term);
                      return n;
                    })
                  }
                  className="translate-y-[2px] accent-[var(--accent)]"
                />
                <span className="font-medium">{i.term}</span>
                <span className="text-[12px] text-fg-muted">{from}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <Button
        variant="primary"
        size="sm"
        className="mt-3"
        loading={pending}
        disabledReason={picked.length ? undefined : 'Tick at least one term'}
        onClick={() => onTrack(picked)}
      >
        Track {picked.length} term{picked.length === 1 ? '' : 's'}
      </Button>
    </fieldset>
  );
}
