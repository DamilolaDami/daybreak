import { useState } from 'react';
import { Button, TextField } from '@daybreak/ui';
import { AppleGlyph, FolderIcon, PlayGlyph } from '../../../icons';
import { call } from '../../../lib/ipc';
import { selectedAscApp, type WizardState } from '../wizard-state';

type Update = (fn: (s: WizardState) => WizardState) => void;

export function DetailsStep({ state, update }: { state: WizardState; update: Update }) {
  const [picking, setPicking] = useState(false);
  const app = selectedAscApp(state);

  async function pickFolder() {
    setPicking(true);
    try {
      const { path } = await call('dialog.pickFolder', {});
      if (path) update((s) => ({ ...s, repoPath: path }));
    } finally {
      setPicking(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <TextField
        label="App name"
        required
        value={state.name}
        onChange={(e) => update((s) => ({ ...s, name: e.target.value }))}
        hint="Shown in Daybreak only. It doesn’t change your store listing."
        maxLength={100}
      />

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">Code repository (optional)</span>
        {state.repoPath ? (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-1 px-3 py-2">
            <span aria-hidden="true" className="text-fg-muted [&>svg]:size-4">
              <FolderIcon />
            </span>
            <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">
              {state.repoPath}
            </span>
            <Button size="sm" variant="ghost" onClick={() => void pickFolder()} loading={picking}>
              Change
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => update((s) => ({ ...s, repoPath: null }))}
            >
              Remove
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            className="h-10 justify-start gap-2"
            onClick={() => void pickFolder()}
            loading={picking}
          >
            <span aria-hidden="true" className="text-fg-muted [&>svg]:size-4">
              <FolderIcon />
            </span>
            Choose the app’s folder…
          </Button>
        )}
        <p className="text-[12px] leading-4 text-fg-muted">
          Used to write release notes from commits and to propose crash fixes on a new branch.
          Daybreak never pushes.
        </p>
      </div>

      <div className="card divide-y divide-border">
        <p className="px-4 py-2.5 text-[12px] font-semibold tracking-wide text-fg-muted uppercase">
          Summary
        </p>
        {state.ios && (
          <SummaryRow
            icon={<AppleGlyph />}
            title="App Store"
            detail={app ? `${app.name} · ${app.bundleId}` : '—'}
          />
        )}
        {state.android && (
          <SummaryRow
            icon={<PlayGlyph />}
            title="Google Play"
            detail={state.google.packageName || '—'}
          />
        )}
      </div>
    </div>
  );
}

function SummaryRow({
  icon,
  title,
  detail,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span aria-hidden="true" className="text-fg-muted [&>svg]:size-4">
        {icon}
      </span>
      <span className="w-28 shrink-0 text-[13px] font-medium">{title}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg-muted">
        {detail}
      </span>
      <span className="text-[12px] font-medium text-success">Verified</span>
    </div>
  );
}
