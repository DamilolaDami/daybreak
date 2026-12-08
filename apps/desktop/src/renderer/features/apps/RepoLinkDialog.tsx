import { useId, useState } from 'react';
import { Button, Dialog } from '@daybreak/ui';
import { AppErrorClient, call, useApps, useSetAppRepo } from '../../lib/ipc';
import { useRepoLink } from './repo-link-store';

/** Mounted once in App: link, change or unlink an existing app's code folder. */
export function RepoLinkDialog() {
  const { appId, close } = useRepoLink();
  const app = useApps().data?.find((a) => a.id === appId);
  return app ? (
    <RepoLink key={app.id} appId={app.id} name={app.name} current={app.repoPath} onClose={close} />
  ) : null;
}

const USES = [
  'Fix branches for crashes, made in their own worktree',
  'Checks before you submit (privacy manifest, permission prompts)',
  'Commands, tests and builds the agent may run',
  'Pull requests for Daybreak branches',
];

function RepoLink({
  appId,
  name,
  current,
  onClose,
}: {
  appId: string;
  name: string;
  current: string | null;
  onClose(): void;
}) {
  const title = useId();
  const description = useId();
  const save = useSetAppRepo();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = picking || save.isPending;

  const set = (repoPath: string | null) =>
    save.mutate(
      { appId, repoPath },
      {
        onSuccess: () => onClose(),
        onError: (e) => setError(e instanceof AppErrorClient ? e.message : 'Couldn’t save that.'),
      },
    );

  async function choose() {
    setError(null);
    setPicking(true);
    try {
      const { path } = await call('dialog.pickFolder', {});
      if (path) set(path);
    } catch (e) {
      setError(e instanceof AppErrorClient ? e.message : 'Couldn’t open the folder picker.');
    } finally {
      setPicking(false);
    }
  }

  return (
    <Dialog
      open
      onClose={() => !busy && onClose()}
      labelledBy={title}
      describedBy={description}
      className="w-[min(500px,calc(100vw-48px))] p-6"
    >
      <div data-autofocus className="flex flex-col gap-4">
        <h2 id={title} className="text-lg font-semibold">
          Code folder for {name}
        </h2>
        <p id={description} className="text-sm leading-6 text-fg-muted">
          {current
            ? 'Daybreak reads this folder for the features below. Choose another if the project moved.'
            : `Link the folder with ${name}’s source code (a git repository) to turn on:`}
        </p>
        {current ? (
          <p className="rounded-lg bg-fg/[0.04] px-3 py-2 font-mono text-[12.5px] break-all">
            {current}
          </p>
        ) : null}
        <ul className="flex flex-col gap-1 text-sm text-fg-muted">
          {USES.map((u) => (
            <li key={u} className="flex gap-2">
              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
              {u}
            </li>
          ))}
        </ul>
        <p className="text-[12.5px] text-fg-muted">
          Daybreak never edits your checkout: it works in its own copy and on new branches.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {current && (
            <Button
              variant="ghost"
              loading={save.isPending && save.variables?.repoPath === null}
              {...(busy ? { disabledReason: 'Saving' } : {})}
              tooltip="Commands, checks and fix branches turn off until you link a folder again"
              onClick={() => set(null)}
            >
              Unlink
            </Button>
          )}
          <span className="flex-1" />
          <Button
            variant="secondary"
            {...(busy ? { disabledReason: 'Saving' } : {})}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={picking || (save.isPending && save.variables?.repoPath !== null)}
            onClick={() => void choose()}
          >
            {current ? 'Choose another folder' : 'Choose folder'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
