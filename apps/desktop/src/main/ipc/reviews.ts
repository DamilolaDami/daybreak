import { contract } from '@daybreak/contracts';
import type { WorkerChannel, InternalChannel } from '../../shared/worker-protocol';
import type { Handlers } from './register';

type ReviewChannels =
  | 'reviews.detail'
  | 'reviews.preferences'
  | 'reviews.setPreferences'
  | 'reviews.analyze'
  | 'reviews.processing'
  | 'reviews.draft'
  | 'reviews.saveDraft'
  | 'reviews.prepareReply'
  | 'reviews.ignore';
export function buildReviewHandlers(worker: {
  call(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown>;
}): Pick<Handlers, ReviewChannels> {
  return {
    'reviews.detail': async (q) =>
      contract['reviews.detail'].output.parse(await worker.call('reviews.detail', q)),
    'reviews.preferences': async (q) =>
      contract['reviews.preferences'].output.parse(await worker.call('reviews.preferences', q)),
    'reviews.setPreferences': async (q) =>
      contract['reviews.setPreferences'].output.parse(
        await worker.call('reviews.setPreferences', q),
      ),
    'reviews.analyze': async (q) =>
      contract['reviews.analyze'].output.parse(await worker.call('reviews.analyze', q)),
    'reviews.processing': async (q) =>
      contract['reviews.processing'].output.parse(await worker.call('reviews.processing', q)),
    'reviews.draft': async (q) =>
      contract['reviews.draft'].output.parse(await worker.call('reviews.draft', q)),
    'reviews.saveDraft': async (q) =>
      contract['reviews.saveDraft'].output.parse(await worker.call('reviews.saveDraft', q)),
    'reviews.prepareReply': async (q) =>
      contract['reviews.prepareReply'].output.parse(await worker.call('reviews.prepareReply', q)),
    'reviews.ignore': async (q) =>
      contract['reviews.ignore'].output.parse(await worker.call('reviews.ignore', q)),
  };
}
