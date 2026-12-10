import { Button, IconButton } from '@daybreak/ui';
import { CloseIcon, FolderIcon } from '../../icons';
import { AppErrorClient, useGrantFolder, useGrantedFolders, useRevokeFolder } from '../../lib/ipc';
import { Group, Mono, Row } from './parts';

const message = (e: unknown) =>
  e instanceof AppErrorClient ? e.message : e ? 'Something went wrong. Try again.' : null;

/** Folders on this Mac the agent may read (ADR 0028). Only the user adds or removes them. */
export function GrantedFolders() {
  const q = useGrantedFolders();
  const grant = useGrantFolder();
  const revoke = useRevokeFolder();
  const error = message(grant.error ?? revoke.error);

  return (
    <Group
      title="Folders"
      action={
        <Button
          size="sm"
          variant="ghost"
          loading={grant.isPending}
          tooltip="Choose a folder the agent can search and read"
          onClick={() => grant.mutate()}
        >
          Add folder
        </Button>
      }
      footer="Agents can search and read files in these folders, never change them. Keys, .env files, credentials and hidden folders are always skipped. Everything else in a folder is readable, so prefer specific folders over broad ones like Documents."
    >
      {error && (
        <div role="alert">
          <Row label="Couldn’t update folders" description={error} />
        </div>
      )}
      {q.isPending && <Row label="Loading folders…" />}
      {q.isError && (
        <Row label="Couldn’t load folders." description={message(q.error)}>
          <Button size="sm" variant="ghost" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </Row>
      )}
      {q.data?.folders.length === 0 && (
        <Row
          label="No folders yet"
          description="Besides your apps’ linked code, agents can’t see files on this Mac. Add a folder with marketing copy, screenshots or notes you want them to use."
        />
      )}
      {q.data?.folders.map((f) => (
        <Row
          key={f.path}
          icon={
            <span aria-hidden="true" className="text-fg-muted">
              <FolderIcon />
            </span>
          }
          label={f.name}
          description={<Mono>{f.path}</Mono>}
        >
          <IconButton
            label={`Stop agents reading ${f.name}`}
            size="sm"
            onClick={() => revoke.mutate(f.path)}
          >
            <CloseIcon />
          </IconButton>
        </Row>
      ))}
    </Group>
  );
}
