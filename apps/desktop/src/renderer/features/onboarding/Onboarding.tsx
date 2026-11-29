import { useEffect, useRef, useState } from 'react';
import { Button } from '@daybreak/ui';
import { CheckIcon } from '../../icons';
import { useApps, useUpdateSettings } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { AddAppWizard } from '../apps/AddAppWizard';
import { useAppWizard } from '../apps/use-app-wizard';
import { STEP_META } from '../apps/wizard-state';
import { AppsSummary, WizardStep } from './app-steps';
import { AgentStep, WelcomeStep } from './steps';
import { BriefStep, ExtrasStep, SalesStep } from './steps-more';

type Stage = 'welcome' | 'agent' | 'app' | 'sales' | 'extras' | 'brief';
interface RailItem {
  key: string;
  label: string;
  stage: Stage;
  /** Index within the add-app wizard, or -1 for a whole stage. */
  sub: number;
}
const ORDER: Stage[] = ['welcome', 'agent', 'app', 'sales', 'extras', 'brief'];
const TAGLINE: Record<Stage, string> = {
  welcome: 'Wake up to apps that are already looked after.',
  agent: 'Bring the agent you already pay for.',
  app: 'One key, and every app on it comes along.',
  sales: 'Downloads and proceeds, every morning.',
  extras: 'Know when it breaks, and what it earns.',
  brief: 'Pick the hour your day starts.',
};
const LABEL: Record<Exclude<Stage, 'app'>, string> = {
  welcome: 'Welcome',
  agent: 'Your agent',
  sales: 'Sales reports',
  extras: 'Crashes & subscriptions',
  brief: 'Morning brief',
};

/** A rising sun over a horizon: the mark in the rail. */
function SunMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none">
      <path d="M4 17h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7.5 17a4.5 4.5 0 0 1 9 0" fill="var(--dawn-sun)" />
      <path
        d="M12 6.5v2M6.3 9.3l1.4 1.4M17.7 9.3l-1.4 1.4M3.5 13.5h1.8M18.7 13.5h1.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * First run, full window. Adding the first app happens right here (stores,
 * keys, name, then sales reports), not in a dialog. Everything after the
 * welcome can be skipped and lives in Settings later.
 */
