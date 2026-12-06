import {
  InfoLocaleStepSchema,
  LOCALIZATION_STEP,
  SubscriptionLocaleStepSchema,
  VersionLocaleStepSchema,
  type StepExecutor,
} from '@daybreak/agent';
import {
  ensureInfoLocalization,
  ensureSubscriptionLocalization,
  ensureVersionLocalization,
  type AscHttp,
} from '@daybreak/connector-app-store-connect';

type WithAsc = (fn: (http: AscHttp, i: unknown) => Promise<unknown>) => StepExecutor;

/** Translated App Store text, written per locale after approval. */
export const localizationExecutors = (withAsc: WithAsc): Record<string, StepExecutor> => ({
  [LOCALIZATION_STEP.version]: withAsc((http, i) =>
    ensureVersionLocalization(http, VersionLocaleStepSchema.parse(i)),
  ),
  [LOCALIZATION_STEP.info]: withAsc((http, i) =>
    ensureInfoLocalization(http, InfoLocaleStepSchema.parse(i)),
  ),
  [LOCALIZATION_STEP.subscription]: withAsc((http, i) =>
    ensureSubscriptionLocalization(http, SubscriptionLocaleStepSchema.parse(i)),
  ),
});
