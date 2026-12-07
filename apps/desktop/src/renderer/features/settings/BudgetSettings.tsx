import { useState } from 'react';
import { Button, TextField, cn } from '@daybreak/ui';
import { useSettings, useUpdateSettings } from '../../lib/ipc';
import { Group, Page, Row, fmtUsd } from './parts';

const MAX_USD = 10_000;

export function BudgetSettings() {
  const q = useSettings();
  const save = useUpdateSettings();
  const s = q.data;
  const [draft, setDraft] = useState<string | null>(null);

  if (!s) {
    return (
      <Page title="Budget" description="A monthly cap on what model calls may cost.">
        <Group>
          <Row label={q.isError ? 'Couldn’t load the budget.' : 'Loading…'} />
        </Group>
      </Page>
    );
  }

  const value = draft ?? (s.monthlyCapMicros / 1_000_000).toString();
  const usd = Number(value);
  const invalid =
    value.trim() === '' || !Number.isFinite(usd) || usd < 0 || usd > MAX_USD
      ? `Enter an amount from $0 to $${MAX_USD.toLocaleString('en-US')}`
      : null;
  const micros = invalid ? s.monthlyCapMicros : Math.round(usd * 100) * 10_000;
  const changed = !invalid && micros !== s.monthlyCapMicros;
  const pct = s.monthlyCapMicros ? Math.min(100, (s.spentMicros / s.monthlyCapMicros) * 100) : 100;
  const month = new Date(s.monthStart).toLocaleDateString(undefined, { month: 'long' });

  return (
    <Page title="Budget" description="A monthly cap on what Daybreak’s own model calls may cost.">
      <Group title={`${month} so far`}>
        <div className="px-4 py-4">
          <div className="flex items-baseline gap-2">
            <span className="text-[26px] leading-none font-bold tracking-[-0.02em] tabular-nums">
              {fmtUsd(s.spentMicros)}
            </span>
            <span className="text-[13px] text-fg-muted tabular-nums">
              of {fmtUsd(s.monthlyCapMicros)}
            </span>
          </div>
          <div
            role="meter"
            aria-label="Spent this month"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pct)}
            aria-valuetext={`${fmtUsd(s.spentMicros)} of ${fmtUsd(s.monthlyCapMicros)}`}
            className="mt-3 h-2 overflow-hidden rounded-full bg-fg/[0.08]"
          >
            <div
              className={cn('h-full rounded-full', pct >= 100 ? 'bg-danger' : 'bg-accent')}
              style={{ width: `${Math.max(pct, 1)}%` }}
            />
          </div>
          <p className="mt-2.5 text-[12.5px] leading-[1.45] text-fg-muted">
            Agents running on a Claude or ChatGPT subscription count as $0 here; only API-key usage
            costs money.
          </p>
        </div>
      </Group>

      <Group title="Monthly cap">
        <form
          className="flex items-end gap-3 px-4 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!changed) return;
            save.mutate({ monthlyCapMicros: micros }, { onSuccess: () => setDraft(null) });
          }}
        >
          <div className="w-48">
            <TextField
              label="Cap in US dollars"
              inputMode="decimal"
              value={value}
              onChange={(e) => setDraft(e.target.value)}
              error={invalid}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            loading={save.isPending}
            {...(changed ? {} : { disabledReason: invalid ?? 'Nothing to save' })}
          >
            Save cap
          </Button>
          {save.isSuccess && draft === null && (
            <span role="status" className="pb-2 text-[12.5px] text-fg-muted">
              Saved
            </span>
          )}
        </form>
      </Group>

      <Group title="At the cap">
        <Row
          label="Pauses"
          description="Scheduled prompts and drafting review replies. They start again next month, or when you raise the cap."
        />
        <Row
          label="Keeps working"
          description="Your own chats with the agent, and any plan you’ve approved: nothing stops halfway."
        />
      </Group>
    </Page>
  );
}
