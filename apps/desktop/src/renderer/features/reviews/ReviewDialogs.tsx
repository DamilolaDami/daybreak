import { useId } from 'react';
import { Dialog, IconButton } from '@daybreak/ui';
import { CloseIcon } from '../../icons';
import { useUi } from '../../lib/ui-store';
import { ReviewDetail } from './ReviewDetail';
import { ReviewPreferences } from './ReviewPreferences';

export function ReviewDialogs() {
  const ui = useUi();
  const id = useId();
  return (
    <>
      <Dialog
        open={ui.reviewDialogOpen}
        labelledBy={id}
        onClose={ui.closeReview}
        className="flex max-h-[min(720px,calc(100vh-96px))] w-[min(850px,calc(100vw-48px))] flex-col overflow-hidden"
      >
        <header className="flex shrink-0 items-center border-b border-border px-6 py-3">
          <h2 id={id} className="flex-1 font-semibold">
            Review & reply
          </h2>
          <IconButton label="Close review" onClick={ui.closeReview}>
            <CloseIcon />
          </IconButton>
        </header>
        <div data-autofocus className="relative min-h-0 overflow-y-auto">
          {ui.selectedReviewId && (
            <ReviewDetail key={ui.selectedReviewId} reviewId={ui.selectedReviewId} />
          )}
        </div>
      </Dialog>
      {ui.reviewPreferencesOpen && <ReviewPreferences onClose={ui.closeReviewPreferences} />}
    </>
  );
}
