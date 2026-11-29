import type { AscApp } from '@daybreak/contracts';

export type StepId = 'stores' | 'apple' | 'google' | 'details';

export interface PickedFile {
  stagingId: string;
  fileName: string;
}

export interface WizardState {
  ios: boolean;
  android: boolean;
  apple: {
    /** A saved key id, or 'new' to add one. */
    source: string | 'new';
    issuerId: string;
    keyId: string;
    file: PickedFile | null;
    /** Set once a key is verified (new or saved). */
    credentialId: string | null;
    apps: AscApp[] | null;
    appId: string | null;
  };
  google: {
    source: string | 'new';
    file: (PickedFile & { clientEmail: string | null }) | null;
    packageName: string;
    credentialId: string | null;
    /** The package name that was last verified, so edits invalidate it. */
    verifiedFor: string | null;
  };
  name: string;
  repoPath: string | null;
}

/** What an agent (or another screen) can prefill. Verification still runs in the wizard. */
export interface WizardPrefill {
  name?: string;
  ios?: { credentialId?: string | null; ascAppId?: string | null } | null;
  android?: { credentialId?: string | null; packageName?: string | null } | null;
  repoPath?: string | null;
}

export const initialState = (p: WizardPrefill | null = null): WizardState => ({
  ios: p ? Boolean(p.ios) : true,
  android: p ? Boolean(p.android) : true,
  apple: {
    source: p?.ios?.credentialId ?? 'new',
    issuerId: '',
    keyId: '',
    file: null,
    credentialId: null,
    apps: null,
    appId: p?.ios?.ascAppId ?? null,
  },
  google: {
    source: p?.android?.credentialId ?? 'new',
    file: null,
    packageName: p?.android?.packageName ?? '',
    credentialId: null,
    verifiedFor: null,
  },
  name: p?.name ?? '',
  repoPath: p?.repoPath ?? null,
});

export function stepsFor(s: WizardState): StepId[] {
  return [
    'stores',
    ...(s.ios ? (['apple'] as const) : []),
    ...(s.android ? (['google'] as const) : []),
    'details',
  ];
}

export const STEP_META: Record<StepId, { title: string; rail: string; blurb: string }> = {
  stores: {
    title: 'Where is this app published?',
    rail: 'Stores',
    blurb: 'Pick the stores to connect. You can add the other one later.',
  },
  apple: {
    title: 'Connect App Store Connect',
    rail: 'App Store',
    blurb:
      'An API key lets Daybreak read reviews, sales and builds, and later set up subscriptions you approve.',
  },
  google: {
    title: 'Connect Google Play',
    rail: 'Google Play',
    blurb:
      'A service account lets Daybreak read reviews and reports, and later update listings you approve.',
  },
  details: {
    title: 'Finish up',
    rail: 'Details',
    blurb:
      'Name the app and, optionally, link its code so Daybreak can draft release notes and fixes.',
  },
};

export const selectedAscApp = (s: WizardState) =>
  s.apple.apps?.find((a) => a.id === s.apple.appId) ?? null;

/** Why the user can't continue from this step yet, or undefined if they can. */
export function blockedReason(step: StepId, s: WizardState): string | undefined {
  switch (step) {
    case 'stores':
      return s.ios || s.android ? undefined : 'Pick at least one store';
    case 'apple':
      if (!s.apple.credentialId)
        return s.apple.source === 'new' ? 'Connect your key first' : 'Loading apps…';
      return s.apple.appId ? undefined : 'Choose the app from the list';
    case 'google':
      if (!s.google.credentialId || s.google.verifiedFor !== s.google.packageName.trim()) {
        return 'Verify access to the package first';
      }
      return undefined;
    case 'details':
      return s.name.trim() ? undefined : 'Give the app a name';
  }
}
