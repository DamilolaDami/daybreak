import { AgentDefaults } from './AgentDefaults';
import { GrantedFolders } from './GrantedFolders';
import type { AgentEngine, AgentEngineStatus } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { useAgentStatus } from '../../lib/ipc';
import { AgentMark } from '../agent/AgentMark';
import { Group, Mono, Page, Row, Status } from './parts';

const NAME: Record<AgentEngine, string> = { claude: 'Claude Code', codex: 'Codex' };
const PLAN: Record<AgentEngine, string> = {
  claude: 'Claude subscription',
  codex: 'ChatGPT subscription',
};

function status(s: AgentEngineStatus) {
  if (!s.installed) return <Status tone="off">Not installed</Status>;
  if (s.signedIn === false) return <Status tone="warn">Not signed in</Status>;
  return <Status tone="ok">Ready</Status>;
}

export function AgentSettings() {
  const q = useAgentStatus();
  const engines = q.data?.engines ?? [];

  return (
    <Page
      title="Agents"
      description="Daybreak runs the agent CLIs you already use, with your own sign-in. They read, run the commands you allow, and draft plans; nothing reaches a store or your code until you approve it."
    >
      <AgentDefaults />
      <Group
        title="Installed agents"
        action={
          <Button
            size="sm"
            variant="ghost"
            loading={q.isFetching}
            tooltip="Look for the agents and their sign-in again"
            onClick={() => void q.refetch()}
          >
            Check again
          </Button>
        }
      >
        {q.isPending && <Row label="Checking…" />}
        {q.isError && (
          <Row label="Couldn’t check the agents." description="Restart Daybreak and try again." />
        )}
        {engines.map((s) => (
          <Row
            key={s.engine}
            icon={<AgentMark engine={s.engine} size="md" />}
            label={
              <span className="flex items-center gap-3">
                {NAME[s.engine]}
                {status(s)}
              </span>
            }
            description={
              !s.installed ? (
                `Install ${NAME[s.engine]} and sign in, then check again.`
              ) : s.signedIn === false ? (
                <>
                  Run <Mono>{s.loginCommand}</Mono> in a terminal to sign in.
                </>
              ) : (
                <>
                  {s.billing === 'subscription'
                    ? PLAN[s.engine]
                    : s.billing === 'api'
                      ? 'API key'
                      : 'Signed in'}
                  {s.version ? ` · v${s.version}` : ''}
                  {s.path && (
                    <span className="mt-0.5 block">
                      <Mono>{s.path}</Mono>
                    </span>
                  )}
                </>
              )
            }
          />
        ))}
      </Group>

      <GrantedFolders />

      <Group title="What agents can do">
        <Row
          label="Read"
          description="Your apps, listings, builds, reviews, plans, commits in a linked repo, and files in folders you added above."
        />
        <Row
          label="Run"
          description="Commands you listed as “Runs without asking”, in a fresh copy of your code. Any other command asks you first."
        />
        <Row
          label="Propose"
          description="Listing edits, releases, builds, review replies, subscriptions, code changes and command setup, as plans you approve."
        />
        <Row
          label="Never"
          description="See your keys, use a shell, touch your open checkout or push code, or change a store without your approval."
        />
      </Group>
    </Page>
  );
}
