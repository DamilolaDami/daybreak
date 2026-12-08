import { useEffect, useId, useRef, useState } from 'react';
import {
  AGE_RATING_FIELDS,
  AppStoreChangesSchema,
  type AgeRatingAnswers,
  type AppStoreSettings,
} from '@daybreak/contracts';
import { Button, Dialog, IconButton } from '@daybreak/ui';
import { CloseIcon } from '../../icons';
import { useAppStoreSettings, useProposeAppStoreSettings } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { Select } from '../settings/parts';
import { AGE_RATING_STEPS, AgeRatingFields } from './AgeRatingFields';
import { REQUIRED_FIELDS, unansweredCount } from './age-rating';
import { useAppStoreSettingsDialog } from './app-store-settings-state';

type Section = 'categories' | 'ageRating';
const TITLE: Record<Section, string> = {
  categories: 'App Store categories',
  ageRating: 'Age-rating questionnaire',
};

export function AppStoreSettingsDialog() {
  const { target, close } = useAppStoreSettingsDialog();
  const titleId = useId();
  const q = useAppStoreSettings(target?.appId ?? null);
  const label = TITLE[target?.section ?? 'ageRating'];
  return (
    <Dialog
      open={target !== null}
      onClose={close}
      labelledBy={titleId}
      className="flex max-h-[min(720px,calc(100vh-96px))] w-[min(760px,calc(100vw-48px))] flex-col overflow-hidden"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-6 py-5">
        <h2 id={titleId} className="flex-1 text-[20px] font-bold tracking-[-0.02em]">
          {label}
        </h2>
        <IconButton label={`Close ${label.toLowerCase()}`} onClick={close}>
          <CloseIcon />
        </IconButton>
      </header>
      {q.isError ? (
        <div data-autofocus className="flex flex-col items-start gap-3 px-6 py-5">
          <p role="alert" className="text-[13px] text-danger">
            {q.error.message}
          </p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : !q.data ? (
        <p role="status" aria-busy="true" className="px-6 py-5 text-[13px] text-fg-muted">
          Loading App Store information…
        </p>
      ) : (
        target && (
          <SettingsForm
            key={`${target.appId}:${target.section}:${q.data.infoId}`}
            appId={target.appId}
            section={target.section}
            current={q.data}
            onClose={close}
          />
        )
      )}
    </Dialog>
  );
}

function SettingsForm({
  appId,
  section,
  current: c,
  onClose,
}: {
  appId: string;
  section: Section;
  current: AppStoreSettings;
  onClose(): void;
}) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.querySelector<HTMLElement>('select, input, [role="radio"]')?.focus();
  }, []);
  const [primary, setPrimary] = useState(c.primaryCategory ?? '');
  const [secondary, setSecondary] = useState(c.secondaryCategory ?? '');
  const [answers, setAnswers] = useState<AgeRatingAnswers>({});
  const [step, setStep] = useState(0);
  const propose = useProposeAppStoreSettings();
  const lastStep = section === 'categories' || step === AGE_RATING_STEPS.length - 1;
  const go = (next: number) => {
    setStep(next);
    // Start each step at the top, with focus on its title.
    requestAnimationFrame(() => {
      if (body.current) body.current.scrollTop = 0;
      body.current?.querySelector<HTMLElement>('h3[tabindex="-1"]')?.focus();
    });
  };

  const changedAnswers = Object.fromEntries(
    Object.entries(answers).filter(([key, value]) => {
      const field = AGE_RATING_FIELDS.find((f) => f.key === key);
      return field && (c.answers[field.key] ?? null) !== value;
    }),
  );
  const changeCount =
    section === 'categories'
      ? Number(primary !== (c.primaryCategory ?? '')) +
        Number(secondary !== (c.secondaryCategory ?? ''))
      : Object.keys(changedAnswers).length;
  const changes =
    section === 'categories'
      ? { categories: { primaryCategory: primary, secondaryCategory: secondary || null } }
      : { answers: changedAnswers };
  const parsed = AppStoreChangesSchema.safeParse(changes);
  const lock = !c.editable
    ? 'Prepare a new version in App Store Connect before changing this.'
    : section === 'ageRating' && !c.declarationId
      ? 'Apple has no age-rating declaration for this app yet.'
      : undefined;
  const reason =
    lock ??
    (changeCount === 0
      ? 'Make a change first'
      : !parsed.success
        ? parsed.error.issues[0]?.message
        : undefined);
  const options = c.categories.map((x) => ({ value: x.id, label: x.name }));

  return (
    <>
      <div ref={body} data-autofocus className="relative min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {lock && (
          <p role="status" className="mb-5 flex items-start gap-2 text-[13px] text-fg-muted">
            <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-fg/40" />
            {lock}
          </p>
        )}
        {section === 'categories' ? (
          <div className="flex flex-col gap-5">
            <p className="text-[13px] leading-5 text-fg-muted">
              The primary category decides where your app appears when people browse the App Store.
              The secondary one is optional.
            </p>
            <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-4">
              <CategoryRow title="Primary category" hint="Where people browse to find you">
                <Select
                  label="Primary category"
                  value={primary}
                  disabled={Boolean(lock)}
                  onChange={(v) => {
                    setPrimary(v);
                    // A category can only be used once.
                    if (v === secondary) setSecondary('');
                  }}
                  options={[{ value: '', label: 'Choose a category' }, ...options]}
                />
              </CategoryRow>
              <CategoryRow title="Secondary category" hint="Optional">
                <Select
                  label="Secondary category"
                  value={secondary}
                  disabled={Boolean(lock)}
                  onChange={setSecondary}
                  options={[
                    { value: '', label: 'None' },
                    ...options.filter((o) => o.value !== primary),
                  ]}
                />
              </CategoryRow>
            </div>
          </div>
        ) : (
          <AgeRatingFields
            current={c}
            answers={answers}
            lock={lock}
            step={step}
            onStep={go}
            onAnswer={(key, value) => setAnswers((a) => ({ ...a, [key]: value }))}
          />
        )}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border px-6 py-4">
        <p className="min-w-0 flex-1 text-[12.5px] text-fg-muted">
          {section === 'ageRating' && (
            <span className="tabular-nums">
              {REQUIRED_FIELDS.length - unansweredCount({ ...c.answers, ...answers })} of{' '}
              {REQUIRED_FIELDS.length} answered
              {changeCount > 0 ? ` · ${changeCount} change${changeCount === 1 ? '' : 's'}` : ''}
              .{' '}
            </span>
          )}
          {section === 'categories' && changeCount > 0
            ? `${changeCount} change${changeCount === 1 ? '' : 's'}. `
            : ''}
          Nothing changes in App Store Connect until you approve the plan.
        </p>
        {section === 'ageRating' && step > 0 ? (
          <Button variant="secondary" onClick={() => go(step - 1)}>
            Back
          </Button>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        )}
        {lastStep ? (
          // Distinct keys: Next must never become Review plan under a double click.
          <Button
            key="review"
            variant="primary"
            disabledReason={reason}
            loading={propose.isPending}
            onClick={() => {
              if (reason || !parsed.success) return;
              propose.mutate(
                { appId, changes: parsed.data },
                {
                  onSuccess: (p) => {
                    onClose();
                    queueMicrotask(() => useUi.getState().openPlan(p.id));
                  },
                },
              );
            }}
          >
            Review plan
          </Button>
        ) : (
          <Button key="next" variant="primary" onClick={() => go(step + 1)}>
            Next
          </Button>
        )}
        {propose.isError && (
          <p role="alert" className="w-full text-[13px] text-danger">
            {propose.error.message}
          </p>
        )}
      </footer>
    </>
  );
}

function CategoryRow({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <div>
        <p className="text-[13px] font-medium">{title}</p>
        <p className="text-[12px] text-fg-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}
