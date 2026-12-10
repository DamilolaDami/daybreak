import {
  EventStepSchema,
  PageStepSchema,
  PromoteStepSchema,
  TestStateStepSchema,
  type StepExecutor,
} from '@daybreak/agent';
import { STORE_PAGE_STEP } from '@daybreak/contracts';
import {
  applyPageTestTreatment,
  saveAppEvent,
  saveCustomProductPage,
  setPageTestStarted,
  type AscHttp,
} from '@daybreak/connector-app-store-connect';

type WithAsc = (fn: (http: AscHttp, i: unknown) => Promise<unknown>) => StepExecutor;

/** In-app events, custom product pages and product page tests, after approval (ADR 0029). */
export const storePageExecutors = (
  withAsc: WithAsc,
  ascAppId: string,
): Record<string, StepExecutor> => ({
  [STORE_PAGE_STEP.event]: withAsc((http, i) => {
    const { deepLink, eventId, ...e } = EventStepSchema.parse(i);
    return saveAppEvent(http, ascAppId, {
      ...e,
      ...(deepLink ? { deepLink } : {}),
      ...(eventId ? { eventId } : {}),
    });
  }),
  [STORE_PAGE_STEP.page]: withAsc((http, i) => {
    const { pageId, visible, ...p } = PageStepSchema.parse(i);
    return saveCustomProductPage(http, ascAppId, {
      ...p,
      ...(pageId ? { pageId } : {}),
      ...(visible !== undefined ? { visible } : {}),
    });
  }),
  [STORE_PAGE_STEP.testState]: withAsc((http, i) =>
    setPageTestStarted(http, ascAppId, TestStateStepSchema.parse(i)),
  ),
  [STORE_PAGE_STEP.promote]: withAsc((http, i) =>
    applyPageTestTreatment(http, ascAppId, PromoteStepSchema.parse(i)),
  ),
});
