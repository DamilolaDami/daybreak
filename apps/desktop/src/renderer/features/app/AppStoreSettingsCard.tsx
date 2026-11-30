import type { ReactNode } from 'react';
import { Button, IconButton } from '@daybreak/ui';
import { PencilIcon } from '../../icons';
import { useAppStoreSettings } from '../../lib/ipc';
import { RailCard } from './ListingRail';
import { ratingLabel, unansweredCount } from './age-rating';
import { useAppStoreSettingsDialog } from './app-store-settings-state';

/** Categories and age rating in the App Store page's rail, each editable through a plan. */
export function AppStoreSettingsCard({ appId }: { appId: string }) {
  const q = useAppStoreSettings(appId);
  const open = useAppStoreSettingsDialog((s) => s.open);
  const data = q.data;
  const name = (id: string | null) =>
    id === null ? null : (data?.categories.find((c) => c.id === id)?.name ?? id);
  const left = data ? unansweredCount(data.answers) : 0;
  return (
    <RailCard title="Categories & age rating">
      {q.isPending ? (
        <p role="status" aria-busy="true" className="text-[12.5px] text-fg-muted">
          Loading App Store information…
        </p>
      ) : q.isError ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-[12.5px] text-danger">
            {q.error.message}
          </p>
          <Button size="sm" variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        data && (
          <div className="flex flex-col divide-y divide-border">
            <Row title="Category" edit="Change categories" onEdit={() => open(appId, 'categories')}>
              <span>
                {name(data.primaryCategory) ?? (
                  <span className="text-fg-muted">Not chosen yet</span>
                )}
                {data.secondaryCategory && (
                  <span className="text-fg-muted"> · {name(data.secondaryCategory)}</span>
                )}
              </span>
            </Row>
            <Row
              title="Age rating"
              edit="Answer age-rating questions"
              onEdit={() => open(appId, 'ageRating')}
            >
              <span className="tabular-nums">
                {ratingLabel(data.ageRating) ?? (
                  <span className="text-fg-muted">Not rated yet</span>
                )}
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-fg-muted">
                {left > 0 && (
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                )}
                {left === 0
                  ? 'Questionnaire complete'
                  : `${left} question${left === 1 ? '' : 's'} unanswered`}
              </span>
            </Row>
          </div>
        )
      )}
    </RailCard>
  );
}

function Row({
  title,
  edit,
  onEdit,
  children,
}: {
  title: string;
  edit: string;
  onEdit(): void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 text-[12.5px]">
        <p className="text-fg-muted">{title}</p>
        <div className="flex flex-col">{children}</div>
      </div>
      <IconButton label={edit} size="sm" tipAlign="end" onClick={onEdit}>
        <PencilIcon />
      </IconButton>
    </div>
  );
}
