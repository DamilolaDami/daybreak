import type { ReleaseImpact } from '@daybreak/contracts';
import { shortDate } from './format';

const average = (w: ReleaseImpact['before']['reviews']) =>
  w.count ? (w.ratingTotal / w.count).toFixed(1) : '—';

/** Synced reviews are a partial sample; review text is shown as plain data. */
export function ReviewEvidence({ report }: { report: ReleaseImpact }) {
  const { before, after } = report;
  const stats = [
    { label: 'Reviews', before: String(before.reviews.count), after: String(after.reviews.count) },
    { label: 'Average', before: average(before.reviews), after: average(after.reviews) },
    {
      label: '1–2 stars',
      before: String(before.reviews.lowRated),
      after: String(after.reviews.lowRated),
    },
  ];
  return (
    <section aria-label="Review evidence" className="card p-5">
      <h4 className="text-sm font-semibold">What reviewers said</h4>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] text-fg-muted">{s.label}</dt>
            <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">
              {s.before}
              <span aria-hidden="true" className="mx-1.5 font-normal text-fg-muted">
                →
              </span>
              <span className="sr-only"> before, </span>
              {s.after}
              <span className="sr-only"> after</span>
            </dd>
          </div>
        ))}
      </dl>
      {after.reviews.samples.length > 0 ? (
        <ol className="mt-4 flex flex-col gap-3">
          {after.reviews.samples.map((review) => (
            <li key={review.id} className="impact-quote">
              <p className="flex items-center gap-2 text-xs text-fg-muted">
                <span role="img" className="text-danger" aria-label={`${review.rating} stars`}>
                  {'★'.repeat(review.rating)}
                  <span className="text-fg-muted/40">{'★'.repeat(5 - review.rating)}</span>
                </span>
                {shortDate(new Date(review.createdAt).toISOString().slice(0, 10))}
                {review.appVersion ? ` · v${review.appVersion}` : ' · version unknown'}
              </p>
              {review.title && <p className="mt-1 text-[13px] font-medium">{review.title}</p>}
              <p className="mt-0.5 line-clamp-4 text-[13px] leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {review.body}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-[13px] leading-5 text-fg-muted">
          No 1–2 star reviews synced since the release. That doesn’t prove nothing broke.
        </p>
      )}
      <p className="mt-4 text-[11.5px] leading-5 text-fg-muted">
        Synced reviews only, by date, so some may be about older versions.
      </p>
    </section>
  );
}
