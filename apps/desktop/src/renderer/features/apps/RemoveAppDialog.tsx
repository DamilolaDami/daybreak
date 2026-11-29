import { useId } from 'react';
import { Button, Dialog } from '@daybreak/ui';
import { useRemoveApp } from '../../lib/ipc';
import { useUi } from '../../lib/ui-store';
import { useAppRemoval } from './remove-app-store';

export function RemoveAppDialog() {
  const { app, close } = useAppRemoval();
  return app ? <Confirmation key={app.id} appId={app.id} name={app.name} onClose={close} /> : null;
}
function Confirmation({ appId, name, onClose }: { appId: string; name: string; onClose(): void }) {
  const title = useId();
  const description = useId();
  const remove = useRemoveApp();
  const close = () => {
    if (!remove.isPending) onClose();
  };
  return (
    <Dialog
      open
      onClose={close}
      labelledBy={title}
      describedBy={description}
      className="w-[min(460px,calc(100vw-48px))] p-6"
    >
      <div data-autofocus className="flex flex-col gap-4">
        <h2 id={title} className="text-lg font-semibold">
          Remove {name} from Daybreak?
        </h2>
        <p id={description} className="text-sm leading-6 text-fg-muted">
          This deletes its locally synced reviews, reports, crashes, search data and plans. You can
          connect the app again later, but local drafts will be lost.
        </p>
        <p className="text-sm leading-6 text-fg-muted">
          Your published app, store listings and code stay untouched. Saved store keys, chat history
          and the audit log are kept.
        </p>
        {remove.isError && (
          <p role="alert" className="text-sm text-danger">
            {remove.error.message}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            disabledReason={remove.isPending ? 'Removing this app' : undefined}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={remove.isPending}
            tooltip="Delete this app’s local data from Daybreak"
            onClick={() =>
              remove.mutate(
                { appId, confirmed: true },
                {
                  onSuccess: () => {
                    const ui = useUi.getState();
                    useUi.setState({
                      ...(ui.selectedAppId === appId
                        ? {
                            selectedAppId: null,
                            appTab: 'overview',
                            returnView: 'brief',
                            ...(ui.view === 'app' ? { view: 'brief' } : {}),
                          }
                        : {}),
                      ...(ui.crashesAppId === appId ? { crashesAppId: null } : {}),
                      planDialogOpen: false,
                      reviewDialogOpen: false,
                      screenshotsAppId: null,
                    });
                    onClose();
                  },
                },
              )
            }
          >
            Remove from Daybreak
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
