import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { App } from '@daybreak/contracts';
import { AppErrorClient, call } from '../../lib/ipc';
import {
  blockedReason,
  initialState,
  selectedAscApp,
  stepsFor,
  type StepId,
  type WizardPrefill,
  type WizardState,
} from './wizard-state';

/**
 * The add-app flow as state, shared by the dialog and first-run setup: pick
 * stores, connect each with a verified key, then name the app.
 */
export function useAppWizard(prefill: WizardPrefill | null, onCreated: (app: App) => void) {
  const [state, setState] = useState<WizardState>(() => initialState(prefill));
  const [step, setStep] = useState<StepId>('stores');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();

  const steps = stepsFor(state);
  const index = steps.indexOf(step);
  const blocked = blockedReason(step, state);
  const isLast = step === 'details';
  const update = (fn: (s: WizardState) => WizardState) => setState(fn);

  const next = async () => {
    if (blocked) return;
    setError(null);
    if (!isLast) {
      const following = steps[index + 1];
      if (following === 'details' && !state.name.trim()) {
        const app = selectedAscApp(state);
        update((s) => ({ ...s, name: app?.name ?? s.google.packageName.split('.').pop() ?? '' }));
      }
      if (following === 'google' && !state.google.packageName) {
        const app = selectedAscApp(state);
        if (app) update((s) => ({ ...s, google: { ...s.google, packageName: app.bundleId } }));
      }
      if (following) setStep(following);
      return;
    }
    setSaving(true);
    try {
      const app = selectedAscApp(state);
      const created = await call('apps.create', {
        name: state.name,
        bundleId: state.ios ? (app?.bundleId ?? null) : null,
        ascAppId: state.ios ? (app?.id ?? null) : null,
        ascCredentialId: state.ios ? state.apple.credentialId : null,
        packageName: state.android ? state.google.packageName.trim() : null,
        playCredentialId: state.android ? state.google.credentialId : null,
        repoPath: state.repoPath,
      });
      await qc.invalidateQueries({ queryKey: ['apps.list'] });
      await qc.invalidateQueries({ queryKey: ['credentials.list'] });
      setSaving(false);
      onCreated(created);
    } catch (err) {
      setError(err instanceof AppErrorClient ? err.message : 'Could not add the app. Try again.');
      setSaving(false);
    }
  };
  /** Back one wizard step; false at the first step so the caller can leave. */
  const back = () => {
    const prev = steps[index - 1];
    if (!prev) return false;
    setStep(prev);
    return true;
  };
  const reset = () => {
    setState(initialState(null));
    setStep('stores');
  };

  return { state, update, steps, step, index, blocked, isLast, saving, error, next, back, reset };
}
export type AppWizard = ReturnType<typeof useAppWizard>;
