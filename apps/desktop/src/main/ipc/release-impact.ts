import { ReleaseCandidateSchema, ReleaseImpactSchema } from '@daybreak/contracts';
import { z } from 'zod';
import type { Handlers } from './register';

export function buildReleaseImpactHandlers(worker: {
  call(channel: 'release.impact' | 'release.candidates', input: unknown): Promise<unknown>;
}): Pick<Handlers, 'release.impact' | 'release.candidates'> {
  return {
    'release.impact': async (input) =>
      ReleaseImpactSchema.parse(await worker.call('release.impact', input)),
    'release.candidates': async (input) =>
      z.array(ReleaseCandidateSchema).parse(await worker.call('release.candidates', input)),
  };
}
