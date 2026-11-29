import type { ReactNode } from 'react';
import type { AppProposal } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { AppleGlyph, FolderIcon, PlayGlyph, SparkIcon } from '../../icons';
import { useAgent } from '../../lib/agent-store';
import { useUi } from '../../lib/ui-store';

/**
 * What the agent proposed, as a card. Nothing has been created: "Review & add"
 * opens the add-app wizard prefilled, which re-verifies every key before saving.
 */
export function ProposalCard({
  proposal: p,
  state,
}: {
  proposal: AppProposal;
  state: 'open' | 'opened' | 'dismissed';
}) {
  const openAddApp = useUi((s) => s.openAddApp);
  const setState = useAgent((s) => s.setProposalState);

  const review = () => {
    openAddApp({
      name: p.name,
      ios: p.appStore
        ? { credentialId: p.appStore.credentialId, ascAppId: p.appStore.ascAppId }
        : null,
      android: p.googlePlay
        ? { credentialId: p.googlePlay.credentialId, packageName: p.googlePlay.packageName }
        : null,
      repoPath: p.repoPath,
    });
    setState(p.id, 'opened');
  };

  return (
    <section
      aria-label={`Proposed app: ${p.name}`}
      className={cn('card overflow-hidden', state === 'dismissed' && 'opacity-60')}
    >
      <header className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
        <span aria-hidden="true" className="text-accent [&>svg]:size-3.5">
          <SparkIcon />
        </span>
        <span className="text-[11.5px] font-medium text-fg-muted">Proposed app</span>
        <span className="ml-auto text-[11px] text-fg-muted">
          {state === 'opened'
            ? 'Opened in the wizard'
            : state === 'dismissed'
              ? 'Dismissed'
              : 'Needs your review'}
        </span>
      </header>
      <div className="flex flex-col gap-2 px-3.5 py-3">
        <p className="text-[14px] font-semibold">{p.name}</p>
        {p.appStore && (
          <Row icon={<AppleGlyph />} label="App Store">
            {p.appStore.ascAppName ? (
              <>
                {p.appStore.ascAppName} <Mono>{p.appStore.bundleId}</Mono>
              </>
            ) : (
              'Pick the app in the wizard'
            )}
            <Sub>{p.appStore.credentialLabel}</Sub>
          </Row>
        )}
        {p.googlePlay && (
          <Row icon={<PlayGlyph />} label="Google Play">
            <Mono>{p.googlePlay.packageName}</Mono>
            <Sub>
              {p.googlePlay.credentialLabel ?? 'Service account needed: add it in the wizard'}
            </Sub>
          </Row>
        )}
        {p.repoPath && (
          <Row icon={<FolderIcon />} label="Code">
            <Mono>{p.repoPath}</Mono>
          </Row>
        )}
        {p.note && (
          <p className="rounded-md bg-surface-2 px-2.5 py-1.5 text-[12px] leading-5 text-fg-muted">
            {p.note}
          </p>
        )}
      </div>
      {state !== 'dismissed' && (
        <footer className="flex items-center justify-end gap-2 border-t border-border bg-surface-1/60 px-3.5 py-2.5">
          {state === 'open' && (
            <Button size="sm" variant="ghost" onClick={() => setState(p.id, 'dismissed')}>
              Dismiss
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            tooltip="Opens the add-app wizard filled in. Keys are verified before anything is saved."
            onClick={review}
          >
            {state === 'opened' ? 'Open again' : 'Review & add'}
          </Button>
        </footer>
      )}
    </section>
  );
}

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <span aria-hidden="true" className="mt-0.5 text-fg-muted [&>svg]:size-3.5">
        {icon}
      </span>
      <div className="min-w-0 flex-1 text-[12.5px] leading-5">
        <span className="sr-only">{label}: </span>
        {children}
      </div>
    </div>
  );
}

const Mono = ({ children }: { children: ReactNode }) => (
  <span className="font-mono text-[11.5px] break-all text-fg-muted">{children}</span>
);
const Sub = ({ children }: { children: ReactNode }) => (
  <span className="block truncate text-[11.5px] text-fg-muted">{children}</span>
);
