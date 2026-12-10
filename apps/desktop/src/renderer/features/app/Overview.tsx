import { AppStoreSettingsCard } from './AppStoreSettingsCard';
import { useState, type ReactNode } from 'react';
import { LISTING_LIMITS, type App, type Listing, type ListingField } from '@daybreak/contracts';
import { cn } from '@daybreak/ui';
import { useUi } from '../../lib/ui-store';
import { useReviewStats } from '../../lib/ipc';
import { cachedImage } from '../../lib/images';
import { ChangesBar } from './ChangesBar';
import { EditableText } from './EditableText';
import { InfoCard, RailCard, ReadinessCard } from './ListingRail';
import { Expandable, Preview, Ratings, Stars } from './ListingSections';
import { Segmented } from './Segmented';

type Staged = Partial<Record<ListingField, string>>;

const STATES: Record<string, string> = {
  READY_FOR_SALE: 'Live',
  READY_FOR_DISTRIBUTION: 'Live',
  PREPARE_FOR_SUBMISSION: 'Being prepared',
  WAITING_FOR_REVIEW: 'Waiting for review',
  IN_REVIEW: 'In review',
  PENDING_DEVELOPER_RELEASE: 'Ready to release',
  REJECTED: 'Rejected',
  METADATA_REJECTED: 'Metadata rejected',
  DEVELOPER_REJECTED: 'Withdrawn',
};
export const stateWords = (s: string) => STATES[s] ?? s.replaceAll('_', ' ').toLowerCase();

/**
 * The App Store product page, editable, beside a rail that answers "can this
 * version go to review?". Edits are staged here and become a plan you approve.
 */
