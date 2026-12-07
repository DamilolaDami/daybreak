import type { AsoKeywords } from '@daybreak/contracts';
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
          <li key={c.id} className="rounded-xl border border-border px-3.5 py-3">
            <p className="line-clamp-2 text-[13px] leading-snug font-medium">{c.name}</p>
            <p className="mt-1.5 flex items-baseline gap-1.5 text-[12px] text-fg-muted tabular-nums">
              {c.rating !== null && (
                <span className="font-semibold text-fg">{c.rating.toFixed(1)}★</span>
              )}
              <span>{compact(c.ratings)} ratings</span>
            </p>
            <p className="mt-0.5 text-[12px] text-fg-muted">
              {c.appearances === 1
                ? 'Top 10 for one of your terms'
                : `Top 10 for ${c.appearances} of your terms`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
