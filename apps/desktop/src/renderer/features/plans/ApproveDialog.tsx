import { useId, useState, type ReactNode } from 'react';
import type { Plan } from '@daybreak/contracts';
import { Button, Dialog } from '@daybreak/ui';
import { planCopy } from './plan-copy';

/** The human gate. Steps that need confirmation (e.g. submitting) get their own tick. */
export function ApproveDialog({
  plan,
  appName,
  count,
  onClose,
  onApprove,
}: {
  plan: Plan;
  appName: string;
  count: number;
  onClose: () => void;
  onApprove: (confirmDestructive: string[]) => Promise<void>;
}) {
  const titleId = useId();
  const bodyId = useId();
  const copy = planCopy(plan);
  const destructive = plan.steps.filter((s) => s.destructive && s.status === 'pending');
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const missing = destructive.length - confirmed.length;
  return (
    <Dialog
      open
      onClose={onClose}
      labelledBy={titleId}
      describedBy={bodyId}
      className="w-[min(520px,calc(100vw-48px))]"
    >
      <div data-autofocus className="flex flex-col gap-4 p-6">
        <h2 id={titleId} className="text-[17px] font-semibold">
          {copy.action(count)} for {appName}?
        </h2>
        <div id={bodyId} className="flex flex-col gap-2 text-[13px] leading-5 text-fg-muted">
          <p>
            {copy.lead ??
              `Daybreak makes these changes in ${copy.target} with your saved key. Steps already in place are skipped, and nothing changed since the plan was drafted is overwritten.`}
          </p>
          <p>{copy.note}</p>
        </div>
        {destructive.length > 0 && (
          <fieldset className="flex flex-col gap-2 rounded-lg border border-danger/30 bg-danger/[0.05] p-3">
            <legend className="px-1 text-[12.5px] font-semibold text-danger">
              Confirm {destructive.length === 1 ? 'this step' : 'these steps'}
            </legend>
            {destructive.map((s) => (
              <Check
                key={s.id}
                checked={confirmed.includes(s.id)}
                onChange={(v) =>
                  setConfirmed((c) => (v ? [...c, s.id] : c.filter((x) => x !== s.id)))
                }
              >
                {s.title}
              </Check>
            ))}
          </fieldset>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={busy}
            {...(missing > 0 ? { disabledReason: 'Tick each step above first' } : {})}
            onClick={() => {
              setBusy(true);
              void onApprove(confirmed).finally(() => setBusy(false));
            }}
          >
            {copy.action(count)}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-[var(--danger)]"
      />
      <label htmlFor={id} className="text-[13px] leading-5">
        {children}
      </label>
    </div>
  );
}
