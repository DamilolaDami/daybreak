import { buildRolloutPlan } from '@daybreak/agent';
import {
  CrashListSchema,
  type App,
  type AppEvent,
  type CrashIssue,
  type Plan,
  type Rollouts,
} from '@daybreak/contracts';
import { judgeRollouts, toAppError, type VitalsPoint } from '@daybreak/core';

/** Vitals lag a day or two and crash sync runs every 30 minutes: hourly is enough. */
export const GUARD_EVERY_MS = 60 * 60_000;

export interface RolloutGuardDeps {
  listApps(): Promise<App[]>;
  rollouts(app: App): Promise<Rollouts>;
  /** Play crash and ANR rates by version code, or null when Play isn't connected. */
  vitals(app: App): Promise<{ crash: VitalsPoint[]; anr: VitalsPoint[] } | null>;
  crashes(appId: string): Promise<unknown>;
  /** True the first time this release raises an alarm. */
  claim(key: string): Promise<boolean>;
  createPlan(plan: Plan): Promise<Plan>;
  emit(e: AppEvent): void;
  warn?(message: string): void;
}

const staged = (r: Rollouts) =>
  r.appStore?.state === 'ACTIVE' ||
  !!r.googlePlay?.some((x) => x.status === 'inProgress' && x.userFraction !== null);

/**
 * Watches releases that are still rolling out. When one is clearly worse
 * than before, it drafts a plan to pause (App Store) or halt (Google Play)
 * and tells the user. It never applies anything: the user approves the plan.
 */
export function makeRolloutGuard(deps: RolloutGuardDeps) {
  let running = false;

  async function checkApp(app: App) {
    const rollouts = await deps.rollouts(app);
    if (!staged(rollouts)) return;
    const [vitals, crashes] = await Promise.all([
      deps.vitals(app).catch(() => null),
      deps
        .crashes(app.id)
        .then((r) => CrashListSchema.parse(r).issues)
        .catch((): CrashIssue[] => []),
    ]);
    for (const alarm of judgeRollouts({ rollouts, vitals, crashes })) {
      if (!(await deps.claim(`${app.id}:${alarm.key}`))) continue;
      const plan = await deps.createPlan(
        buildRolloutPlan({
          appId: app.id,
          appName: app.name,
          state: rollouts,
          changes: [alarm.change],
          goal: `${alarm.reason}. Stop the rollout while you fix it.`,
        }),
      );
      deps.emit({
        type: 'rollout.alarm',
        appId: app.id,
        planId: plan.id,
        store: alarm.store,
        reason: alarm.reason,
      });
    }
  }

  async function tick() {
    if (running) return;
    running = true;
    try {
      const apps = (await deps.listApps()).filter(
        (a) => (a.ascCredentialId && a.ascAppId) || (a.playCredentialId && a.packageName),
      );
      for (const app of apps)
        await checkApp(app).catch((err: unknown) =>
          deps.warn?.(`Rollout guard for ${app.name}: ${toAppError(err).message}`),
        );
    } finally {
      running = false;
    }
  }
  return { tick };
}
