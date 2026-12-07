import { useState } from 'react';
import { AgentModelSchema, type AgentEngine, type Input } from '@daybreak/contracts';
import { TextField } from '@daybreak/ui';
import { useSettings, useUpdateSettings } from '../../lib/ipc';
import { useAgent } from '../../lib/agent-store';
import { Segmented } from '../app/Segmented';
import { Group, Row } from './parts';

const MODEL_HINT: Record<AgentEngine, { placeholder: string; hint: string }> = {
  claude: {
    placeholder: 'Same as Claude Code',
    hint: 'Leave empty to use what Claude Code uses, or enter an alias like sonnet or opus.',
  },
  codex: {
    placeholder: 'Same as Codex',
    hint: 'Leave empty to use what Codex uses, or enter a model ID your ChatGPT plan includes.',
  },
};

/**
 * Which agent new chats use, and which model each one runs. One setting, not
 * a "default" and a "current" that looked the same: an empty chat switches
 * straight away, a chat in progress keeps its agent.
 */
export function AgentDefaults() {
  const query = useSettings();
  const update = useUpdateSettings();
  const { engine, messages, setEngine } = useAgent();
  const [error, setError] = useState<string | null>(null);
  const save = (patch: Input<'settings.update'>) => {
    setError(null);
    update.mutate(patch, {
      onError: (err) => setError(err.message),
      onSuccess: (s) => useAgent.setState({ defaultEngine: s.defaultAgent }),
    });
  };
  const s = query.data;
  return (
    <Group
      title="Agent"
      footer={
        messages.length > 0
          ? 'The chat that’s open keeps its agent. New chats use this one; you can also switch from the chat box.'
          : 'Each agent keeps its own chat history. Review drafting uses the model set for the chosen agent.'
      }
    >
      {query.isError ? (
        <p role="alert" className="px-4 py-3 text-sm text-danger">
          {query.error.message}
        </p>
      ) : !s ? (
        <p role="status" className="px-4 py-3 text-sm text-fg-muted">
          Loading…
        </p>
      ) : (
        <>
          <Row label="Agent for chats" description="Used for every new chat.">
            <Segmented<AgentEngine>
              label="Agent for chats"
              value={s.defaultAgent}
              onChange={(defaultAgent) => {
                if (defaultAgent === s.defaultAgent) return;
                save({ defaultAgent });
                if (messages.length === 0 && engine !== defaultAgent) setEngine(defaultAgent);
              }}
              options={[
                { id: 'claude', label: 'Claude Code' },
                { id: 'codex', label: 'Codex' },
              ]}
            />
          </Row>
          <ModelField
            key={`claude:${s.claudeModel}`}
            engine="claude"
            label="Claude model"
            value={s.claudeModel}
            onSave={(claudeModel) => save({ claudeModel })}
          />
          <ModelField
            key={`codex:${s.codexModel}`}
            engine="codex"
            label="Codex model"
            value={s.codexModel}
            onSave={(codexModel) => save({ codexModel })}
          />
        </>
      )}
      {error && (
        <p role="alert" className="px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </Group>
  );
}

/** Saves when you leave the field or press Return; no separate Save button. */
function ModelField({
  engine,
  label,
  value,
  onSave,
}: {
  engine: AgentEngine;
  label: string;
  value: string;
  onSave(value: string): void;
}) {
  const [draft, setDraft] = useState(value);
  const parsed = AgentModelSchema.safeParse(draft);
  const commit = () => {
    if (parsed.success && parsed.data !== value) onSave(parsed.data);
  };
  return (
    <div className="px-4 py-3.5">
      <TextField
        label={label}
        mono
        value={draft}
        placeholder={MODEL_HINT[engine].placeholder}
        hint={MODEL_HINT[engine].hint}
        error={!parsed.success ? parsed.error.issues[0]?.message : null}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </div>
  );
}
