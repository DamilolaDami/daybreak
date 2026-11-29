import { parse, q, rel, str } from './release-shared';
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