export function Overview({ app, listing: l }: { app: App; listing: Listing }) {
  const hasNext = Boolean(l.next);
  const [which, setWhich] = useState<'next' | 'live'>(hasNext ? 'next' : 'live');
  const v = (which === 'next' ? l.next : l.live) ?? l.live ?? l.next;
  const [staged, setStaged] = useState<Record<'next' | 'live', Staged>>({ next: {}, live: {} });
  const mine = staged[which];
  const stage = (f: ListingField) => (val: string | undefined) =>
    setStaged((s) => {
      const rest = Object.fromEntries(Object.entries(s[which]).filter(([k]) => k !== f)) as Staged;
      return { ...s, [which]: val === undefined ? rest : { ...rest, [f]: val } };
    });

  const versionLock = v?.editable
    ? undefined
    : `Version ${v?.versionString ?? ''} is ${stateWords(v?.state ?? '').toLowerCase()}. Apple only allows this while a version is being prepared.`;
  const infoLock =
    which === 'next' && l.nextInfo?.editable
      ? undefined
      : 'Apple only allows changing the name and subtitle while a new app version is being prepared.';
  const name = which === 'next' && l.nextInfo ? l.nextInfo.name : l.name;
  const subtitle = which === 'next' && l.nextInfo ? l.nextInfo.subtitle : l.subtitle;
  const showSubtitle = Boolean(mine.subtitle ?? subtitle) || !infoLock;
  const keywords = mine.keywords ?? v?.keywords ?? '';

  const keywordsCard = v && (
    <RailCard
      title="Search keywords"
      aside={
        <span className="tabular-nums">
          {keywords.length} / {LISTING_LIMITS.keywords}
        </span>
      }
    >
      <EditableText
        label="Search keywords"
        value={v.keywords}
        staged={mine.keywords}
        limit={LISTING_LIMITS.keywords}
        locked={versionLock}
        onStage={stage('keywords')}
        emptyText="No keywords yet"
        display={(t) => (
          // Plain text, never chips (AGENTS.md §5.4).
          <p className="text-[12.5px] leading-[1.6] text-fg/85">
            {t
              .split(',')
              .map((k) => k.trim())
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      />
      <p className="mt-2 text-[11.5px] leading-4 text-fg-muted">
        Not shown on the store. Comma-separated, no words already in the name.
      </p>
    </RailCard>
  );
  const info = <InfoCard app={app} listing={l} locale={v?.locale ?? null} />;

  return (
    <div className="@container w-full">
      <div
        className={
          'grid w-full max-w-[1200px] gap-x-10 px-8 pt-8 pb-28 @min-[920px]:grid-cols-[minmax(0,1fr)_280px]'
        }
      >
        <div className="flex min-w-0 flex-col">
          {/* ── Product header ── */}
          <header className="flex items-center gap-6 pb-7">
            <StoreIcon url={l.iconUrl} name={app.name} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <EditableText
                label="App name"
                value={name}
                staged={mine.name}
                limit={LISTING_LIMITS.name}
                locked={infoLock}
                onStage={stage('name')}
                display={(t) => (
                  <h1 className="truncate text-[28px] leading-tight font-bold tracking-[-0.025em]">
                    {t}
                  </h1>
                )}
              />
              {showSubtitle && (
                <EditableText
                  label="Subtitle"
                  value={subtitle}
                  staged={mine.subtitle}
                  limit={LISTING_LIMITS.subtitle}
                  locked={infoLock}
                  onStage={stage('subtitle')}
                  emptyText="Add a subtitle"
                  display={(t) => <p className="truncate text-[16px] text-fg-muted">{t}</p>}
                />
              )}
              <HeaderMeta app={app} listing={l} state={v?.state ?? null} />
              {hasNext && l.live && (
                <div className="mt-3">
                  <Segmented
                    label="Version to view and edit"
                    value={which}
                    onChange={setWhich}
                    options={[
                      { id: 'next', label: `Editing ${l.next?.versionString ?? ''}` },
                      { id: 'live', label: `Live ${l.live.versionString}` },
                    ]}
                  />
                </div>
              )}
            </div>
          </header>

          {/* Narrow windows: the checklist comes right after the header. */}
          <div className="mb-7 @min-[920px]:hidden">
            <ReadinessCard app={app} />
          </div>

          {v && (
            <Section>
              <EditableText
                heading="What’s New"
                meta={`Version ${v.versionString}`}
                label="What’s New"
                value={v.whatsNew}
                staged={mine.whatsNew}
                limit={LISTING_LIMITS.whatsNew}
                multiline
                locked={
                  l.live
                    ? versionLock
                    : 'Apple shows What’s New from the second version on, so the first version has none.'
                }
                onStage={stage('whatsNew')}
                emptyText={
                  !l.live
                    ? 'Not used on a first version.'
                    : v.editable
                      ? 'Add release notes for this version.'
                      : 'No release notes for this version.'
                }
              />
            </Section>
          )}

          <Preview
            sets={which === 'next' && l.nextScreenshots ? l.nextScreenshots : l.screenshots}
            {...(app.ascCredentialId && app.ascAppId
              ? { onManage: () => useUi.getState().openScreenshots(app.id) }
              : {})}
          />

          {v && (
            <Section>
              <EditableText
                heading="Promotional text"
                meta="Can change any time"
                label="Promotional text"
                value={v.promotionalText}
                staged={mine.promotionalText}
                limit={LISTING_LIMITS.promotionalText}
                multiline
                onStage={stage('promotionalText')}
                emptyText="Add a line shown above the description."
                display={(t) => <p className="text-[15px] leading-[1.6] font-medium">{t}</p>}
              />
              <EditableText
                heading="Description"
                label="Description"
                value={v.description}
                staged={mine.description}
                limit={LISTING_LIMITS.description}
                multiline
                locked={versionLock}
                onStage={stage('description')}
                emptyText="Add a description."
                display={(t) => <Expandable text={t} />}
              />
            </Section>
          )}

          <Ratings app={app} />

          {/* Narrow windows: the rest of the rail at the end. */}
          <div className="flex flex-col gap-4 pt-4 @min-[920px]:hidden">
            {keywordsCard}
            <AppStoreSettingsCard appId={app.id} />
            {info}
          </div>

          <ChangesBar
            app={app}
            which={which}
            versionString={v?.versionString ?? ''}
            staged={mine}
            onClear={() => setStaged((s) => ({ ...s, [which]: {} }))}
          />
        </div>

        <aside
          aria-label="Release"
          className="hidden @min-[920px]:sticky @min-[920px]:top-6 @min-[920px]:flex @min-[920px]:flex-col @min-[920px]:gap-4 @min-[920px]:self-start"
        >
          <ReadinessCard app={app} />
          {keywordsCard}
          <AppStoreSettingsCard appId={app.id} />
          {info}
        </aside>
      </div>
    </div>
  );
}

const DOT: Record<string, string> = {
  READY_FOR_SALE: 'bg-success',
  READY_FOR_DISTRIBUTION: 'bg-success',
  PREPARE_FOR_SUBMISSION: 'bg-accent',
  WAITING_FOR_REVIEW: 'bg-info',
  IN_REVIEW: 'bg-info',
  PENDING_DEVELOPER_RELEASE: 'bg-success',
  REJECTED: 'bg-danger',
  METADATA_REJECTED: 'bg-danger',
};

/** Category, rating and version state in one quiet line. */
function HeaderMeta({
  app,
  listing: l,
  state,
}: {
  app: App;
  listing: Listing;
  state: string | null;
}) {
  const stats = useReviewStats(app.id).data;
  const parts: ReactNode[] = [];
  if (stats?.average != null && stats.count > 0) {
    parts.push(
      <span key="r" className="inline-flex items-center gap-1.5">
        <Stars rating={stats.average} />
        <span className="tabular-nums">
          {stats.average.toFixed(1)} · {stats.count} rating{stats.count === 1 ? '' : 's'}
        </span>
      </span>,
    );
  }
  if (l.primaryCategory) parts.push(<span key="c">{l.primaryCategory}</span>);
  if (state) {
    parts.push(
      <span key="s" className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className={cn('size-1.5 rounded-full', DOT[state] ?? 'bg-fg/30')}
        />
        {stateWords(state)}
      </span>,
    );
  }
  if (parts.length === 0) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-fg-muted">
      {parts.flatMap((p, n) =>
        n
          ? [
              <span key={`d${n}`} aria-hidden="true">
                ·
              </span>,
              p,
            ]
          : [p],
      )}
    </p>
  );
}

/** Listing fields share the same card surface as keywords and information. */
function Section({ children }: { children: ReactNode }) {
  return <section className="flex flex-col gap-4 pb-4">{children}</section>;
}

/** iOS-style squircle (≈22.4% corner radius) with the store's soft rim. */
function StoreIcon({ url, name }: { url: string | null; name: string }) {
  const cls =
    'size-[112px] shrink-0 rounded-[25px] border border-black/[0.07] shadow-[0_1px_3px_rgb(0_0_0/0.08),0_8px_24px_-12px_rgb(0_0_0/0.25)]';
  return url ? (
    <img src={cachedImage(url)} alt={`${name} icon`} className={cn(cls, 'object-cover')} />
  ) : (
    <span
      aria-hidden="true"
      className={cn(
        cls,
        'flex items-center justify-center bg-accent text-[48px] font-bold text-accent-fg',
      )}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
