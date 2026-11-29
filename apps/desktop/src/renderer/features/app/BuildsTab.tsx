import { useId, useState, type ReactNode } from 'react';
import type { BetaGroup, Build, NextVersion } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { AppErrorClient, call, useBuilds } from '../../lib/ipc';
import { cachedImage } from '../../lib/images';
import { ago } from '../../lib/time';
import { useUi } from '../../lib/ui-store';

/** Builds and TestFlight for one app. Reads now; actions become a plan. */
export function BuildsTab({ appId }: { appId: string }) {
  const q = useBuilds(appId);
  const [open, setOpen] = useState<string | null>(null);

  if (q.isPending) return <Note>Reading builds and TestFlight from App Store Connect…</Note>;
  if (q.isError)
    return (
      <Note>
        {q.error instanceof AppErrorClient ? q.error.message : 'Couldn’t read builds.'}{' '}
        <Button size="sm" variant="ghost" onClick={() => void q.refetch()}>
          Try again
        </Button>
      </Note>
    );
  const { builds, groups, nextVersion } = q.data;
  const attached = builds.find((b) => b.id === nextVersion?.buildId) ?? null;

  return (
    <div className="flex w-full max-w-[920px] flex-col gap-7 px-8 pt-7 pb-16">
      <NextVersionCard next={nextVersion} attached={attached} />

      <section>
        <Heading
          title="TestFlight groups"
          meta={`${groups.length} group${groups.length === 1 ? '' : 's'}`}
        />
        {groups.length === 0 ? (
          <p className="text-[13.5px] text-fg-muted">
            No TestFlight groups yet. Create one in App Store Connect.
          </p>
        ) : (
          <ul className="card divide-y divide-border">
            {groups.map((g) => (
              <li key={g.id} className="flex items-center gap-4 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{g.name}</p>
                  <p className="mt-0.5 text-[12.5px] text-fg-muted">
                    {g.internal ? 'Internal' : 'External'}
                    {g.hasAccessToAllBuilds ? ' · gets every build' : ''}
                  </p>
                </div>
                {g.publicLink && (
                  <a
                    href={g.publicLink}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 text-[12.5px] font-medium text-accent underline-offset-2 hover:underline"
                  >
                    Public link ↗
                  </a>
                )}
                <span className="w-24 shrink-0 text-right text-[13px] tabular-nums text-fg-muted">
                  {g.testers === null ? '–' : `${g.testers} tester${g.testers === 1 ? '' : 's'}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <Heading title="Builds" meta="Newest first" />
        {builds.length === 0 ? (
          <p className="text-[13.5px] text-fg-muted">
            No builds uploaded yet. Upload one from Xcode or your CI.
          </p>
        ) : (
          <ul className="card divide-y divide-border">
            {builds.map((b) => (
              <BuildRow
                key={b.id}
                appId={appId}
                build={b}
                groups={groups}
                next={nextVersion}
                open={open === b.id}
                onToggle={() => setOpen((o) => (o === b.id ? null : b.id))}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function NextVersionCard({ next, attached }: { next: NextVersion; attached: Build | null }) {
  if (!next) {
    return (
      <div className="card px-5 py-4 text-[13.5px]">
        <p className="font-medium">No App Store version is being prepared</p>
        <p className="mt-0.5 text-fg-muted">
          Create the next version in App Store Connect to attach a build to it.
        </p>
      </div>
    );
  }
  return (
    <div className="card flex items-center gap-4 px-5 py-4">
      <div className="min-w-0 flex-1 text-[13.5px]">
        <p className="font-medium">
          Version {next.versionString} · {words(next.state)}
        </p>
        <p className="mt-0.5 text-fg-muted">
          {attached
            ? `Build ${attached.version} (${attached.buildNumber}) is attached and will ship with this version.`
            : next.buildId
              ? 'A build is attached (older than the builds listed here).'
              : 'No build attached yet. Open a build below and attach it.'}
        </p>
      </div>
      <Dot className={attached || next.buildId ? 'bg-success' : 'bg-accent'} />
    </div>
  );
}

function BuildRow({
  appId,
  build: b,
  groups,
  next,
  open,
  onToggle,
}: {
  appId: string;
  build: Build;
  groups: BetaGroup[];
  next: NextVersion;
  open: boolean;
  onToggle: () => void;
}) {
  const st = buildStatus(b);
  const groupNames = groups.filter((g) => b.betaGroupIds.includes(g.id)).map((g) => g.name);
  const isAttached = next?.buildId === b.id;
  const panelId = useId();
  return (
    <li>
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="h-auto w-full justify-start gap-4 rounded-none px-5 py-3.5 text-left font-normal text-fg hover:bg-fg/[0.02]"
      >
        {b.iconUrl ? (
          <img
            src={cachedImage(b.iconUrl)}
            alt=""
            aria-hidden="true"
            className="size-9 shrink-0 rounded-[9px] border border-black/[0.06]"
          />
        ) : (
          <span aria-hidden="true" className="size-9 shrink-0 rounded-[9px] bg-fg/[0.06]" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium">
            {b.version ?? '—'} <span className="font-normal text-fg-muted">({b.buildNumber})</span>
            {isAttached && (
              <span className="ml-2 text-[12px] font-medium text-success">
                Attached to {next?.versionString}
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[12.5px] text-fg-muted">
            {b.uploadedAt ? `Uploaded ${ago(b.uploadedAt)}` : 'Upload date unknown'}
            {groupNames.length ? ` · ${groupNames.join(', ')}` : ''}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium">
          <Dot className={st.dot} />
          {st.label}
        </span>
      </Button>
      {open && (
        <div id={panelId}>
          <BuildActionsPanel appId={appId} build={b} groups={groups} next={next} />
        </div>
      )}
    </li>
  );
}

function BuildActionsPanel({
  appId,
  build: b,
  groups,
  next,
}: {
  appId: string;
  build: Build;
  groups: BetaGroup[];
  next: NextVersion;
}) {
  const openPlan = useUi((s) => s.openPlan);
  const needsCompliance = b.usesNonExemptEncryption === null;
  const [encryption, setEncryption] = useState<'no' | 'yes' | null>(needsCompliance ? 'no' : null);
  const [whatToTest, setWhatToTest] = useState(b.whatToTest ?? '');
  const [addGroups, setAddGroups] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const [attach, setAttach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const testflightExpired = b.internalState === 'EXPIRED' || b.externalState === 'EXPIRED';
  const usable = b.processingState === 'VALID' && !b.expired && !testflightExpired;
  const canAttach =
    Boolean(next?.editable) &&
    next?.buildId !== b.id &&
    (!b.version || b.version === next?.versionString);
  const available = groups.filter((g) => !b.betaGroupIds.includes(g.id) && !g.hasAccessToAllBuilds);
  const external = addGroups.some((id) => !groups.find((g) => g.id === id)?.internal);
  const notesChanged = whatToTest.trim() !== (b.whatToTest ?? '').trim();
  const any = Boolean(
    (needsCompliance && encryption) || notesChanged || addGroups.length || review || attach,
  );
  const wid = useId();

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const plan = await call('builds.propose', {
        appId,
        actions: {
          buildId: b.id,
          ...(needsCompliance && encryption
            ? { usesNonExemptEncryption: encryption === 'yes' }
            : {}),
          ...(notesChanged ? { whatToTest: whatToTest.trim() } : {}),
          ...(addGroups.length ? { addToGroups: addGroups } : {}),
          ...(review ? { submitForBetaReview: true } : {}),
          ...(attach ? { attachToNextVersion: true } : {}),
        },
      });
      openPlan(plan.id);
    } catch (e) {
      setError(e instanceof AppErrorClient ? e.message : 'Could not draft the plan.');
    } finally {
      setBusy(false);
    }
  };

  if (!usable) {
    return (
      <p className="border-t border-border bg-fg/[0.02] px-5 py-4 text-[13px] text-fg-muted">
        {b.expired || testflightExpired
          ? 'This build has expired in TestFlight. Upload a newer build to test or ship.'
          : 'Apple is still processing this build. Actions open up when it’s ready.'}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5 border-t border-border bg-fg/[0.02] px-5 py-5">
      {needsCompliance && (
        <fieldset>
          <legend className="text-[13px] font-semibold">Export compliance</legend>
          <p className="mt-0.5 text-[12.5px] text-fg-muted">
            Does the app use encryption beyond HTTPS and Apple’s own APIs? Most apps don’t.
          </p>
          <div className="mt-2 flex gap-5">
            {(['no', 'yes'] as const).map((v) => (
              <Radio
                key={v}
                name={`enc-${b.id}`}
                checked={encryption === v}
                onChange={() => setEncryption(v)}
              >
                {v === 'no' ? 'No, standard encryption only' : 'Yes, it uses other encryption'}
              </Radio>
            ))}
          </div>
        </fieldset>
      )}

      <div>
        <label htmlFor={wid} className="text-[13px] font-semibold">
          What to Test
        </label>
        <textarea
          id={wid}
          value={whatToTest}
          onChange={(e) => setWhatToTest(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="Tell testers what changed and what to try."
          className="mt-1.5 w-full resize-y rounded-xl border border-border bg-card px-3.5 py-2.5 text-[13.5px] leading-[1.6] outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        />
      </div>

      {available.length > 0 && (
        <fieldset>
          <legend className="text-[13px] font-semibold">Give it to TestFlight groups</legend>
          <div className="mt-2 flex flex-col gap-2">
            {available.map((g) => (
              <Check
                key={g.id}
                checked={addGroups.includes(g.id)}
                onChange={(v) =>
                  setAddGroups((s) => (v ? [...s, g.id] : s.filter((x) => x !== g.id)))
                }
              >
                {g.name}{' '}
                <span className="text-fg-muted">
                  · {g.internal ? 'internal' : 'external'}
                  {g.testers !== null ? `, ${g.testers} testers` : ''}
                </span>
              </Check>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex flex-col gap-2">
        {!b.betaReviewState && (
          <Check checked={review || external} onChange={setReview} disabled={external}>
            Submit for TestFlight beta review
            <span className="text-fg-muted">
              {external
                ? ' · required for external groups'
                : ' · needed before external testers can install'}
            </span>
          </Check>
        )}
        {canAttach && (
          <Check checked={attach} onChange={setAttach}>
            Attach to App Store version {next?.versionString}
            <span className="text-fg-muted">
              {next?.buildId ? ' · replaces the attached build' : ''}
            </span>
          </Check>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-[12.5px] text-fg-muted">
          Nothing changes in App Store Connect until you approve the plan.
        </span>
        <Button
          variant="primary"
          loading={busy}
          {...(!any ? { disabledReason: 'Choose at least one action' } : {})}
          onClick={() => {
            if (external) setReview(true);
            void submit();
          }}
        >
          Review plan
        </Button>
      </div>
    </div>
  );
}

function buildStatus(b: Build): { dot: string; label: string } {
  if (b.expired || b.internalState === 'EXPIRED' || b.externalState === 'EXPIRED')
    return { dot: 'bg-fg/30', label: 'Expired in TestFlight' };
  if (b.processingState === 'PROCESSING') return { dot: 'bg-info', label: 'Processing' };
  if (b.processingState === 'FAILED' || b.processingState === 'INVALID')
    return { dot: 'bg-danger', label: 'Processing failed' };
  if (b.usesNonExemptEncryption === null)
    return { dot: 'bg-accent', label: 'Needs export compliance' };
  const ext = b.externalState;
  if (ext === 'IN_BETA_TESTING' || b.internalState === 'IN_BETA_TESTING')
    return { dot: 'bg-success', label: 'Testing' };
  if (ext === 'WAITING_FOR_BETA_REVIEW' || ext === 'IN_BETA_REVIEW')
    return { dot: 'bg-info', label: 'In beta review' };
  if (ext === 'BETA_REJECTED') return { dot: 'bg-danger', label: 'Beta rejected' };
  return { dot: 'bg-success', label: 'Ready to test' };
}

const words = (s: string) =>
  ({
    PREPARE_FOR_SUBMISSION: 'Being prepared',
    WAITING_FOR_REVIEW: 'Waiting for review',
    IN_REVIEW: 'In review',
    REJECTED: 'Rejected',
    DEVELOPER_REJECTED: 'Withdrawn',
    PENDING_DEVELOPER_RELEASE: 'Ready to release',
  })[s] ?? s.replaceAll('_', ' ').toLowerCase();

function Heading({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <h2 className="text-[17px] font-bold tracking-[-0.01em]">{title}</h2>
      {meta && <span className="text-[13px] text-fg-muted">{meta}</span>}
    </div>
  );
}

const Dot = ({ className }: { className: string }) => (
  <span
    aria-hidden="true"
    className={cn('inline-block size-1.5 shrink-0 rounded-full', className)}
  />
);

function Note({ children }: { children: ReactNode }) {
  return <p className="px-8 py-10 text-[13.5px] text-fg-muted">{children}</p>;
}

function Check({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-[var(--accent)]"
      />
      <label htmlFor={id} className="text-[13.5px] leading-5">
        {children}
      </label>
    </div>
  );
}

function Radio({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="size-4 accent-[var(--accent)]"
      />
      <label htmlFor={id} className="text-[13.5px]">
        {children}
      </label>
    </div>
  );
}
