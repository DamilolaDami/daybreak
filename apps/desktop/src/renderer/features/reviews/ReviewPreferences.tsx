import { useId, useState } from 'react';
import { Button, Dialog, IconButton, TextField } from '@daybreak/ui';
import type { ReviewPreferences as Preferences } from '@daybreak/contracts';
import { CloseIcon } from '../../icons';
import { useReviewActions, useReviewPreferences } from '../../lib/ipc';

export function ReviewPreferences({ onClose }: { onClose(): void }) {
  const q = useReviewPreferences();
  const id = useId();
  return (
    <Dialog
      open
      labelledBy={id}
      onClose={onClose}
      className="h-auto w-[min(600px,calc(100vw-48px))]"
    >
      <header className="flex items-center border-b border-border px-6 py-3">
        <h2 id={id} className="flex-1 font-semibold">
          Review preferences
        </h2>
        <IconButton label="Close review preferences" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
      <div data-autofocus className="max-h-[70vh] overflow-y-auto p-6">
        {q.isPending ? (
          <p role="status">Loading preferences…</p>
        ) : q.isError ? (
          <div role="alert">
            <p>Could not load preferences.</p>
            <Button onClick={() => void q.refetch()}>Try again</Button>
          </div>
        ) : (
          <PreferencesForm initial={q.data} onClose={onClose} />
        )}
      </div>
    </Dialog>
  );
}
function PreferencesForm({ initial, onClose }: { initial: Preferences; onClose(): void }) {
  const [value, setValue] = useState(initial);
  const action = useReviewActions().preferences;
  const id = useId();
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.language.trim() && value.tone.trim())
          action.mutate(value, { onSuccess: onClose });
      }}
    >
      <p className="text-sm leading-6 text-fg-muted">
        New reviews are classified and translated locally through your signed-in agent. Reply drafts
        use your tone and up to five replies you previously approved for the same app.
      </p>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-engine`} className="text-sm font-medium">
          Agent subscription
        </label>
        <select
          id={`${id}-engine`}
          value={value.engine}
          className="h-10 rounded-lg border border-border bg-bg px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onChange={(e) => {
            const engine = e.target.value;
            if (engine === 'claude' || engine === 'codex') setValue((v) => ({ ...v, engine }));
          }}
        >
          <option value="codex">Codex · ChatGPT subscription</option>
          <option value="claude">Claude Code · Claude subscription</option>
        </select>
      </div>
      <TextField
        label="Translate reviews into"
        value={value.language}
        maxLength={80}
        required
        onChange={(e) => setValue((v) => ({ ...v, language: e.target.value }))}
      />
      <TextField
        label="Reply tone and guidance"
        value={value.tone}
        maxLength={2000}
        required
        hint="Describe the style. Do not include keys, passwords or private information."
        onChange={(e) => setValue((v) => ({ ...v, tone: e.target.value }))}
      />
      <label className="flex items-start gap-3 text-sm leading-6">
        <input
          type="checkbox"
          checked={value.automatic}
          onChange={(e) => setValue((v) => ({ ...v, automatic: e.target.checked }))}
          className="mt-1 size-4 accent-[var(--accent)]"
        />
        <span>Automatically analyze and translate new reviews after sync</span>
      </label>
      {action.isError && (
        <p role="alert" className="text-sm text-danger">
          Could not save preferences. Try again.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={action.isPending}
          {...(!value.language.trim() || !value.tone.trim()
            ? { disabledReason: 'Enter a language and reply tone' }
            : {})}
        >
          Save preferences
        </Button>
      </div>
    </form>
  );
}
