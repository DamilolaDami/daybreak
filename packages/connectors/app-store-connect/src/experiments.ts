import { appError } from '@daybreak/core';
import { liveVersionId } from './custom-product-pages';
import { one, parse, q, rel, str } from './release-shared';
import type { AscHttp } from './subscriptions';

/** Mirrors ExperimentSchema in contracts; main validates it before it leaves. */
export interface AscExperiment {
  id: string;
  name: string;
  state: string;
  trafficProportion: number | null;
  startDate: number | null;
  endDate: number | null;
  treatments: string[];
}

const ms = (s: string | null) => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * Product Page Optimization tests for an app, newest first (read-only).
 * Apple's API has no results for them; the funnel shows the effect.
 */
export async function readExperiments(http: AscHttp, ascAppId: string): Promise<AscExperiment[]> {
  const d = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersionExperimentsV2`, {
        include: 'appStoreVersionExperimentTreatments',
        'fields[appStoreVersionExperiments]':
          'name,state,trafficProportion,startDate,endDate,appStoreVersionExperimentTreatments',
        'fields[appStoreVersionExperimentTreatments]': 'name',
        limit: 20,
        'limit[appStoreVersionExperimentTreatments]': 10,
      }),
    ),
  );
  return d.data
    .map((e) => {
      const tp = e.attributes?.trafficProportion;
      return {
        id: e.id,
        name: str(e, 'name') ?? 'Untitled test',
        state: str(e, 'state') ?? 'UNKNOWN',
        trafficProportion: typeof tp === 'number' ? tp : null,
        startDate: ms(str(e, 'startDate')),
        endDate: ms(str(e, 'endDate')),
        treatments: rel(e, 'appStoreVersionExperimentTreatments').map(
          (id) =>
            str(
              d.included.find(
                (r) => r.type === 'appStoreVersionExperimentTreatments' && r.id === id,
              ),
              'name',
            ) ?? 'Treatment',
        ),
      };
    })
    .sort((a, b) => (b.startDate ?? Infinity) - (a.startDate ?? Infinity));
}

/** Mirrors PageTestSchema in contracts: a test with its treatments' ids. */
export interface AscPageTest {
  id: string;
  name: string;
  state: string;
  trafficProportion: number | null;
  startDate: number | null;
  endDate: number | null;
  treatments: { id: string; name: string }[];
}

/** Product page tests with treatment ids, for starting, stopping and applying them. */
export async function readPageTests(http: AscHttp, ascAppId: string): Promise<AscPageTest[]> {
  const d = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersionExperimentsV2`, {
        include: 'appStoreVersionExperimentTreatments',
        limit: 20,
        'limit[appStoreVersionExperimentTreatments]': 10,
      }),
    ),
  );
  return d.data.map((e) => {
    const tp = e.attributes?.trafficProportion;
    return {
      id: e.id,
      name: str(e, 'name') ?? 'Untitled test',
      state: str(e, 'state') ?? 'UNKNOWN',
      trafficProportion: typeof tp === 'number' ? tp : null,
      startDate: ms(str(e, 'startDate')),
      endDate: ms(str(e, 'endDate')),
      treatments: rel(e, 'appStoreVersionExperimentTreatments').map((id) => ({
        id,
        name:
          str(
            d.included.find((r) => r.type === 'appStoreVersionExperimentTreatments' && r.id === id),
            'name',
          ) ?? 'Treatment',
      })),
    };
  });
}

const OVER = new Set(['COMPLETED', 'STOPPED']);
const running = (t: AscPageTest) =>
  t.startDate !== null && t.endDate === null && !OVER.has(t.state);

async function findTest(http: AscHttp, ascAppId: string, testId: string) {
  const t = (await readPageTests(http, ascAppId)).find((x) => x.id === testId);
  if (!t) throw appError('NOT_FOUND', 'That product page test no longer exists.');
  return t;
}

/**
 * Start or stop a product page test. Already in that state is a no-op, so a
 * re-run is safe. Apple must have accepted the test before it can start.
 */
export async function setPageTestStarted(
  http: AscHttp,
  ascAppId: string,
  i: { testId: string; started: boolean },
) {
  const t = await findTest(http, ascAppId, i.testId);
  if (running(t) === i.started) return { testId: t.id, changed: false };
  if (i.started && OVER.has(t.state))
    throw appError('STORE_REJECTED', `“${t.name}” has ended and can’t start again.`);
  await http.patch(`/v2/appStoreVersionExperiments/${encodeURIComponent(t.id)}`, {
    data: { type: 'appStoreVersionExperiments', id: t.id, attributes: { started: i.started } },
  });
  return { testId: t.id, changed: true };
}

/** Put a treatment's screenshots and text on the live product page. */
export async function applyPageTestTreatment(
  http: AscHttp,
  ascAppId: string,
  i: { testId: string; treatmentId: string },
) {
  const t = await findTest(http, ascAppId, i.testId);
  if (!t.treatments.some((x) => x.id === i.treatmentId))
    throw appError('NOT_FOUND', `That treatment isn’t part of “${t.name}”.`);
  const versionId = await liveVersionId(http, ascAppId);
  if (!versionId)
    throw appError('NOT_FOUND', 'There’s no live App Store version to apply the treatment to.');
  const id = parse(
    await http.post('/v1/appStoreVersionPromotions', {
      data: {
        type: 'appStoreVersionPromotions',
        relationships: {
          appStoreVersion: one('appStoreVersions', versionId),
          appStoreVersionExperimentTreatment: one(
            'appStoreVersionExperimentTreatments',
            i.treatmentId,
          ),
        },
      },
    }),
  ).data[0]?.id;
  return { promotionId: id ?? null, versionId };
}
