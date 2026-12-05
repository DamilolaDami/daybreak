import { useState } from 'react';
import { AgentModelSchema, type Input } from '@daybreak/contracts';
import { Button, TextField } from '@daybreak/ui';
import { useSettings, useUpdateSettings } from '../../lib/ipc';
import { useAgent } from '../../lib/agent-store';
import { Group, Row, Select } from './parts';

export function AgentDefaults() {
  const query = useSettings();
  const update = useUpdateSettings();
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
      title="Defaults"
      footer="Applies to new chats. Existing conversations keep their agent and model. Review drafting also uses the model override for its chosen agent. Leave a model blank to use the CLI default."
    >
      {query.isError ? (
        <p role="alert" className="px-4 py-3 text-sm text-danger">
          {query.error.message}
        </p>
      ) : !s ? (
        <p role="status" className="px-4 py-3 text-sm text-fg-muted">
          Loading defaults…
        </p>
      ) : (
        <>
          <Row label="Default agent" description="Used when you start a new chat.">
            <Select
              label="Default agent for new chats"
              value={s.defaultAgent}
              disabled={update.isPending}
              options={[
                { value: 'claude', label: 'Claude Code' },
                { value: 'codex', label: 'Codex' },
              ]}
              onChange={(defaultAgent) => save({ defaultAgent })}
            />
          </Row>
          <ModelField
            key={`claude:${s.claudeModel}`}
            label="Claude model"
            value={s.claudeModel}
            busy={update.isPending}
            onSave={(claudeModel) => save({ claudeModel })}
          />
          <ModelField
            key={`codex:${s.codexModel}`}
            label="Codex model"
            value={s.codexModel}
            busy={update.isPending}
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
function ModelField({
  label,
  value,
  busy,
  onSave,
}: {
  label: string;
  value: string;
  busy: boolean;
  onSave(value: string): void;
}) {
  const [draft, setDraft] = useState(value);
  const parsed = AgentModelSchema.safeParse(draft);
  const changed = parsed.success && parsed.data !== value;
  return (
    <div className="flex items-start gap-3 px-4 py-3.5">
      <div className="flex-1">
        <TextField
          label={label}
          value={draft}
          placeholder="CLI default"
          hint="Enter a model ID or alias available to your CLI account"
          error={!parsed.success ? parsed.error.issues[0]?.message : null}
          onChange={(e) => setDraft(e.target.value)}
        />
      </div>
      <Button
        size="sm"
        variant="secondary"
        className="mt-6"
        disabledReason={
          busy
            ? 'Saving preferences'
            : !changed
              ? 'Enter a different valid model or clear the field'
              : undefined
        }
        onClick={() => {
          if (parsed.success && changed && !busy) onSave(parsed.data);
        }}
      >
        Save {label}
      </Button>
    </div>
  );
}
