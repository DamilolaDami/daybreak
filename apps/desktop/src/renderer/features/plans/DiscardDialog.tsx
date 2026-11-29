import { useId } from 'react';
import { Button, Dialog } from '@daybreak/ui';

export function DiscardDialog({
  busy,
  onClose,
  onDiscard,
}: {
  busy: boolean;
  onClose(): void;
  onDiscard(): void;
}) {
  const id = useId();
  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={id}
      className="h-auto w-[min(520px,calc(100vw-48px))]"
    >
      <div data-autofocus className="flex flex-col gap-4 p-6">
        <h2 id={id} className="text-lg font-semibold">
          Discard this plan?
        </h2>
        <p className="text-fg-muted">
          No steps will be applied. The agent will receive your decision.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Keep plan
          </Button>
          <Button variant="destructive" loading={busy} onClick={onDiscard}>
            Discard plan
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
