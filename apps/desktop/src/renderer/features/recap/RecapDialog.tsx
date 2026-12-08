import { useId, useState } from 'react';
import type { WeeklyRecap } from '@daybreak/contracts';
import { Button, Dialog, IconButton } from '@daybreak/ui';
import { CalendarIcon, CloseIcon, RefreshIcon } from '../../icons';
import { useRefreshRecap, useWeeklyRecap } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';

const fmtDay = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const count = (n: number | null) => (n === null ? '–' : n.toLocaleString());

function change(week: number | null, prev: number | null): string | null {
  if (week === null || prev === null || prev === 0) return null;
  const p = Math.round(((week - prev) / prev) * 100);
  return p === 0 ? 'same as last week' : `${p > 0 ? '+' : '−'}${Math.abs(p)}% vs last week`;
}

/** The Friday recap: one look at the week, from the same synced facts as the brief. */
export function RecapDialog() {
  const { recapOpen, closeRecap } = useUi();
  const titleId = useId();
  const q = useWeeklyRecap();
  const refresh = useRefreshRecap();
  const r = q.data;

  return (
    <Dialog
      open={recapOpen}
      onClose={closeRecap}
      labelledBy={titleId}
      className="flex w-[min(720px,calc(100vw-48px))] flex-col"
    >
      <div
        data-autofocus
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-8 pt-7 pb-8"
      >
        <header className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold tracking-[0.08em] text-accent uppercase">
              Your week
            </p>
            <h2
              id={titleId}
              className="mt-1 text-[24px] leading-tight font-bold tracking-[-0.02em]"
            >
              {r ? r.headline : 'Weekly recap'}
            </h2>
            {r && (
              <p className="mt-1 text-[12.5px] text-fg-muted">
                {fmtDay(r.since)} – {fmtDay(r.generatedAt)}
              </p>
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={refresh.isPending}
            tooltip="Recount the last seven days now"
            onClick={() => refresh.mutate()}
          >
            <span aria-hidden="true" className="[&>svg]:size-3.5">
              <RefreshIcon />
            </span>
            {r ? 'Update' : 'Write it now'}
          </Button>
          <IconButton label="Close recap" tipAlign="end" onClick={closeRecap}>
            <CloseIcon />
          </IconButton>
        </header>

        {q.isError ? (
          <p role="alert" className="mt-8 text-[13px] text-danger">
            Couldn’t read the recap.
          </p>
        ) : q.isPending ? (
          <div
            aria-busy="true"
            className="mt-8 h-40 animate-pulse rounded-2xl bg-fg/[0.05] motion-reduce:animate-none"
          />
        ) : !r ? (
          <div className="mt-10 flex flex-col items-center gap-3 text-center">
            <span
              aria-hidden="true"
              className="flex size-12 items-center justify-center rounded-2xl bg-accent/10 text-accent [&>svg]:size-5"
            >
              <CalendarIcon />
            </span>
            <p className="max-w-[44ch] text-[13.5px] text-fg-muted">
              The first recap arrives on Friday afternoon. Write one now to see the last seven days.
            </p>
          </div>
        ) : (
          <RecapBody r={r} />
        )}
      </div>
    </Dialog>
  );
}

function RecapBody({ r }: { r: WeeklyRecap }) {
  const t = r.totals;
  return (
    <>
      <dl className="mt-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-4">
        <Stat
          label="First-time downloads"
          value={count(t.downloads)}
          note={change(t.downloads, t.previousDownloads)}
        />
        <Stat
          label="New reviews"
          value={count(t.reviews)}
          note={t.rating === null ? null : `${t.rating.toFixed(1)}★ average`}
        />
        <Stat label="Replies sent" value={count(t.replies)} note={null} />
        <Stat label="Changes shipped" value={count(t.plansApplied)} note={null} />
      </dl>
      <ul className="mt-6 flex flex-col gap-2 text-[14px] leading-6">
        {r.highlights.map((h) => (
          <li key={h} className="flex gap-2.5">
            <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />
            {h}
          </li>
        ))}
      </ul>
      {r.apps.length > 1 && (
        <table className="mt-7 w-full text-[13px]">
          <caption className="mb-2 text-left text-[12px] font-semibold text-fg-muted">
            By app
          </caption>
          <thead className="text-left text-[12px] text-fg-muted">
            <tr>
              <th className="py-1.5 font-medium">App</th>
              <th className="py-1.5 text-right font-medium">Downloads</th>
              <th className="py-1.5 text-right font-medium">Reviews</th>
              <th className="py-1.5 text-right font-medium">Replies</th>
              <th className="py-1.5 text-right font-medium">Shipped</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {r.apps.map((a) => (
              <tr key={a.appId}>
                <td className="py-2 font-medium">{a.name}</td>
                <td className="py-2 text-right">{count(a.downloads?.week ?? null)}</td>
                <td className="py-2 text-right">
                  {a.reviews}
                  {a.rating !== null && (
                    <span className="text-fg-muted"> · {a.rating.toFixed(1)}★</span>
                  )}
                </td>
                <td className="py-2 text-right">{a.replies}</td>
                <td className="py-2 text-right">{a.shipped.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string | null }) {
  return (
    <div className="border-border px-4 py-4 not-last:border-r">
      <dt className="text-[12px] text-fg-muted">{label}</dt>
      <dd className="mt-1 text-[22px] font-semibold tabular-nums">{value}</dd>
      {note && <dd className="text-[12px] text-fg-muted">{note}</dd>}
    </div>
  );
}

/**
 * On the brief from Friday to Sunday, once there's a recap for this week:
 * a banner row (icon, sentence, action), not a chip.
 */
export function RecapBanner() {
  const r = useWeeklyRecap().data;
  const openRecap = useUi((s) => s.openRecap);
  // Read once per mount: the banner only needs to know which day it is.
  const [now] = useState(() => Date.now());
  const day = new Date(now).getDay();
  const weekend = day === 5 || day === 6 || day === 0;
  if (!r || !weekend || now - r.generatedAt > 3 * 86_400_000) return null;
  return (
    <section
      aria-label="Weekly recap"
      className="card flex items-center gap-3 px-5 py-3.5 text-[13.5px]"
    >
      <span aria-hidden="true" className="text-accent [&>svg]:size-[18px]">
        <CalendarIcon />
      </span>
      <p className="min-w-0 flex-1">
        <span className="font-medium">{r.headline}.</span>{' '}
        <span className="text-fg-muted">{r.highlights[0]}</span>
      </p>
      <Button variant="secondary" size="sm" onClick={openRecap}>
        See your week
      </Button>
    </section>
  );
}
