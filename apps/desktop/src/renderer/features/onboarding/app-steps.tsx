import type { App } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { CheckIcon } from '../../icons';
import { AppleStep } from '../apps/steps/AppleStep';
import { DetailsStep } from '../apps/steps/DetailsStep';
import { GoogleStep } from '../apps/steps/GoogleStep';
import { StoresStep } from '../apps/steps/StoresStep';
import type { AppWizard } from '../apps/use-app-wizard';
import { STEP_META } from '../apps/wizard-state';
import { PlanAppIcon } from '../plans/plan-app';
import { Title, type HeadingRef } from './steps';

const TITLES = {
  stores: 'Where is your app published?',
  apple: 'Connect App Store Connect',
  google: 'Connect Google Play',
  details: 'Name your app',
} as const;

/** The add-app wizard's steps, inline: same state and checks as the dialog. */
export function WizardStep({ heading, wizard }: { heading: HeadingRef; wizard: AppWizard }) {
  const { step, state, update } = wizard;
  return (
    <>
      <Title heading={heading} lede={STEP_META[step].blurb}>
        {TITLES[step]}
      </Title>
      <div className="mt-8">
        {step === 'stores' && <StoresStep state={state} update={update} />}
        {step === 'apple' && <AppleStep state={state} update={update} />}
        {step === 'google' && <GoogleStep state={state} update={update} />}
        {step === 'details' && <DetailsStep state={state} update={update} />}
      </div>
    </>
  );
}

/** When apps already exist (or one was just added): what's connected, and add another. */
export function AppsSummary({
  heading,
  apps,
  onAdd,
}: {
  heading: HeadingRef;
  apps: App[];
  onAdd: () => void;
}) {
  return (
    <>
      <Title
        heading={heading}
        lede="Every app on a key comes along. Add another store or key any time."
      >
        {apps.length === 1 ? 'Your app is connected' : `${apps.length} apps connected`}
      </Title>
      <ul className="mt-8 grid grid-cols-2 gap-2 max-[900px]:grid-cols-1">
        {apps.slice(0, 8).map((a) => (
          <li key={a.id} className="card flex min-w-0 items-center gap-3 px-3.5 py-2.5 text-[13px]">
            <PlanAppIcon app={a} size={32} />
            <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
            <span aria-hidden="true" className="text-success [&>svg]:size-4">
              <CheckIcon />
            </span>
          </li>
        ))}
      </ul>
      {apps.length > 8 && (
        <p className="mt-2 px-1 text-xs text-fg-muted">and {apps.length - 8} more</p>
      )}
      <Button className="mt-4 self-start" onClick={onAdd}>
        Add another app
      </Button>
    </>
  );
}
