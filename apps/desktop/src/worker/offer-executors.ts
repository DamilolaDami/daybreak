import {
  OfferCodeStepSchema,
  OneTimeCodesStepSchema,
  PageTestStepSchema,
  WinBackStepSchema,
  type StepExecutor,
} from '@daybreak/agent';
import { OFFER_STEP } from '@daybreak/contracts';
import {
  ensureOfferCode,
  ensureOneTimeCodes,
  ensureProductPageTest,
  ensureWinBackOffer,
  type AscHttp,
} from '@daybreak/connector-app-store-connect';

type WithAsc = (fn: (http: AscHttp, i: unknown) => Promise<unknown>) => StepExecutor;

/**
 * Drop keys whose value is undefined, so optional fields satisfy the
 * connector's exactOptionalPropertyTypes inputs.
 */
const defined = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };

/** Offer codes, win-back offers and product page tests, after approval (ADR 0024). */
export const offerExecutors = (
  withAsc: WithAsc,
  ascAppId: string,
): Record<string, StepExecutor> => ({
  [OFFER_STEP.code]: withAsc((http, i) =>
    ensureOfferCode(http, ascAppId, defined(OfferCodeStepSchema.parse(i))),
  ),
  [OFFER_STEP.oneTimeCodes]: withAsc((http, i) =>
    ensureOneTimeCodes(http, ascAppId, OneTimeCodesStepSchema.parse(i)),
  ),
  [OFFER_STEP.winBack]: withAsc((http, i) =>
    ensureWinBackOffer(http, ascAppId, defined(WinBackStepSchema.parse(i))),
  ),
  [OFFER_STEP.pageTest]: withAsc((http, i) => {
    const p = PageTestStepSchema.parse(i);
    return ensureProductPageTest(http, ascAppId, {
      ...p,
      treatments: p.treatments.map((t) => defined(t)),
    });
  }),
});
