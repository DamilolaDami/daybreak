import { AppleGlyph, PlayGlyph } from '../../../icons';
import type { WizardState } from '../wizard-state';
import { ChoiceCard, Notice } from './parts';

export function StoresStep({
  state,
  update,
}: {
  state: WizardState;
  update: (fn: (s: WizardState) => WizardState) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Stores" className="grid gap-3">
        <ChoiceCard
          role="checkbox"
          checked={state.ios}
          onToggle={() => update((s) => ({ ...s, ios: !s.ios }))}
          icon={<AppleGlyph />}
          title="App Store"
          detail="iOS, iPadOS or macOS. You’ll need an App Store Connect API key: Issuer ID, Key ID and the .p8 file."
        />
        <ChoiceCard
          role="checkbox"
          checked={state.android}
          onToggle={() => update((s) => ({ ...s, android: !s.android }))}
          icon={<PlayGlyph />}
          title="Google Play"
          detail="Android. You’ll need a Google Cloud service account with access to the app in Play Console (a .json key)."
        />
      </div>
      <Notice tone="info">
        The app must already exist in each store. Creating the store record is the one step Apple
        and Google keep on their websites.
      </Notice>
    </div>
  );
}
