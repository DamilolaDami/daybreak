import type { AgentEngineStatus } from '@daybreak/contracts';
import { IconButton } from '@daybreak/ui';
import { CloseIcon, ComposeIcon, PlanIcon, SparkIcon } from '../icons';
import { RecentChats } from '../features/agent/RecentChats';
import { suggestionsFor, type ChatContext } from '../features/agent/suggestions';
import { AgentComposer } from '../features/agent/AgentComposer';
import { AgentTranscript } from '../features/agent/AgentTranscript';
import { engineLabel } from '../features/agent/agent-engine';
import { useAgent } from '../lib/agent-store';
import { useUi } from '../lib/ui-store';
import { useAgentStatus } from '../lib/ipc';

/**
 * Right-hand agent chat. Talks to the Claude Code or Codex CLI the user is
 * already signed in to, read-only (no tools, empty folder). Anything that
 * would change a store or repo comes back as a proposed plan, never an action.
 */
export function AgentPanel({ context }: { context: ChatContext }) {
  const { engine, setEngine, messages, pending, send, reset, toggle } = useAgent();
  const status = useAgentStatus();
  const current = status.data?.engines.find((e) => e.engine === engine);
  const unavailable = unavailableReason(current, status.isPending, status.isError);

  return (
    <aside
      aria-label="Agent"
      className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-transparent"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border pr-2 pl-4 [-webkit-app-region:drag]">
        <span aria-hidden="true" className="text-accent [&>svg]:size-4">
          <SparkIcon />
        </span>
        <h2 className="text-[14px] font-semibold">Agent</h2>
        <div className="ml-auto flex items-center gap-0.5 [-webkit-app-region:no-drag]">
          <IconButton
            label="Open plans"
            size="sm"
            tipSide="bottom"
            onClick={() => useUi.getState().openPlans()}
          >
            <PlanIcon />
          </IconButton>
          <RecentChats />
          <IconButton
            label="New chat"
            size="sm"
            tipSide="bottom"
            onClick={reset}
            {...(pending
              ? { disabledReason: 'Finish or stop the current turn first' }
              : messages.length
                ? {}
                : { disabledReason: 'Nothing to clear yet' })}
          >
            <ComposeIcon />
          </IconButton>
          <IconButton
            label="Hide agent"
            shortcut="⌘J"
            size="sm"
            tipSide="bottom"
            tipAlign="end"
            onClick={toggle}
          >
            <CloseIcon />
          </IconButton>
        </div>
      </header>

      <AgentTranscript
        messages={messages}
        pending={pending}
        engine={engine}
        canSend={!unavailable}
        suggestions={suggestionsFor(context)}
        onSuggest={(s) => void send(s, context)}
      />

      <AgentComposer
        engine={engine}
        engines={status.data?.engines}
        onPickEngine={setEngine}
        unavailable={unavailable}
        pending={pending}
        onRetryStatus={() => void status.refetch()}
        onSend={(text) => void send(text, context)}
      />
    </aside>
  );
}

function unavailableReason(
  s: AgentEngineStatus | undefined,
  loading: boolean,
  failed: boolean,
): string | undefined {
  if (loading) return 'Checking which agents are installed…';
  if (failed || !s) return 'Could not check the agents. Restart Daybreak and try again.';
  if (!s.installed) return `${engineLabel(s.engine)} is not installed`;
  if (s.signedIn === false) return `Sign in first: run ${s.loginCommand}`;
  return undefined;
}
