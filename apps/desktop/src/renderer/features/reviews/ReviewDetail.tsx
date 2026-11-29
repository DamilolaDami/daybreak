import { useId, useState } from 'react';
import { Button } from '@daybreak/ui';
import type { Output } from '@daybreak/contracts';
import { AppErrorClient, useReviewActions, useReviewDetail } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';

export function ReviewDetail({ reviewId }: { reviewId: string }) {
  const query = useReviewDetail(reviewId);
  if (query.isPending)
    return (
      <p role="status" className="p-6 text-fg-muted">
        Loading review…
      </p>
    );
  if (query.isError)
    return (
      <div role="alert" className="p-6">
        <p>Could not load this review.</p>
        <Button onClick={() => void query.refetch()}>Try again</Button>
      </div>
    );
  return (
    <ReplyEditor
      key={`${query.data.work.sourceKey}:${query.data.work.draft?.version ?? 0}`}
      data={query.data}
    />
  );
}
function ReplyEditor({ data: { review, work } }: { data: Output<'reviews.detail'> }) {
  const actions = useReviewActions();
  const ui = useUi();
  const id = useId();
  const [body, setBody] = useState(work.draft?.body ?? '');
  const [error, setError] = useState<string | null>(null);
  const limit = review.store === 'google_play' ? 350 : 5970;
  const active = work.plan && ['draft', 'approved', 'running'].includes(work.plan.status);
  const locked = review.status === 'replied' || review.status === 'ignored' || Boolean(active);
  const busy =
    actions.draft.isPending ||
    actions.save.isPending ||
    actions.prepare.isPending ||
    actions.ignore.isPending;
  const changed = body.trim() !== (work.draft?.body ?? '');
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(
        err instanceof AppErrorClient ? err.message : 'Could not complete that action. Try again.',
      );
    }
  };
  const blocked = locked
    ? active
      ? 'Review the existing plan or discard it before editing'
      : review.status === 'ignored'
        ? 'Restore this review first'
        : 'This review already has a reply'
    : undefined;
  return (
    <div className="flex flex-col gap-5 p-6">
      <section aria-label="Original review" className="card p-4">
        <p className="mb-2 text-xs text-fg-muted">
          {'★'.repeat(review.rating)} · {review.store === 'app_store' ? 'App Store' : 'Google Play'}{' '}
          · {review.author ?? 'Anonymous'}
        </p>
        {review.title && <h3 className="font-semibold">{review.title}</h3>}
        <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{review.body}</p>
        {work.analysis && (
          <p className="mt-3 text-xs text-fg-muted">
            {work.analysis.category} · {work.analysis.sentiment} · {work.analysis.language}
          </p>
        )}
      </section>
      {work.analysis?.translatedBody && (
        <section aria-label="Translation" className="card p-4">
          <h3 className="mb-2 text-xs font-semibold text-fg-muted">Translation</h3>
          {work.analysis.translatedTitle && (
            <p className="font-medium">{work.analysis.translatedTitle}</p>
          )}
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {work.analysis.translatedBody}
          </p>
        </section>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <section aria-labelledby={`${id}-title`} className="card p-4">
        <div className="mb-3 flex items-center gap-3">
          <h3 id={`${id}-title`} className="flex-1 font-semibold">
            Your reply
          </h3>
          <Button
            size="sm"
            loading={actions.draft.isPending}
            {...(blocked || busy
              ? { disabledReason: blocked ?? 'Finish the current action first' }
              : {})}
            onClick={() => void run(() => actions.draft.mutateAsync(review.id))}
          >
            {work.draft ? 'Redraft with agent' : 'Draft with agent'}
          </Button>
        </div>
        <label htmlFor={id} className="sr-only">
          Reply text
        </label>
        <textarea
          id={id}
          rows={5}
          value={body}
          readOnly={locked || busy}
          aria-describedby={`${id}-hint ${id}-count`}
          aria-invalid={body.length > limit || undefined}
          onChange={(e) => setBody(e.target.value)}
          className="w-full resize-y rounded-xl border border-border bg-bg p-3 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
        <div className="mt-2 flex items-start justify-between gap-4 text-xs text-fg-muted">
          <p id={`${id}-hint`}>
            {blocked ?? 'The draft stays local until you review and approve its posting plan.'}
          </p>
          <span id={`${id}-count`} className="shrink-0 tabular-nums">
            {body.length} / {limit}
          </span>
        </div>
        {body.length > limit && (
          <p role="alert" className="mt-2 text-xs text-danger">
            Shorten the reply to fit the store limit.
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button
            variant="ghost"
            loading={actions.ignore.isPending}
            {...(busy || review.status === 'replied' || active
              ? { disabledReason: blocked ?? 'Finish the current action first' }
              : {})}
            onClick={() =>
              void run(() =>
                actions.ignore.mutateAsync({
                  reviewId: review.id,
                  ignored: review.status !== 'ignored',
                }),
              )
            }
          >
            {review.status === 'ignored' ? 'Restore review' : 'Skip review'}
          </Button>
          <Button
            loading={actions.save.isPending}
            {...(blocked || busy || !changed || !body.trim() || body.length > limit
              ? {
                  disabledReason:
                    blocked ??
                    (busy
                      ? 'Finish the current action first'
                      : !changed
                        ? 'No unsaved changes'
                        : 'Enter a reply within the store limit'),
                }
              : {})}
            onClick={() =>
              void run(() =>
                actions.save.mutateAsync({
                  reviewId: review.id,
                  sourceKey: work.sourceKey,
                  expectedVersion: work.draft?.version ?? 0,
                  body,
                }),
              )
            }
          >
            Save draft
          </Button>
          <Button
            variant="primary"
            loading={actions.prepare.isPending}
            {...(busy || (!active && (locked || !work.draft || changed))
              ? {
                  disabledReason: busy
                    ? 'Finish the current action first'
                    : (blocked ?? 'Save your reply draft first'),
                }
              : {})}
            onClick={() =>
              void run(async () => {
                if (!work.draft) return;
                const plan = await actions.prepare.mutateAsync({
                  reviewId: review.id,
                  expectedVersion: work.draft.version,
                });
                ui.closeReview();
                ui.openPlan(plan.id);
              })
            }
          >
            {active ? 'Open reply plan' : 'Review & post'}
          </Button>
        </div>
      </section>
    </div>
  );
}
