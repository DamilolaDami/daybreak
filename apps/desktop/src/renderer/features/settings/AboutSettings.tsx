import { UpdateSettings } from '../releases/UpdateSettings';
import { Button } from '@daybreak/ui';
import { useReleases } from '../releases/release-store';
import { useAppInfo } from '../../lib/ipc';
import { Group, Mono, Page, Row, Status } from './parts';

const PLATFORM: Record<string, string> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };

export function AboutSettings() {
  const info = useAppInfo().data;
  return (
    <Page title="About" description="Version and where Daybreak keeps your data.">
      <Group>
        <Row label="Version">
          <span className="text-[13px] tabular-nums">{info?.version ?? '–'}</span>
          <Button size="sm" variant="secondary" onClick={() => useReleases.getState().show()}>
            What’s new
          </Button>
        </Row>
        <UpdateSettings />
        <Row label="Platform">
          <span className="text-[13px]">
            {info ? (PLATFORM[info.platform] ?? info.platform) : '–'}
          </span>
        </Row>
        <Row label="Background worker">
          {info &&
            (info.workerReady ? (
              <Status tone="ok">Running</Status>
            ) : (
              <Status tone="warn">Starting</Status>
            ))}
        </Row>
      </Group>

      <Group
        title="Your data"
        footer="Everything stays on this Mac. Store keys are encrypted with macOS’s Keychain-backed storage and are never written to the database."
      >
        <Row label="Database" description={info ? <Mono>{info.dbPath}</Mono> : '–'} />
      </Group>
    </Page>
  );
}
