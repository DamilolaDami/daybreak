import { useId } from 'react';
import { Button, Dialog, IconButton, cn } from '@daybreak/ui';
import { CheckIcon, CloseIcon, LockIcon } from '../../icons';
import { useUi } from '../../lib/ui-store';
import { AppleStep } from './steps/AppleStep';
import { DetailsStep } from './steps/DetailsStep';
import { GoogleStep } from './steps/GoogleStep';
import { StoresStep } from './steps/StoresStep';
import { useAppWizard } from './use-app-wizard';
import { STEP_META, type WizardPrefill } from './wizard-state';

/**
 * The add-app flow: pick stores, connect each store with a verified key, then
 * name the app. Keys are picked with a native file dialog and handled only by
 * the main process; this UI never sees their contents.
 */
export function AddAppWizard() {
  const { addAppOpen, addAppPrefill, closeAddApp } = useUi();
  const titleId = useId();
  const blurbId = useId();
  return (
    <Dialog
      open={addAppOpen}
      onClose={closeAddApp}
      labelledBy={titleId}
      describedBy={blurbId}
      className="h-[min(560px,calc(100vh-96px))] overflow-hidden"
    >
      <WizardBody
        titleId={titleId}
        blurbId={blurbId}
        prefill={addAppPrefill}
        onClose={closeAddApp}
      />
    </Dialog>
  );
}

function WizardBody({
  titleId,
  blurbId,
  prefill,
  onClose,
}: {
  titleId: string;
  blurbId: string;
  prefill: WizardPrefill | null;
  onClose: () => void;
}) {
  const select = useUi((s) => s.select);
  const w = useAppWizard(prefill, (created) => {
    select(created.id);
    onClose();
  });
  const { state, update, steps, step, index, blocked, isLast, saving, error } = w;
  const meta = STEP_META[step];

  return (
    <div className="grid h-full grid-cols-[232px_minmax(0,1fr)]">
      {/* Step rail */}
      <nav
        aria-label="Steps"
        className="flex flex-col border-r border-border bg-surface-1 px-4 pt-6 pb-5"
      >
        <p className="px-2 text-[15px] font-semibold tracking-[-0.01em]">Add an app</p>
        <ol className="mt-5 flex flex-col gap-0.5">
          {steps.map((id, i) => {
            const done = i < index;
            const current = i === index;
            return (
              <li key={id}>
                <div
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex h-9 items-center gap-3 rounded-lg px-2 text-[13px]',
                    current ? 'card font-medium text-fg' : done ? 'text-fg' : 'text-fg-muted',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums [&>svg]:size-3',
                      done && 'bg-success/15 text-success',
                      current && 'bg-accent text-accent-fg',
                      !done && !current && 'border border-border',
                    )}
                  >
                    {done ? <CheckIcon /> : i + 1}
                  </span>
                  {STEP_META[id].rail}
                  <span className="sr-only">
                    {done ? ' (done)' : current ? ' (current step)' : ''}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="mt-auto flex gap-2 px-2 text-[11.5px] leading-4 text-fg-muted">
          <span aria-hidden="true" className="mt-px shrink-0 [&>svg]:size-3.5">
            <LockIcon />
          </span>
          Keys are encrypted with your system keychain and never leave this Mac.
        </p>
      </nav>

      {/* Step content */}
      <section className="flex min-h-0 flex-col">
        <header className="flex items-start gap-4 px-8 pt-7 pb-4">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-fg-muted">
              Step {index + 1} of {steps.length}
            </p>
            <h2
              id={titleId}
              className="mt-1 text-[20px] leading-tight font-semibold tracking-[-0.02em]"
            >
              {meta.title}
            </h2>
            <p id={blurbId} className="mt-1.5 max-w-[52ch] text-[13px] leading-5 text-fg-muted">
              {meta.blurb}
            </p>
          </div>
          <IconButton
            label="Close"
            shortcut="Esc"
            size="sm"
            tipSide="bottom"
            tipAlign="end"
            onClick={onClose}
          >
            <CloseIcon />
          </IconButton>
        </header>

        <div data-autofocus className="relative min-h-0 flex-1 overflow-y-auto px-8 pb-6">
          {step === 'stores' && <StoresStep state={state} update={update} />}
          {step === 'apple' && <AppleStep state={state} update={update} />}
          {step === 'google' && <GoogleStep state={state} update={update} />}
          {step === 'details' && <DetailsStep state={state} update={update} />}
        </div>

        <footer className="flex items-center gap-3 border-t border-border bg-surface-1/60 px-8 py-4">
          {error && (
            <p role="alert" className="min-w-0 flex-1 text-[12.5px] text-danger">
              {error}
            </p>
          )}
          <div className="ml-auto flex items-center gap-2">
            {index > 0 && (
              <Button variant="ghost" onClick={() => w.back()}>
                Back
              </Button>
            )}
            <Button
              variant="primary"
              loading={saving}
              {...(blocked ? { disabledReason: blocked } : {})}
              onClick={() => void w.next()}
            >
              {isLast ? 'Add app' : 'Continue'}
            </Button>
          </div>
        </footer>
      </section>
    </div>
  );
}
