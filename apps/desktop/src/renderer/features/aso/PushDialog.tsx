import { useId, useState } from 'react';
import { LISTING_LIMITS, type App, type ListingChanges } from '@daybreak/contracts';
import { Button, Dialog, TextField } from '@daybreak/ui';
import { AppErrorClient, call, useListing } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { ChoiceCard } from '../apps/steps/parts';
import { draftKeywords, draftSubtitle, removedEntries, type ListingText } from './keyword-push';

/**
 * "Push" on a keyword row: draft a listing change that puts the term in the
 * fields App Store search reads, as a plan to approve. Nothing is written
 * here; `listing.propose` only drafts.
 */
export function PushDialog({ app, term, onClose }: { app: App; term: string; onClose(): void }) {
  const title = useId();
  const listing = useListing(app.id);
  const l = listing.data;
  const next = l?.next?.editable ? l.next : null;
  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={title}
      className="w-[min(560px,calc(100vw-48px))] p-6"
    >
      <div data-autofocus className="flex flex-col gap-4">
        <h2 id={title} className="text-lg font-semibold">
          Push “{term}”
        </h2>
        {!l ? (
          listing.isError ? (
            <p role="alert" className="text-sm text-danger">
              Couldn’t read your listing: {listing.error.message}
            </p>
          ) : (
            <p aria-busy="true" className="text-sm text-fg-muted">
              Reading your listing…
            </p>
          )
        ) : !next ? (
          <p className="text-sm leading-6 text-fg-muted">
            Your search words can only change with a new version. Create one in App Store Connect,
            then come back and push “{term}”.
          </p>
        ) : (
          <Draft
            app={app}
            term={term}
            text={{
              name: l.nextInfo?.name ?? l.name ?? '',
              subtitle: l.nextInfo?.subtitle ?? l.subtitle ?? '',
              keywords: next.keywords ?? '',
            }}
            subtitleEditable={l.nextInfo?.editable ?? false}
            versionString={next.versionString}
            onClose={onClose}
          />
        )}
        {(!l || !next) && (
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function Draft({
  app,
  term,
  text,
  subtitleEditable,
  versionString,
  onClose,
}: {
  app: App;
  term: string;
  text: ListingText;
  subtitleEditable: boolean;
  versionString: string;
  onClose(): void;
}) {
  const openPlan = useUi((s) => s.openPlan);
  const quick = draftKeywords(term, text);
  const [how, setHow] = useState<'keywords' | 'subtitle'>(
    quick.kind === 'keywords' && quick.fits ? 'keywords' : 'subtitle',
  );
  const [subtitle, setSubtitle] = useState(text.subtitle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sub = draftSubtitle(term, text, subtitle);

  if (quick.kind === 'covered')
    return (
      <>
        <p className="text-sm leading-6 text-fg-muted">
          Every word of “{term}” is already in your name, subtitle or keyword field, so the listing
          isn’t what holds it back. Ranks also follow downloads and ratings: a prompt for reviews or
          a product page test can help more than new words.
        </p>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </>
    );

  const changes: ListingChanges | null =
    how === 'keywords'
      ? quick.fits
        ? { keywords: quick.after }
        : null
      : sub.tooLong || !sub.carriesTerm || sub.subtitle === text.subtitle
        ? null
        : {
            subtitle: sub.subtitle,
            ...(sub.keywords !== text.keywords ? { keywords: sub.keywords } : {}),
          };
  const why =
    how === 'keywords'
      ? 'The keyword field has no room. Put it in the subtitle instead'
      : sub.tooLong
        ? `Keep the subtitle to ${LISTING_LIMITS.subtitle} characters`
        : !sub.carriesTerm
          ? `Use every word of “${term}” in the name or subtitle`
          : 'Change the subtitle first';

  const submit = async () => {
    if (!changes) return;
    setBusy(true);
    setError(null);
    try {
      const plan = await call('listing.propose', {
        appId: app.id,
        version: 'next',
        changes,
        goal: `Rank for “${term}”`,
      });
      onClose();
      openPlan(plan.id);
    } catch (e) {
      setError(e instanceof AppErrorClient ? e.message : 'Couldn’t draft the plan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="text-sm leading-6 text-fg-muted">
        Search reads your name, subtitle and keyword field. Missing from all three:{' '}
        <span className="font-medium text-fg">{quick.missing.join(', ')}</span>. Pick where to add{' '}
        {quick.missing.length === 1 ? 'it' : 'them'} in version {versionString}.
      </p>
      <div role="radiogroup" aria-label="Where to add it" className="grid gap-2 sm:grid-cols-2">
        <ChoiceCard
          role="radio"
          checked={how === 'keywords'}
          onToggle={() => setHow('keywords')}
          title="Keyword field"
          detail={
            quick.fits
              ? 'Quickest, and invisible to people. Wasted words are cleaned out too.'
              : `No room: it would be ${quick.after.length} of ${LISTING_LIMITS.keywords} characters.`
          }
        />
        <ChoiceCard
          role="radio"
          checked={how === 'subtitle'}
          onToggle={() => subtitleEditable && setHow('subtitle')}
          title="Subtitle"
          detail={
            subtitleEditable
              ? 'Counts for more, and people read it. You write it.'
              : 'Not editable on this version.'
          }
        />
      </div>

      {how === 'keywords' ? (
        <Field
          label="Keyword field after"
          value={quick.after}
          max={LISTING_LIMITS.keywords}
          removed={removedEntries(text.keywords, quick.after)}
        />
      ) : (
        <>
          <TextField
            label="New subtitle"
            value={subtitle}
            maxLength={60}
            onChange={(e) => setSubtitle(e.target.value)}
            hint={`${sub.subtitle.length} of ${LISTING_LIMITS.subtitle} characters. Now: “${text.subtitle || 'none'}”`}
            error={
              sub.tooLong
                ? `That’s ${sub.subtitle.length - LISTING_LIMITS.subtitle} too many characters`
                : sub.subtitle !== text.subtitle && !sub.carriesTerm
                  ? `Add every word of “${term}”`
                  : undefined
            }
          />
          {sub.carriesTerm && sub.keywords !== text.keywords && (
            <Field
              label="Keyword field after"
              value={sub.keywords}
              max={LISTING_LIMITS.keywords}
              removed={removedEntries(text.keywords, sub.keywords)}
            />
          )}
        </>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="mr-auto text-[12.5px] text-fg-muted">
          Nothing changes until you approve the plan.
        </p>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={busy}
          {...(changes ? {} : { disabledReason: why })}
          onClick={() => void submit()}
        >
          Draft plan
        </Button>
      </div>
    </>
  );
}

function Field({
  label,
  value,
  max,
  removed,
}: {
  label: string;
  value: string;
  max: number;
  removed: string[];
}) {
  return (
    <div>
      <p className="flex justify-between text-[12.5px] text-fg-muted">
        <span>{label}</span>
        <span className="tabular-nums">
          {value.length} of {max}
        </span>
      </p>
      <p className="mt-1 rounded-lg bg-fg/[0.04] px-3 py-2 font-mono text-[12.5px] break-all">
        {value || '(empty)'}
      </p>
      {removed.length > 0 && (
        <p className="mt-1.5 text-[12px] text-fg-muted">
          Also removes{' '}
          <span className="font-medium text-fg line-through">{removed.join(', ')}</span>. They repeat
          words already in your listing, so they only used up characters.
        </p>
      )}
    </div>
  );
}
