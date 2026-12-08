import type { AsoKeywords, RankedApp } from '@daybreak/contracts';
import { AppIcon } from './AppIcon';
import { compact } from './parts';

/** Apps in the top 10 across your tracked terms, most frequent first. */
export function Competitors({ list }: { list: AsoKeywords['competitors'] }) {
  return (
    <div className="mt-6 border-t border-border pt-5">
      <h4 className="text-[13px] font-semibold">Who you’re up against</h4>
      <p className="mt-0.5 text-[12.5px] text-fg-muted">
        Apps in the top 10 for your terms, most frequent first.
      </p>
      <ul className="mt-3 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
        {list.slice(0, 6).map((c) => (
          <RivalCard
            key={c.id}
            app={c}
            note={
              c.appearances === 1
                ? 'Top 10 for one of your terms'
                : `Top 10 for ${c.appearances} of your terms`
            }
          />
        ))}
      </ul>
    </div>
  );
}

/** One competing app: its icon, name, rating and a line on why it's here. */
export function RivalCard({ app, note }: { app: RankedApp; note: string }) {
  return (
    <li className="flex items-start gap-3 rounded-xl border border-border px-3.5 py-3">
      <AppIcon url={app.iconUrl} name={app.name} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] leading-snug font-medium">{app.name}</p>
        <p className="mt-0.5 text-[12px] text-fg-muted tabular-nums">
          {app.rating !== null && (
            <span className="font-semibold text-fg">{app.rating.toFixed(1)}★ </span>
          )}
          {compact(app.ratings)} ratings
        </p>
        <p className="mt-0.5 truncate text-[12px] text-fg-muted">{note}</p>
      </div>
    </li>
  );
}
