import { AgentDefaults } from './AgentDefaults';
import { AgentMemory } from './AgentMemory';
import { ScheduledPrompts } from './ScheduledPrompts';
import type { AgentEngine, AgentEngineStatus } from '@daybreak/contracts';
import { Button } from '@daybreak/ui';
import { useAgent } from '../../lib/agent-store';
import { useAgentStatus } from '../../lib/ipc';
import { Segmented } from '../app/Segmented';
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
  const { engine, setEngine, messages } = useAgent();
  const engines = q.data?.engines ?? [];

  return (
    <Page
      title="Agents"
      description="Daybreak runs the agent CLIs you already use, with your own sign-in. They can read and draft plans; nothing reaches a store until you approve it."
    >
      <AgentDefaults />
      <AgentMemory />
      <ScheduledPrompts />
      <Group
        title="Current chat"
        footer={
          messages.length > 0
            ? 'Switching starts a new chat: each agent keeps its own memory.'
            : undefined
        }
      >
        <Row label="Agent" description="Switch to a fresh chat with this agent.">
          <Segmented<AgentEngine>
            label="Agent for chat"
            value={engine}
            onChange={(e) => e !== engine && setEngine(e)}
            options={[
              { id: 'claude', label: 'Claude Code' },
              { id: 'codex', label: 'Codex' },
            ]}
          />
        </Row>
      </Group>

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

      <Group title="What agents can do">
        <Row
          label="Read"
          description="Your apps, listings, builds, reviews, plans, and commits in a linked repo."
        />
        <Row
          label="Propose"
          description="Listing edits, releases, build actions, review replies and subscriptions, as plans you approve."
        />
        <Row
          label="Never"
          description="See your keys, run shell commands, edit files, or change a store without your approval."
        />
      </Group>
    </Page>
  );
}