export function Onboarding() {
  const [stage, setStage] = useState<Stage>('welcome');
  // Apps that already exist show as a summary, unless the user adds another.
  const [adding, setAdding] = useState(false);
  const apps = useApps().data ?? [];
  const update = useUpdateSettings();
  const close = useUi((s) => s.setOnboardingOpen);
  const heading = useRef<HTMLHeadingElement>(null);
  const wizard = useAppWizard(null, () => {
    setAdding(false);
    setStage('sales');
  });
  const inWizard = stage === 'app' && (adding || apps.length === 0);
  const focusKey = `${stage}:${inWizard ? wizard.step : ''}`;
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [focusKey]);

  // The rail: app setup expands into the wizard's own steps while it runs.
  const rail = ORDER.flatMap((s): RailItem[] => {
    if (s !== 'app') return [{ key: s, label: LABEL[s], stage: s, sub: -1 }];
    if (!inWizard) return [{ key: 'app', label: 'Your apps', stage: s, sub: -1 }];
    return wizard.steps.map((w, i) => ({
      key: `app:${w}`,
      label:
        w === 'details' ? 'Name your app' : w === 'stores' ? 'Stores' : `${STEP_META[w].rail} key`,
      stage: s,
      sub: i,
    }));
  });
  const here = Math.max(
    0,
    rail.findIndex((r) => r.stage === stage && (r.sub === -1 || r.sub === wizard.index)),
  );
  const at = rail[here];
  const last = stage === 'brief';

  const go = (dir: 1 | -1) => {
    const target = ORDER[ORDER.indexOf(stage) + dir];
    if (target) setStage(target);
  };
  const finish = () =>
    update.mutate(
      { onboarded: true },
      {
        onSuccess: () => {
          close(false);
          useUi.getState().go('brief');
        },
      },
    );
  const next = () => {
    if (last) finish();
    else if (inWizard) void wizard.next();
    else go(1);
  };
  const back = () => {
    if (inWizard && wizard.back()) return;
    if (inWizard && adding) setAdding(false);
    else go(-1);
  };

  return (
    <div className="onboarding fixed inset-0 z-10 grid grid-cols-[minmax(0,340px)_minmax(0,1fr)] max-[820px]:grid-cols-1">
      {/* The window has no title bar; this strip keeps it draggable. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 z-20 h-10 [-webkit-app-region:drag]"
      />
      <nav aria-label="Setup steps" className="onboarding-dawn max-[820px]:hidden">
        <div className="relative z-10 flex h-full flex-col px-8 pt-16 pb-8">
          <p className="flex items-center gap-2.5 text-[15px] font-semibold tracking-[-0.01em]">
            <SunMark />
            Daybreak
          </p>
          <p className="onboarding-dawn-tagline mt-10">{TAGLINE[stage]}</p>
          <ol className="onboarding-steps mt-10">
            {rail.map((r, i) => (
              <li
                key={r.key}
                aria-current={i === here ? 'step' : undefined}
                data-state={i < here ? 'done' : i === here ? 'current' : 'todo'}
              >
                <span aria-hidden="true" className="onboarding-dot [&>svg]:size-3">
                  {i < here ? <CheckIcon /> : i + 1}
                </span>
                {r.label}
                {i < here && <span className="sr-only"> (done)</span>}
              </li>
            ))}
          </ol>
          <p className="onboarding-dawn-muted mt-10 max-w-[30ch] text-xs leading-5">
            Nothing reaches your stores or repos until you approve a plan.
          </p>
        </div>
        <div aria-hidden="true" className="onboarding-sun" />
      </nav>

      <main className="onboarding-main relative flex min-h-0 flex-col overflow-y-auto">
        <div
          aria-hidden="true"
          className="onboarding-progress"
          style={{ width: `${((here + 1) / rail.length) * 100}%` }}
        />
        <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-10 pt-[clamp(48px,10vh,112px)] pb-8">
          <p className="text-xs font-semibold tracking-[0.08em] text-accent uppercase tabular-nums">
            Step {here + 1} of {rail.length} · {at?.label}
          </p>
          <div key={at?.key} className="onboarding-step mt-2 flex flex-col">
            {stage === 'welcome' && <WelcomeStep heading={heading} />}
            {stage === 'agent' && <AgentStep heading={heading} />}
            {stage === 'app' &&
              (inWizard ? (
                <WizardStep heading={heading} wizard={wizard} />
              ) : (
                <AppsSummary
                  heading={heading}
                  apps={apps}
                  onAdd={() => {
                    wizard.reset();
                    setAdding(true);
                  }}
                />
              ))}
            {stage === 'sales' && <SalesStep heading={heading} />}
            {stage === 'extras' && <ExtrasStep heading={heading} />}
            {stage === 'brief' && <BriefStep heading={heading} />}
          </div>
          <footer className="mt-auto flex items-center gap-2 border-t border-border pt-5">
            {stage !== 'welcome' && (
              <Button variant="ghost" onClick={back}>
                Back
              </Button>
            )}
            {inWizard && wizard.error ? (
              <p role="alert" className="min-w-0 flex-1 text-[12.5px] text-danger">
                {wizard.error}
              </p>
            ) : (
              <span className="flex-1" />
            )}
            {stage !== 'welcome' && !last && (
              <Button
                variant="ghost"
                tooltip="You can do this later in Settings"
                onClick={() => {
                  setAdding(false);
                  go(1);
                }}
              >
                Skip
              </Button>
            )}
            <Button
              variant="primary"
              loading={update.isPending || (inWizard && wizard.saving)}
              {...(inWizard && wizard.blocked ? { disabledReason: wizard.blocked } : {})}
              onClick={next}
            >
              {stage === 'welcome'
                ? 'Get started'
                : last
                  ? 'Open Daybreak'
                  : inWizard && wizard.isLast
                    ? 'Add app'
                    : 'Continue'}
            </Button>
          </footer>
          {update.isError && (
            <p role="alert" className="mt-2 text-right text-xs text-danger">
              Couldn’t save. Try again.
            </p>
          )}
        </div>
      </main>
      <AddAppWizard />
    </div>
  );
}
